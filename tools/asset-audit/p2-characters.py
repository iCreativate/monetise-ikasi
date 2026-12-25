#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 3 — character slicing, measurement and normalisation
# (dev tool, not shipped).
#
# For every animation sheet: finds the frames (row/column valleys of the alpha
# projection, so merged shadows do not matter), measures figure height and
# ground baseline per frame, detects which way each row faces, exports every
# frame on a uniform cell with a known anchor, and repacks one sprite sheet per
# clip set. Static single sprites and the two batch-1 sheets are measured and
# exported the same way. Scale factors bring every character to a common
# reference height (REF_HEIGHT px in "S1 space", where S1 = the pixel scale
# of the batch-1 spaza L1 building; its door is ~380 px tall).
#
# Reads masters only. Writes art-pipeline/{frames,spritesheets,processed} and
# art-pipeline/character-measurements.json (identity is added by
# p2-character-manifest.py).
# ═══════════════════════════════════════════════════════════════════════════
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

ALPHA_T = 24
REF_HEIGHT = 325        # figure height in S1 space (spaza L1 door 380 px; adult ≈ 0.85 × door)
RT = 0.5                # same global runtime scale as the exported buildings
PAD = 6

# id -> (source, rows, cols-per-row or int, clips)  rows/cols describe the grid
B2 = {a['id']: a for a in json.load(open(ART + 'asset-manifest-batch2.json'))['assets']}
B1 = {a['id']: a for a in json.load(open(ART + 'asset-manifest.json'))['assets']}

def src(i):
    return B2[i]['copy'] if i in B2 else B1[i]['source']

# clip layout: list of (clip_name, row, col_from, col_to)  ; side clips get L/R from facing detection
WALK4 = lambda n: [('S', 0, 0, n), ('N', 1, 0, n), ('side_row3', 2, 0, n), ('side_row4', 3, 0, n)]
SHEETS = {
    'anim.barber_walk':     dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.customer_walk_a': dict(rows=4, cols=12, anim='walk', clips=WALK4(12)),
    'anim.customer_walk_b': dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.customer_walk_c': dict(rows=4, cols=8, anim='walk', clips=WALK4(8)),
    'anim.customer_walk_d': dict(rows=4, cols=12, anim='walk', clips=WALK4(12)),
    'anim.customer_walk_e': dict(rows=4, cols=12, anim='walk', clips=WALK4(12)),
    'anim.customer_walk_f': dict(rows=4, cols=12, anim='walk', clips=WALK4(12)),
    'anim.customer_walk_g': dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.customer_walk_h': dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.customer_walk_i': dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.customer_walk_j': dict(rows=4, cols=12, anim='walk', clips=WALK4(12)),
    'anim.stylist_walk':    dict(rows=4, cols=10, anim='walk', clips=WALK4(10)),
    'anim.employee_walk':   dict(rows=3, cols=8, anim='walk',
                                 clips=[('S', 0, 0, 8), ('N', 1, 0, 8), ('side_row3_cols1-4', 2, 0, 4), ('side_row3_cols5-8', 2, 4, 8)]),
    'char.walk_a':          dict(rows=4, cols=4, anim='walk', clips=WALK4(4)),
}

def load_mask(path):
    im = Image.open(path).convert('RGBA')
    return im, np.array(im.getchannel('A')) > ALPHA_T

def split_points(profile, k, min_sep, lo, hi):
    # k cuts: for each expected boundary of an even grid, take the centre of the emptiest run within +-40 % of a pitch
    p = ndimage.uniform_filter1d(profile.astype(float), 5)
    n = k + 1
    pitch = (hi - lo) / float(n)
    cuts = []
    for j in range(1, n):
        e = lo + j * pitch
        a, b = int(e - 0.4 * pitch), int(e + 0.4 * pitch)
        seg = p[a:b]
        m = seg.min()
        idx = np.where(seg <= m + max(2.0, 0.02 * p.max()))[0]
        cuts.append(int(a + np.median(idx)))
    return cuts

def grid_cells(mask, rows, cols):
    ys = np.where(mask.any(1))[0]
    y_lo, y_hi = int(ys.min()), int(ys.max()) + 1
    rcuts = split_points(mask.sum(1), rows - 1, max(60, (y_hi - y_lo) // (rows * 2)), y_lo, y_hi)
    rb = [y_lo] + rcuts + [y_hi]
    cells = []
    for r in range(rows):
        band = mask[rb[r]:rb[r + 1]]
        xs = np.where(band.any(0))[0]
        x_lo, x_hi = int(xs.min()), int(xs.max()) + 1
        ccuts = split_points(band.sum(0), cols - 1, max(40, (x_hi - x_lo) // (cols * 2)), x_lo, x_hi)
        cb = [x_lo] + ccuts + [x_hi]
        for c in range(cols):
            sub = band[:, cb[c]:cb[c + 1]]
            if not sub.any():
                cells.append(None); continue
            yy, xx = np.where(sub)
            cells.append(dict(row=r, col=c, x0=cb[c] + int(xx.min()), x1=cb[c] + int(xx.max()) + 1,
                              y0=rb[r] + int(yy.min()), y1=rb[r] + int(yy.max()) + 1,
                              cell=(cb[c], rb[r], cb[c + 1], rb[r + 1])))
    return cells

def shadow_info(rgba, box, mask):
    # baked ground ellipse: colour sampled from the lowest rows of the frame, then its centre
    x0, y0, x1, y1 = box
    sub = rgba[y0:y1, x0:x1].astype(float)
    m = mask[y0:y1, x0:x1]
    h = y1 - y0
    low = sub[h - 4:h][m[h - 4:h]]
    if len(low) < 20:
        return None
    col = np.median(low[:, :3], axis=0)
    near = (np.abs(sub[..., :3] - col).max(axis=2) < 22) & m
    near[: int(h * 0.7)] = False                       # shadow lives in the bottom 30 %
    lab, n = ndimage.label(near)
    if n == 0:
        return None
    sizes = ndimage.sum(near, lab, range(1, n + 1))
    k = int(np.argmax(sizes)) + 1
    if sizes[k - 1] < 400:
        return None
    ys, xs = np.where(lab == k)
    w = xs.max() - xs.min() + 1; hh = ys.max() - ys.min() + 1
    if w < 2.0 * hh or w < 40:                          # an ellipse is clearly wider than tall
        return None
    return dict(cx=x0 + (xs.min() + xs.max()) / 2.0, cy=y0 + (ys.min() + ys.max()) / 2.0, w=int(w), h=int(hh))

def measure_sheet(sid, cfg):
    path = src(sid)
    im, mask = load_mask(path)
    rgba = np.array(im)
    cells = grid_cells(mask, cfg['rows'], cfg['cols'])
    frames = []
    for c in cells:
        if c is None:
            continue
        box = (c['x0'], c['y0'], c['x1'], c['y1'])
        sh = shadow_info(rgba, box, mask)
        feet = sh['cy'] if sh else c['y1'] - 3
        frames.append(dict(c, box=box, shadow=sh, anchor_x=(sh['cx'] if sh else (c['x0'] + c['x1']) / 2.0), anchor_y=feet,
                           top=c['y0'], height=feet - c['y0']))
    return im, mask, rgba, frames

def export_sheet(sid, cfg, im, mask, rgba, frames):
    stem = os.path.splitext(os.path.basename(src(sid)))[0]
    by = {(f['row'], f['col']): f for f in frames}
    clip_frames, rep = {}, {}
    # Side-view facing is NOT auto-detected: skin/eye heuristics proved unreliable on these AI-generated sheets
    # (and some rows mix left- and right-facing frames), so side clips keep their source-row names and the
    # reviewed facing is recorded in the character manifest instead.
    names, resolved = {}, {}
    for name, row, c0, c1 in cfg['clips']:
        fs = [by[(row, c)] for c in range(c0, c1) if (row, c) in by]
        names[name] = (fs, None, [])
        resolved[name] = name
    side_ok = False
    allf = [f for f in frames]
    left = max(f['anchor_x'] - f['x0'] for f in allf); right = max(f['x1'] - f['anchor_x'] for f in allf)
    up = max(f['anchor_y'] - f['y0'] for f in allf); down = max(f['y1'] - f['anchor_y'] for f in allf)
    cw, ch = int(np.ceil(left + right)) + 2 * PAD, int(np.ceil(up + down)) + 2 * PAD
    ax, ay = int(round(left)) + PAD, int(round(up)) + PAD
    heights = [f['height'] for f in by.values() if f['row'] == 0] or [f['height'] for f in frames]
    fig_h = float(np.median(heights))
    scale = REF_HEIGHT / fig_h
    s_rt = scale * RT
    out_cw, out_ch = max(1, round(cw * s_rt)), max(1, round(ch * s_rt))
    out_ax, out_ay = round(ax * s_rt), round(ay * s_rt)
    clips_out = []
    for name, row, c0, c1 in cfg['clips']:
        fs = names[name][0]
        label = resolved[name]
        d = DIRS['frames'] + '%s/%s/' % (stem, label)
        tiles = []
        for i, f in enumerate(fs):
            cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
            patch = im.crop((f['cell'][0], f['cell'][1], f['cell'][2], f['cell'][3]))
            arr = np.array(patch)
            keep = np.zeros(arr.shape[:2], bool)
            keep[f['y0'] - f['cell'][1]:f['y1'] - f['cell'][1], f['x0'] - f['cell'][0]:f['x1'] - f['cell'][0]] = True
            arr[~keep] = 0
            patch = Image.fromarray(arr).crop((f['x0'] - f['cell'][0], f['y0'] - f['cell'][1], f['x1'] - f['cell'][0], f['y1'] - f['cell'][1]))
            cell.alpha_composite(patch, (int(round(ax - (f['anchor_x'] - f['x0']))) + 0 - (0), int(round(ay - (f['anchor_y'] - f['y0'])))))
            cell = cell.resize((out_cw, out_ch), Image.LANCZOS)
            save_png(cell, d + '%02d.png' % i)
            tiles.append(cell)
        clips_out.append(dict(name=label, source_row=row + 1, source_cols=[c0 + 1, c1], frames=len(fs),
                              dir=d, files=['%02d.png' % i for i in range(len(fs))]))
        clip_frames[label] = tiles
    # repack: rows = clips, cols = max frames
    ncol = max(len(t) for t in clip_frames.values())
    sheet = Image.new('RGBA', (ncol * out_cw, len(clip_frames) * out_ch), (0, 0, 0, 0))
    order = []
    for r, (label, tiles) in enumerate(clip_frames.items()):
        order.append(label)
        for c, t in enumerate(tiles):
            sheet.alpha_composite(t, (c * out_cw, r * out_ch))
    sp = DIRS['spritesheets'] + '%s__%s.png' % (stem, cfg['anim'])
    save_png(sheet, sp)
    return dict(sheet_id=sid, source=src(sid), stem=stem, anim=cfg['anim'], source_size=list(im.size),
                grid=dict(rows=cfg['rows'], cols=cfg['cols']), frames_total=len(frames),
                figure_height_px=round(fig_h, 1), height_range=[round(min(f['height'] for f in frames), 1), round(max(f['height'] for f in frames), 1)],
                baseline=('shadow-ellipse centre' if all(f['shadow'] for f in frames) else
                          'mixed' if any(f['shadow'] for f in frames) else 'feet bottom (no baked shadow)'),
                shadow_frames='%d/%d' % (sum(1 for f in frames if f['shadow']), len(frames)),
                scale_factor=round(scale, 4), runtime_scale=RT, runtime_factor=round(s_rt, 4),
                cell=[out_cw, out_ch], anchor=[out_ax, out_ay], spritesheet=sp, clips=clips_out,
                clip_order=order)

def sheet_ok(frames, cfg):
    exp = sum(c1 - c0 for _, _, c0, c1 in cfg['clips'])
    return len(frames) == exp

def main():
    results, entries, flags = [], [], []
    for sid, cfg in SHEETS.items():
        im, mask, rgba, frames = measure_sheet(sid, cfg)
        if not sheet_ok(frames, cfg):
            flags.append(dict(sheet_id=sid, problem='expected %d frames, found %d' % (sum(c1 - c0 for _, _, c0, c1 in cfg['clips']), len(frames))))
            entries.append(dict(op='slice', inputs=[src(sid)], result='FLAGGED: frame count mismatch'))
            continue
        r = export_sheet(sid, cfg, im, mask, rgba, frames)
        results.append(r)
        entries.append(dict(op='slice+normalise', inputs=[src(sid)], outputs=[r['spritesheet'], r['clips'][0]['dir']],
                            params=dict(grid='%dx%d' % (cfg['rows'], cfg['cols']), scale_factor=r['scale_factor']),
                            result='%d frames, figure %.0f px, baseline %s' % (r['frames_total'], r['figure_height_px'], r['baseline'])))
        print(sid, r['frames_total'], 'frames; fig', r['figure_height_px'], 'scale', r['scale_factor'], r['baseline'], 'sides', [c['name'] for c in r['clips']])
    json.dump(dict(reference_height_px=REF_HEIGHT, runtime_scale=RT, sheets=results, flagged=flags),
              open(PIPE + 'character-measurements.json', 'w'), indent=1)
    log_step('characters-walk', entries)
    print('flagged', flags)

if __name__ == '__main__':
    main()

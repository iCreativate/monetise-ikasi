#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 9 — Kota food joint staff walk cycles (dev tool, not shipped).
#
# Cuts the eight new walking sheets in
# monetise-ikasi-artwork/characters/animations/new animations/ (8 directions
# x 6 frames, 2720x1530) into runtime atlases
#   assets/characters/<id>/walk.png (+ walk@half.png)
# and registers states.walk in assets/characters/characters.json. The
# existing static pose stays as the idle fallback (no idle/work sheets yet).
#
# Frame boundaries are measured from the alpha channel, never assumed:
# sheet _f833d7b8 (emp_kota_fj_prep_braids) is centred in the canvas, so a
# uniform 2720/6 division would slice through her sprites.
# Each direction row is scaled to the 162.5 px reference figure height
# (same as p3-export), frames are aligned on their feet, and neutral
# (feet-together) frames are picked by stance width like p3.
#
# Every frame is also written at source resolution (no resampling), on one
# feet-aligned cell size per character, to
#   art-pipeline/frames/kota-fj-walk/<id>/walk_<direction>/00..05.png
# and recorded under states.walk in the Kota cast manifest.
#
# Backs up characters.json and the Kota cast manifest into
# art-pipeline/backups/ before editing either.
# RE-RUN this script after any p3-export: p3 rebuilds assets/characters
# from the Phase 2/cast manifests and would drop these atlases.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(__file__))
from p2_common import save_png

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.chdir(ROOT)

SRC_DIR = 'monetise-ikasi-artwork/characters/animations/new animations/'
OUT = 'assets/characters/'
CHARACTERS_JSON = OUT + 'characters.json'
CAST_MANIFEST = 'art-pipeline/kota-cast-manifest.json'
BACKUP_DIR = 'art-pipeline/backups/'
FRAMES_DIR = 'art-pipeline/frames/kota-fj-walk/'
REF_RT_HEIGHT = 162.5
ALPHA_T = 24
PAD = 2
KEEP_R = 12  # px around the figure (alpha > ALPHA_T) whose faint pixels a frame keeps
DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']
CLIP_NAMES = ['walk_south', 'walk_southwest', 'walk_west', 'walk_northwest',
              'walk_north', 'walk_northeast', 'walk_east', 'walk_southeast']

LIMITATIONS = {
    'emp_kota_fj_cook_cap': [
        'walk_north: tongs switch hands in the source (left hand in frames 0-1, right hand from frame 2); not repaired',
        'walk_northwest: tongs hidden behind the body in all six frames (consistent, not a defect)',
        'source figures are centred in the canvas (x 738-1980), not spread across the full width',
    ],
    'emp_kota_fj_prep_braids': ['source figures are centred in the canvas (x 841-1879), not spread across the full width'],
    'emp_kota_fj_kitchen_beanie': ['walk_west: adjacent frame pairs (0,1), (2,3), (4,5) differ only slightly; stiffer stride than other directions'],
}
NEEDS_REVIEW = {'emp_kota_fj_cook_cap', 'emp_kota_fj_kitchen_beanie'}

# filename suffix -> character id (matched visually, docs/KOTA_CAST.md)
SHEETS = {
    '_7d815d9d': 'emp_kota_fj_cashier_f',
    '_5d68cb42': 'emp_kota_fj_cook_cap',
    '_f833d7b8': 'emp_kota_fj_prep_braids',
    '_d584572a': 'emp_kota_fj_cashier_m',
    '_d3e9b22d': 'emp_kota_fj_prep_gloves',
    '_54865fcd': 'emp_kota_fj_cook_headwrap',
    '_78da25d0': 'emp_kota_fj_kitchen_scarf',
    '_ffd8de39': 'emp_kota_fj_kitchen_beanie',
}

WARNINGS = {
    'emp_kota_fj_cook_cap': 'walk N: tongs switch hands between frames 1 and 2 (source sheet)',
}


def even(n):
    return n + (n % 2)


def bands(mask_1d, min_len):
    """Contiguous True runs of at least min_len in a boolean 1D array."""
    out = []
    start = None
    for i, v in enumerate(mask_1d):
        if v and start is None:
            start = i
        elif not v and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    if start is not None and len(mask_1d) - start >= min_len:
        out.append((start, len(mask_1d)))
    return out


def feet_centre(crop_rgba):
    """(centre x, bottom y) of the feet in a tight sprite crop (p3 method)."""
    a = np.array(crop_rgba.getchannel('A')) > ALPHA_T
    ys = np.where(a.any(1))[0]
    b, t = int(ys.max()), int(ys.min())
    band = a[max(t, b - max(4, int((b - t) * 0.08))):b + 1]
    xs = np.where(band.any(0))[0]
    cx = (xs.min() + xs.max()) / 2.0 if len(xs) else crop_rgba.width / 2.0
    return cx, b + 1  # anchor_y = bottom edge (exclusive)


def stance_width(cell_rgba):
    a = np.array(cell_rgba.getchannel('A')) > ALPHA_T
    ys = np.where(a.any(1))[0]
    if not len(ys):
        return 0
    b, t = int(ys.max()), int(ys.min())
    band = a[max(t, b - max(4, int((b - t) * 0.07))):b + 1]
    xs = np.where(band.any(0))[0]
    return int(xs.max() - xs.min()) if len(xs) else 0


def measure_sheet(path):
    """-> list of 8 rows, each 6 frames dicts with tight bbox + feet anchor."""
    im = Image.open(path).convert('RGBA')
    arr = np.array(im)
    alpha = arr[:, :, 3] > ALPHA_T
    rows = bands(alpha.any(axis=1), 30)
    assert len(rows) == 8, '%s: expected 8 rows, found %d' % (path, len(rows))
    # faint anti-aliased edges belong to the figure; the sheets also carry
    # scattered near-invisible background specks, which frames leave out
    near = ndimage.distance_transform_edt(~alpha) <= KEEP_R
    any_alpha = (arr[:, :, 3] > 0) & near
    out = []
    for ri, (ry0, ry1) in enumerate(rows):
        cols = bands(alpha[ry0:ry1, :].any(axis=0), 15)
        assert len(cols) == 6, '%s row y=%d: expected 6 cols, found %d' % (path, ry0, len(cols))
        # each frame's slot runs to the middle of the gaps around it
        sy0 = 0 if ri == 0 else (rows[ri - 1][1] + ry0) // 2
        sy1 = im.height if ri == 7 else (ry1 + rows[ri + 1][0]) // 2
        frames = []
        for ci, (cx0, cx1) in enumerate(cols):
            sx0 = 0 if ci == 0 else (cols[ci - 1][1] + cx0) // 2
            sx1 = im.width if ci == 5 else (cx1 + cols[ci + 1][0]) // 2
            slot = any_alpha[sy0:sy1, sx0:sx1]
            ys, xs = np.where(slot.any(axis=1))[0], np.where(slot.any(axis=0))[0]
            full_box = (sx0 + int(xs.min()), sy0 + int(ys.min()), sx0 + int(xs.max()) + 1, sy0 + int(ys.max()) + 1)
            sub = alpha[ry0:ry1, cx0:cx1]
            ys = np.where(sub.any(axis=1))[0]
            xs = np.where(sub.any(axis=0))[0]
            fy0, fy1 = ry0 + int(ys.min()), ry0 + int(ys.max()) + 1
            fx0, fx1 = cx0 + int(xs.min()), cx0 + int(xs.max()) + 1
            crop = im.crop((fx0, fy0, fx1, fy1))
            acx, feet_from_top = feet_centre(crop)
            keep = Image.fromarray(any_alpha[full_box[1]:full_box[3], full_box[0]:full_box[2]])
            full_crop = Image.new('RGBA', keep.size, (0, 0, 0, 0))
            full_crop.paste(im.crop(full_box), (0, 0), keep)
            frames.append(dict(box=(fx0, fy0, fx1, fy1), crop=crop,
                               anchor_x=acx, anchor_y=feet_from_top,
                               full_box=full_box, full_crop=full_crop))
        out.append(frames)
    return im, out


def export_frames(cid, rows):
    """Every frame at source resolution (no resampling) in one cell size per
    character, aligned on the feet, so frames can be swapped without jitter.
    -> (cell [w, h], feet anchor [x, y], {clip: [paths]})."""
    # feet anchor inside the full (faint-edge inclusive) crop, in whole pixels
    for r in rows:
        for f in r:
            f['fax'] = int(round(f['anchor_x'])) + f['box'][0] - f['full_box'][0]
            f['fay'] = int(f['anchor_y']) + f['box'][1] - f['full_box'][1]
    every = [f for r in rows for f in r]
    L = max(f['fax'] for f in every)
    R = max(f['full_crop'].width - f['fax'] for f in every)
    U = max(f['fay'] for f in every)
    D = max(f['full_crop'].height - f['fay'] for f in every)
    cw, ch = L + R + 2 * PAD, U + D + 2 * PAD
    ax, ay = L + PAD, U + PAD
    base = os.path.join(FRAMES_DIR, cid)
    if os.path.isdir(base):
        shutil.rmtree(base)
    paths = {}
    for r, frames in enumerate(rows):
        clip = CLIP_NAMES[r]
        os.makedirs(os.path.join(base, clip), exist_ok=True)
        paths[clip] = []
        for i, f in enumerate(frames):
            cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
            cell.paste(f['full_crop'], (ax - f['fax'], ay - f['fay']))
            # the frame must hold the source pixels unchanged and complete
            assert int((np.array(cell.getchannel('A')) > 0).sum()) == int((np.array(f['full_crop'].getchannel('A')) > 0).sum()), \
                '%s %s %d: frame clipped' % (cid, clip, i)
            p = os.path.join(base, clip, '%02d.png' % i)
            cell.save(p)
            paths[clip].append(p)
    return [cw, ch], [ax, ay], paths


def export_character(cid, path):
    _, rows = measure_sheet(path)
    frame_cell, frame_anchor, frame_paths = export_frames(cid, rows)
    clips = []
    for r, frames in enumerate(rows):
        hs = [f['anchor_y'] for f in frames]  # crop top -> feet
        hmed = float(np.percentile(hs, 75)) if max(hs) / min(hs) > 1.15 else float(np.median(hs))
        clips.append(dict(name=DIRS[r], frames=frames, s=REF_RT_HEIGHT / hmed))
    s_front = clips[0]['s']

    L = max(f['anchor_x'] * k['s'] for k in clips for f in k['frames'])
    R = max((f['crop'].width - f['anchor_x']) * k['s'] for k in clips for f in k['frames'])
    U = max(f['anchor_y'] * k['s'] for k in clips for f in k['frames'])
    Dn = 0.0  # feet sit on the crop bottom by construction
    CW, CH = even(int(np.ceil(L + R)) + 2 * PAD), even(int(np.ceil(U + Dn)) + 2 * PAD)
    ax, ay = int(round(L)) + PAD, int(round(U)) + PAD

    packed = []
    for k in clips:
        row = []
        for fi, f in enumerate(k['frames']):
            sw, sh = max(1, int(round(f['crop'].width * k['s']))), max(1, int(round(f['crop'].height * k['s'])))
            patch = f['crop'].resize((sw, sh), Image.LANCZOS)
            cell = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
            cell.alpha_composite(patch, (int(round(ax - f['anchor_x'] * k['s'])),
                                         int(round(ay - f['anchor_y'] * k['s']))))
            row.append(cell)
        packed.append(row)

    atlas = Image.new('RGBA', (6 * CW, 8 * CH), (0, 0, 0, 0))
    half_atlas = Image.new('RGBA', (6 * CW // 2, 8 * CH // 2), (0, 0, 0, 0))
    for r, row in enumerate(packed):
        for c, cell in enumerate(row):
            atlas.paste(cell, (c * CW, r * CH))
            half_atlas.paste(cell.resize((CW // 2, CH // 2), Image.LANCZOS), (c * CW // 2, r * CH // 2))
    save_png(atlas, OUT + cid + '/walk.png')
    save_png(half_atlas, OUT + cid + '/walk@half.png')

    dirs, correction = {}, {}
    for k, row in zip(clips, packed):
        widths = [stance_width(c) for c in row]
        lo = min(widths)
        neutral = [i for i, v in enumerate(widths) if v <= lo + max(2, 0.15 * (max(widths) - lo))]
        dirs[k['name']] = dict(row=DIRS.index(k['name']), frames=len(row), mirror=False, neutral=neutral)
        correction[k['name']] = round(k['s'] / s_front, 3)
    walk = dict(image=cid + '/walk.png', imageHalf=cid + '/walk@half.png',
                cell=[CW, CH], anchor=[ax, ay], dirs=dirs, cycleSeconds=0.9,
                bakedShadow=False, rowScaleCorrection=correction)
    im = Image.open(path)
    src_a = np.array(im.convert('RGBA'))[:, :, 3]
    kept = np.zeros(src_a.shape, bool)
    for f in (f for r in rows for f in r):
        x0, y0, x1, y1 = f['full_box']
        kept[y0:y1, x0:x1] |= np.array(f['full_crop'].getchannel('A')) > 0
    specks = (src_a > 0) & ~kept
    record = dict(
        type='walk',
        pipeline='p9-kota-fj-walk',
        source_file=path,
        source_size=list(im.size),
        grid='8x6',
        rows=8, cols=6, frames_total=48,
        transparency='RGBA, transparent background (alpha 0-255), soft edges kept',
        background_specks_left_out=dict(pixels=int(specks.sum()), max_alpha=int(src_a[specks].max()) if specks.any() else 0,
                                        rule='source pixels farther than %d px from the figure' % KEEP_R),
        ground_baseline='feet bottom (no baked shadow)',
        frame_size_source_px=frame_cell,
        frame_anchor_source_px=frame_anchor,
        frame_note='Frames are the original pixels (no resampling), placed on one cell size per character and aligned on the feet. '
                   'Frame boundaries were measured from the alpha channel, not divided evenly.',
        views='8 directions; the runtime animator uses S, W, N, E',
        clips=[dict(name=CLIP_NAMES[r], direction=DIRS[r], source_row=r + 1, frames=len(rows[r]),
                    frames_dir=os.path.join(FRAMES_DIR, cid, CLIP_NAMES[r]) + '/',
                    frame_paths=frame_paths[CLIP_NAMES[r]]) for r in range(8)],
        runtime_cell=walk['cell'], runtime_anchor=walk['anchor'],
        review_status='NEEDS REVIEW' if cid in NEEDS_REVIEW else 'READY',
        limitations=LIMITATIONS.get(cid, []),
    )
    return walk, record


def content_build():
    h = hashlib.sha1()
    for dp, _, fs in sorted(os.walk(OUT)):
        for f in sorted(fs):
            if f.endswith('.png'):
                h.update(f.encode())
                h.update(open(os.path.join(dp, f), 'rb').read())
    return h.hexdigest()[:10]


def main():
    os.makedirs(BACKUP_DIR, exist_ok=True)
    for src in (CHARACTERS_JSON, CAST_MANIFEST):
        shutil.copyfile(src, BACKUP_DIR + os.path.basename(src) + '.pre-kota-fj-walk.bak')
    print('backed up', CHARACTERS_JSON, 'and', CAST_MANIFEST, '->', BACKUP_DIR)

    data = json.load(open(CHARACTERS_JSON))
    cast = json.load(open(CAST_MANIFEST))
    cast_by_id = {c['id']: c for c in cast['characters']}

    for suffix, cid in SHEETS.items():
        matches = [os.path.join(SRC_DIR, f) for f in os.listdir(SRC_DIR) if f.endswith(suffix + '.png')]
        assert len(matches) == 1, '%s: expected one sheet, found %s' % (suffix, matches)
        walk, record = export_character(cid, matches[0])

        entry = data['characters'][cid]
        states = dict(entry.get('states', {}))
        states['walk'] = walk
        entry['states'] = states
        entry['identity'] = 'confirmed-visual'
        entry['missing'] = [m for m in entry.get('missing', []) if m != 'walk']
        entry['warnings'] = [w for w in entry.get('warnings', []) if 'tongs' not in w]
        if cid in WARNINGS and WARNINGS[cid] not in entry['warnings']:
            entry['warnings'].append(WARNINGS[cid])
        if cid in cast_by_id:
            cast_by_id[cid]['states']['walk'] = record
            cast_by_id[cid]['link_confidence'] = 'confirmed-visual'
            note = cast_by_id[cid].get('note', '')
            add = ' Walk cycle registered by p9-kota-fj-walk.py (21 Dec 2026); re-run p9 after any p3-export.'
            if 'p9-kota-fj-walk' not in note:
                cast_by_id[cid]['note'] = note + add
        print('%s: cell %s anchor %s atlas %s' % (cid, walk['cell'], walk['anchor'], walk['image']))

    data['build'] = content_build()
    with open(CHARACTERS_JSON, 'w') as fh:
        json.dump(data, fh, indent=1)
        fh.write('\n')
    with open(CAST_MANIFEST, 'w') as fh:
        json.dump(cast, fh, indent=1)
        fh.write('\n')
    print('characters.json build =', data['build'])


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — character animation export (dev tool, not shipped).
#
# Turns the Phase 2 frames and the character manifest into runtime atlases and
# one data file the animation manager (src/character-anim.js) reads:
#
#   assets/characters/<id>/walk.png   rows = S, N, facing-clip A, facing-clip B
#   assets/characters/<id>/idle.png   one row, front view
#   assets/characters/<id>/work.png   one row, waist-up busts re-registered so the
#                                     head sits where it does in the standing idle
#   assets/characters/<id>/sit.png    one row cut from the sitting sheet
#   assets/characters/static/<id>.png single static sprites (no animation exists)
#   assets/characters/characters.json
#
# Every atlas has a half-size twin (<state>@half.png) for small on-screen sizes.
# Cells are padded to even sizes so the half atlas is exactly half scale.
# No character is stretched: scale is uniform and comes from Phase 2.
# Reads masters and the art-pipeline only; writes assets/characters/ and
# art-pipeline/p3/export-report.json.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, shutil, sys
import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(__file__))
from p2_common import save_png, log_step
import importlib.util

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.chdir(ROOT)
PIPE = 'art-pipeline/'
OUT = 'assets/characters/'
M = json.load(open(PIPE + 'character-manifest.json'))
# Kota cast (p8-kota-cast.py): static figures cut from the Kota staff and customer sheets.
KOTA_CAST = PIPE + 'kota-cast-manifest.json'
if os.path.exists(KOTA_CAST):
    M['characters'] = M['characters'] + json.load(open(KOTA_CAST))['characters']
_FACING_CFG = json.load(open('tools/asset-audit/p3-facing.json'))
FACING = dict(_FACING_CFG['manual'])           # characters whose side clips are read by hand
CLASS_A = _FACING_CFG['classA']                # side frames are sorted into two looks (A / b); this says which way A faces
DROP_NARROW = set(_FACING_CFG['dropNarrowFrames'])
KEEP_FRAMES = _FACING_CFG.get('keepFrames', {})
REF_RT_HEIGHT = M['reference']['height_px'] * M['reference']['runtime_scale']   # 162.5 px figure at runtime scale
ALPHA_T = 24

report = dict(characters={}, flags=[])

# Phase 2 slicer: reused so frames are cut from the original sheet (no second resample of runtime frames)
_spec = importlib.util.spec_from_file_location('p2_characters', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'p2-characters.py'))
P2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(P2)
PAD = P2.PAD


def even(n):
    return n + (n % 2)


def padded(im, w, h):
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    out.paste(im, (0, 0))
    return out


def half(im):
    return im.resize((im.width // 2, im.height // 2), Image.LANCZOS)


def save_pair(frames, cols_per_row, cell, name):
    """frames: list of rows, each a list of RGBA images already at (cell). Writes <name>.png and <name>@half.png."""
    cw, ch = cell
    cols = max(len(r) for r in cols_per_row) if cols_per_row else 0
    atlas = Image.new('RGBA', (cols * cw, len(cols_per_row) * ch), (0, 0, 0, 0))
    for r, row in enumerate(cols_per_row):
        for c, f in enumerate(row):
            atlas.paste(f, (c * cw, r * ch))
    # half atlas: resize frame by frame so no neighbour bleeds
    ha = Image.new('RGBA', (cols * cw // 2, len(cols_per_row) * ch // 2), (0, 0, 0, 0))
    for r, row in enumerate(cols_per_row):
        for c, f in enumerate(row):
            ha.paste(half(f), (c * cw // 2, r * ch // 2))
    save_png(atlas, OUT + name + '.png')
    save_png(ha, OUT + name + '@half.png')
    return atlas.size


def fb_stance_width(im):
    a = np.array(im.getchannel('A')) > ALPHA_T
    ys = np.where(a.any(1))[0]
    if not len(ys):
        return 0
    b, t = ys.max(), ys.min()
    band = a[max(t, b - max(4, int((b - t) * 0.07))):b + 1]
    xs = np.where(band.any(0))[0]
    return int(xs.max() - xs.min()) if len(xs) else 0


# ── walk ───────────────────────────────────────────────────────────────────
def resolve_side(cid, clips):
    """Pick, for facing R (screen right = 'E') and L ('W'), the clip and whether to mirror it."""
    table = FACING[cid]
    info = {}
    for k in clips:
        if k['name'].startswith('side'):
            f, uniform, status, note = table[k['name']]
            info[k['name']] = dict(facing=f, uniform=uniform, status=status, note=note)
    out = {}
    for want, opp, dkey in (('R', 'L', 'E'), ('L', 'R', 'W')):
        pick = None
        # preference: native uniform, mirrored uniform, native non-uniform, mirrored non-uniform
        for native, uni in ((True, True), (False, True), (True, False), (False, False)):
            for name, i in info.items():
                if i['facing'] is None or i['uniform'] != uni:
                    continue
                if (i['facing'] == want) == native and (native or i['facing'] == opp):
                    pick = (name, not native, 'corrected' if i['status'] == 'corrected' else ('ok' if uni else 'mixed'))
                    break
            if pick:
                break
        if not pick:  # nothing known: mirror the first clip and say so
            name = next(iter(info))
            pick = (name, dkey == 'W', 'unknown')
        out[dkey] = pick
    return out, info


# ── per-frame facing ─────────────────────────────────────────────────────────
# The generated side rows do not keep one facing direction: single frames (or runs of frames) are drawn
# looking the other way, so the character appears to flip while walking. Each side frame is compared
# (upper body, small sideways shift allowed) with every other frame, as drawn and as mirrored; frames
# whose upper body matches the mirrored version belong to the opposite look. Which look faces right is
# a hand-read label per character (CLASS_A, from enlarged head crops).
def _upper(arr):
    a = arr[:, :, 3] > ALPHA_T
    ys, xs = np.where(a)
    y0, y1 = ys.min(), ys.max()
    h = y1 - y0
    sub = arr[y0:y0 + int(h * 0.5)]
    A = sub[:, :, 3] > ALPHA_T
    head = A[:max(1, int(h * 0.18))]
    cx = int(np.where(head)[1].mean()) if head.any() else sub.shape[1] // 2
    R = 60
    pad = np.zeros((sub.shape[0], sub.shape[1] + 2 * R, 4), np.uint8)
    pad[:, R:R + sub.shape[1]] = sub
    crop = pad[:, cx:cx + 2 * R]
    g = cv2.cvtColor(crop[:, :, :3], cv2.COLOR_RGB2GRAY).astype(np.float32) * (crop[:, :, 3] > ALPHA_T)
    return cv2.resize(g, (120, 80))


def _dist(a, b):
    return min(float(np.abs(a - np.roll(b, dx, axis=1)).mean()) for dx in range(-4, 5))


def classify_side_frames(rows_by_name):
    """rows_by_name: {clip: [PIL cells]} -> ({clip: ['A'|'b', ...]}, margins) pooled over all side clips."""
    items = [(n, i, _upper(np.array(f))) for n, fr in rows_by_name.items() for i, f in enumerate(fr)]
    n = len(items)
    same = np.zeros((n, n))
    for i in range(n):
        for j in range(n):
            same[i, j] = _dist(items[i][2], items[j][2][:, ::-1]) - _dist(items[i][2], items[j][2])
    ref = int(np.argmax((same > 0).sum(1)))
    out = {k: [] for k in rows_by_name}
    for j, (nm, _, _) in enumerate(items):
        out[nm].append('A' if (j == ref or same[ref, j] > 0) else 'b')
    return out, float(min(abs(x) for x in same[ref][np.arange(n) != ref]))


def plan_flips(cid, classes):
    """Per clip: target facing = its majority facing (ties: whole-sheet majority); frames facing the other
    way are flipped about the anchor. Returns ({clip: set(frame idx)}, table entries for resolve_side)."""
    a_face = CLASS_A[cid]
    b_face = 'L' if a_face == 'R' else 'R'
    total = [c for v in classes.values() for c in v]
    pool_maj = 'A' if total.count('A') >= total.count('b') else 'b'
    flips, table = {}, {}
    for name, cl in classes.items():
        na, nb = cl.count('A'), cl.count('b')
        maj = pool_maj if na == nb else ('A' if na > nb else 'b')
        flips[name] = {i for i, c in enumerate(cl) if c != maj}
        face = a_face if maj == 'A' else b_face
        k = len(flips[name])
        table[name] = [face, True, 'corrected' if k else 'visual',
                       ('%d of %d frames drawn facing the other way were flipped about the anchor' % (k, len(cl))) if k else 'all frames face the same way']
    return flips, table


def export_walk(c):
    """Cut every clip from the original sheet and scale EACH CLIP to the reference figure height.
    Phase 2 scaled a whole sheet from its front row, but several sheets draw the back and side rows
    noticeably smaller (up to 31 %); scaling per clip (uniform, no stretching) removes the jump in
    size when a character turns."""
    w = c['states']['walk']
    cid = c['id']
    sid = w['source_sheet_id']
    cfg = P2.SHEETS[sid]
    im, mask, rgba, frames = P2.measure_sheet(sid, cfg)
    by = {(f['row'], f['col']): f for f in frames}
    clips = []
    for name, row, c0, c1 in cfg['clips']:
        fs = [by[(row, cc)] for cc in range(c0, c1)]
        if cid in DROP_NARROW and name.startswith('side'):
            # mother_child: every second side frame shows only the child (the mother is missing from the
            # source frame). Those frames are dropped; the clip keeps the frames that show both figures.
            wmax = max(f['x1'] - f['x0'] for f in fs)
            fs = [f for f in fs if (f['x1'] - f['x0']) >= 0.6 * wmax]
            if name in KEEP_FRAMES.get(cid, {}):
                fs = [fs[i] for i in KEEP_FRAMES[cid][name]]
        hs_ = [f['anchor_y'] - f['y0'] for f in fs]
        # A clip whose frames alternate between two very different heights must be scaled by its tall frames.
        hmed = float(np.percentile(hs_, 75)) if max(hs_) / min(hs_) > 1.15 else float(np.median(hs_))
        clips.append(dict(name=name, frames=fs, h=hmed, s=REF_RT_HEIGHT / hmed))
    s_front = clips[0]['s']
    order = [k['name'] for k in clips]

    def render(flips):
        any_flip = any(flips.get(k['name']) for k in clips)
        L = max((f['anchor_x'] - f['x0']) * k['s'] for k in clips for f in k['frames'])
        R = max((f['x1'] - f['anchor_x']) * k['s'] for k in clips for f in k['frames'])
        if any_flip:                                  # a flipped frame swaps its left and right extents
            L = R = max(L, R)
        U = max((f['anchor_y'] - f['y0']) * k['s'] for k in clips for f in k['frames'])
        Dn = max((f['y1'] - f['anchor_y']) * k['s'] for k in clips for f in k['frames'])
        pad = 2
        CW, CH = even(int(np.ceil(L + R)) + 2 * pad), even(int(np.ceil(U + Dn)) + 2 * pad)
        ax, ay = int(round(L)) + pad, int(round(U)) + pad
        rows = []
        for k in clips:
            fr = []
            for idx, f in enumerate(k['frames']):
                patch = im.crop(f['cell'])
                arr = np.array(patch)
                keep = np.zeros(arr.shape[:2], bool)
                keep[f['y0'] - f['cell'][1]:f['y1'] - f['cell'][1], f['x0'] - f['cell'][0]:f['x1'] - f['cell'][0]] = True
                arr[~keep] = 0
                patch = Image.fromarray(arr).crop((f['x0'] - f['cell'][0], f['y0'] - f['cell'][1], f['x1'] - f['cell'][0], f['y1'] - f['cell'][1]))
                a_off = f['anchor_x'] - f['x0']
                if idx in flips.get(k['name'], ()):
                    patch = patch.transpose(Image.FLIP_LEFT_RIGHT)
                    a_off = f['x1'] - f['anchor_x']
                sw, sh = max(1, int(round(patch.width * k['s']))), max(1, int(round(patch.height * k['s'])))
                patch = patch.resize((sw, sh), Image.LANCZOS)
                cell = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
                cell.alpha_composite(patch, (int(round(ax - a_off * k['s'])), int(round(ay - (f['anchor_y'] - f['y0']) * k['s']))))
                fr.append(cell)
            rows.append(fr)
        return rows, CW, CH, ax, ay

    rows, CW, CH, ax, ay = render({})
    flip_info = {}
    if cid in CLASS_A:
        side = {k['name']: rows[n] for n, k in enumerate(clips) if k['name'].startswith('side')}
        classes, margin = classify_side_frames(side)
        flips, FACING[cid] = plan_flips(cid, classes)
        flip_info = dict(classes={n: ''.join(v) for n, v in classes.items()}, flipped={n: sorted(v) for n, v in flips.items()},
                         min_margin=round(margin, 1), class_A_faces=CLASS_A[cid])
        if any(flips.values()):
            rows, CW, CH, ax, ay = render(flips)
    neutral, row_scale = {}, {}
    for k, fr in zip(clips, rows):
        sw_ = [fb_stance_width(x) for x in fr]
        lo = min(sw_)
        neutral[k['name']] = [i for i, v in enumerate(sw_) if v <= lo + max(2, 0.15 * (max(sw_) - lo))]
        row_scale[k['name']] = round(k['s'] / s_front, 3)
    save_pair(None, rows, (CW, CH), cid + '/walk')
    picks, info = resolve_side(cid, [dict(name=n) for n in order])
    if flip_info:
        info['_frame_facing'] = flip_info
    dirs = {'S': dict(row=0, frames=len(rows[0]), mirror=False, neutral=neutral[order[0]]),
            'N': dict(row=1, frames=len(rows[1]), mirror=False, neutral=neutral[order[1]])}
    for dkey, (name, mirror, rel) in picks.items():
        dirs[dkey] = dict(row=order.index(name), frames=len(rows[order.index(name)]), mirror=mirror,
                          clip=name, source='mirrored' if mirror else 'native', reliability=rel,
                          neutral=neutral[name])
    baked = 'shadow' in w['ground_baseline']
    return dict(image=cid + '/walk.png', imageHalf=cid + '/walk@half.png', cell=[CW, CH], anchor=[ax, ay],
                dirs=dirs, cycleSeconds=0.9, bakedShadow=baked, rowScaleCorrection=row_scale), info, rows


# ── idle ───────────────────────────────────────────────────────────────────
def feet_centre(im):
    a = np.array(im.getchannel('A')) > ALPHA_T
    ys = np.where(a.any(1))[0]
    b, t = ys.max(), ys.min()
    band = a[max(t, b - max(4, int((b - t) * 0.08))):b + 1]
    xs = np.where(band.any(0))[0]
    return (xs.min() + xs.max()) / 2.0, int(b)


def export_idle(c):
    """Idle frames come from one sheet where the figures were not drawn on a common ground line or
    x position (e.g. one kota-cook frame sits 6 px low and 20 px right). Align every frame's feet
    to the character's anchor; only translation is applied, so nothing is stretched."""
    s = c['states']['idle']
    cid = c['id']
    sheet = Image.open(ROOT + '/' + s['spritesheet']).convert('RGBA')
    n = s['frames']
    cw, ch = s['runtime_cell']
    assert sheet.size == (n * cw, ch), (cid, sheet.size, n, cw, ch)
    raw = [sheet.crop((i * cw, 0, (i + 1) * cw, ch)) for i in range(n)]
    ax0, ay0 = s['runtime_anchor']
    feet = [feet_centre(f) for f in raw]
    tx = float(np.median([f[0] for f in feet]))           # common foot position
    shifts = [(int(round(tx - f[0])), int(ay0 - f[1])) for f in feet]
    mx = max(abs(sh[0]) for sh in shifts)
    my = max(abs(sh[1]) for sh in shifts)
    CW, CH = even(cw + 2 * mx), even(ch + my)
    fr = []
    for f, sh in zip(raw, shifts):
        cell = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
        cell.paste(f, (mx + sh[0], sh[1]), f)   # paste accepts negative offsets (frame moved up)
        fr.append(cell)
    anchor = [int(round(mx + tx)), ay0]
    save_pair(None, [fr], (CW, CH), cid + '/idle')
    motion = [float(np.abs(np.array(fr[i]).astype(int) - np.array(fr[i + 1]).astype(int)).mean()) for i in range(n - 1)]
    return dict(image=cid + '/idle.png', imageHalf=cid + '/idle@half.png', cell=[CW, CH], anchor=anchor,
                frames=n, fps=4, loop='loop', view='front',
                motion=round(max(motion), 2) if motion else 0,
                alignShiftPx=[list(sh) for sh in shifts]), fr


# ── work (busts re-registered onto the idle figure) ─────────────────────────
def grey(im):
    bg = Image.new('RGBA', im.size, (128, 128, 128, 255))
    bg.alpha_composite(im)
    return np.array(bg.convert('L'))


def head_template(idle0):
    a = np.array(idle0.getchannel('A')) > ALPHA_T
    ys = np.where(a.any(1))[0]
    top, h = ys.min(), ys.max() - ys.min()
    hh = int(h * 0.20)
    sub = a[top:top + hh]
    xs = np.where(sub.any(0))[0]
    x0, x1 = xs.min(), xs.max() + 1
    crop = idle0.crop((x0, top, x1, top + hh))
    return grey(crop), (x0, top)


BUST_FADE_PX = 14      # full-resolution rows over which the cut waist edge fades out


def feather_bottom(cell, fade):
    arr = np.array(cell)
    a = arr[:, :, 3]
    ys = np.where((a > ALPHA_T).any(1))[0]
    if not len(ys):
        return cell
    bot = ys.max()
    for k in range(fade):
        y = bot - k
        if y < 0:
            break
        t = 1.0 - k / float(fade)                # k = rows above the cut edge
        keep = 1.0 - t * t * (3 - 2 * t)         # smoothstep: 0 at the cut edge, 1 at `fade` rows above it
        arr[y, :, 3] = (arr[y, :, 3] * keep).astype(np.uint8)
    return Image.fromarray(arr)


def export_work(c, idle_frames, idle_anchor):
    s = c['states']['business_actions']
    cid = c['id']
    sheet = Image.open(ROOT + '/' + s['spritesheet']).convert('RGBA')
    n = s['frames']
    cw, ch = s['runtime_cell']
    assert sheet.size == (n * cw, ch), (cid, sheet.size)
    busts = [sheet.crop((i * cw, 0, (i + 1) * cw, ch)) for i in range(n)]
    tpl, (hx, hy) = head_template(idle_frames[0])
    iax, iay = idle_anchor
    scales = np.arange(0.60, 1.80, 0.02)
    best = []
    for b in busts:
        g = grey(b)
        top = (-1, 1.0, (0, 0))
        for f in scales:
            gs = cv2.resize(g, (max(1, int(round(g.shape[1] * f))), max(1, int(round(g.shape[0] * f)))), interpolation=cv2.INTER_AREA if f < 1 else cv2.INTER_LINEAR)
            if gs.shape[0] < tpl.shape[0] or gs.shape[1] < tpl.shape[1]:
                continue
            r = cv2.matchTemplate(gs, tpl, cv2.TM_CCOEFF_NORMED)
            _, mx, _, loc = cv2.minMaxLoc(r)
            if mx > top[0]:
                top = (mx, f, loc)
        best.append(top)
    # trust only strong matches for the scale; weak ones are leaning or turned heads
    good = [t for t in best if t[0] >= 0.75] or [t for t in best if t[0] >= 0.5]
    f = float(np.median([t[1] for t in good])) if good else None
    if f is None:
        return None, None, dict(scores=[round(t[0], 2) for t in best], status='registration failed')
    # translation per frame at the common scale
    placed = []
    for b, t in zip(busts, best):
        bs = b.resize((int(round(b.width * f)), int(round(b.height * f))), Image.LANCZOS)
        g = grey(bs)
        r = cv2.matchTemplate(g, tpl, cv2.TM_CCOEFF_NORMED)
        _, mx, _, loc = cv2.minMaxLoc(r)
        placed.append([bs, mx, loc])
    med = (int(np.median([p[2][0] for p in placed if p[1] >= 0.45] or [0])), int(np.median([p[2][1] for p in placed if p[1] >= 0.45] or [0])))
    offs = []
    for p in placed:
        loc = p[2] if p[1] >= 0.45 else med
        offs.append((hx - loc[0], hy - loc[1]))
    x_min = min(o[0] for o in offs); y_min = min(o[1] for o in offs)
    x_max = max(o[0] + p[0].width for o, p in zip(offs, placed)); y_max = max(o[1] + p[0].height for o, p in zip(offs, placed))
    CW, CH = even(int(x_max - x_min)), even(int(y_max - y_min))
    frames = []
    for o, p in zip(offs, placed):
        cell = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
        cell.alpha_composite(p[0], (int(o[0] - x_min), int(o[1] - y_min)))
        frames.append(cell)
    # The source busts are cut off with a hard straight edge at the waist. A short alpha ramp over the
    # last rows of each frame removes the visible cut; the masters stay untouched.
    frames = [feather_bottom(f, BUST_FADE_PX) for f in frames]
    anchor = [iax - x_min, iay - y_min]
    lift = float(iay - max(o[1] + p[0].height for o, p in zip(offs, placed)))
    save_pair(None, [frames], (CW, CH), cid + '/work')
    meta = dict(image=cid + '/work.png', imageHalf=cid + '/work@half.png', cell=[CW, CH], anchor=[float(anchor[0]), float(anchor[1])],
                frames=n, fps=2, loop='loop', kind='bust', view='front, waist-up', bottomFadePx=BUST_FADE_PX,
                waistLiftPx=round(lift, 1))
    reg = dict(scores=[round(t[0], 2) for t in best], scale_vs_runtime_sheet=round(f, 3),
               scale_spread=round(float(np.ptp([t[1] for t in good])), 3), frames_used_for_scale=len(good), per_frame_scale=[round(t[1], 2) for t in best],
               placement_scores=[round(p[1], 2) for p in placed])
    return meta, frames, reg


# ── sit (cut from the sitting sheet) ────────────────────────────────────────
SIT_SRC = 'monetise-ikasi-artwork/characters/animations/Create_sitting_sprite_sheet_b67233e1_2K.png'
# (cluster order by (row band, x)); tiles named by x position of the cluster's left edge
SIT_TILES = {
    'emp_shop_assistant': dict(
        frames=[(84, 34), (394, 81), (631, 76), (972, 71), (2431, 70)],
        labels=['stand', 'bend', 'bend', 'seated_stool', 'seated_crate'],
        transition=[0, 1, 2, 3], seated=[3, 4]),
    'emp_kota_cook': dict(
        frames=[(73, 553), (390, 584), (648, 575), (933, 572), (1412, 31), (1765, 89), (2096, 80)],
        labels=['stand', 'bend', 'bend', 'seated_crate', 'stand_stool', 'seated_chair', 'seated_crate_b'],
        transition=[0, 1, 2, 3], seated=[3, 6, 5]),
    'emp_barber': dict(
        frames=[(1425, 551), (1775, 587), (2099, 583), (2434, 585)],
        labels=['stand', 'seated_chair_lean', 'seated_chair', 'seated_chair_comb'],
        transition=[0, 1, 2], seated=[2, 3]),
    'emp_car_wash_attendant': dict(
        frames=[(85, 1005), (424, 1038), (950, 1060)],
        labels=['stand', 'crouch_hose', 'seated_crate'],
        transition=None, seated=[2]),
    'emp_hair_stylist': dict(
        frames=[(1453, 1014), (1765, 1058), (2111, 1063), (2438, 1051)],
        labels=['stand', 'bend', 'seated_chair', 'seated_chair_spray'],
        transition=[0, 1, 2], seated=[2, 3]),
}


def sit_clusters():
    im = Image.open(SIT_SRC).convert('RGBA')
    arr = np.array(im)
    al = arr[..., 3]
    core = ndimage.binary_opening(al > 200, structure=np.ones((5, 5)))
    st = ndimage.binary_dilation(core, iterations=8)
    lab, n = ndimage.label(st)
    objs = ndimage.find_objects(lab)
    cl = []
    for i, o in enumerate(objs):
        if (core[o] & (lab[o] == i + 1)).sum() > 3000:
            cl.append(dict(id=i + 1, x=o[1].start, y=o[0].start, box=o))
    return im, arr, lab, cl


def head_x_and_width(a):
    ys = np.where(a.any(1))[0]
    top = ys.min()
    band = a[top:top + max(6, int((ys.max() - top) * 0.10))]
    xs = np.where(band.any(0))[0]
    return (xs.min() + xs.max()) / 2.0, int(xs.max() - xs.min()) + 1, int(top)


def export_sit():
    im, arr, lab, cl = sit_clusters()
    assert len(cl) == 23, len(cl)
    out = {}
    rep = {}
    for cid, spec in SIT_TILES.items():
        crops = []
        for (x, y) in spec['frames']:
            m = [c for c in cl if abs(c['x'] - x) <= 12 and abs(c['y'] - y) <= 12]
            assert len(m) == 1, (cid, x, y, len(m))
            c = m[0]
            o = c['box']
            sub = arr[o].copy()
            keep = (lab[o] == c['id']) & (sub[..., 3] > 50)
            sub[..., 3] = np.where(keep, sub[..., 3], 0)
            a = sub[..., 3] > ALPHA_T
            ys = np.where(a.any(1))[0]; xs = np.where(a.any(0))[0]
            sub = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            crops.append(Image.fromarray(sub))
        # scale from the standing tile: head top to ground = REF figure height
        stand = crops[0]
        stand_h = stand.height
        rt = REF_RT_HEIGHT / stand_h
        hw = []
        scaled = []
        for cr in crops:
            s = cr.resize((max(1, int(round(cr.width * rt))), max(1, int(round(cr.height * rt)))), Image.LANCZOS)
            scaled.append(s)
            a = np.array(s.getchannel('A')) > ALPHA_T
            hw.append(head_x_and_width(a))
        # anchor: head centre x, ground = bottom of the tile
        ax = max(h[0] for h in hw)
        right = max(s.width - h[0] for s, h in zip(scaled, hw))
        top_ = max(s.height for s in scaled)
        CW, CH = even(int(np.ceil(ax + right)) + 6), even(top_ + 4)
        frames = []
        for s, h in zip(scaled, hw):
            cell = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
            cell.alpha_composite(s, (int(round(ax - h[0])) + 2, CH - s.height - 2))
            frames.append(cell)
        save_pair(None, [frames], (CW, CH), cid + '/sit')
        head_ratio = [round(h[1] / hw[0][1], 2) for h in hw]
        out[cid] = dict(image=cid + '/sit.png', imageHalf=cid + '/sit@half.png', cell=[CW, CH], anchor=[round(ax + 2, 1), CH - 2],
                        frames=len(frames), labels=spec['labels'], transition=spec['transition'], seated=spec['seated'],
                        transitionFps=6, kind='baked-seat',
                        note='each seated frame carries its own stool, crate or chair')
        rep[cid] = dict(standing_height_source_px=stand_h, runtime_factor=round(rt, 4), head_width_vs_standing=head_ratio,
                        cell=[CW, CH])
    return out, rep


# ── static singles ───────────────────────────────────────────────────────────
def export_static(c):
    s = c['states']['static']
    cid = c['id']
    im = Image.open(ROOT + '/' + s['file']).convert('RGBA')
    CW, CH = even(im.width), even(im.height)
    d = c.get('runtime_dir', 'static/')
    save_png(padded(im, CW, CH), OUT + d + cid + '.png')
    save_png(half(padded(im, CW, CH)), OUT + d + cid + '@half.png')
    return dict(image='%s%s.png' % (d, cid), imageHalf='%s%s@half.png' % (d, cid), cell=[CW, CH],
                anchor=s['runtime_anchor'], frames=1, bakedShadow=s['ground_baseline'].startswith('shadow'))


# ── main ─────────────────────────────────────────────────────────────────────
def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    sit, sit_rep = export_sit()
    data = {}
    for c in M['characters']:
        cid = c['id']
        st = c['states']
        entry = dict(name=c['name'], role=c['role'], business=c.get('business'), description=c['description'],
                     identity=c.get('link_confidence'), states={}, missing=[], warnings=[])
        if 'kota' in c:
            entry['kota'] = c['kota']
        rep = {}
        idle_frames = None
        # p9-kota-fj-walk.py cuts its own sheets and must be re-run after this script
        if 'walk' in st and st['walk'].get('pipeline') != 'p9-kota-fj-walk':
            walk, info, rows = export_walk(c)
            entry['states']['walk'] = walk
            if 'group' in c.get('note', '').lower() or cid == 'cus_mother_child':
                entry['group'] = True
            for d, v in walk['dirs'].items():
                if v.get('reliability') in ('mixed', 'unknown'):
                    entry['warnings'].append('walk %s: facing %s (%s)' % (d, v['reliability'], v.get('clip')))
                if v['frames'] <= 4:
                    entry['warnings'].append('walk %s has only %d frames: choppy at 0.9 s cycle' % (d, v['frames']))
            rep['facing'] = info
        if 'idle' in st:
            idle, idle_frames = export_idle(c)
            entry['states']['idle'] = idle
            if idle['motion'] < 0.5:
                entry['warnings'].append('idle frames are visually identical (motion %.2f): effectively static' % idle['motion'])
        if 'business_actions' in st and idle_frames:
            work, _, reg = export_work(c, idle_frames, idle['anchor'])
            rep['work_registration'] = reg
            if work:
                entry['states']['work'] = work
                if reg['scale_spread'] > 0.2:
                    entry['warnings'].append('work: bust scale varies %.2f across frames; check overlay' % reg['scale_spread'])
            else:
                entry['warnings'].append('work: registration failed')
        if cid in sit:
            entry['states']['sit'] = sit[cid]
            rep['sit'] = sit_rep[cid]
        if 'static' in st:
            entry['states']['static'] = export_static(c)
        for need in ('walk', 'idle', 'work', 'sit'):
            if need not in entry['states']:
                entry['missing'].append(need)
        data[cid] = entry
        report['characters'][cid] = rep
    # content hash of every atlas: the manager appends it to image URLs so a browser can never pair a new
    # characters.json with an older cached atlas (the sizes of an atlas can change between exports)
    import hashlib
    h = hashlib.sha1()
    for dp, _, fs in sorted(os.walk(OUT)):
        for f in sorted(fs):
            if f.endswith('.png'):
                h.update(f.encode()); h.update(open(os.path.join(dp, f), 'rb').read())
    out = dict(version=1, build=h.hexdigest()[:10],
               reference=dict(figureHeightPx=REF_RT_HEIGHT,
                              note='Every animated figure is normalised to this height at atlas (runtime) scale; draw scale = wanted height / figureHeightPx.'),
               characters=data)
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(OUT + 'characters.json', 'w'), indent=1)
    os.makedirs(PIPE + 'p3', exist_ok=True)
    json.dump(report, open(PIPE + 'p3/export-report.json', 'w'), indent=1, default=str)
    log_step('p3-export', [dict(file=OUT + 'characters.json', note='%d characters' % len(data))])
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print('exported', len(data), 'characters;', round(size / 1e6, 2), 'MB in', OUT)


if __name__ == '__main__':
    main()

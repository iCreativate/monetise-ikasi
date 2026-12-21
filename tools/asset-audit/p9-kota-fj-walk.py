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
DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE']

# filename suffix -> character id (matched visually, docs/KOTA_CAST.md)
SHEETS = {
    '_7d815d9d': 'emp_kota_fj_cashier_f',
    '_aeccfab4': 'emp_kota_fj_cook_cap',
    '_f833d7b8': 'emp_kota_fj_prep_braids',
    '_d584572a': 'emp_kota_fj_cashier_m',
    '_d3e9b22d': 'emp_kota_fj_prep_gloves',
    '_54865fcd': 'emp_kota_fj_cook_headwrap',
    '_78da25d0': 'emp_kota_fj_kitchen_scarf',
    '_ffd8de39': 'emp_kota_fj_kitchen_beanie',
}

WARNINGS = {
    'emp_kota_fj_cook_cap': 'walk: tongs appear in only some source frames (prop pop-in); regenerate the sheet',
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
    out = []
    for (ry0, ry1) in rows:
        cols = bands(alpha[ry0:ry1, :].any(axis=0), 15)
        assert len(cols) == 6, '%s row y=%d: expected 6 cols, found %d' % (path, ry0, len(cols))
        frames = []
        for (cx0, cx1) in cols:
            sub = alpha[ry0:ry1, cx0:cx1]
            ys = np.where(sub.any(axis=1))[0]
            xs = np.where(sub.any(axis=0))[0]
            fy0, fy1 = ry0 + int(ys.min()), ry0 + int(ys.max()) + 1
            fx0, fx1 = cx0 + int(xs.min()), cx0 + int(xs.max()) + 1
            crop = im.crop((fx0, fy0, fx1, fy1))
            acx, feet_from_top = feet_centre(crop)
            frames.append(dict(box=(fx0, fy0, fx1, fy1), crop=crop,
                               anchor_x=acx, anchor_y=feet_from_top))
        out.append(frames)
    return im, out


def export_character(cid, path):
    _, rows = measure_sheet(path)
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
            fdir = os.path.join(FRAMES_DIR, cid, k['name'])
            os.makedirs(fdir, exist_ok=True)
            f['crop'].save(os.path.join(fdir, '%02d.png' % fi))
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
    return walk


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
        walk = export_character(cid, matches[0])

        entry = data['characters'][cid]
        states = {'walk': walk}
        states.update(entry.get('states', {}))
        entry['states'] = states
        entry['identity'] = 'confirmed-visual'
        entry['missing'] = [m for m in entry.get('missing', []) if m != 'walk']
        if cid in WARNINGS and WARNINGS[cid] not in entry.get('warnings', []):
            entry.setdefault('warnings', []).append(WARNINGS[cid])
        if cid in cast_by_id:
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

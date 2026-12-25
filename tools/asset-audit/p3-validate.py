#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 — pixel-level validation of assets/characters (dev tool, not shipped).
#
# For every atlas frame: not empty, not clipped by its cell edge, feet on the
# ground line (anchor y) for standing and walking frames. Per character:
# figure height (head top to ground) agrees between walk, idle and sit so
# switching state does not make the character grow or shrink. Writes
# art-pipeline/p3/validation.json; exits 1 on any failure.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.chdir(ROOT)
BASE = 'assets/characters/'
D = json.load(open(BASE + 'characters.json'))
A_T = 24
fails, warns, rows = [], [], []


def frames_of(c, key, s):
    im = Image.open(BASE + s['image']).convert('RGBA')
    cw, ch = s['cell']
    out = []
    if key == 'walk':
        for dname, d in s['dirs'].items():
            for i in range(d['frames']):
                out.append(('%s%d' % (dname, i), im.crop((i * cw, d['row'] * ch, (i + 1) * cw, (d['row'] + 1) * ch))))
        # E/W may share a row with S/N never; dedupe by label only
    else:
        for i in range(s['frames']):
            out.append(('f%d' % i, im.crop((i * cw, 0, (i + 1) * cw, ch))))
    return out


for cid, c in D['characters'].items():
    heights = {}
    for key, s in c['states'].items():
        ax, ay = s['anchor']
        if key == 'static':
            frs = [('f0', Image.open(BASE + s['image']).convert('RGBA'))]
        else:
            frs = frames_of(c, key, s)
        # size checks
        full = Image.open(BASE + s['image']); half = Image.open(BASE + s['imageHalf'])
        if half.size != (full.size[0] // 2, full.size[1] // 2):
            fails.append('%s %s half atlas size' % (cid, key))
        bottoms, tops = [], []
        for label, f in frs:
            a = np.array(f.getchannel('A')) > A_T
            if not a.any():
                fails.append('%s %s %s empty frame' % (cid, key, label)); continue
            ys = np.where(a.any(1))[0]; xs = np.where(a.any(0))[0]
            if key != 'static' and (xs.min() == 0 or xs.max() == f.width - 1 or ys.min() == 0 or ys.max() == f.height - 1):
                # busts end at the cell bottom on purpose (cropped at the waist) and sit-frames sit on the bottom row
                if not (key == 'work' and ys.max() == f.height - 1 and xs.min() > 0 and xs.max() < f.width - 1 and ys.min() > 0):
                    if not (key == 'sit' and ys.max() >= f.height - 2 and ys.min() > 0 and xs.min() > 0 and xs.max() < f.width - 1):
                        fails.append('%s %s %s content touches the cell edge (clipped?)' % (cid, key, label))
            bottoms.append(int(ys.max())); tops.append(int(ys.min()))
            if key in ('walk', 'idle', 'static', 'sit'):
                heights.setdefault(key, []).append(ay - ys.min())
        if key in ('walk', 'idle', 'static'):
            shadow = s.get('bakedShadow')
            off = [abs(b - ay) for b in bottoms]
            lim = 14 if shadow else 4   # baked shadow ellipses hang below the baseline (their centre is the baseline)
            if max(off) > lim:
                fails.append('%s %s feet off the ground line by up to %d px (limit %d)' % (cid, key, max(off), lim))
            rows.append((cid, key, len(frs), int(max(off)), int(max(bottoms) - min(bottoms))))
    # figure height consistency across states (standing/walking/idle/sit-stand)
    if 'walk' in heights and ('idle' in heights):
        hw = float(np.median(heights['walk'])); hi = float(np.median(heights['idle']))
        if abs(hw - hi) / hw > 0.06:
            fails.append('%s height walk %.0f vs idle %.0f differ by >6%%' % (cid, hw, hi))
    if 'walk' in heights and 'sit' in heights:
        hw = float(np.median(heights['walk']))
        stand = heights['sit'][0]
        if abs(hw - stand) / hw > 0.06:
            fails.append('%s height walk %.0f vs sit-sheet standing frame %.0f differ by >6%%' % (cid, hw, stand))

json.dump(dict(fails=fails, warnings=warns, frames_checked=sum(r[2] for r in rows)),
          open('art-pipeline/p3/validation.json', 'w'), indent=1)
print('%d states checked, %d failures' % (len(rows), len(fails)))
for f in fails[:60]:
    print('FAIL', f)
sys.exit(1 if fails else 0)

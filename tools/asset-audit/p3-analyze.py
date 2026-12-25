#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 3 step 1 — character animation inspection (dev tool, not shipped).
#
# Reads the Phase 2 frame exports (art-pipeline/frames) and the character
# manifest and measures, per walk clip: frame count, baseline jitter (feet
# bottom per frame vs the cell anchor), horizontal drift of the body centre,
# and loop-seam smoothness (pixel difference between the last and first frame
# compared with the typical adjacent-frame difference). Also writes labelled
# contact sheets for the visual facing check.
#
# Writes art-pipeline/p3/walk-metrics.json and art-pipeline/p3/contact-*.png.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PIPE = os.path.join(ROOT, 'art-pipeline')
OUT = os.path.join(PIPE, 'p3')
os.makedirs(OUT, exist_ok=True)
M = json.load(open(os.path.join(PIPE, 'character-manifest.json')))


def load(path):
    return Image.open(os.path.join(ROOT, path)).convert('RGBA')


def clip_frames(clip):
    d = os.path.join(ROOT, clip['frames_dir'])
    return [Image.open(os.path.join(d, f)).convert('RGBA') for f in sorted(os.listdir(d)) if f.endswith('.png')]


def feet_bottom(im):
    a = np.array(im.getchannel('A')) > 24
    ys = np.where(a.any(1))[0]
    return int(ys.max()) if len(ys) else -1


def body_cx(im):
    a = np.array(im.getchannel('A')) > 24
    # centre of mass of the opaque pixels in the lower 60 % (legs), so arms and props do not drag it
    h = a.shape[0]
    sub = a[int(h * 0.4):]
    xs = np.where(sub.any(0))[0]
    return float(xs.mean()) if len(xs) else -1


def diff(a, b):
    A = np.array(a).astype(np.int32)
    B = np.array(b).astype(np.int32)
    # premultiply by alpha so transparent noise does not count
    wa = A[..., 3:4] / 255.0
    wb = B[..., 3:4] / 255.0
    d = np.abs(A[..., :3] * wa - B[..., :3] * wb).mean()
    d += np.abs(A[..., 3] - B[..., 3]).mean() * 0.5
    return float(d)


metrics = {}
for c in M['characters']:
    w = c['states'].get('walk')
    if not w:
        continue
    anchor = w['runtime_anchor']
    cm = {}
    for clip in w['clips']:
        fr = clip_frames(clip)
        fb = [feet_bottom(f) for f in fr]
        cx = [body_cx(f) for f in fr]
        adj = [diff(fr[i], fr[i + 1]) for i in range(len(fr) - 1)]
        seam = diff(fr[-1], fr[0])
        med = float(np.median(adj)) if adj else 0
        cm[clip['name']] = dict(
            frames=len(fr),
            cell=list(fr[0].size),
            feet_bottom_min=min(fb), feet_bottom_max=max(fb),
            baseline_jitter_px=max(fb) - min(fb),
            baseline_vs_anchor_px=round(float(np.mean(fb)) - anchor[1], 1),
            cx_drift_px=round(max(cx) - min(cx), 1),
            seam_diff=round(seam, 2), adjacent_median=round(med, 2),
            seam_ratio=round(seam / med, 2) if med else None,
        )
    metrics[c['id']] = cm

json.dump(metrics, open(os.path.join(OUT, 'walk-metrics.json'), 'w'), indent=1)

# ── contact sheets: first and middle frame of each clip, one row per character
walkers = [c for c in M['characters'] if 'walk' in c['states']]
CH = 190
LABEL = 16
for part, chunk in enumerate([walkers[:7], walkers[7:]]):
    cols = 8  # 4 clips x 2 frames
    cell_w = 130
    img = Image.new('RGB', (cell_w * cols + 220, (CH + LABEL) * len(chunk) + 20), (236, 232, 222))
    d = ImageDraw.Draw(img)
    for r, c in enumerate(chunk):
        w = c['states']['walk']
        y0 = 20 + r * (CH + LABEL)
        d.text((4, y0 + 60), c['id'], fill=(0, 0, 0))
        d.text((4, y0 + 76), w['source_sheet_id'], fill=(90, 90, 90))
        for k, clip in enumerate(w['clips']):
            fr = clip_frames(clip)
            for j, idx in enumerate([0, len(fr) // 2]):
                f = fr[idx]
                x = 220 + (k * 2 + j) * cell_w
                img.paste(f, (x + (cell_w - f.width) // 2, y0 + CH - f.height), f)
                d.line([(x, y0 + CH - (w['runtime_anchor'][1] - (f.height - 1)) + 0), (x + 4, y0 + CH)], fill=(200, 0, 0))
            d.text((220 + k * 2 * cell_w, y0 - 14), '%s (%d)' % (clip['name'], clip['frames']), fill=(0, 0, 150))
    img.save(os.path.join(OUT, 'contact-%d.png' % (part + 1)))

print('metrics for', len(metrics), 'characters; contact sheets written')
bad = [(k, n, v['seam_ratio'], v['baseline_jitter_px']) for k, cl in metrics.items() for n, v in cl.items()
       if (v['seam_ratio'] or 0) > 1.6 or v['baseline_jitter_px'] > 4]
for b in bad:
    print('flag', b)

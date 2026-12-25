#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 4b — alignment overlays + numeric alignment check (dev tool)
# Draws day (red) and state (cyan) silhouettes on the shared anchor, and
# measures the residual: the offset of each state's silhouette centroid and
# bottom edge relative to the day image once scale and anchor are applied.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

M = json.load(open(PIPE + 'building-manifest.json'))

def place(canvas_size, img, anchor, origin):
    c = Image.new('RGBA', canvas_size, (0, 0, 0, 0))
    c.alpha_composite(img, (origin[0] - anchor[0], origin[1] - anchor[1]))
    return np.array(c.getchannel('A')) > 24

rows = []
for b in M['buildings']:
    day = Image.open(b['day']['file']).convert('RGBA')
    items = [('day', day, b['day']['anchor'], None)]
    for s in b['states']:
        items.append((s['name'], Image.open(s['file']).convert('RGBA'), s['anchor'], s))
    ox = max(a[0] for _, _, a, _ in items) + 10
    oy = max(a[1] for _, _, a, _ in items) + 10
    W = ox + max(i.width - a[0] for _, i, a, _ in items) + 10
    H = oy + max(i.height - a[1] for _, i, a, _ in items) + 10
    base = place((W, H), day, b['day']['anchor'], (ox, oy))
    for name, im, anc, rec in items[1:]:
        st = place((W, H), im, anc, (ox, oy))
        ov = np.zeros((H, W, 3), np.uint8) + 28
        ov[base] = (200, 60, 60)
        ov[st & ~base] = (60, 190, 220)
        ov[st & base] = (225, 225, 225)
        out = Image.fromarray(ov)
        d = ImageDraw.Draw(out)
        d.line([(ox - 12, oy), (ox + 12, oy)], fill=(255, 255, 0), width=2); d.line([(ox, oy - 12), (ox, oy + 12)], fill=(255, 255, 0), width=2)
        d.text((6, 4), '%s %s  s=%.3f IoU=%.3f   red=day only, cyan=state only, white=both' % (b['id'], name, rec['scale_to_base'], rec['silhouette_iou']), fill=(255, 255, 0))
        out.thumbnail((900, 700))
        p = PIPE + 'buildings/%s/_alignment/%s.jpg' % (b['id'], name)
        guard(p); os.makedirs(os.path.dirname(p), exist_ok=True); out.save(p, quality=82)
        # residuals at runtime px
        by, bx = np.where(base); sy, sx = np.where(st)
        rec['alignment'] = dict(anchor_residual_px=[round(float(sx.mean() - bx.mean()), 1), round(float(sy.mean() - by.mean()), 1)],
                                bottom_edge_delta_px=int(sy.max() - by.max()), width_ratio_vs_day=round(float((sx.max() - sx.min()) / (bx.max() - bx.min())), 3),
                                overlay=p)
        rows.append((b['id'], name, rec['silhouette_iou'], rec['alignment']))
json.dump(M, open(PIPE + 'building-manifest.json', 'w'), indent=1)
for r in rows:
    print('%-18s %-13s iou=%.3f centroid-resid=%s bottom-delta=%d width-ratio=%.3f' % (r[0], r[1], r[2], r[3]['anchor_residual_px'], r[3]['bottom_edge_delta_px'], r[3]['width_ratio_vs_day']))
log_step('building-overlays', [dict(op='overlay+residuals', inputs=[PIPE + 'building-manifest.json'], outputs=[PIPE + 'buildings/*/_alignment/'], result='%d overlays' % len(rows))])

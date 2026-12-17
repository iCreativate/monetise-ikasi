#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 2 — transparency review of the 30 masters without real alpha
# (dev tool, not shipped). Decides per file, matting only where a transparent
# cut-out is genuinely needed:
#   - 21 single icons + HUD icon sheet : already matted in phase 1 -> re-verified
#   - achievement badges (opaque JPG on flat dark grey) : matted + sliced here
#   - 4 app icons, style guide, 2 township scenes : background is INTENTIONAL, untouched
# Outputs: art-pipeline/ui/achievements/<name>.png (full res RGBA),
#          assets/ui/achievements/<name>.png (0.4x runtime copy),
#          art-pipeline/transparency-review.json
# ═══════════════════════════════════════════════════════════════════════════
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

MANIFEST = 'assets/asset-manifest.json'
NAMES = ['bronze', 'silver', 'gold', 'platinum', 'growth', 'premium', 'popularity', 'profit']
GLOW = ('platinum', 'profit')          # baked outer glow: only clean on dark/mid backgrounds
RUNTIME_SCALE = 0.4

def matte_flat(rgb, t_bg=14, ramp=(10, 60)):
    # Flat background: colour = median of the border. Background = pixels near it that are
    # connected to the image edge; a soft ramp + colour decontamination keeps clean edges.
    a = rgb.astype(float)
    ring = np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3), a[:, :40].reshape(-1, 3), a[:, -40:].reshape(-1, 3)])
    B = np.median(ring, axis=0)
    d = np.abs(a - B).max(axis=2)
    lab, _ = ndimage.label(d < t_bg)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bg = np.isin(lab, edge)
    soft = np.clip((d - ramp[0]) / (ramp[1] - ramp[0]), 0, 1)
    al = np.ones(d.shape)
    band = ndimage.binary_dilation(bg, iterations=3)
    al[band] = soft[band]
    al[bg] = np.minimum(al[bg], soft[bg])
    aa = np.maximum(al, 1e-3)[..., None]
    F = np.where(al[..., None] < 1, np.clip((a - (1 - aa) * B) / aa, 0, 255), a)
    return np.dstack([F, al * 255]).astype(np.uint8), B

def stats(img):
    a = np.array(img.getchannel('A'))
    h, w = a.shape
    corners = [a[:4, :4], a[:4, -4:], a[-4:, :4], a[-4:, -4:]]
    return dict(size=[img.width, img.height], transparent_pct=round(float((a == 0).mean() * 100), 1),
                semi_pct=round(float(((a > 0) & (a < 255)).mean() * 100), 1),
                corners_clear=all(int(c.max()) <= 8 for c in corners))

def main():
    entries, review = [], []
    # 1. achievements
    src = glob.glob(ART + 'ui/achievements/*.jpg')[0]
    rgb = np.array(Image.open(src).convert('RGB'))
    rgba, B = matte_flat(rgb)
    sheet = Image.fromarray(rgba)
    al = rgba[..., 3] > 24
    lab, n = ndimage.label(ndimage.binary_dilation(al, iterations=12))
    boxes = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if (lab[sl] == i + 1).sum() > 40000:
            boxes.append(sl)
    boxes.sort(key=lambda s: (round((s[0].start + s[0].stop) / 2 / 400), s[1].start))
    assert len(boxes) == 8, 'expected 8 badges, found %d' % len(boxes)
    rt = []
    for name, sl in zip(NAMES, boxes):
        pad = 6
        y0, y1 = max(0, sl[0].start - pad), min(sheet.height, sl[0].stop + pad)
        x0, x1 = max(0, sl[1].start - pad), min(sheet.width, sl[1].stop + pad)
        crop = sheet.crop((x0, y0, x1, y1))
        # drop any bit that belongs to a neighbour inside the crop
        arr = np.array(crop); own = lab[y0:y1, x0:x1] == lab[(sl[0].start + sl[0].stop) // 2, (sl[1].start + sl[1].stop) // 2]
        arr[~ndimage.binary_dilation(own, iterations=pad + 2), 3] = 0
        crop = Image.fromarray(arr)
        p = DIRS['ui'] + 'achievements/%s.png' % name
        save_png(crop, p)
        r = crop.resize((round(crop.width * RUNTIME_SCALE), round(crop.height * RUNTIME_SCALE)), Image.LANCZOS)
        rp = 'assets/ui/achievements/%s.png' % name
        save_png(r, rp)
        st = stats(crop)
        entries.append(dict(op='matte+slice', inputs=[src], outputs=[p, rp], params=dict(bg_rgb=[int(v) for v in B], badge=name), result=st,
                            note='baked glow; use on dark/mid backgrounds' if name in GLOW else ''))
        rt.append(dict(id='ui.achievement.%s' % name, url=rp, w=r.width, h=r.height, source=src, group='phase2-ui',
                       note='matted from opaque JPG' + ('; baked outer glow, dark/mid backgrounds only' if name in GLOW else '')))
        review.append(dict(file=p, **st))
    # 2. verify the phase-1 mattes
    for f in sorted(glob.glob('assets/ui/icons_ext/*.png') + glob.glob('assets/ui/icons/*.png')):
        st = stats(Image.open(f).convert('RGBA'))
        review.append(dict(file=f, **st))
    # 3. decisions for all 30
    inv = {r['path']: r for r in json.load(open(ART + 'asset-inventory.json'))}
    decisions = []
    for p, r in sorted(inv.items()):
        if not p.startswith(ART) or '/_sliced/' in p or r.get('alpha') != 'none':
            continue
        if '/icons/tiles/' in p:
            d, why = 'fixed (phase 1)', 'single icon; matted to transparent, exported to assets/ui/icons_ext/'
        elif p.endswith('Mobile_game_UI_asset_collection_20322ee9.jpg'):
            d, why = 'fixed (phase 1)', 'HUD icon sheet; 15 icons matted (assets/ui/icons, icons_tile)'
        elif '/achievements/' in p:
            d, why = 'fixed (phase 2)', 'badges matted and sliced to art-pipeline/ui/achievements'
        elif '/app-icon/' in p:
            d, why = 'kept opaque', 'launcher icon master; background is part of the icon (see PWA_ICON_REPORT)'
        elif '/style-guide/' in p:
            d, why = 'kept opaque', 'style guide mock-up; reference only'
        else:
            d, why = 'kept opaque', 'township scene (reference artwork); background intentional'
        decisions.append(dict(file=p, decision=d, reason=why))
    bad = [r for r in review if r['transparent_pct'] < 1 or not r['corners_clear']]
    json.dump(dict(decisions=decisions, verification=review, failures=bad), open(PIPE + 'transparency-review.json', 'w'), indent=1)
    entries.append(dict(op='verify', result='%d outputs checked, %d failures' % (len(review), len(bad))))
    log_step('transparency', entries)
    # runtime manifest
    M = json.load(open(MANIFEST))
    M['assets'] = [e for e in M['assets'] if e.get('group') != 'phase2-ui']
    M['assets'] += rt
    json.dump(M, open(MANIFEST, 'w'), indent=2)
    print('decisions', len(decisions), '| verified', len(review), '| failures', len(bad))
    for b in bad[:10]:
        print('  FAIL', b)

if __name__ == '__main__':
    main()

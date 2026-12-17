#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — UI runtime exporter (dev tool, not shipped)
#
# 1. Scales the auto-sliced pieces (ui/_sliced/*) to game size and writes them to
#    assets/ui/{buttons,controls,nav,hud,rewards,progress,popups,panels}/.
# 2. Makes transparent versions of the 21 opaque single-icon JPGs
#    (ui/icons/tiles/) and writes them to assets/ui/icons_ext/.
# Originals and sliced pieces are never modified.
# Appends entries to assets/asset-manifest.json (run AFTER export-runtime.py,
# which rewrites that file; this script replaces its own entries on re-run).
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repo root.
# ═══════════════════════════════════════════════════════════════════════════
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage

ART = 'monetise-ikasi-artwork'
MANIFEST = 'assets/asset-manifest.json'
ICON_MAX = 256        # single icons: longest side after trim
WORK = 1024           # matting resolution for single icons
# sliced folder -> (runtime folder, id prefix, uniform scale). Buttons stay larger
# because a 48 dp touch target is ~130 px tall on a 2.75x Android screen.
GROUPS = {
    'buttons': ('buttons', 'ui.btn', 0.75),
    'controls': ('controls', 'ui.ctl', 0.5),
    'nav': ('nav', 'ui.nav', 0.5),
    'hud_bars': ('hud', 'ui.hud', 0.5),
    'rewards': ('rewards', 'ui.reward', 0.4),
    'progress_bars': ('progress', 'ui.prog', 0.5),
    'popups': ('popups', 'ui.popup', 0.5),
    'panels': ('panels', 'ui.panel', 0.5),
}

def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'PNG', optimize=True)

def bg_model(a, band=30):
    # Background is a flat cream with a gentle vignette: fit a quadratic surface
    # per channel to the outer border band.
    h, w, _ = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    m = np.zeros((h, w), bool); m[:band] = m[-band:] = True; m[:, :band] = m[:, -band:] = True
    X = np.stack([np.ones(h * w), xx.ravel() / w, yy.ravel() / h, (xx.ravel() / w) ** 2,
                  (xx.ravel() * yy.ravel()) / (w * h), (yy.ravel() / h) ** 2], 1)
    Xm = X[m.ravel()]
    out = np.empty_like(a)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(Xm, a[..., c].ravel()[m.ravel()], rcond=None)
        out[..., c] = (X @ coef).reshape(h, w)
    return out

def matte_single(im, t_bg=10, ramp=(7, 40)):
    a = np.array(im.convert('RGB').resize((WORK, WORK), Image.LANCZOS)).astype(float)
    B = bg_model(a)
    d = np.abs(a - B).max(axis=2)
    lab, _ = ndimage.label(d < t_bg)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bgc = np.isin(lab, edge)
    soft = np.clip((d - ramp[0]) / (ramp[1] - ramp[0]), 0, 1)
    al = np.ones(d.shape)
    band = ndimage.binary_dilation(bgc, iterations=4)
    al[band] = soft[band]
    al[bgc] = np.minimum(al[bgc], soft[bgc])
    aa = np.maximum(al, 1e-3)[..., None]
    F = np.where(al[..., None] < 1, np.clip((a - (1 - aa) * B) / aa, 0, 255), a)
    out = Image.fromarray(np.dstack([F, al * 255]).astype(np.uint8))
    bb = out.getchannel('A').point(lambda v: 255 if v > 12 else 0).getbbox()
    return out.crop(bb)

def main():
    M = json.load(open(MANIFEST))
    M['assets'] = [e for e in M['assets'] if e.get('group') != 'ui-export']
    sm = json.load(open(os.path.join(ART, 'ui/_sliced/slice-manifest.json')))
    for key, (folder, prefix, SCALE) in GROUPS.items():
        for it in sm[key]['items']:
            im = Image.open(os.path.join(ART, it['file'])).convert('RGBA')
            res = im.resize((max(1, round(im.width * SCALE)), max(1, round(im.height * SCALE))), Image.LANCZOS)
            path = 'assets/ui/%s/%s.png' % (folder, it['name'])
            save(res, path)
            M['assets'].append(dict(id='%s.%s' % (prefix, it['name']), url=path, w=res.width, h=res.height,
                                    source='monetise-ikasi-artwork/' + it['file'], group='ui-export'))
    b3 = json.load(open(os.path.join(ART, 'asset-manifest-batch3.json')))
    b3 = b3['assets'] if 'assets' in b3 else b3
    for e in b3:
        if '/ui/icons/tiles/' not in e['copy'].replace('\\', '/') and 'ui/icons/tiles' not in e['copy']:
            continue
        src = e['copy'] if os.path.exists(e['copy']) else os.path.join(ART, e['copy'])
        im = matte_single(Image.open(src))
        s = ICON_MAX / max(im.size)
        res = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        name = e['id'].replace('ui.icon.', '')
        path = 'assets/ui/icons_ext/%s.png' % name
        save(res, path)
        M['assets'].append(dict(id=e['id'], url=path, w=res.width, h=res.height, source=e['copy'],
                                group='ui-export', note='opaque JPG matted to transparent; soft shadow kept as partial alpha'))
    json.dump(M, open(MANIFEST, 'w'), indent=2)
    print('ui export entries:', sum(1 for e in M['assets'] if e.get('group') == 'ui-export'))

if __name__ == '__main__':
    main()

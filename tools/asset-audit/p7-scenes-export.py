#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — business scene exporter (dev tool, not shipped)
#
# A scene is one building drawn as a cut-away (roof and front corner walls
# removed) in several states: closed exterior, empty, stocked. All states of
# a scene share one canvas registration in the masters, so they are cropped
# with the same box and scaled by the same factor; they then swap in place.
#
# Originals in monetise-ikasi-artwork/ are only read. Aspect ratio and
# transparency are preserved; nothing is repainted. Only art whose brand
# check is clear is listed here (docs/BUSINESS_ART_AUDIT.md section 3).
#
# Writes assets/world/scenes/<scene>_<state>.png and
# assets/world/scenes/scenes.json: per scene the crop box (source px), the
# export scale and the image size, so src/scene-config.js can keep its
# calibration in source pixels. A scene with fit 'slab' is placed like the
# township buildings (p6-township-export.py): its solid silhouette's ground
# corners (base, left, right, source px) are written as "slab".
#
# Requires: python3, Pillow, numpy.  Run from the repository root:
#   python3 tools/asset-audit/p7-scenes-export.py
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os
import numpy as np
from PIL import Image

OUT_DIR = 'assets/world/scenes/'
TRIM_ALPHA = 16
# Export scale: the small spaza is drawn about 0.13 source px per screen px at
# zoom 1, so 0.6 still covers zoom 2.5 on a 2x display.
SCALE = 0.6
SOLID_ALPHA = 200

SCENES = {
    'spaza_small': {
        'dir': 'monetise-ikasi-artwork/buildings/spaza/level-1/',
        'states': {
            'exterior': 'Spaza Shop 1.png',
            'empty': 'interior empty.png',
            'stocked': 'interior stocked-up.png',
        },
    },
    # Improved spaza (premises level 2), on the level 1 registration. The
    # exterior and stocked masters carry trademarks, so their retouched
    # copies are used (run p10-retouch.py first); the empty one is clean.
    'spaza_improved': {
        'dir': '',
        'states': {
            'exterior': 'art-pipeline/retouched/buildings/spaza/level-2/Spaza Shop 2.png',
            'empty': 'monetise-ikasi-artwork/buildings/spaza/level-2/Spaza_Shop_2.png_25e0ed3a.png',
            'stocked': 'art-pipeline/retouched/buildings/spaza/level-2/Spaza_Shop_2.png_42887c6e.png',
        },
    },
    # Kota stage 1. "2. Kota Shop 2.png" (open front) is excluded: its menu
    # board shows a cola bottle in a third-party trade dress (docs/KOTA_AUDIT.md).
    'kota_1': {
        'dir': 'monetise-ikasi-artwork/buildings/kota-shop/',
        'states': {'building': '1. Kota Shop 1.png'},
        'fit': 'slab',
        'scale': 0.45,
    },
    # Kota stage 2, the food joint: closed (3) and open cut-away (4), on one
    # registration (docs/KOTA_BUSINESS.md).
  'kota_2': {
    'dir': 'monetise-ikasi-artwork/buildings/kota-shop/',
    'states': {'building': '3. Kota Food Joint.png', 'open': '4. Kots Food Joint.png'},
    'fit': 'slab',
    'scale': 0.45,
  },
  'kota_3': {
    'dir': 'monetise-ikasi-artwork/buildings/kota-shop/',
    'states': {'building': '5. Kota Restaurant.png', 'open': '6. Kota Restaurant.png'},
    'fit': 'slab',
    'scale': 0.45,
  },
  'kota_4': {
    'dir': 'monetise-ikasi-artwork/buildings/kota-shop/',
    'states': {'building': '7. Restaurant.png', 'open': '8. Restaurant.png'},
    'fit': 'slab',
    'scale': 0.45,
  },
}


def union_box(images):
    box = None
    for im in images:
        a = np.array(im)[:, :, 3]
        ys, xs = np.where(a > TRIM_ALPHA)
        b = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    return box


def slab(im):
    """Ground corners of the solid silhouette, as in p6-township-export.py."""
    a = np.array(im)[:, :, 3] > SOLID_ALPHA
    ys, xs = np.where(a)
    top, bottom = ys.min(), ys.max()
    bx = float(xs[ys >= bottom - 2].mean())
    low = ys >= top + (bottom - top) * 0.5
    return {'base': [round(bx, 1), int(bottom) + 1], 'left': float(xs[low].min()), 'right': float(xs[low].max()) + 1}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = {}
    digest = hashlib.sha256()
    for sid, sc in SCENES.items():
        imgs = {k: Image.open(sc['dir'] + f).convert('RGBA') for k, f in sc['states'].items()}
        sizes = {im.size for im in imgs.values()}
        assert len(sizes) == 1, f'{sid}: states have different canvas sizes {sizes}'
        box = union_box(imgs.values())
        scale = sc.get('scale', SCALE)
        w = round((box[2] - box[0]) * scale)
        h = round((box[3] - box[1]) * scale)
        out = {'crop': list(box), 'scale': scale, 'size': [w, h], 'images': {}, 'sources': {}}
        if sc.get('fit') == 'slab':
            out['slab'] = slab(next(iter(imgs.values())))
        for state, im in imgs.items():
            path = OUT_DIR + f'{sid}_{state}.png'
            im.crop(box).resize((w, h), Image.LANCZOS).save(path, optimize=True)
            with open(path, 'rb') as fh:
                digest.update(fh.read())
            out['images'][state] = f'{sid}_{state}.png'
            out['sources'][state] = sc['dir'] + sc['states'][state]
            print(f'{path}  {w}x{h}  {os.path.getsize(path) // 1024} KB')
        manifest[sid] = out
    manifest_doc = {
        '_about': 'Generated by tools/asset-audit/p7-scenes-export.py. Calibration lives in src/scene-config.js (source px).',
        'build': digest.hexdigest()[:12],
        'scenes': manifest,
    }
    with open(OUT_DIR + 'scenes.json', 'w') as fh:
        json.dump(manifest_doc, fh, indent=1)
    print('wrote', OUT_DIR + 'scenes.json')


if __name__ == '__main__':
    main()

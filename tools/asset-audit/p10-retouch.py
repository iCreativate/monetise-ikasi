#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — trademark retouch (dev tool, not shipped)
#
# Paints third-party marks out of the owner's art, approved by the owner
# (docs/TRADEMARK_REPLACEMENTS.md). Each mark is a polygon in SOURCE pixels.
# A mark on a flat panel names a `sample` point on that panel: the polygon
# takes the panel's colour and only a thin edge is blended. Otherwise the
# area is filled from its surroundings (OpenCV inpainting). Nothing new is
# drawn. Transparency is kept.
#
# Originals in monetise-ikasi-artwork/ are only read. Cleaned copies go to
# art-pipeline/retouched/<same path> (git-ignored, regenerable); exporters
# such as p7-scenes-export.py read them from there.
#
# Requires: python3, Pillow, numpy, opencv-python.  Run from the repo root:
#   python3 tools/asset-audit/p10-retouch.py [--preview]
# --preview also writes before/after crops of every mark to art-pipeline/retouched/_preview/.
# ═══════════════════════════════════════════════════════════════════════════
import os, sys
import cv2
import numpy as np
from PIL import Image

SRC = 'monetise-ikasi-artwork/'
OUT = 'art-pipeline/retouched/'
RADIUS = 6

# Ice-cream freezer front: white heart logo with "ICE CREAM", and the part
# heart at the right edge. The ice-cream pictures are generic and stay.
FREEZER = {
    'heart_left': {'poly': [[1236, 1104], [1284, 1104], [1284, 1164], [1236, 1164]]},
    'heart_right': {'poly': [[1376, 1125], [1397, 1125], [1397, 1150], [1376, 1150]], 'sample': [1370, 1140]},
}

MARKS = {
    'buildings/spaza/level-2/Spaza Shop 2.png': {
        **FREEZER,
        # Cola-style script under "COLD DRINKS" on the side-wall sign.
        'cold_drinks_script': {'poly': [[1613, 996], [1663, 972], [1663, 994], [1613, 1013]], 'sample': [1660, 990]},
    },
    'buildings/spaza/level-2/Spaza_Shop_2.png_42887c6e.png': {
        **FREEZER,
        # Maize-meal bags on the top shelf: brand lettering, emblem and mark.
        'maize_left_word': {'poly': [[1182, 353], [1216, 345], [1217, 359], [1209, 361], [1200, 362], [1183, 368]],
                            'sample': [1190, 375]},
        'maize_right_word': {'poly': [[1231, 325], [1266, 322], [1267, 366], [1246, 370], [1232, 376]],
                             'sample': [1250, 320]},
    },
    # Only the delivery truck is exported (p11-vehicles-export.py); the
    # other vehicles on the sheet keep their badges and stay out of the build.
    'vehicles/Township_vehicle_sprite.png': {
        'truck_badge': {'poly': [[1359, 901], [1390, 901], [1390, 926], [1359, 926]]},
    },
}


def retouch(rel, marks, preview):
    im = Image.open(SRC + rel).convert('RGBA')
    rgba = np.array(im)
    rgb = np.ascontiguousarray(rgba[:, :, :3][:, :, ::-1])
    mask = np.zeros(rgb.shape[:2], np.uint8)
    for mark in marks.values():
        poly = np.array(mark['poly'], np.int32)
        if 'sample' in mark:
            x, y = mark['sample']
            colour = rgb[y - 2:y + 3, x - 2:x + 3].reshape(-1, 3).mean(axis=0)
            cv2.fillPoly(rgb, [poly], [int(c) for c in colour])
            # Blend only a 2 px edge into the panel.
            ring = np.zeros_like(mask)
            cv2.polylines(ring, [poly], True, 255, 3)
            mask |= ring
        else:
            cv2.fillPoly(mask, [poly], 255)
    out = cv2.inpaint(rgb, mask, RADIUS, cv2.INPAINT_TELEA)
    rgba[:, :, :3] = out[:, :, ::-1]
    dst = OUT + rel
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    Image.fromarray(rgba).save(dst)
    print('wrote', dst, f'({len(marks)} marks)')
    if preview:
        pdir = OUT + '_preview/'
        os.makedirs(pdir, exist_ok=True)
        after = Image.fromarray(rgba)
        for name, mark in marks.items():
            xs = [p[0] for p in mark['poly']]; ys = [p[1] for p in mark['poly']]
            box = (min(xs) - 60, min(ys) - 60, max(xs) + 60, max(ys) + 60)
            a, b = im.crop(box), after.crop(box)
            sheet = Image.new('RGBA', (a.width * 2 + 8, a.height), (255, 255, 255, 255))
            sheet.paste(a, (0, 0)); sheet.paste(b, (a.width + 8, 0))
            sheet = sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST)
            sheet.save(pdir + os.path.basename(rel).replace(' ', '_') + '__' + name + '.png')


def main():
    preview = '--preview' in sys.argv
    for rel, marks in MARKS.items():
        retouch(rel, marks, preview)


if __name__ == '__main__':
    main()

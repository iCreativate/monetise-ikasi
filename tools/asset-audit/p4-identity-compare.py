#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════
# p4-identity-compare.py — side-by-side identity sheets for possible
# duplicate characters (docs/CHARACTER_DECISIONS.md, decision 1).
#
# Read-only: loads the original artwork, never writes to it. Each sheet
# shows the static pose next to the walking character's front, back and
# side frames at equal figure height, plus enlarged heads, so the owner
# can confirm or reject a shared identity.
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repository root:
#   python3 tools/asset-audit/p4-identity-compare.py
# Output (git-ignored): art-pipeline/p4/identity-compare-{A,B}.png
# ═══════════════════════════════════════════════════════════════════════
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

MANIFEST = 'art-pipeline/character-manifest.json'
OUT_DIR = 'art-pipeline/p4'
FIG_H = 480

COMPARISONS = [
    {
        'key': 'A', 'static': 'cus_static_driver_lunch', 'walk': 'cus_khaki_hat_floral', 'side_col': 2,
        'notes': [
            'Same: cream floral short-sleeve shirt over cream tee, olive cargo trousers, sneakers, skin tone, painterly style.',
            'Different: bucket hat is mottled camo-pattern (static) vs plain beige (walk).',
            'Different: waist/belt bag (static) vs brown cross-body satchel (walk).',
            'Different: full beard and moustache (static) vs goatee-style chin beard (walk).',
        ],
    },
    {
        'key': 'B', 'static': 'cus_static_worker_food', 'walk': 'cus_construction_worker', 'side_col': 1,
        'notes': [
            'Same: yellow hard hat, orange hi-vis vest with silver stripes, beige tee, tool belt, beard, skin tone, painterly style.',
            'Different: blue jeans with yellow reflective knee bands (static) vs denim bib overalls (walk).',
            'Different: no gloves (static) vs yellow work gloves and rolled plans (walk).',
            'Props differ by role in scene (food and cash vs plans), which is expected for a different pose.',
        ],
    },
]


def font(size):
    try:
        return ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', size)
    except OSError:
        return ImageFont.load_default()


def main_figure(im):
    # Grid cells can catch feet from the neighbouring row; keep the largest blob only.
    a = np.array(im)[:, :, 3] > 24
    lab, n = ndimage.label(ndimage.binary_dilation(a, iterations=3))
    if n > 1:
        sizes = ndimage.sum(a, lab, range(1, n + 1))
        a = (lab == int(np.argmax(sizes)) + 1) & a
        arr = np.array(im)
        arr[~a] = 0
        im = Image.fromarray(arr)
    ys, xs = np.where(a)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def fit_h(im, h):
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)


def head(im, frac, h=240):
    c = im.crop((0, 0, im.width, int(im.height * frac)))
    ys, xs = np.where(np.array(c)[:, :, 3] > 24)
    return fit_h(c.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)), h)


def walk_frame(entry, row, col):
    w = entry['states']['walk']
    im = Image.open(w['source_file']).convert('RGBA')
    rows, cols = map(int, w['grid'].split('x'))
    cw, ch = im.width // cols, im.height // rows
    return main_figure(im.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch)))


def build(chars, cmp):
    s = main_figure(Image.open(chars[cmp['static']]['states']['static']['source_file']).convert('RGBA'))
    w = chars[cmp['walk']]
    front, back, side = walk_frame(w, 0, 0), walk_frame(w, 1, 0), walk_frame(w, 2, cmp['side_col'])
    figs = [(cmp['static'], 'static pose (2K source)', fit_h(s, FIG_H)),
            (cmp['walk'], 'walk, front', fit_h(front, FIG_H)),
            (cmp['walk'], 'walk, back', fit_h(back, FIG_H)),
            (cmp['walk'], 'walk, side', fit_h(side, FIG_H))]
    heads = [('static', head(s, 0.24)), ('walk front', head(front, 0.22)), ('walk side', head(side, 0.22))]
    big, small = font(22), font(17)
    pad = 34
    width = max(sum(f.width for *_, f in figs) + pad * 5, sum(h.width for _, h in heads) + pad * 4, 1100)
    height = 64 + FIG_H + 60 + 250 + 80 + 30 * len(cmp['notes']) + 30
    sheet = Image.new('RGB', (width, height), (236, 232, 222))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 18), f"{cmp['key']}: is {cmp['static']} the same person as {cmp['walk']}?", fill=(20, 20, 20), font=big)
    x = pad
    for name, label, f in figs:
        sheet.paste(f, (x, 64), f)
        d.text((x, 64 + FIG_H + 8), name, fill=(30, 30, 30), font=small)
        d.text((x, 64 + FIG_H + 28), label, fill=(90, 90, 90), font=small)
        x += f.width + pad
    y, x = 64 + FIG_H + 64, pad
    for label, h in heads:
        d.rectangle((x - 2, y - 2, x + h.width + 2, y + h.height + 2), outline=(170, 160, 140))
        sheet.paste(h, (x, y), h)
        d.text((x, y + h.height + 6), label + ' head', fill=(60, 60, 60), font=small)
        x += h.width + pad
    y = 64 + FIG_H + 64 + 250 + 46
    d.text((pad, y), 'What I see (you decide):', fill=(20, 20, 20), font=big)
    for k, t in enumerate(cmp['notes']):
        d.text((pad, y + 36 + k * 30), '- ' + t, fill=(40, 40, 40), font=small)
    out = os.path.join(OUT_DIR, f"identity-compare-{cmp['key']}.png")
    sheet.save(out)
    print(out, sheet.size)


def main():
    chars = {c['id']: c for c in json.load(open(MANIFEST))['characters']}
    os.makedirs(OUT_DIR, exist_ok=True)
    for cmp in COMPARISONS:
        build(chars, cmp)


if __name__ == '__main__':
    main()

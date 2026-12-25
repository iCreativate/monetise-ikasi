#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 7 — PWA / launcher icons (dev tool, not shipped)
#
# The four supplied app-icon masters all show a red crate and bottles with the
# Coca-Cola script on them, so none can ship as the launcher icon. The icons
# are therefore the temporary branded fallback: the owner-supplied transparent
# logo badge (no third-party marks) on a plain background drawn in code from
# the logo's own palette. Nothing is redrawn or invented:
#   any icons       192 / 512 PNG: logo on background, content radius 0.43
#   maskable layers 432x432 foreground (the logo on transparent) and 432x432 background
#   maskable icon   512 / 192 PNG = background + foreground, all content inside the
#                   maskable safe zone (circle of 80 % diameter) — verified numerically
# Runtime files go to assets/icons/; the editable layers stay in art-pipeline/.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

LOGO_SRC = ART + 'branding/logo/Monetise_iKasi_logo.png'
RUNTIME = 'assets/icons/'
LAYERS = DIRS['processed'] + 'icons/'
CONTENT_RADIUS = 0.33          # maskable: fraction of the icon size; Android visible circle is 0.333, web maskable safe radius 0.40
ANY_RADIUS = 0.43              # any: no mask is promised, so the badge can be larger
PALETTE = dict(top=(58, 116, 82), mid=(36, 78, 62), bottom=(23, 45, 47), glow=(236, 159, 67))   # k-means of the logo: green, deep teal, outline, orange

def sample(im, box):
    a = np.array(im.crop(box)).reshape(-1, 3)
    return tuple(int(v) for v in np.median(a, axis=0))

def gradient_bg(size, top, mid, bottom, glow_rgb):
    y = np.linspace(0, 1, size)[:, None]
    x = np.linspace(-1, 1, size)[None, :]
    t = np.array(top, float); m = np.array(mid, float); b = np.array(bottom, float)
    arr = np.zeros((size, size, 3))
    for i in range(3):
        arr[..., i] = np.where(y < 0.55, t[i] + (m[i] - t[i]) * (y / 0.55), m[i] + (b[i] - m[i]) * ((y - 0.55) / 0.45))
    r = np.sqrt(x ** 2 + (y * 2 - 1) ** 2)
    glow = np.clip(1 - r / 1.1, 0, 1)[..., None] * 0.22      # soft warm centre so the badge sits on a lit field
    arr = arr + (np.array(glow_rgb, float) - arr) * glow
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert('RGBA')

def place_logo(logo, size, radius):
    bb = logo.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    crop = logo.crop(bb)
    a = np.array(crop.getchannel('A')) > 24
    ys, xs = np.where(a)
    cx, cy = (crop.width - 1) / 2.0, (crop.height - 1) / 2.0
    max_r = float(np.sqrt((xs - cx) ** 2 + (ys - cy) ** 2).max())
    s = radius * size / max_r
    lg = crop.resize((round(crop.width * s), round(crop.height * s)), Image.LANCZOS)
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    layer.alpha_composite(lg, ((size - lg.width) // 2, (size - lg.height) // 2))
    return layer, s

def max_radius_fraction(img):
    a = np.array(img.getchannel('A')) > 24
    ys, xs = np.where(a)
    n = img.width
    c = (n - 1) / 2.0
    return float(np.sqrt((xs - c) ** 2 + (ys - c) ** 2).max() / n)

def main():
    logo = Image.open(LOGO_SRC).convert('RGBA')
    out, entries = {}, []
    top, mid, bot = PALETTE['top'], PALETTE['mid'], PALETTE['bottom']
    for n in (192, 512):
        p = RUNTIME + 'icon-%d.png' % n
        fga, _ = place_logo(logo, 512, ANY_RADIUS)
        im = gradient_bg(512, top, mid, bot, PALETTE['glow']); im.alpha_composite(fga)
        im = im.resize((n, n), Image.LANCZOS)
        save_png(im, p); out['any_%d' % n] = p
        entries.append(dict(op='build', inputs=[LOGO_SRC], outputs=[p], params=dict(size=n, purpose='any', content_radius=ANY_RADIUS),
                            result='opaque RGBA PNG: logo badge on code-drawn palette background'))
    fg, s = place_logo(logo, 432, CONTENT_RADIUS)
    bg = gradient_bg(432, top, mid, bot, PALETTE['glow'])
    save_png(fg, LAYERS + 'maskable-foreground-432.png')
    save_png(bg, LAYERS + 'maskable-background-432.png')
    comp = bg.copy(); comp.alpha_composite(fg)
    m512 = comp.resize((512, 512), Image.LANCZOS)
    p = RUNTIME + 'icon-maskable-512.png'
    save_png(m512, p)
    m192 = comp.resize((192, 192), Image.LANCZOS)
    save_png(m192, RUNTIME + 'icon-maskable-192.png')
    entries += [dict(op='build-layers', inputs=[LOGO_SRC], outputs=[LAYERS + 'maskable-foreground-432.png', LAYERS + 'maskable-background-432.png'],
                     params=dict(content_radius=CONTENT_RADIUS, palette=PALETTE), result='foreground = existing logo badge; background drawn in code'),
                dict(op='composite', inputs=[LAYERS], outputs=[p, RUNTIME + 'icon-maskable-192.png'], result='maskable 512 and 192')]
    # verification
    chk = {}
    for name, path in [('icon-192', RUNTIME + 'icon-192.png'), ('icon-512', RUNTIME + 'icon-512.png'), ('icon-maskable-192', RUNTIME + 'icon-maskable-192.png'), ('icon-maskable-512', p)]:
        im = Image.open(path)
        chk[name] = dict(size=list(im.size), mode=im.mode, fully_opaque=bool(np.array(im.getchannel('A')).min() == 255), bytes=os.path.getsize(path))
    chk['maskable_foreground_432'] = dict(size=[432, 432], max_content_radius_fraction=round(max_radius_fraction(fg), 4), safe_limit_web=0.40, safe_limit_android=0.333)
    chk['maskable_512_foreground_radius'] = round(max_radius_fraction(fg.resize((512, 512), Image.LANCZOS)), 4)
    chk['maskable_inside_safe_zone'] = bool(max_radius_fraction(fg) <= 0.40)
    json.dump(dict(source_logo=LOGO_SRC, rejected_icon_masters=sorted(os.listdir(ART + 'branding/app-icon')), files=out | {'maskable_512': p}, checks=chk), open(PIPE + 'pwa-icons.json', 'w'), indent=1)
    log_step('pwa-icons', entries)
    print(json.dumps(chk, indent=1))
    # preview with circle mask
    prev = Image.new('RGBA', (512 * 2 + 30, 512 + 20), (40, 40, 40, 255))
    prev.alpha_composite(Image.open(RUNTIME + 'icon-512.png'), (10, 10))
    cm = Image.new('L', (512, 512), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(cm).ellipse((0, 0, 511, 511), fill=255)
    mm = Image.open(p).copy(); mm.putalpha(cm)
    prev.alpha_composite(mm, (532, 10))
    prev.convert('RGB').save('/tmp/icon-preview2.jpg', quality=88)

if __name__ == '__main__':
    main()

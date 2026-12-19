#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════
#  MONETISE iKASI — Brand artwork export (splash, loading, icons)
# ═══════════════════════════════════════════════════════════════
# Reads the owner's Google Flow artwork in `new assets/` (never modified)
# and writes web-sized runtime copies under assets/. Images are only
# scaled with their aspect ratio kept, or cropped to fill a frame; nothing
# is stretched or repainted. Icon backgrounds that need to be opaque or
# full-bleed are filled with a blurred, enlarged copy of the same icon.
#
#   python3 tools/asset-audit/export-brand.py
#
# Needs Pillow.

import json
import os
import sys
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'new assets')

# Actual filenames as supplied (the "…" is part of the name).
FILES = {
    'splash': 'Township_transforming_into_busin…_db1c957d.jpg',
    'township': 'Illustrated_township_environment…_1add7e3c.jpg',
    'journey': 'Entrepreneur_business_journey_il…_173242ce.jpg',
    'spaza_shop': 'Colourful_township_business_buil…_682c0cf1.jpg',
    'kota_shop': 'Illustrated_township_takeaway_bu…_24fa76ac.jpg',
    'barber_shop': 'Illustrated_township_barber_shop…_0d376752.jpg',
    'car_wash': 'Illustrated_township_car_wash_bu…_7224d9d8.jpg',
    'hair_salon': 'Illustrated_township_hair_salon_…_15d11973.jpg',
    'icon': 'game icon 2.png',
    'icon_tall': 'game icon 1.png',
}

OUT_BRAND = os.path.join(ROOT, 'assets', 'brand')
OUT_BIZ = os.path.join(OUT_BRAND, 'businesses')
OUT_ICONS = os.path.join(ROOT, 'assets', 'icons', 'app')
OUT_ANDROID = os.path.join(ROOT, 'assets', 'icons', 'android')

written = []


def src(key):
    path = os.path.join(SRC, FILES[key])
    if not os.path.exists(path):
        sys.exit(f'missing source: {path}')
    return Image.open(path)


def save(img, path, **kw):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, **kw)
    written.append({'file': os.path.relpath(path, ROOT), 'size': list(img.size), 'bytes': os.path.getsize(path)})


def fit_width(img, w):
    if img.width <= w:
        return img.copy()
    return img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)


def cover(img, w, h):
    """Scale to fill w x h, then centre-crop (no stretching)."""
    s = max(w / img.width, h / img.height)
    r = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x, y = (r.width - w) // 2, (r.height - h) // 2
    return r.crop((x, y, x + w, y + h))


def jpeg(img, path, w, q=82):
    save(fit_width(img.convert('RGB'), w), path, quality=q, optimize=True, progressive=True)


def full_bleed(icon, size, scale):
    """Opaque square: the icon at `scale`, over a blurred copy of its middle."""
    # Inset past the rounded transparent corners so no black bleeds into the blur.
    inset = round(icon.width * 0.1)
    inner = icon.crop((inset, inset, icon.width - inset, icon.height - inset)).convert('RGB')
    bg = cover(inner, size, size)
    bg = bg.resize((size, size), Image.LANCZOS).filter(ImageFilter.GaussianBlur(size * 0.06))
    bg = cover(bg.resize((round(size * 1.25), round(size * 1.25)), Image.LANCZOS), size, size).convert('RGBA')
    if scale <= 0:
        return bg.convert('RGB')
    fg_size = round(size * scale)
    fg = icon.resize((fg_size, fg_size), Image.LANCZOS)
    off = (size - fg_size) // 2
    bg.alpha_composite(fg, (off, off))
    return bg.convert('RGB')


def transparent_fit(icon, size, scale=1.0):
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    fg_size = round(size * scale)
    fg = icon.resize((fg_size, fg_size), Image.LANCZOS)
    off = (size - fg_size) // 2
    canvas.alpha_composite(fg, (off, off))
    return canvas


def main():
    # Splash (16:9) at two widths; phones get the smaller one.
    splash = src('splash')
    jpeg(splash, os.path.join(OUT_BRAND, 'splash-1920.jpg'), 1920)
    jpeg(splash, os.path.join(OUT_BRAND, 'splash-1280.jpg'), 1280)
    # Loading screen background and briefing header.
    jpeg(src('township'), os.path.join(OUT_BRAND, 'township-1280.jpg'), 1280, q=78)
    # Link previews (Open Graph / Twitter): 1200 x 630.
    save(cover(splash.convert('RGB'), 1200, 630), os.path.join(OUT_BRAND, 'og-image-1200x630.jpg'), quality=84, optimize=True, progressive=True)
    jpeg(src('journey'), os.path.join(OUT_BRAND, 'journey-1280.jpg'), 1280, q=80)
    # Business illustrations for cards and the opportunity panel.
    for key in ('spaza_shop', 'kota_shop', 'barber_shop', 'car_wash', 'hair_salon'):
        jpeg(src(key), os.path.join(OUT_BIZ, key + '.jpg'), 960, q=80)

    icon = src('icon').convert('RGBA')
    if icon.width != icon.height:
        sys.exit('game icon 2 is expected to be square')

    # Browser / PWA ("any"): the rounded icon with its transparent corners.
    for s in (16, 32, 48, 96, 144, 192, 256, 512):
        save(transparent_fit(icon, s), os.path.join(OUT_ICONS, f'icon-{s}.png'), optimize=True)
    # PWA maskable: content inside the 80% safe zone, full-bleed background.
    for s in (192, 512):
        save(full_bleed(icon, s, 0.80), os.path.join(OUT_ICONS, f'icon-maskable-{s}.png'), optimize=True)
    # iOS home screen: opaque, iOS rounds the corners itself.
    save(full_bleed(icon, 180, 0.94), os.path.join(OUT_ICONS, 'apple-touch-icon-180.png'), optimize=True)
    # In-game logo (HUD) and loading-screen badge.
    save(transparent_fit(icon, 256), os.path.join(OUT_BRAND, 'game-icon-256.png'), optimize=True)
    tall = src('icon_tall').convert('RGBA')
    tall = tall.resize((round(tall.width * 560 / tall.height), 560), Image.LANCZOS)
    save(tall, os.path.join(OUT_BRAND, 'logo-badge-560.webp'), quality=86, method=6)

    # Android launcher (legacy mipmaps, adaptive layers, Play Store), ready
    # for an Android wrapper; no Android project exists yet.
    densities = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
    for d, s in densities.items():
        save(transparent_fit(icon, s), os.path.join(OUT_ANDROID, f'mipmap-{d}', 'ic_launcher.png'), optimize=True)
        # Adaptive icon layers are 108dp with a 66dp safe zone.
        a = round(s * 108 / 48)
        save(transparent_fit(icon, a, 66 / 108), os.path.join(OUT_ANDROID, f'mipmap-{d}', 'ic_launcher_foreground.png'), optimize=True)
        save(full_bleed(icon, a, 0), os.path.join(OUT_ANDROID, f'mipmap-{d}', 'ic_launcher_background.png'), optimize=True)
    save(full_bleed(icon, 512, 1.0), os.path.join(OUT_ANDROID, 'play-store-icon-512.png'), optimize=True)
    save(cover(splash.convert('RGB'), 1024, 500), os.path.join(OUT_ANDROID, 'play-feature-graphic-1024x500.jpg'), quality=88)
    # Android 12+ splash: the icon on its own, 288dp canvas with a 192dp circle.
    save(transparent_fit(icon, 1152, 0.62), os.path.join(OUT_ANDROID, 'splash-icon-1152.png'), optimize=True)

    with open(os.path.join(ROOT, 'assets', 'brand', 'brand-export.json'), 'w') as f:
        json.dump({'source_folder': 'new assets', 'sources': FILES, 'outputs': written}, f, indent=1, ensure_ascii=False)
    for w in written:
        print(f"{w['file']:62} {w['size'][0]}x{w['size'][1]:<5} {w['bytes'] // 1024} KB")


if __name__ == '__main__':
    main()

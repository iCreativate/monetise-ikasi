#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — runtime asset exporter (dev tool, not shipped)
#
# Makes trimmed, uniformly downscaled, lossless PNG COPIES of approved assets
# from monetise-ikasi-artwork/ into assets/. Originals are never modified.
# Only assets whose manifest status is 'ready' are exported; blocked-ip,
# needs-work, provisional and reference-only assets are skipped.
#
# Writes assets/asset-manifest.json (runtime view: id -> url, size, anchor).
# Nothing in src/ reads it yet.
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repository root after
# tools/asset-audit/build-asset-manifest.py.
# ═══════════════════════════════════════════════════════════════════════════
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage

SRC_MANIFEST = 'monetise-ikasi-artwork/asset-manifest.json'
OUT_MANIFEST = 'assets/asset-manifest.json'
SCALE = 0.5          # uniform; no per-axis scaling, aspect ratio preserved
ALPHA_T = 24

# Approved set (status must also be 'ready'): id -> runtime path
BUILDINGS = {
    'building.spaza.l1': 'assets/world/buildings/spaza_l1.png',
    'building.kota_shop': 'assets/world/buildings/kota_shop.png',
    'building.barber_shop': 'assets/world/buildings/barber_shop.png',
}
SINGLES = {'branding.logo': 'assets/brand/logo.png'}

PAGE = np.array([250, 247, 240.])
GLOW_ICONS = ('ui.icon.gold_bars', 'ui.icon.rank_badge')  # baked glow: only clean on light backgrounds

def matte_tile(t, glow=False, inset=14, t_bg=9, ramp=(5, 34)):
    # The HUD sheet is an opaque JPG: flat cream tile (std ~1) on an off-white page.
    # Background = near-bg pixels connected to the tile border, so cream inside the
    # artwork (paper, bread) is kept. Edge pixels get a soft alpha and colour
    # decontamination. Glow icons use a global soft key instead.
    h, w, _ = t.shape
    ring = np.concatenate([t[30:40, 60:-60].reshape(-1, 3), t[-40:-30, 60:-60].reshape(-1, 3),
                           t[60:-60, 30:40].reshape(-1, 3), t[60:-60, -40:-30].reshape(-1, 3)])
    B = np.median(ring, axis=0)
    dB = np.abs(t - B).max(axis=2); dP = np.abs(t - PAGE).max(axis=2)
    d = np.minimum(dB, dP)
    lab, _ = ndimage.label(d < t_bg)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]])); edge = edge[edge > 0]
    bgc = np.isin(lab, edge)
    lo, hi = ramp
    soft = np.clip((d - lo) / (hi - lo), 0, 1)
    a = np.ones((h, w))
    band = ndimage.binary_dilation(bgc, iterations=3)
    a[band] = soft[band]
    a[bgc] = np.minimum(a[bgc], soft[bgc])
    if glow:
        yy, xx = np.mgrid[0:h, 0:w]; rr = np.hypot(yy - h / 2, xx - w / 2)
        a = np.clip((d - 12) / 48, 0, 1) * np.clip((200 - rr) / 40, 0, 1)
    m = np.zeros((h, w)); m[inset:-inset, inset:-inset] = 1
    a = a * ndimage.gaussian_filter(m, 1.0)
    aa = np.maximum(a, 1e-3)[..., None]
    bgcol = np.where((dB <= dP)[..., None], B, PAGE)
    F = np.where(a[..., None] < 1, np.clip((t - (1 - aa) * bgcol) / aa, 0, 255), t)
    icon = Image.fromarray(np.dstack([F, a * 255]).astype(np.uint8))
    out_lab, _ = ndimage.label(dP < t_bg)
    oe = np.unique(np.concatenate([out_lab[0], out_lab[-1], out_lab[:, 0], out_lab[:, -1]])); oe = oe[oe > 0]
    outside = np.isin(out_lab, oe)
    ta = 1 - ndimage.gaussian_filter(outside.astype(float), 0.8)
    tile = Image.fromarray(np.dstack([t, np.clip(ta, 0, 1) * 255]).astype(np.uint8))
    return icon, tile

def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'PNG', optimize=True)

def scaled(img):
    w = max(1, round(img.width * SCALE)); h = max(1, round(img.height * SCALE))
    return img.resize((w, h), Image.LANCZOS)

def main():
    M = json.load(open(SRC_MANIFEST))
    by = {a['id']: a for a in M['assets']}
    out = dict(manifest_version=1, scale=SCALE, source_manifest=SRC_MANIFEST,
               note='Runtime copies. Anchors are in runtime pixels, bottom of ground footprint.', assets=[])

    for table, anchored in ((BUILDINGS, True), (SINGLES, False)):
        for aid, path in table.items():
            a = by[aid]
            assert a['status'] == 'ready', aid
            im = Image.open(a['source'].replace('\\', '/')).convert('RGBA')
            t = a['alpha']['trimmed_bbox']
            crop = im.crop((t['x'], t['y'], t['x'] + t['w'], t['y'] + t['h']))
            res = scaled(crop)
            save(res, path)
            e = dict(id=aid, url=path, w=res.width, h=res.height, source=a['source'], source_sha256=a['sha256'])
            if anchored:
                lp = a['alpha']['lowest_point']
                e['anchor'] = dict(x=round((lp['x'] - t['x']) * SCALE), y=res.height)
            out['assets'].append(e)

    # product icons: one file each, cropped from non-overlapping regions
    prod = by['items.products']
    assert prod['status'] == 'ready'
    sheet = Image.open(prod['source']).convert('RGBA')
    for r in prod['regions']:
        assert 'overlaps' not in r, r['id']
        name = r['id'].split('.', 1)[1]
        res = scaled(sheet.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h'])))
        path = 'assets/ui/items/%s.png' % name.replace('item.', '')
        save(res, path)
        out['assets'].append(dict(id=r['id'], url=path, w=res.width, h=res.height,
                                  source=prod['source'], region=dict(x=r['x'], y=r['y'], w=r['w'], h=r['h'])))

    # HUD icons: transparent version + original cream-tile version
    ui = by['ui.icons']
    sheet = np.array(Image.open(ui['source']).convert('RGB')).astype(float)
    for r in ui['regions']:
        name = r['id'].replace('ui.icon.', '')
        t = sheet[r['y']:r['y'] + r['h'], r['x']:r['x'] + r['w']]
        icon, tile = matte_tile(t, glow=r['id'] in GLOW_ICONS)
        for sub, img, key in (('icons', icon, ''), ('icons_tile', tile, '_tile')):
            res = scaled(img); path = 'assets/ui/%s/%s.png' % (sub, name); save(res, path)
            e = dict(id=r['id'] + key, url=path, w=res.width, h=res.height, source=ui['source'],
                     region=dict(x=r['x'], y=r['y'], w=r['w'], h=r['h']))
            if sub == 'icons' and r['id'] in GLOW_ICONS:
                e['note'] = 'baked glow; clean on light backgrounds only'
            out['assets'].append(e)

    # Ground tiles: square top-down, exported as-is (no iso re-projection baked in).
    # The engine is expected to draw them with a 2:1 affine transform; see docs.
    ground = by['env.tileset_roads']
    gs = Image.open(ground['source']).convert('RGBA')
    for r in ground['regions']:
        res = scaled(gs.crop((r['x'], r['y'], r['x'] + r['w'], r['y'] + r['h'])))
        path = 'assets/world/ground/%s.png' % r['id'].replace('env.', '').replace('.', '_')
        save(res, path)
        out['assets'].append(dict(id=r['id'], url=path, w=res.width, h=res.height, source=ground['source'],
                                  region=dict(x=r['x'], y=r['y'], w=r['w'], h=r['h']),
                                  projection='top-down-square', note='needs 2:1 affine draw or iso re-render'))

    # Facing/rotation policy for single-view buildings (manifest only, no pixels changed)
    for e in out['assets']:
        if e['id'].startswith('building.'):
            e['facing'] = 'front=SW side=SE'
            e['rotation_policy'] = 'locked'   # mirroring would flip signage text; extra views requested

    json.dump(out, open(OUT_MANIFEST, 'w'), indent=2)
    print('exported', len(out['assets']), 'assets ->', OUT_MANIFEST)

if __name__ == '__main__':
    main()

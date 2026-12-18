#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — township world exporter (dev tool, not shipped)
#
# Makes trimmed, uniformly downscaled, lossless PNG COPIES of the township
# buildings and street props. Originals in monetise-ikasi-artwork/ are only
# read; aspect ratio and transparency are preserved and nothing is repainted.
#
# Street props are cut out of the shared props sheet: each prop is the set of
# opaque connected regions whose centre lies inside its box below, so a
# neighbour reaching into the box is left out.
#
# Buildings already exported by export-runtime.py (spaza, kota, barber) are
# measured in place; the others are exported here. For every building the
# ground slab is measured (left, right and bottom corners of the solid
# silhouette near the ground) so src/world-config.js can fit it to a tile
# footprint. Ground tiles are the existing assets/world/ground/tile_*.png.
#
# Writes assets/world/township/township.json plus images under
# assets/world/township/{buildings,props}/.
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repository root:
#   python3 tools/asset-audit/p6-township-export.py
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ART = 'monetise-ikasi-artwork/'
OUT = 'assets/world/township/'
TRIM_ALPHA = 8
SOLID_ALPHA = 200
BUILDING_FULL_W = 720    # px wide; a 4x4 house is 640 px wide at zoom 2.5
BUILDING_SMALL_W = 300   # enough for every building up to zoom ~1.1
PROP_FULL_SIDE = 240     # longest side; never upscaled
PROP_SMALL_SIDE = 96

# Existing runtime exports (export-runtime.py) are reused, not duplicated.
EXISTING_BUILDINGS = {
    'spaza_l1':   ('assets/world/buildings/spaza_l1.png',   ART + 'buildings/spaza/level-1/Spaza Shop 1.png'),
    'kota_shop':  ('assets/world/buildings/kota_shop.png',  ART + 'buildings/kota-shop/Kota Shop.png'),
    'barber_shop': ('assets/world/buildings/barber_shop.png', ART + 'buildings/barber-shop/Barber Shop.png'),
}

# Trademark status "review" (docs/TRADEMARK_REPLACEMENTS.md): no lettering was
# found on their dishes and tanks; the owner still has to confirm at 100 %.
NEW_BUILDINGS = {
    'house_brick':   ART + 'buildings/houses/Township_house_game_asset_8022e2ca_2K.png',
    'house_walled':  ART + 'buildings/houses/Illustrated_South_African_townsh__e95cc14a_2K.png',
    'house_shack':   ART + 'buildings/houses/Corrugated_iron_house_asset_e0750488_2K.png',
    'repairs_kiosk': ART + 'buildings/repairs-kiosk/Create_a_standalone_township_REPAIRS_749d194a_2K.png',
}

# Hand-measured slab corners (full-size export px) where loose items in front
# of the walls (the shack's oil drum and tyres) would skew the automatic one.
SLAB_OVERRIDES = {
    'house_shack': {'base': [388, 692], 'left': 46, 'right': 672},
}

PROPS_SHEET = ART + 'environment/props/Game_props_for_business_tycoon_4dea4a96.png'
# id -> box (x0, y0, x1, y1) in the 2720x1530 sheet. Only the props the
# township layout uses; the sheet holds more (second streetlight, more benches,
# planters, a mesh gate, signs).
PROP_BOXES = {
    'braai':              (1132, 123, 1362, 364),
    'water_tank':         (1377, 92, 1669, 447),
    'acacia_tree':        (1941, 86, 2346, 452),
    'jacaranda_tree':     (2344, 76, 2660, 457),
    'power_pole':         (37, 113, 301, 542),
    'streetlight':        (737, 81, 939, 543),
    'jacaranda_tree_b':   (2336, 491, 2666, 871),
    'fruit_stall':        (66, 627, 383, 882),
    'sweets_stall':       (416, 550, 701, 887),
    'drink_crates':       (745, 562, 1052, 847),
    'cooler_boxes':       (1083, 595, 1502, 826),
    'wheelie_bins':       (1523, 501, 1838, 763),
    'wheelie_bin':        (1431, 869, 1600, 1080),
    'oil_drums':          (1594, 826, 1771, 1142),
    'fence_corrugated':   (39, 860, 362, 1197),
    'fence_mesh':         (372, 884, 679, 1225),
    'wall_precast':       (683, 840, 1040, 1184),
    'trash_can':          (1778, 939, 1912, 1112),
    'aloe_pots':          (2040, 884, 2228, 1120),
    'bench_slab':         (824, 1086, 1090, 1281),
    'street_sign':        (1149, 1194, 1277, 1472),
    'stop_sign':          (1454, 1194, 1532, 1472),
    'transport_stop_sign': (1564, 1194, 1640, 1472),
    'gas_cylinders':      (1764, 1153, 1922, 1322),
    'tyre_planter_pink':  (1947, 1114, 2108, 1289),
    'tyre_planter_blue':  (2132, 1156, 2292, 1289),
    'bench_backrest':     (412, 1230, 694, 1472),
    'aframe_drinks':      (858, 1290, 999, 1473),
    'aframe_food':        (1003, 1289, 1144, 1473),
    'tyres':              (1648, 1315, 1901, 1485),
    'barrier':            (1923, 1317, 2148, 1480),
    'pallet':             (2398, 1314, 2672, 1478),
}


def trim(im):
    a = np.array(im)[:, :, 3]
    ys, xs = np.where(a > TRIM_ALPHA)
    return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def slab(im):
    """Ground corners of the solid silhouette: bottom point, left and right extremes near the ground."""
    a = np.array(im)[:, :, 3] > SOLID_ALPHA
    ys, xs = np.where(a)
    top, bottom = ys.min(), ys.max()
    by = bottom
    bx = float(xs[ys >= bottom - 2].mean())
    low = ys >= top + (bottom - top) * 0.5
    lx, rx = float(xs[low].min()), float(xs[low].max()) + 1
    return {'base': [round(bx, 1), int(by) + 1], 'left': round(lx, 1), 'right': round(rx, 1)}


def scaled(m, s):
    return {'base': [round(m['base'][0] * s, 1), round(m['base'][1] * s, 1)],
            'left': round(m['left'] * s, 1), 'right': round(m['right'] * s, 1)}


def export_building(bid, src, dest_full):
    out = {'source': src}
    if dest_full is None:
        im = trim(Image.open(src).convert('RGBA'))
        s = min(1.0, BUILDING_FULL_W / im.width)
        full = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        dest_full = OUT + 'buildings/' + bid + '.png'
        full.save(dest_full, optimize=True)
    else:
        full = Image.open(dest_full).convert('RGBA')
    m = SLAB_OVERRIDES.get(bid) or slab(full)
    out.update({'image': os.path.relpath(dest_full, OUT), 'size': [full.width, full.height], **m})
    s = BUILDING_SMALL_W / full.width
    small = full.resize((BUILDING_SMALL_W, round(full.height * s)), Image.LANCZOS)
    dest_small = OUT + 'buildings/' + bid + '@small.png'
    small.save(dest_small, optimize=True)
    out.update({'imageSmall': os.path.relpath(dest_small, OUT), 'sizeSmall': [small.width, small.height],
                **{k + 'Small': v for k, v in scaled(m, s).items()}})
    return out, [dest_full, dest_small]


def export_props():
    sheet = Image.open(PROPS_SHEET).convert('RGBA')
    A = np.array(sheet)
    m = A[:, :, 3] > 40
    lab, _ = ndi.label(ndi.binary_dilation(m, iterations=2))
    objs = ndi.find_objects(lab)
    props, files = {}, []
    for pid, (x0, y0, x1, y1) in PROP_BOXES.items():
        keep = np.zeros(lab.shape, bool)
        for i, sl in enumerate(objs):
            if sl is None:
                continue
            cy = (sl[0].start + sl[0].stop) / 2
            cx = (sl[1].start + sl[1].stop) / 2
            if x0 <= cx < x1 and y0 <= cy < y1:
                keep[sl] |= lab[sl] == i + 1
        crop = A[y0:y1, x0:x1].copy()
        crop[:, :, 3] = np.where(keep[y0:y1, x0:x1], crop[:, :, 3], 0)
        im = trim(Image.fromarray(crop))
        a = np.array(im)[:, :, 3]
        sy, sx = np.where(a > SOLID_ALPHA)
        top, bottom = sy.min(), sy.max() + 1
        anchor_x = (float(sx[sy >= bottom - 6].min()) + float(sx[sy >= bottom - 6].max()) + 1) / 2
        solid_h = bottom - top
        out = {'source': PROPS_SHEET, 'sheetBox': [x0, y0, x1, y1]}
        side = max(im.width, im.height)
        for key, target in (('image', PROP_FULL_SIDE), ('imageSmall', PROP_SMALL_SIDE)):
            s = min(1.0, target / side)
            w, h = max(1, round(im.width * s)), max(1, round(im.height * s))
            path = OUT + 'props/' + pid + ('.png' if key == 'image' else '@small.png')
            im.resize((w, h), Image.LANCZOS).save(path, optimize=True)
            files.append(path)
            suffix = '' if key == 'image' else 'Small'
            out[key] = os.path.relpath(path, OUT)
            out['size' + suffix] = [w, h]
            out['anchor' + suffix] = [round(anchor_x * s, 1), round(bottom * s, 1)]
            out['solidHeight' + suffix] = round(solid_h * s, 1)
        props[pid] = out
    return props, files


def main():
    os.makedirs(OUT + 'buildings', exist_ok=True)
    os.makedirs(OUT + 'props', exist_ok=True)
    buildings, files = {}, []
    for bid, (runtime, src) in EXISTING_BUILDINGS.items():
        buildings[bid], f = export_building(bid, src, runtime)
        buildings[bid]['image'] = '../buildings/' + os.path.basename(runtime)
        files += f
    for bid, src in NEW_BUILDINGS.items():
        buildings[bid], f = export_building(bid, src, None)
        files += f
    props, pf = export_props()
    files += pf
    h = hashlib.sha1()
    for f in sorted(files):
        h.update(open(f, 'rb').read())
    data = {
        '_about': 'Generated by tools/asset-audit/p6-township-export.py. Do not edit by hand. '
                  'Paths are relative to assets/world/township/.',
        'build': h.hexdigest()[:10],
        'buildings': buildings,
        'props': props,
    }
    with open(OUT + 'township.json', 'w') as f:
        json.dump(data, f, indent=1)
    for bid, b in buildings.items():
        bx = b['base'][0]
        print(f"{bid:14s} size={b['size']} left={bx - b['left']:.0f} right={b['right'] - bx:.0f} ratio h:w={(bx - b['left']) / (b['right'] - bx):.2f}")
    print(len(props), 'props, build', data['build'])


if __name__ == '__main__':
    main()

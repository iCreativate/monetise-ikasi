#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — artwork audit + manifest builder (dev tool, not shipped)
#
# Reads the ORIGINAL generated files under monetise-ikasi-artwork/ (read-only)
# and writes monetise-ikasi-artwork/asset-manifest.json. It never modifies,
# re-encodes, crops or copies any artwork.
#
# Requires: python3, Pillow, numpy, scipy   (pip install pillow numpy scipy)
# Run from the repository root:  python3 tools/asset-audit/build-asset-manifest.py
#
# Sprite regions are auto-detected from the alpha channel (or, for the opaque
# UI JPG, from the tile background). Names/labels were assigned by visual
# inspection and live in LABELS below.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join('monetise-ikasi-artwork')
OUT = os.path.join(ROOT, 'asset-manifest.json')
ALPHA_T = 24  # alpha <= this is treated as generation noise, not artwork

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()

def file_info(rel):
    p = os.path.join(ROOT, rel)
    im = Image.open(p)
    info = dict(source='monetise-ikasi-artwork/' + rel, format=im.format.lower(),
                width=im.width, height=im.height, mode=im.mode,
                bytes=os.path.getsize(p), sha256=sha(p))
    if 'A' in im.mode:
        a = np.array(im.getchannel('A'))
        m = a > ALPHA_T
        ys, xs = np.where(m)
        info['alpha'] = dict(
            transparent_pct=round(float((a == 0).mean() * 100), 1),
            semi_pct=round(float(((a > 0) & (a < 255)).mean() * 100), 1),
            opaque_pct=round(float((a == 255).mean() * 100), 1),
            faint_noise_px=int(((a > 0) & (a <= ALPHA_T)).sum()),
            trimmed_bbox=dict(x=int(xs.min()), y=int(ys.min()),
                              w=int(xs.max() + 1 - xs.min()), h=int(ys.max() + 1 - ys.min())))
        # lowest opaque row -> where the ground footprint touches the canvas
        yb = int(ys.max())
        row = np.where(m[yb])[0]
        info['alpha']['lowest_point'] = dict(x=int(row.mean()), y=yb)
    else:
        info['alpha'] = None
    return info

def regions_from_alpha(rel, dil, min_area):
    im = Image.open(os.path.join(ROOT, rel)).convert('RGBA')
    m = np.array(im.getchannel('A')) > ALPHA_T
    st = ndimage.generate_binary_structure(2, 2)
    d = ndimage.binary_dilation(m, structure=st, iterations=dil) if dil else m
    lab, _ = ndimage.label(d)
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        sub = (lab[sl] == i + 1) & m[sl]
        if sub.sum() < min_area:
            continue
        ys, xs = np.where(sub)
        out.append(dict(x=int(sl[1].start + xs.min()), y=int(sl[0].start + ys.min()),
                        w=int(xs.max() + 1 - xs.min()), h=int(ys.max() + 1 - ys.min())))
    return out

def regions_from_tiles(rel, page_rgb=(250, 247, 240), tol=14, min_area=100000):
    # opaque sheet: anything that differs from the page colour is a tile
    im = np.array(Image.open(os.path.join(ROOT, rel)).convert('RGB')).astype(int)
    m = np.abs(im - np.array(page_rgb)).sum(axis=2) > tol
    m = ndimage.binary_fill_holes(ndimage.binary_closing(m, iterations=6))
    lab, _ = ndimage.label(m)
    out = []
    for sl in ndimage.find_objects(lab):
        w = sl[1].stop - sl[1].start; h = sl[0].stop - sl[0].start
        if w * h >= min_area:
            out.append(dict(x=int(sl[1].start), y=int(sl[0].start), w=int(w), h=int(h)))
    return out

def grid_sort(regs, row_h):
    return sorted(regs, key=lambda r: (round((r['y'] + r['h'] / 2) / row_h), r['x']))

def tag_overlaps(regs):
    for i, a in enumerate(regs):
        a['overlaps'] = [regs[j]['id'] for j, b in enumerate(regs) if j != i and
                         a['x'] < b['x'] + b['w'] and b['x'] < a['x'] + a['w'] and
                         a['y'] < b['y'] + b['h'] and b['y'] < a['y'] + a['h']]
        if not a['overlaps']:
            del a['overlaps']
    return regs

def label(regs, prefix, names, extra=None):
    for i, r in enumerate(regs):
        r['id'] = '%s.%s' % (prefix, names[i] if names and i < len(names) else '%02d' % (i + 1))
        r['anchor'] = dict(x=r['x'] + r['w'] // 2, y=r['y'] + r['h'])  # provisional bottom-centre
        if extra: r.update(extra)
    return tag_overlaps(regs)

LABELS = dict(
    products=['jozi_fizz_cola', 'pure_water', 'daily_bread', 'fresh_milk', 'eggs',
              'lekka_chips', 'sweeties', 'mzansi_gold_choc', 'golden_oil', 'amandla_sugar',
              'super_rice', 'spaza_wash_powder', 'softy_toilet_paper', 'chakalaka_baked_beans', 'marie_biscuits'],
    vehicles=['taxi_minibus', 'delivery_truck', 'courier_motorbike', 'hatchback_car'],
    employees=['shop_attendant_woman', 'kota_cook', 'barber', 'car_wash_attendant', 'hair_stylist'],
    customers=['student', 'businesswoman', 'mother_and_child_GROUP', 'man_in_bucket_hat',
               'young_man_cap_tablet', 'construction_worker', 'gogo_elder', 'teen_shopper'],
    ui=['cash_stack', 'gold_bars', 'rank_badge', 'shopfront', 'market_stall',
        'inventory_chest', 'construction_site', 'staff_member', 'upgrade_tools', 'task_clipboard',
        'trophy', 'settings_gears', 'notification_bell', 'happy_customer', 'delivery_truck'],
)

def main():
    if not os.path.isdir(ROOT):
        sys.exit('run from repo root')
    files = []
    for dp, _, fn in os.walk(ROOT):
        for f in fn:
            if f.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
                files.append(os.path.relpath(os.path.join(dp, f), ROOT))
    files.sort()
    inv = {f: file_info(f) for f in files}

    dup = {}
    for f, i in inv.items():
        dup.setdefault(i['sha256'], []).append(f)

    def A(rel, **kw):
        d = inv[rel]
        d.update(kw)
        return d

    M = dict(
        manifest_version=1,
        status='AUDIT_ONLY — not connected to the game; no runtime exports exist yet',
        generated_by='tools/asset-audit/build-asset-manifest.py',
        conventions=dict(
            units='pixels in the ORIGINAL file (2720x1530 canvas for most sheets)',
            region_origin='top-left of the source image',
            anchor='provisional bottom-centre of the trimmed region; includes any baked shadow, to be calibrated',
            alpha_noise_threshold=ALPHA_T,
            domains=dict(world='drawn on the isometric map', ui='DOM/canvas interface',
                         branding='app shell / store listing', reference='concept scenes, not game-ready'),
            status_values=['ready', 'needs-work', 'blocked-ip', 'reference-only', 'provisional'],
        ),
        duplicates=[v for v in dup.values() if len(v) > 1],
        assets=[],
    )
    add = M['assets'].append

    # ── branding ──
    add(A('branding/logo/Monetise_iKasi_logo.png', id='branding.logo', domain='branding', kind='single',
          status='ready', runtime_target=None,
          notes='Wide canvas, logo occupies centre ~47%; trim before use.'))
    add(A('branding/app-icon/Monetise_iKasi_mobile_game_icon.jpg', id='branding.app_icon', domain='branding', kind='single',
          status='needs-work', runtime_target=None,
          notes='Opaque JPG with white margin and baked rounded-square; cannot be used directly as a maskable PWA/Android icon.'))

    # ── buildings ──
    b = [('spaza/level-1/Spaza Shop 1.png', 'building.spaza.l1', 'ready', None),
         ('spaza/level-2/Spaza Shop 2.png', 'building.spaza.l2', 'blocked-ip', 'ice-cream freezer carries a Wall\'s/Heart-style logo'),
         ('spaza/level-3/Spaza Shop 3.png', 'building.spaza.l3', 'blocked-ip', 'Coca-Cola fridge, ice-cream freezer logo'),
         ('spaza/level-4/Spaza Shop 4.png', 'building.spaza.l4', 'blocked-ip', 'two Coca-Cola signs, Coca-Cola fridge, ice-cream freezer logo'),
         ('kota-shop/Kota Shop.png', 'building.kota_shop', 'ready', None),
         ('barber-shop/Barber Shop.png', 'building.barber_shop', 'ready', None),
         ('car-wash/Car Wash.png', 'building.car_wash', 'blocked-ip', 'JoJo-branded water tanks'),
         ('salon/Hair_salon_storefront.png', 'building.salon', 'blocked-ip', 'DStv dish logo')]
    for rel, i, st, note in b:
        add(A('buildings/' + rel, id=i, domain='world', kind='single', status=st,
              ip_note=note, runtime_target=None))

    # ── environment ──
    add(A('environment/pavements/Game_environment_tileset_design.png', id='env.tileset_roads', domain='world',
          kind='sheet', status='needs-work', runtime_target=None,
          notes='28 top-down SQUARE tiles (road/dirt/pavement). Engine is 2:1 isometric — needs affine draw or re-render.',
          regions=label(grid_sort(regions_from_alpha('environment/pavements/Game_environment_tileset_design.png', 6, 50000), 380),
                        'env.tile', None, dict(kind='tile'))))
    add(A('environment/props/Game_props_for_business_tycoon_4dea4a96.png', id='env.props', domain='world',
          kind='sheet', status='provisional', runtime_target=None,
          notes='~58 visually distinct props; 45 auto-detected regions because many touch/overlap. Needs manual slicing.',
          regions=label(grid_sort(regions_from_alpha('environment/props/Game_props_for_business_tycoon_4dea4a96.png', 3, 1500), 140),
                        'env.prop', None, dict(kind='prop', status='provisional'))))
    add(A('environment/township/Mobile_business_tycoon_game_art_023489ad.jpg', id='ref.township_businesses', domain='reference',
          kind='scene', status='reference-only', runtime_target=None,
          notes='Opaque concept scene. Shows businesses (Fresh Cuts container barber, Shisha Nyama, repairs kiosk) that have no sprite yet.'))
    add(A('environment/roads/Township_environment_for_mobile_…_7f1ba31c.jpg', id='ref.township_residential', domain='reference',
          kind='scene', status='reference-only', runtime_target=None,
          notes='Opaque concept scene of a residential block + taxi rank. Filename contains a Unicode ellipsis. Not a road asset.'))

    # ── characters ──
    cust = grid_sort(regions_from_alpha('characters/customers/A_character_sprite_collection.png', 6, 8000), 400)
    add(A('characters/customers/A_character_sprite_collection.png', id='char.customers', domain='world', kind='sheet',
          status='needs-work', runtime_target=None,
          notes='Single static pose each, front 3/4. 9 people, 8 regions (mother+child merged). Rect bounds overlap -> extract by alpha mask.',
          regions=label(cust, 'char.customer', LABELS['customers'], dict(kind='sprite'))))
    emp = grid_sort(regions_from_alpha('characters/employees/Business_employee_character_sprite.png', 6, 8000), 400)
    add(A('characters/employees/Business_employee_character_sprite.png', id='char.employees', domain='world', kind='sheet',
          status='needs-work', runtime_target=None,
          notes='5 employees, static front pose. ~40% taller than customers on their sheet.',
          regions=label(emp, 'char.employee', LABELS['employees'], dict(kind='sprite'))))
    walk = regions_from_alpha('characters/animations/Walking_animation_sprite.png', 8, 8000)
    dirs = ['down', 'up', 'left', 'right']
    frames = []
    for r in walk:
        row = min(3, int((r['y'] + r['h'] / 2) / 382.5)); col = min(3, int((r['x'] + r['w'] / 2) / 680))
        frames.append((row, col, r))
    frames.sort(key=lambda t: (t[0], t[1]))
    wregs = []
    for row, col, r in frames:
        wregs.append(dict(id='char.walk_a.%s_%d' % (dirs[row], col), kind='frame', direction=dirs[row], frame=col,
                          cell=dict(x=int(col * 680), y=int(row * 382.5), w=680, h=383),
                          pivot_in_cell=dict(x=340, y=366), **r))
    add(A('characters/animations/Walking_animation_sprite.png', id='char.walk_a', domain='world', kind='sheet',
          status='needs-work', runtime_target=None,
          notes='ONE character (green/yellow jacket, bucket hat), 4 directions x 4 frames on a 680x383 cell grid. Not the same character as any on the customer/employee sheets and ~2.2x smaller. 4-dir only (engine paths are 8-dir).',
          regions=wregs))

    # ── vehicles ──
    veh = grid_sort(regions_from_alpha('vehicles/Township_vehicle_sprite.png', 12, 5000), 600)
    add(A('vehicles/Township_vehicle_sprite.png', id='vehicles.sheet', domain='world', kind='sheet',
          status='blocked-ip', runtime_target=None,
          ip_note='visible Toyota, Hyundai and Volkswagen badges',
          notes='4 vehicles, one facing (south-east) each; baked purple ground shadows.',
          regions=label(veh, 'vehicle', LABELS['vehicles'], dict(kind='sprite'))))

    # ── products / ui ──
    prod = grid_sort(regions_from_alpha('products/Spaza_shop_product_icon_collection.png', 12, 2000), 480)
    add(A('products/Spaza_shop_product_icon_collection.png', id='items.products', domain='ui', kind='sheet',
          status='ready', runtime_target=None,
          notes='15 item icons, irregular placement; fictional brands (Jozi Fizz, Lekka Chips, ...).',
          regions=label(prod, 'item', LABELS['products'], dict(kind='icon'))))
    ui = grid_sort(regions_from_tiles('ui/icons/Mobile_game_UI_asset_collection_20322ee9.jpg'), 480)
    add(A('ui/icons/Mobile_game_UI_asset_collection_20322ee9.jpg', id='ui.icons', domain='ui', kind='sheet',
          status='needs-work', runtime_target=None,
          notes='OPAQUE JPG: 15 icons on baked cream rounded tiles (250,247,240 page / 242,229,212 tile). Needs matting to transparent PNG.',
          regions=label(ui, 'ui.icon', LABELS['ui'], dict(kind='icon_tile'))))

    json.dump(M, open(OUT, 'w'), indent=2, ensure_ascii=False)
    print('wrote', OUT, 'assets:', len(M['assets']), 'duplicates:', len(M['duplicates']))

if __name__ == '__main__':
    main()

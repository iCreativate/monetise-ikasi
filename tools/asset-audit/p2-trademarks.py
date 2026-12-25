#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 6 — third-party trademark register (dev tool, not shipped)
#
# Builds art-pipeline/trademark-manifest.json and docs/TRADEMARK_REPLACEMENTS.md
# and writes the exclusion flags into the three source asset manifests. No pixel
# is touched: marked art is excluded from the playable build and replaced by
# a *reference* to a generic fictional alternative; the new art has to be supplied
# by the owner. Masters are read-only. Where the owner approved it, the marks
# are painted out of a copy by p10-retouch.py and the copy is used instead;
# the master stays blocked.
#
# Evidence per finding: 'visual' = seen at full resolution in a crop, 'ocr' =
# Apple Vision OCR (art-pipeline/ocr-scan*.jsonl). OCR misses small or tilted
# lettering (it missed DStv on three assets that were then confirmed by eye), so
# 'review' status means "has a dish / tank / vehicle / bottle and no mark was found, but it
# could not be proven clean".
# ═══════════════════════════════════════════════════════════════════════════
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

B = ART + 'buildings/'
H = B + 'houses/'

BRANDS = {
    'coca-cola':  dict(owner='The Coca-Cola Company', replacement='Jozi Fizz', replacement_kind='fictional brand already in the game (item.jozi_fizz_cola)',
                       spec='Use the existing Jozi Fizz label colours and wordmark on fridge, banners and crates. No red-and-white script, no contour-bottle trade dress.'),
    'ice-cream-heart': dict(owner='Unilever (Wall\'s / Heart brand)', replacement='Kasi Cream', replacement_kind='new fictional brand name (text only)',
                       spec='Plain white chest freezer with a generic ice-cream cone pictogram and the words KASI CREAM. No heart logo.'),
    'jojo':       dict(owner='JoJo Tanks (Pty) Ltd', replacement='Unbranded tank (optional text: TANKIE)', replacement_kind='unbranded prop; the tank in the props sheet is already unbranded',
                       spec='Plain green or black water tank with no embossed name; if text is wanted use the fictional TANKIE.'),
    'dstv':       dict(owner='MultiChoice (DStv)', replacement='Blank dish (optional text: KASIVISION)', replacement_kind='unbranded prop / fictional name',
                       spec='White dish with no lettering, or the fictional KASIVISION wordmark in a different colour from DStv\'s blue.'),
    'toyota':     dict(owner='Toyota Motor Corporation', replacement='Kasi Cab (taxi minibus)', replacement_kind='fictional vehicle make, badge-less',
                       spec='Minibus with a generic grille/rear panel and no three-oval emblem; fictional plate. Body shape is generic panel-van; avoid exact Quantum/Hiace trade dress where possible.'),
    'hyundai':    dict(owner='Hyundai Motor Company', replacement='Mzansi Haul (light truck)', replacement_kind='fictional vehicle make, badge-less', spec='Light truck with no H badge.'),
    'volkswagen': dict(owner='Volkswagen AG', replacement='Jozi Hatch (hatchback)', replacement_kind='fictional vehicle make, badge-less', spec='Hatchback with no VW roundel.'),
    'iwisa':      dict(owner='Premier FMCG (IWISA maize meal)', replacement='Plain maize-meal bag', replacement_kind='unbranded prop',
                       spec='Maize-meal bag with a generic maize pictogram and no IWISA wordmark or shield.'),
    'rand-banknote': dict(owner='South African Reserve Bank (note design and portrait of a real person)', replacement='Generic fictional banknotes',
                       spec='Notes with an invented pattern and no real-person portrait or SARB design elements. Lower risk than the brands above; legal review recommended.', severity='low'),
}

assets = []
def add(path, status, marks, kind, fallback, note=''):
    assets.append(dict(source=path, status=status, excluded_from_build=status == 'blocked', marks=marks, kind=kind, interim_fallback=fallback, note=note))

def mk(brand, where, evidence, conf='confirmed'):
    return dict(brand=brand, where=where, evidence=evidence, confidence=conf, replacement=BRANDS[brand]['replacement'])

# ── confirmed ───────────────────────────────────────────────────────────────
RETOUCHED = 'a copy with the marks painted out (p10-retouch.py, approved by the owner) is used for '
add(B + 'spaza/level-2/Spaza Shop 2.png', 'blocked', [mk('ice-cream-heart', 'ice-cream chest freezer, front of shop', 'visual')], 'building',
    RETOUCHED + 'the level 2 closed exterior (scene spaza_improved)')
add(B + 'spaza/level-2/Spaza_Shop_2.png_42887c6e.png', 'blocked',
    [mk('ice-cream-heart', 'ice-cream chest freezer, front of shop', 'visual'), mk('iwisa', 'maize-meal bags, top shelf', 'visual')], 'building',
    RETOUCHED + 'the level 2 stocked cut-away (scene spaza_improved)')
add(B + 'spaza/level-3/Spaza Shop 3.png', 'blocked', [mk('coca-cola', 'glass-door fridge, left front', 'visual'), mk('ice-cream-heart', 'ice-cream chest freezer', 'visual')], 'building', 'use building.spaza.l1 art')
add(B + 'spaza/level-4/Spaza Shop 4.png', 'blocked', [mk('coca-cola', 'two banners either side of the sign (x 821,1418 / y 384-610), glass-door fridge', 'ocr+visual'), mk('ice-cream-heart', 'ice-cream chest freezer', 'visual')], 'building', 'use building.spaza.l1 art')
for sub, f in [('', 'Car Wash.png'), ('night/', 'Create_building_night_state_fb6f6bc1_2K.png'), ('damaged/', 'Create_damaged_building_state_3d7594c8_2K.png'), ('construction/', 'Building_under_construction_1983a96e_2K.png')]:
    add(B + 'car-wash/' + sub + f, 'blocked', [mk('jojo', 'green water tank(s) at the left of the lot', 'ocr+visual')], 'building',
        'none: every car wash image carries the tank; the procedural renderer is the fallback', 'all four car wash images are affected, so the business has no clean art at all')
add(B + 'salon/Hair_salon_storefront.png', 'blocked', [mk('dstv', 'satellite dish on the roof', 'visual')], 'building', 'none for the day state')
add(B + 'spaza/variants/Spaza_shop_game_asset_aba0ccd4_2K.png', 'blocked', [mk('jojo', 'water tank at the right wall (x 1750-1860, y 950-1020)', 'ocr+visual')], 'building',
    'not integrated anyway (alternative design, see BUILDING_VARIANTS.md)')
for stem, marks in [('2D_illustrated_house_building_asset_55e6f567_2K.png', ['jojo']), ('Create_township_rental_property___c6939942_2K.png', ['jojo', 'dstv']),
                    ('House_illustration_design_asset_2d76d391_2K.png', ['jojo']), ('House_building_asset_for_game_39b474c8_2K.png', ['jojo', 'dstv']),
                    ('Illustrated_South_African_townsh__51e1128a_2K.png', ['jojo', 'dstv'])]:
    add(H + stem, 'blocked', [mk(m, 'tank' if m == 'jojo' else 'wall-mounted dish', 'ocr+visual' if m == 'jojo' else 'visual' if stem.startswith('Illustrated') else 'ocr+visual') for m in marks], 'building',
        'use one of the clear houses')
add('monetise-ikasi-artwork/vehicles/Township_vehicle_sprite.png', 'blocked',
    [mk('toyota', 'minibus badge', 'visual'), mk('hyundai', 'truck badge', 'visual'), mk('volkswagen', 'red hatchback badge', 'visual')], 'vehicles',
    RETOUCHED + 'the delivery truck only (p11-vehicles-export.py); the minibus and hatchback stay out of the build')
add(B + 'taxi-rank/Create_modular_taxi_rank_asset_4604aab2_2K.png', 'blocked', [mk('toyota', 'three-oval emblem above the number plate on the rear of the white minibus; Quantum/Hiace body shape', 'visual', 'probable')],
    'building', 'none', 'legibility is low at this scale; treat as marked until the owner has checked at 100 %')
add('monetise-ikasi-artwork/environment/township/Mobile_business_tycoon_game_art_023489ad.jpg', 'blocked', [mk('jojo', 'tank in the reference scene', 'ocr')], 'reference scene',
    'reference-only art, was never going into the build')
add('monetise-ikasi-artwork/branding/app-icon/Design_mobile_game_app_icon_742e2193_2K.jpg', 'blocked',
    [mk('coca-cola', 'red crate script and bottle labels, lower left', 'visual'), mk('rand-banknote', 'rand notes with a portrait, left', 'visual', 'probable')], 'app icon',
    'launcher icons are built from the logo badge instead (docs/PWA_ICON_REPORT.md)')
for stem in ('Create_app_icon_39ece19a_2K.jpg', 'Design_mobile_game_app_icon_990d0dfc_2K.jpg'):
    add('monetise-ikasi-artwork/branding/app-icon/' + stem, 'review', [mk('rand-banknote', 'rand notes with a portrait, left', 'visual', 'probable')], 'app icon',
        'not used', 'crates and bottles carry generic "SPAZA" labels (no Coca-Cola); baked rounded gold frame on dark corners makes it unsuitable as-is')

# ── review: a dish / tank / vehicle is present and no mark was found ───────────
for f in ('night/Create_building_night_state_c629e40b_2K.png', 'damaged/Create_damaged_building_state_4153f6ba_2K.png', 'construction/Building_under_construction_with__f1d418ce_2K.png'):
    add(B + 'salon/' + f, 'review', [], 'building', 'usable only after a manual check of the roof dish', 'roof dish present; day image of the same dish carries DStv')
for p in sorted(glob.glob(B + 'barber-shop/fresh-cuts-container/**/*.png', recursive=True)) + sorted(glob.glob(B + 'shisha-nyama/**/*.png', recursive=True)):
    add(p, 'review', [], 'building', 'usable only after a manual check of the roof dish', 'dish present; no lettering found by OCR (which is unreliable on small dishes)')
for stem in ('Corrugated_iron_house_asset_e0750488_2K.png', 'Illustrated_South_African_townsh__e95cc14a_2K.png', 'Township_house_game_asset_8022e2ca_2K.png'):
    add(H + stem, 'review', [], 'building', 'usable only after a manual check of dish/tank', 'dish and/or water tank present, no lettering found')

# ── clear (full image viewed; OCR finds no brand) ─────────────────────────────
clear = []
for key in ('spaza/level-1', 'spaza/night', 'spaza/damaged', 'spaza/construction', 'barber-shop', 'kota-shop', 'repairs-kiosk'):
    for p in sorted(glob.glob(B + key + '/**/*.png', recursive=True)):
        if 'fresh-cuts' in p:
            continue
        clear.append(p)

out = dict(version=1, evidence_files=[PIPE + 'ocr-scan.jsonl', PIPE + 'ocr-scan-x2.jsonl'],
           statuses=dict(blocked='confirmed or probable third-party mark; excluded from the build; replacement must be supplied',
                         review='element that usually carries a mark is present; none found; owner to check at 100 % before use',
                         clear='viewed at overview size plus OCR twice; nothing found (not a legal clearance)'),
           brands=BRANDS, assets=assets, clear=[dict(source=p, status='clear') for p in clear])
json.dump(out, open(PIPE + 'trademark-manifest.json', 'w'), indent=1)

# ── write flags into the source manifests (json only, no artwork) ──────────────
by = {a['source']: a for a in assets}
touched = 0
for mf in ('asset-manifest.json', 'asset-manifest-batch2.json', 'asset-manifest-batch3.json'):
    path = ART + mf
    m = json.load(open(path))
    for a in m['assets']:
        s = a.get('copy') or a.get('source')
        t = by.get(s)
        if not t:
            continue
        a['trademark'] = dict(status=t['status'], excluded_from_build=t['excluded_from_build'],
                              marks=[dict(brand=x['brand'], confidence=x['confidence'], replacement=x['replacement']) for x in t['marks']],
                              interim_fallback=t['interim_fallback'], register='art-pipeline/trademark-manifest.json')
        if t['excluded_from_build']:
            a['excluded_from_build'] = True
        touched += 1
    json.dump(m, open(path, 'w'), indent=2, ensure_ascii=False)
    print(mf, 'updated')
print('flags written on', touched, 'manifest entries (vehicle/other entries may be keyed differently)')

# the runtime manifest lists what must never be exported
rt = json.load(open('assets/asset-manifest.json'))
rt['build_exclusions'] = dict(register='art-pipeline/trademark-manifest.json',
                              rule='no asset whose source is listed as blocked may be copied into assets/ or referenced from code',
                              blocked_sources=sorted(a['source'] for a in assets if a['excluded_from_build']))
json.dump(rt, open('assets/asset-manifest.json', 'w'), indent=2)
log_step('trademarks', [dict(op='register', inputs=[PIPE + 'ocr-scan.jsonl', PIPE + 'ocr-scan-x2.jsonl'], outputs=[PIPE + 'trademark-manifest.json'],
                             result='%d blocked, %d review, %d clear' % (sum(a['status'] == 'blocked' for a in assets), sum(a['status'] == 'review' for a in assets), len(clear)))])
print(sum(a['status'] == 'blocked' for a in assets), 'blocked;', sum(a['status'] == 'review' for a in assets), 'review;', len(clear), 'clear')

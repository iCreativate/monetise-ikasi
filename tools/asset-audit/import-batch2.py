#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — import "png's/" batch (dev tool, not shipped)
#
# COPIES (APFS clones where possible; never moves or edits) the images in the flat "png's/" folder into the
# matching folders of monetise-ikasi-artwork/, verifies each copy by SHA-256, and
# writes monetise-ikasi-artwork/asset-manifest-batch2.json.
# Classification was done by viewing every image; see LABELS.
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repository root.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os, shutil, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage

SRC = "png's"
ROOT = 'monetise-ikasi-artwork'
OUT = os.path.join(ROOT, 'asset-manifest-batch2.json')

B = 'buildings/'
# key = unique filename fragment (the 8-hex hash in the name); value = (dest dir, id, kind, state, label, note)
LABELS = {
 # ── spaza ──
 'aba0ccd4': (B+'spaza/variants', 'building.spaza.dark_variant', 'building', 'day?', 'Spaza, dark Monetise iKasi-branded shell', 'Unclear which level/state; dark palette. Needs owner decision'),
 '9207fc7c': (B+'shisha-nyama/night', 'building.shisha_nyama.night', 'building', 'night', 'Shisha Nyama, night', ''),
 'f1d418ce': (B+'salon/construction', 'building.salon.construction', 'building', 'construction', 'Salon under construction', 'Sign reads KASI BEAUTY & HAIR SALON'),
 '1983a96e': (B+'car-wash/construction', 'building.car_wash.construction', 'building', 'construction', 'Car wash under construction', 'Sign reads KASI CAR WASH'),
 '8d1e2e97': (B+'barber-shop/construction', 'building.barber_shop.construction', 'building', 'construction', 'Brick barber shop under construction', 'Probable match (corner brick shell, teal paint)'),
 'a6a8bcc0': (B+'repairs-kiosk/construction', 'building.repairs.construction', 'building', 'construction', 'Repairs kiosk under construction', ''),
 'f5ca8ae5': (B+'kota-shop/construction', 'building.kota_shop.construction', 'building', 'construction', "Mama's Kota House under construction", ''),
 '04f4bc19': (B+'shisha-nyama/construction', 'building.shisha_nyama.construction', 'building', 'construction', 'Shisha Nyama under construction', 'Sign reads MONETISE iKasi / SHISA NYAMA'),
 'b223c34c': (B+'spaza/construction', 'building.spaza.construction', 'building', 'construction', 'Spaza under construction', 'Probable match (brick + corrugated shell, no sign)'),
 '9c9b3a5f': (B+'barber-shop/fresh-cuts-container/construction', 'building.fresh_cuts.construction', 'building', 'construction', 'Fresh Cuts container barber under construction', ''),
 # ── buildings, day / night / damaged ──
 '55e6f567': (B+'houses', 'building.house.modern_two_storey', 'building', 'day', 'Two-storey modern house with wall', ''),
 'e0750488': (B+'houses', 'building.house.corrugated', 'building', 'day', 'Corrugated-iron house with tyres', ''),
 '7d34f671': (B+'shisha-nyama', 'building.shisha_nyama.day', 'building', 'day', 'Shisha Nyama', ''),
 '749d194a': (B+'repairs-kiosk', 'building.repairs.day', 'building', 'day', 'Repairs kiosk (phones, electronics)', ''),
 '19f4efa2': (B+'barber-shop/fresh-cuts-container/night', 'building.fresh_cuts.night', 'building', 'night', 'Fresh Cuts container barber, night', ''),
 '79da1c36': (B+'kota-shop/night', 'building.kota_shop.night', 'building', 'night', "Mama's Kota House, night", ''),
 '9c3d514c': (B+'spaza/night', 'building.spaza.night', 'building', 'night', 'Spaza (level 1 shape), night', ''),
 'ae9d8810': (B+'repairs-kiosk/night', 'building.repairs.night', 'building', 'night', 'Repairs kiosk, night', ''),
 'c629e40b': (B+'salon/night', 'building.salon.night', 'building', 'night', 'Kasi Beauty & Hair Salon, night', ''),
 'fb6f6bc1': (B+'car-wash/night', 'building.car_wash.night', 'building', 'night', 'Kasi Car Wash, night', ''),
 'f076beb8': (B+'barber-shop/fresh-cuts-container', 'building.fresh_cuts.day', 'building', 'day', 'Fresh Cuts container barber shop', 'New design; different from the brick Barber Shop'),
 '310dc4e2': (B+'repairs-kiosk/damaged', 'building.repairs.damaged', 'building', 'damaged', 'Repairs kiosk, damaged', ''),
 '3d7594c8': (B+'car-wash/damaged', 'building.car_wash.damaged', 'building', 'damaged', 'Car wash, damaged', ''),
 '4153f6ba': (B+'salon/damaged', 'building.salon.damaged', 'building', 'damaged', 'Salon, damaged (boarded windows)', ''),
 '44b9b630': (B+'shisha-nyama/damaged', 'building.shisha_nyama.damaged', 'building', 'damaged', 'Shisha Nyama, damaged', ''),
 '9fdd3afd': (B+'kota-shop/damaged', 'building.kota_shop.damaged', 'building', 'damaged', "Mama's Kota House, damaged", ''),
 'bcd6f2f2': (B+'barber-shop/damaged', 'building.barber_shop.damaged', 'building', 'damaged', 'Brick barber shop, damaged', ''),
 'f8bba40f': (B+'barber-shop/fresh-cuts-container/damaged', 'building.fresh_cuts.damaged', 'building', 'damaged', 'Fresh Cuts container barber, damaged', ''),
 'd07421f3': (B+'spaza/damaged', 'building.spaza.damaged', 'building', 'damaged', 'Spaza (level 1 shape), damaged', ''),
 '4604aab2': (B+'taxi-rank', 'building.taxi_rank', 'building', 'day', 'Modular taxi rank with two minibuses', 'Minibuses are small; check for badges at full res'),
 '6af00f6a': (B+'barber-shop/night', 'building.barber_shop.night', 'building', 'night', 'Brick barber shop, night', ''),
 'c6939942': (B+'houses', 'building.house.rental_rooms', 'building', 'day', 'Township rental property (row of rooms)', ''),
 '39b474c8': (B+'houses', 'building.house.blue_two_storey', 'building', 'day', 'Blue two-storey house with stairs', ''),
 '2d76d391': (B+'houses', 'building.house.orange_bungalow', 'building', 'day', 'Orange bungalow', ''),
 '51e1128a': (B+'houses', 'building.house.teal_cottage', 'building', 'day', 'Teal cottage', ''),
 'e95cc14a': (B+'houses', 'building.house.brick_modern', 'building', 'day', 'Brick modern house', ''),
 '8022e2ca': (B+'houses', 'building.house.brick_corrugated', 'building', 'day', 'Brick house with corrugated roof', ''),
 # ── characters (static, customers) ──
 '61afcc11': ('characters/customers', 'char.customer.delivery_collector', 'sprite', 'static', 'Man in jacket and bucket hat collecting delivery', ''),
 '8df4c9d5': ('characters/customers', 'char.customer.driver_lunch', 'sprite', 'static', 'Driver buying lunch', ''),
 'a566c0b0': ('characters/customers', 'char.customer.kota_buyer_hat', 'sprite', 'static', 'Man in bucket hat holding kota', ''),
 'ad408b67': ('characters/customers', 'char.customer.parent_food', 'sprite', 'static', 'Woman buying food (bag, cooldrink bottle)', 'Bottle is generic; no logo seen'),
 '171e141c': ('characters/customers', 'char.customer.student_kota', 'sprite', 'static', 'School learner buying kota', ''),
 '7b55f16a': ('characters/customers', 'char.customer.worker_food', 'sprite', 'static', 'Construction worker buying food', ''),
 '9b061907': ('characters/customers', 'char.customer.professional_kota', 'sprite', 'static', 'Young professional collecting kota', ''),
 'da189a7c': ('characters/employees', 'char.employee.kota_cook_2', 'sprite', 'static', 'Kota cook with tongs (KASI KOTAS apron)', ''),
 # ── animation sheets ──
 '84f03e28': ('characters/animations/employees', 'anim.barber_walk', 'anim_sheet', 'walk', 'Barber walking, 4 directions', ''),
 'f8b16ff9': ('characters/animations/employees', 'anim.employee_walk', 'anim_sheet', 'walk', 'Employee (apron) walking', 'Irregular grid / merged frames'),
 'c2e43c17': ('characters/animations/employees', 'anim.stylist_walk', 'anim_sheet', 'walk', 'Stylist walking', 'Irregular grid / merged frames'),
 '682a9853': ('characters/animations/employees', 'anim.employees_idle', 'anim_sheet', 'idle', 'Employees idle (several characters, few frames)', 'Irregular layout'),
 '203756fa': ('characters/animations/employees', 'anim.business_actions', 'anim_sheet', 'work', 'Business animation sprites (working actions)', 'Irregular layout'),
 'b67233e1': ('characters/animations', 'anim.sitting', 'anim_sheet', 'sit', 'Sitting poses, mixed characters', 'Irregular layout'),
 '4586d613': ('characters/animations/customers', 'anim.customer_walk_a', 'anim_sheet', 'walk', 'Customer walking A (blue/grey)', '12x4 grid'),
 '72cd4996': ('characters/animations/customers', 'anim.customer_walk_b', 'anim_sheet', 'walk', 'Customer walking B (brown)', '10x4 grid'),
 '8595d254': ('characters/animations/customers', 'anim.customer_walk_c', 'anim_sheet', 'walk', 'Customer walking C (orange/brown)', 'Irregular, 5 row bands'),
 '08ee53f4': ('characters/animations/customers', 'anim.customer_walk_d', 'anim_sheet', 'walk', 'Customer walking D (dark)', '12x4 grid'),
 '0b602ed8': ('characters/animations/customers', 'anim.customer_walk_e', 'anim_sheet', 'walk', 'Customer walking E (green-grey)', '12x4 grid'),
 '0c077635': ('characters/animations/customers', 'anim.customer_walk_f', 'anim_sheet', 'walk', 'Customer walking F (khaki)', '12x4 grid'),
 '23bfa90c': ('characters/animations/customers', 'anim.customer_walk_g', 'anim_sheet', 'walk', 'Customer walking G (yellow top)', '10x4 grid'),
 '4a7b5fb8': ('characters/animations/customers', 'anim.customer_walk_h', 'anim_sheet', 'walk', 'Customer walking H (dark suit)', 'Irregular / merged'),
 '518710ec': ('characters/animations/customers', 'anim.customer_walk_i', 'anim_sheet', 'walk', 'Customer walking I (blue)', '10x4 grid'),
 '618408d6': ('characters/animations/customers', 'anim.customer_walk_j', 'anim_sheet', 'walk', 'Walking J (hi-vis worker)', '12x4 grid'),
 # ── props ──
 '3a44f75e': ('environment/props/spaza-interior', 'prop.bread_rack', 'prop', 'static', 'Bread display rack', ''),
 '5ffdd88e': ('environment/props/spaza-interior', 'prop.chest_freezer', 'prop', 'static', 'Chest freezer with ice-lolly stickers', ''),
 '268f03c4': ('environment/props/spaza-interior', 'prop.shopping_baskets', 'prop', 'static', 'Stack of shopping baskets', ''),
 '41b2ef9a': ('environment/props/spaza-interior', 'prop.drinks_fridge', 'prop', 'static', 'Upright drinks fridge (COLD DRINKS / SPAZA)', ''),
 'a4d8ec91': ('environment/props/spaza-interior', 'prop.hanging_snack_rack', 'prop', 'static', 'Hanging snack rack', ''),
 '2e1c90ab': ('environment/props/spaza-interior', 'prop.weighing_scale', 'prop', 'static', 'Shop weighing scale', ''),
 '867e70c3': ('environment/props/spaza-interior', 'prop.product_display_rack', 'prop', 'static', 'Spaza product display rack', ''),
 '11154e56': ('environment/props/spaza-interior', 'prop.soda_crates', 'prop', 'static', 'Stacked soda crates', ''),
 '3d71916d': ('environment/props/spaza-interior', 'prop.storage_boxes', 'prop', 'static', 'Storage boxes and crates', ''),
 'b80c238e': ('environment/props/spaza-interior', 'prop.wall_shelves', 'prop', 'static', 'Wall-mounted product shelves', ''),
 'a8714c3a': ('environment/props/spaza-interior', 'prop.water_rack', 'prop', 'static', 'Water bottle storage rack', ''),
 'a48d7076': ('environment/props/load-shedding', 'prop.generator', 'prop', 'static', 'Backup generator', ''),
 'a193d400': ('environment/props/load-shedding', 'prop.candle', 'prop', 'static', 'Lit candle', ''),
 'c38111d1': ('environment/props/load-shedding', 'prop.led_lamp', 'prop', 'static', 'Rechargeable LED lamp', ''),
 'eb038317': ('environment/props/load-shedding', 'prop.streetlight_dimmed', 'prop', 'static', 'Streetlight dimmed during load shedding', ''),
 # ── ui ──
 '8ad2cf84': ('ui/icons', 'ui.icon.build_in_progress', 'icon', 'static', 'Market stall under construction (build icon)', 'Transparent PNG; check cut-out edges'),
 '1fbba055': ('ui/icons', 'ui.icon.loan_application', 'icon', 'static', 'Loan application clipboard and cash', ''),
 '6606bf69': ('ui/icons', 'ui.icon.transport_works', 'icon', 'static', 'Minibus with crane (transport)', 'Minibus front small; check badge at full res'),
 '2e888f97': ('ui/icons', 'ui.icon.power_outage', 'icon', 'static', 'Electricity outage warning', ''),
 'fbd43236': ('ui/icons', 'ui.icon.power_warning', 'icon', 'static', 'Electricity warning', ''),
 '0c569fb3': ('ui/emotes', 'ui.emote.thought_bubble_empty', 'emote', 'static', 'Empty thought bubble', ''),
 'dc736a72': ('ui/emotes', 'ui.emote.shocked', 'emote', 'static', 'Shocked customer', ''),
 'e9e4f17a': ('ui/emotes', 'ui.emote.happy', 'emote', 'static', 'Happy customer', ''),
 'c2df0ddb': ('ui/emotes', 'ui.emote.frustrated', 'emote', 'static', 'Frustrated customer', ''),
 '55f873f2': ('ui/overlays', 'ui.overlay.twilight_vignette', 'overlay', 'static', 'Darkened twilight overlay (vignette)', 'Full-frame overlay, almost no transparent pixels'),
}

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()

def sheet_frames(path):
    a = np.array(Image.open(path).getchannel('A')) > 24
    d = ndimage.binary_dilation(a, structure=np.ones((3, 3)), iterations=6)
    lab, _ = ndimage.label(d)
    hs = []
    for k, sl in enumerate(ndimage.find_objects(lab)):
        sub = (lab[sl] == k + 1) & a[sl]
        if sub.sum() >= 2500:
            rows = np.where(sub.any(axis=1))[0]; hs.append(int(rows.max() - rows.min() + 1))
    return len(hs), (min(hs), max(hs)) if hs else None

def main():
    files = sorted(f for f in os.listdir(SRC) if f.lower().endswith('.png'))
    unmatched = []
    entries = []
    for f in files:
        key = next((k for k in LABELS if k in f), None)
        if not key:
            unmatched.append(f); continue
        dest_dir, aid, kind, state, label, note = LABELS[key]
        dst_dir = os.path.join(ROOT, dest_dir)
        os.makedirs(dst_dir, exist_ok=True)
        src = os.path.join(SRC, f); dst = os.path.join(dst_dir, f)
        if not os.path.exists(dst):
            # APFS clone (copy-on-write): no extra disk space; falls back to a normal copy elsewhere
            if subprocess.run(['cp', '-c', src, dst], capture_output=True).returncode != 0:
                shutil.copy2(src, dst)
        s1, s2 = sha(src), sha(dst)
        assert s1 == s2, f
        im = Image.open(dst)
        a = np.array(im.getchannel('A')) if 'A' in im.mode else None
        e = dict(id=aid, kind=kind, state=state, label=label, note=note,
                 source=SRC + '/' + f, copy=dst.replace('\\', '/'), width=im.width, height=im.height,
                 mode=im.mode, bytes=os.path.getsize(dst), sha256=s2,
                 transparent_pct=round(float((a == 0).mean() * 100), 1) if a is not None else None)
        if kind == 'anim_sheet':
            e['detected_frames'], e['frame_height_range'] = sheet_frames(dst)
        entries.append(e)
    dup = {}
    for e in entries:
        dup.setdefault(e['sha256'], []).append(e['id'])
    json.dump(dict(manifest_version=1, status='AUDIT_ONLY — copies of png\'s/, not exported to assets/, not connected to the game',
                   generated_by='tools/asset-audit/import-batch2.py', unmatched=unmatched,
                   duplicates=[v for v in dup.values() if len(v) > 1], assets=entries),
              open(OUT, 'w'), indent=2, ensure_ascii=False)
    print('copied', len(entries), 'unmatched', unmatched)

if __name__ == '__main__':
    main()

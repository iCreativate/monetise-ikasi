#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — auto-slice UI sheets (dev tool, not shipped)
#
# Cuts the multi-item UI sheets under monetise-ikasi-artwork/ui/ into one PNG
# per item (full resolution, transparent, trimmed with PAD px of margin) and
# writes them to monetise-ikasi-artwork/ui/_sliced/<sheet>/. The ORIGINAL
# sheets are never modified. Items are found from the alpha channel
# (connected components after a per-sheet dilation that merges fragments such
# as a button and its floating glow). Names are assigned in reading order
# (rows top→bottom, left→right) from NAMES below; ids that need a human check
# are listed in the manifest "review" field.
#
# Requires: python3, Pillow, numpy, scipy.  Run from the repo root:
#   python3 tools/asset-audit/slice-ui-sheets.py
# ═══════════════════════════════════════════════════════════════════════════
import glob, json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = 'monetise-ikasi-artwork/ui'
OUT = os.path.join(ROOT, '_sliced')
ALPHA_T = 24
PAD = 8

def one(pattern):
    return glob.glob(os.path.join(ROOT, pattern))[0]

BT = ['orange', 'green', 'blue', 'gold', 'red', 'cream', 'teal_square', 'purple_round', 'cyan_wide', 'orange_small']
# sheet key -> (file, dilation, min_area, row_tolerance_px, names or None)
SHEETS = {
    'buttons': (one('buttons/Create_a_complete_illustrated_2D_10664441.png'), 10, 5000, 120, None),
    'controls': (one('buttons/Create_mobile_game_interface_icons_13b0da4c.png'), 10, 5000, 150,
                 ['close', 'back', 'forward', 'plus', 'minus', 'tick', 'lock', 'unlock',
                  'expand', 'collapse', 'info', 'alert', 'help', 'bell']),
    'nav': (one('icons/Create_game_navigation_icons_col*_5ea2b124.png'), 20, 5000, 200,
            ['business', 'tools', 'build', 'tasks', 'staff', 'property', 'shop', 'settings']),
    'rewards': (one('icons/rewards/*465f46f2.png'), 20, 5000, 200,
                ['springbok_coin', 'coin_stack', 'cash', 'xp_star', 'trophy', 'medal', 'chest', 'gift']),
    'hud_bars': (one('hud/Create_2D_UI_game_assets_76071c0e.png'), 20, 5000, 120,
                 ['coins', 'gems', 'level', 'xp', 'date', 'time', 'sales', 'growth',
                  'customers', 'notification', 'reputation', 'gift']),
    'progress_bars': (one('hud/Create_UI_progress_bar_assets_bc11274a.png'), 8, 5000, 100,
                      ['frame_xp_star', 'fill_orange', 'frame_shop_upgrade', 'fill_yellow_sparkle',
                       'frame_stock', 'fill_blue', 'frame_happiness', 'fill_green',
                       'frame_medal', 'fill_yellow', 'frame_target', 'fill_green_check',
                       'frame_build', 'fill_cyan', 'frame_timer', 'fill_orange_deep']),
    'popups': (one('panels/Create_2D_game_popup_frames_56bc97c8.png'), 2, 4000, 150, None),
    'panels': (one('panels/Create_mobile_game_UI_assets_26f103e4.png'), 2, 800, 60, None),
}

# Irregular layouts are named by the top-left corner of each item on the sheet
# (nearest match), because reading order is ambiguous there.
POSNAMES = {
    'popups': {(92, 74): 'popup_info_large', (824, 112): 'popup_small', (1402, 85): 'popup_warning',
               (2043, 80): 'popup_success', (815, 524): 'popup_shop', (1445, 496): 'popup_reward',
               (94, 991): 'toast_success', (735, 1001): 'toast_warning', (1377, 1001): 'toast_danger',
               (2018, 1001): 'toast_info', (245, 1241): 'tooltip_plain', (841, 1232): 'tooltip_speech',
               (1451, 1232): 'tooltip_arrow_down', (2076, 1199): 'tooltip_arrow_up'},
    'panels': {(143, 80): 'panel_large_tab', (896, 92): 'panel_medium_tab', (1538, 92): 'panel_small_tab',
               (2077, 80): 'frame_awning_tabs', (143, 687): 'panel_large_ribbon',
               (883, 515): 'frame_shop_awning', (1491, 494): 'frame_house', (2081, 604): 'panel_profile',
               (143, 1289): 'bar_flag',
               (896, 1024): 'header_orange_tab', (896, 1138): 'header_ribbon_scroll',
               (896, 1256): 'header_orange_dip', (896, 1356): 'header_cream_notch',
               (1497, 1035): 'header_gold_1', (1497, 1143): 'header_gold_2',
               (1497, 1246): 'header_gold_3', (1497, 1351): 'header_gold_4',
               (2249, 1220): 'star_a', (2381, 1224): 'star_b'},
}

# Where two items touch in the source art, a cut (y, x0, x1, thickness) separates them
# for labelling only; the pixels under the cut stay in the nearest item.
CUTS = {'popups': [(504, 1410, 1982, 3)]}

# Only these sheets carry index numerals (others hold sparkles that must be kept).
STRIP_NUMERALS = ('hud_bars', 'panels')

def strip_index_numbers(im):
    # The generated sheets carry small index numerals ("1", "12") beside items.
    # They are not artwork: remove small isolated components (digit-sized, <2500 px).
    arr = np.array(im)
    m = arr[..., 3] > ALPHA_T
    lab, n = ndimage.label(m, structure=np.ones((3, 3)))
    removed = 0
    for i, sl in enumerate(ndimage.find_objects(lab)):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if h > 60 or w > 60:
            continue
        mk = lab[sl] == i + 1
        if mk.sum() < 2500:
            arr[sl][mk] = 0
            removed += 1
    return Image.fromarray(arr), removed

def find(path, dil, min_area, cuts=(), strip=False):
    im = Image.open(path).convert('RGBA')
    if strip:
        im, removed = strip_index_numbers(im)
        print('  removed %d small index components' % removed)
    a = np.array(im.getchannel('A'))
    m = a > ALPHA_T
    st = ndimage.generate_binary_structure(2, 2)
    d = ndimage.binary_dilation(m, st, iterations=dil)
    for (cy, cx0, cx1, th) in cuts:
        d[cy - th:cy + th, cx0:cx1] = False
    lab, n = ndimage.label(d)
    if cuts:
        idx = ndimage.distance_transform_edt(lab == 0, return_distances=False, return_indices=True)
        lab = lab[idx[0], idx[1]]
    items = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        sub = (lab[sl] == i + 1) & m[sl]
        if sub.sum() < min_area:
            continue
        ys, xs = np.where(sub)
        items.append(dict(x0=int(sl[1].start + xs.min()), y0=int(sl[0].start + ys.min()),
                          x1=int(sl[1].start + xs.max() + 1), y1=int(sl[0].start + ys.max() + 1),
                          lab=i + 1))
    return im, lab, items

def reading_order(items, tol):
    # group into rows by vertical centre, then sort each row left→right
    items = sorted(items, key=lambda r: (r['y0'] + r['y1']) / 2)
    rows, cur = [], []
    for r in items:
        c = (r['y0'] + r['y1']) / 2
        if cur and c - np.mean([(q['y0'] + q['y1']) / 2 for q in cur]) > tol:
            rows.append(cur); cur = []
        cur.append(r)
    if cur:
        rows.append(cur)
    out = []
    for ri, row in enumerate(rows):
        for ci, r in enumerate(sorted(row, key=lambda q: q['x0'])):
            r['row'], r['col'] = ri, ci
            out.append(r)
    return out

def main():
    os.makedirs(OUT, exist_ok=True)
    manifest = {}
    for key, (path, dil, min_area, tol, names) in SHEETS.items():
        im, lab, items = find(path, dil, min_area, CUTS.get(key, ()), key in STRIP_NUMERALS)
        items = reading_order(items, tol)
        d = os.path.join(OUT, key)
        os.makedirs(d, exist_ok=True)
        for f in glob.glob(os.path.join(d, '*.png')):
            os.remove(f)
        rec = []
        orn = 0
        for i, r in enumerate(items):
            pn = POSNAMES.get(key)
            if pn is not None:
                kx, ky = min(pn, key=lambda q: abs(q[0] - r['x0']) + abs(q[1] - r['y0']))
                d_ = abs(kx - r['x0']) + abs(ky - r['y0'])
                if d_ < 60:
                    name = pn[(kx, ky)]
                else:
                    orn += 1
                    name = 'ornament_%02d' % orn
            elif names and i < len(names):
                name = names[i]
            elif key == 'buttons':
                name = '%s_%s' % (BT[r['row']] if r['row'] < len(BT) else 'row%d' % r['row'],
                                  ['normal', 'pressed', 'disabled'][r['col']] if r['col'] < 3 else 'col%d' % r['col'])
            else:
                name = 'r%dc%d' % (r['row'] + 1, r['col'] + 1)
            x0 = max(0, r['x0'] - PAD); y0 = max(0, r['y0'] - PAD)
            x1 = min(im.width, r['x1'] + PAD); y1 = min(im.height, r['y1'] + PAD)
            crop = im.crop((x0, y0, x1, y1))
            # blank anything that belongs to a neighbouring item inside the crop
            arr = np.array(crop)
            own = lab[y0:y1, x0:x1] == r['lab']
            near = ndimage.binary_dilation(own, iterations=PAD + dil)
            other = (lab[y0:y1, x0:x1] != 0) & ~near
            arr[other, 3] = 0
            Image.fromarray(arr).save(os.path.join(d, name + '.png'), optimize=False)
            rec.append(dict(name=name, file='ui/_sliced/%s/%s.png' % (key, name), row=r['row'] + 1, col=r['col'] + 1,
                            sheet_box=dict(x=x0, y=y0, w=x1 - x0, h=y1 - y0)))
        manifest[key] = dict(sheet=os.path.relpath(path, 'monetise-ikasi-artwork'), size=[im.width, im.height],
                             count=len(rec), items=rec)
        # review overlay: numbered boxes on a mid-grey page
        prev = Image.new('RGBA', im.size, (90, 90, 100, 255)); prev.alpha_composite(im)
        dr = ImageDraw.Draw(prev)
        for r, e in zip(items, rec):
            dr.rectangle([r['x0'], r['y0'], r['x1'], r['y1']], outline=(255, 0, 255, 255), width=4)
            dr.text((r['x0'] + 6, r['y0'] + 4), e['name'], fill=(255, 255, 0, 255))
        prev.convert('RGB').resize((im.width // 2, im.height // 2)).save('/tmp/slice_%s.jpg' % key, quality=82)
        print('%-14s %2d items' % (key, len(rec)))
    json.dump(manifest, open(os.path.join(OUT, 'slice-manifest.json'), 'w'), indent=2)

if __name__ == '__main__':
    main()

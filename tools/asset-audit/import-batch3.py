#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — import "more images/" batch (dev tool, not shipped)
#
# Clones/copies (never moves or edits) the files of "more images/" into the
# matching folders of monetise-ikasi-artwork/, verifies SHA-256, and writes
# monetise-ikasi-artwork/asset-manifest-batch3.json. Classification was done by
# viewing every image; see LABELS.
#
# Requires: python3, Pillow, numpy. Run from the repository root.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os, shutil, subprocess
import numpy as np
from PIL import Image

SRC = 'more images'
ROOT = 'monetise-ikasi-artwork'
OUT = os.path.join(ROOT, 'asset-manifest-batch3.json')

# token (hash in file name) -> (dest dir, id, kind, label, expected regions, note)
LABELS = {
 '76071c0e': ('ui/hud', 'ui.hud.currency_bars', 'sheet', 'HUD currency/stat bars: coins, gems, level, XP, date, time, sales, growth, customers, notification, reputation, gift', 12, 'Black value wells are baked in; text is not rendered by art'),
 'bc11274a': ('ui/hud', 'ui.hud.progress_bars', 'sheet', 'Progress bars: 8 with icons (star, shop upgrade, stock, happiness, medal, target, build, timer) and 8 plain fills (orange, gold, blue, green, yellow, tick-green, cyan, orange)', 16, 'Fill and frame are separate pieces'),
 '56bc97c8': ('ui/panels', 'ui.panels.popups_toasts', 'sheet', 'Popup frames (info, small, warning, success, shop, reward), 4 toast bars (success, warning, error, info), 4 tooltips/speech', 13, 'Text wells are baked and empty'),
 '26f103e4': ('ui/panels', 'ui.panels.frames', 'sheet', 'Panel frames: plain, header tab, awning shop frames, house frame, card, header ribbons, corner ornaments, stars', 28, 'Parts for 9-slice/composition; many pieces'),
 '10664441': ('ui/buttons', 'ui.buttons.states', 'sheet', 'Buttons in 3 states (normal, pressed, disabled): orange, green, blue, gold, red, cream, small square, round, cyan wide, small orange', 30, '10 types x 3 states'),
 '13b0da4c': ('ui/buttons', 'ui.buttons.controls', 'sheet', 'Square control buttons: close, back, forward, plus, minus, tick, lock, unlock, expand, collapse, info, alert, help, bell', 14, 'Transparent'),
 '5ea2b124': ('ui/icons', 'ui.icons.navigation', 'sheet', 'Navigation icons on rounded square buttons: business, tools/inventory, build, tasks/achievements, staff, property, shop, settings', 8, 'Transparent; coloured frames baked in'),
 '465f46f2': ('ui/icons/rewards', 'ui.icons.rewards', 'sheet', 'Reward items: springbok coin, coin stack, cash, XP star, trophy, medal, treasure chest, gift', 8, 'Springbok coin resembles a real SA coin/Krugerrand; low risk, check if concerned'),
 '7e0b733a': ('ui/achievements', 'ui.achievements.badges', 'sheet', 'Achievement shield badges: bronze, silver, gold, platinum, growth, premium, popularity, profit', 8, 'OPAQUE JPG on dark grey; needs matting'),
 '865c970c': ('branding/style-guide', 'ref.ui_style_guide', 'reference', 'UI design system and style guide: logo, colour palette, HUD, dialogs, buttons, progress, toasts', 0, 'Opaque mock-up JPG. Palette: #FDF8F0 cream, #2A2724 charcoal, #FF6B00 orange, #10B981 green, #0EA5E9 blue, #F59E0B yellow. Reference only'),
 '39ece19a': ('branding/app-icon', 'branding.app_icon.b', 'app_icon', 'App icon: spaza owner with cash stream, gold rim', 1, 'Full-bleed square JPG; bottom title near edge'),
 '742e2193': ('branding/app-icon', 'branding.app_icon.c', 'app_icon', 'App icon: township spaza, no rim (plain full-bleed)', 1, 'Best candidate for adaptive/maskable; title near bottom edge'),
 '990d0dfc': ('branding/app-icon', 'branding.app_icon.d', 'app_icon', 'App icon: spaza owner, gold rim', 1, 'Full-bleed square JPG'),
 '3da377df': ('ui/icons/tiles', 'ui.icon.room', 'icon_jpg', 'Room (bedroom hexagon)', 1, ''),
 'f4b7273a': ('ui/icons/tiles', 'ui.icon.bank', 'icon_jpg', 'Bank', 1, ''),
 '858d896e': ('ui/icons/tiles', 'ui.icon.community_event', 'icon_jpg', 'Community event', 1, ''),
 '5b06040b': ('ui/icons/tiles', 'ui.icon.construction', 'icon_jpg', 'Construction (brick wall, scaffold)', 1, ''),
 '5a9695eb': ('ui/icons/tiles', 'ui.icon.daily_challenge', 'icon_jpg', 'Daily challenge (calendar star)', 1, ''),
 '0b669f4d': ('ui/icons/tiles', 'ui.icon.festival', 'icon_jpg', 'Festival (tent)', 1, ''),
 'fcc3ac4f': ('ui/icons/tiles', 'ui.icon.furniture', 'icon_jpg', 'Furniture (armchair)', 1, ''),
 '8ec84236': ('ui/icons/tiles', 'ui.icon.decoration', 'icon_jpg', 'Decoration (plant, bunting)', 1, ''),
 '685d771d': ('ui/icons/tiles', 'ui.icon.repairs', 'icon_jpg', 'Repairs (hammer, spanner, house)', 1, ''),
 'e5f46271': ('ui/icons/tiles', 'ui.icon.living_room', 'icon_jpg', 'Living room (sofa, lamp)', 1, ''),
 '3bfc2cb6': ('ui/icons/tiles', 'ui.icon.build_house', 'icon_jpg', 'Build (brick house under construction)', 1, ''),
 '11d29ed9': ('ui/icons/tiles', 'ui.icon.repayment', 'icon_jpg', 'Loan repayment', 1, ''),
 '3ec8ca53': ('ui/icons/tiles', 'ui.icon.loan_approved', 'icon_jpg', 'Loan approved', 1, ''),
 '46a1b6d4': ('ui/icons/tiles', 'ui.icon.loan_overdue', 'icon_jpg', 'Loan overdue', 1, ''),
 '41f01dd3': ('ui/icons/tiles', 'ui.icon.decoration_b', 'icon_jpg', 'Decoration (flower pot, bunting) variant', 1, ''),
 '8bab4ed5': ('ui/icons/tiles', 'ui.icon.entertainment_venue', 'icon_jpg', 'Entertainment venue (music shack)', 1, ''),
 '215ef1a8': ('ui/icons/tiles', 'ui.icon.interest', 'icon_jpg', 'Interest (percent, coins, arrow)', 1, ''),
 'a72fcbff': ('ui/icons/tiles', 'ui.icon.promotion', 'icon_jpg', 'Promotion (megaphone, star)', 1, ''),
 '0f8524ee': ('ui/icons/tiles', 'ui.icon.retail_build', 'icon_jpg', 'Retail build (shop under construction)', 1, ''),
 '96e9d4e4': ('ui/icons/tiles', 'ui.icon.upgrade_build', 'icon_jpg', 'Upgrade build (shed, growth arrow)', 1, ''),
 '7ade1e9b': ('ui/icons/tiles', 'ui.icon.utilities', 'icon_jpg', 'Utilities (power pole, water tank)', 1, ''),
}

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()

def main():
    files = sorted(f for f in os.listdir(SRC) if f.lower().endswith(('.png', '.jpg', '.jpeg')))
    unmatched, entries = [], []
    for f in files:
        key = next((k for k in LABELS if k in f), None)
        if not key:
            unmatched.append(f); continue
        d, aid, kind, label, regions, note = LABELS[key]
        os.makedirs(os.path.join(ROOT, d), exist_ok=True)
        src = os.path.join(SRC, f); dst = os.path.join(ROOT, d, f)
        if not os.path.exists(dst):
            if subprocess.run(['cp', '-c', src, dst], capture_output=True).returncode != 0:
                shutil.copy2(src, dst)   # APFS clone saves disk; plain copy elsewhere
        s = sha(src); assert s == sha(dst), f
        im = Image.open(dst)
        e = dict(id=aid, kind=kind, label=label, expected_items=regions, note=note, source=SRC + '/' + f,
                 copy=dst, width=im.width, height=im.height, mode=im.mode, bytes=os.path.getsize(dst), sha256=s,
                 opaque=('A' not in im.mode))
        if 'A' in im.mode:
            a = np.array(im.getchannel('A')); e['transparent_pct'] = round(float((a == 0).mean() * 100), 1)
        entries.append(e)
    json.dump(dict(manifest_version=1, status="AUDIT_ONLY — copies of 'more images/', not exported to assets/, not connected to the game",
                   generated_by='tools/asset-audit/import-batch3.py', unmatched=unmatched, assets=entries),
              open(OUT, 'w'), indent=2, ensure_ascii=False)
    print('imported', len(entries), 'unmatched', unmatched)

if __name__ == '__main__':
    main()

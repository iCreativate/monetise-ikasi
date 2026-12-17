#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — audit document writer (dev tool, not shipped)
#
# Reads monetise-ikasi-artwork/asset-inventory.json (from scan-library.py) and
# the three artwork manifests, classifies every image, and writes:
#   docs/COMPLETE_ASSET_INVENTORY.md   (new, fully generated)
#   docs/ASSET_CATEGORIES.md           (new, fully generated)
# plus summary data to /tmp/audit-summary.json for the issues/mapping docs.
# Nothing in the repository other than those docs is touched.
#
# Run from the repo root:  python3 tools/asset-audit/write-audit-docs.py
# ═══════════════════════════════════════════════════════════════════════════
import collections, json, os, re

ART = 'monetise-ikasi-artwork/'
INV = json.load(open(ART + 'asset-inventory.json'))
B1 = {a['source']: a for a in json.load(open(ART + 'asset-manifest.json'))['assets']}
B2 = {a['copy']: a for a in json.load(open(ART + 'asset-manifest-batch2.json'))['assets']}
B3 = {a['copy']: a for a in json.load(open(ART + 'asset-manifest-batch3.json'))['assets']}
SLICE = json.load(open(ART + 'ui/_sliced/slice-manifest.json'))
RUNTIME = {e['url']: e for e in json.load(open('assets/asset-manifest.json'))['assets']}
SLICED_PATH = {}
for grp, g in SLICE.items():
    for it in g['items']:
        SLICED_PATH[ART + it['file']] = (grp, it['name'])

CATS = [
    'Township environment', 'Roads and pavements', 'Environment props', 'Buildings (umbrella)',
    'Spaza interior props', 'Business buildings', 'Residential houses', 'Taxi rank', 'Characters',
    'Character animations', 'Business-specific customers', 'Employees', 'Vehicles', 'Products',
    'UI panels', 'UI buttons', 'HUD elements', 'Dialogs and notifications', 'Progress bars',
    'Additional icons', 'Visual effects', 'Building condition states', 'App icon and splash screen',
    'Reference sheets', 'Upstream (not Monetise art)']

STATUS_TXT = {
    'A': 'Ready', 'B': 'Ready after export', 'C': 'Needs correction', 'IP': 'Blocked (trademark)',
    'REF': 'Reference only', 'DUP': 'Duplicate copy', 'ALT': 'Alternative cut', 'UP': 'Upstream',
}

def mb(n):
    return '%.1f' % (n / 1048576)

def role_of(p):
    if p.startswith("png's/") or p.startswith('more images/'):
        return 'import-copy'
    if p.startswith(ART + 'ui/_sliced/'):
        return 'sliced'
    if p.startswith(ART):
        return 'master'
    if p.startswith('ui assets/'):
        return 'user-split'
    if p.startswith(('assets/ui/', 'assets/world/', 'assets/brand/')):
        return 'runtime'
    return 'upstream'

# ── master category by path + manifest meta ────────────────────────────────
def cat_master(rel, meta):
    parts = rel.split('/')
    mid = (meta or {}).get('id', '')
    top = parts[0]
    if top == 'branding':
        return 'Reference sheets' if parts[1] == 'style-guide' else 'App icon and splash screen'
    if top == 'buildings':
        if any(s in parts for s in ('night', 'damaged', 'construction')):
            return 'Building condition states'
        if parts[1] == 'houses':
            return 'Residential houses'
        if parts[1] == 'taxi-rank':
            return 'Taxi rank'
        return 'Business buildings'
    if top == 'environment':
        if parts[1] == 'pavements':
            return 'Roads and pavements'
        if parts[1] == 'props':
            return 'Spaza interior props' if 'spaza-interior' in parts else 'Environment props'
        return 'Township environment'
    if top == 'characters':
        if parts[1] == 'animations':
            return 'Character animations'
        if parts[1] == 'employees':
            return 'Employees'
        return 'Business-specific customers' if mid.startswith('char.customer.') and mid != 'char.customers' else 'Characters'
    if top == 'vehicles':
        return 'Vehicles'
    if top == 'products':
        return 'Products'
    if top == 'ui':
        sub = parts[1]
        if sub == 'hud':
            return 'Progress bars' if 'progress' in mid else 'HUD elements'
        if sub == 'panels':
            return 'Dialogs and notifications' if 'popups' in mid else 'UI panels'
        if sub == 'buttons':
            return 'UI buttons'
        if sub == 'emotes':
            return 'Dialogs and notifications'
        if sub == 'overlays':
            return 'Visual effects'
        if sub == 'icons':
            if mid in ('ui.icons', 'ui.icons.navigation'):
                return 'HUD elements'
            return 'Additional icons'
        if sub == 'achievements':
            return 'Additional icons'
    return 'Reference sheets'

GROUP_CAT = {'buttons': 'UI buttons', 'controls': 'UI buttons', 'nav': 'HUD elements', 'hud_bars': 'HUD elements',
             'rewards': 'Additional icons', 'progress_bars': 'Progress bars',
             'popups': 'Dialogs and notifications', 'panels': 'UI panels'}
RT_CAT = {'buildings': 'Business buildings', 'ground': 'Roads and pavements', 'brand': 'App icon and splash screen',
          'items': 'Products', 'icons': 'HUD elements', 'icons_tile': 'HUD elements', 'icons_ext': 'Additional icons',
          'buttons': 'UI buttons', 'controls': 'UI buttons', 'nav': 'HUD elements', 'hud': 'HUD elements',
          'rewards': 'Additional icons', 'progress': 'Progress bars', 'popups': 'Dialogs and notifications',
          'panels': 'UI panels'}

# ── master status ──────────────────────────────────────────────────────────
EXPORTED_B1 = {'branding.logo', 'building.spaza.l1', 'building.kota_shop', 'building.barber_shop',
               'items.products', 'ui.icons', 'env.tileset_roads'}
B1_STATUS = {'ready': 'A', 'needs-work': 'C', 'provisional': 'C', 'reference-only': 'REF', 'blocked-ip': 'IP'}

def status_master(rel, meta, cat):
    mid = (meta or {}).get('id', '')
    note = (meta or {}).get('note') or (meta or {}).get('notes') or ''
    if mid in B1_STATUS_MAP:
        st = B1_STATUS_MAP[mid]
        if mid in EXPORTED_B1:
            return 'A', 'runtime copy exported'
        return st, note
    kind = (meta or {}).get('kind', '')
    if mid.startswith('ref.'):
        return 'REF', note
    if kind == 'anim_sheet':
        grid = re.search(r'(\d+x\d+) grid', note or '')
        if grid:
            return 'B', 'regular %s grid; slice by grid; 4 screen directions' % grid.group(1)
        if not note and (meta or {}).get('detected_frames') is None and mid == 'anim.barber_walk':
            return 'B', 'regular 10x4 grid (40 frames); slice by grid; 4 screen directions'
        return 'C', 'irregular layout / merged frames; manual slicing needed'
    if mid == 'building.spaza.dark_variant':
        return 'C', 'unclear level/state; owner decision'
    if kind == 'overlay':
        return 'B', 'full-frame 2048 px overlay; heavy; rebuild small if allowed'
    if mid.startswith('ui.achievements'):
        return 'C', 'opaque JPG on dark grey; needs matting'
    if mid.startswith('branding.app_icon'):
        return 'B', 'opaque full-bleed master; 192/512/maskable sizes still to be made'
    if mid.startswith('ui.icon.') and 'tiles' in rel:
        return 'A', 'matted to transparent and exported (icons_ext)'
    if mid in ('ui.hud.currency_bars', 'ui.hud.progress_bars', 'ui.panels.popups_toasts', 'ui.panels.frames',
               'ui.buttons.states', 'ui.buttons.controls', 'ui.icons.navigation', 'ui.icons.rewards'):
        return 'A', 'sliced and exported'
    if kind == 'building':
        n = note
        if mid.split('.')[1] in ('car_wash', 'salon') and mid.count('.') >= 2:
            return 'B', 'pairs with the IP-blocked base building; per-asset scale and anchor needed'
        return 'B', 'per-asset scale factor and anchor calibration needed'
    if kind == 'sprite':
        return 'B', 'single static pose; normalise scale per class'
    if kind in ('prop', 'emote', 'icon'):
        return 'B', note or 'transparent single image; trim, scale, atlas'
    return 'B', note

B1_STATUS_MAP = {}
for _src, _a in B1.items():
    if _a['id'] == 'ui.icons':
        B1_STATUS_MAP[_a['id']] = 'A'
    elif _a['id'] == 'env.tileset_roads':
        B1_STATUS_MAP[_a['id']] = 'A'
    else:
        B1_STATUS_MAP[_a['id']] = B1_STATUS[_a['status']]

def meta_for(p):
    if p in B1:
        a = B1[p]
        return dict(id=a['id'], kind=a.get('kind'), notes=a.get('notes'), ip=a.get('ip_note'), b=1, label=a['id'])
    if p in B2:
        a = B2[p]
        return dict(id=a['id'], kind=a['kind'], state=a.get('state'), label=a['label'], note=a.get('note'), b=2)
    if p in B3:
        a = B3[p]
        return dict(id=a['id'], kind=a['kind'], label=a['label'], note=a.get('note'), b=3,
                    expected=a.get('expected_items'))
    return None

# ── per-file issues ────────────────────────────────────────────────────────
def file_issues(r, cat, role, st):
    out = []
    if r.get('error'):
        return ['unreadable: ' + r['error']]
    alpha = r.get('alpha')
    p = r['path']
    if role in ('master', 'sliced', 'runtime', 'user-split'):
        if alpha == 'none' and r['format'] in ('jpeg', 'jpg') and cat not in (
                'Reference sheets', 'Township environment', 'App icon and splash screen'):
            out.append('opaque JPG, no alpha')
        if alpha == 'channel-but-opaque':
            out.append('alpha channel but fully opaque')
        if r.get('decoded_mb', 0) > 12 and role == 'master':
            out.append('large (%.0f MB decoded)' % r['decoded_mb'])
        if role == 'master' and r.get('noise_pct', 0) > 0.5:
            out.append('stray low-alpha pixels (%.1f%%)' % r['noise_pct'])
    return out

def alpha_label(r):
    a = r.get('alpha')
    if a == 'true':
        return 'yes (%.0f%% clear)' % r['transparent_pct']
    if a == 'channel-but-opaque':
        return 'channel, opaque'
    if a == 'none':
        return 'no'
    return a or '-'

# ── build records ──────────────────────────────────────────────────────────
sha_master = {}
for r in INV:
    if role_of(r['path']) == 'master' and '/_sliced/' not in r['path']:
        sha_master.setdefault(r['sha256'], r['path'])

for r in INV:
    # a few transparent corner pixels still count as real alpha (rounded icons)
    if r.get('alpha') in ('channel-but-opaque', 'true') and 'transparent_pct' in r:
        r['alpha'] = 'true' if r['transparent_pct'] >= 0.2 else ('channel-but-opaque' if r.get('alpha_channel') else 'none')

REC = []
for r in INV:
    p = r['path']
    role = role_of(p)
    meta = None
    cat = None
    st, why = 'A', ''
    master = None
    if role == 'master':
        meta = meta_for(p)
        rel = p[len(ART):]
        cat = cat_master(rel, meta)
        st, why = status_master(rel, meta, cat)
        if meta and meta.get('ip'):
            why = (why + ' ' if why else '') + 'IP: ' + meta['ip']
    elif role == 'sliced':
        grp, name = SLICED_PATH.get(p, ('?', os.path.basename(p)))
        cat = GROUP_CAT.get(grp, 'Reference sheets')
        meta = dict(id='slice.%s.%s' % (grp, name), label=name)
        st, why = 'A', 'exported to assets/ui'
    elif role == 'runtime':
        sub = 'brand' if p.startswith('assets/brand/') else p.split('/')[2]
        cat = RT_CAT.get(sub, 'Reference sheets')
        e = RUNTIME.get(p)
        meta = dict(id=(e or {}).get('id', '?'), label=os.path.basename(p))
        st, why = 'A', ''
        if sub == 'ground':
            why = 'square top-down; needs 2:1 affine draw'
        if p.endswith(('gold_bars.png', 'rank_badge.png')) and sub == 'icons':
            why = 'baked glow; light backgrounds only'
        if sub in ('popups', 'panels'):
            why = 'whole frame; 9-slice margins not set'
        if sub == 'brand':
            why = 'logo only; no splash screen'
    elif role == 'user-split':
        cat = 'HUD elements' if 'UI game assets' in p else 'Dialogs and notifications'
        st, why = 'ALT', 'Photoshop layer cut by owner; equivalent to auto-slice'
    elif role == 'import-copy':
        master = sha_master.get(r['sha256'])
        cat = None
        st, why = 'DUP', 'identical to ' + (master or '?')
    else:
        cat = 'Upstream (not Monetise art)'
        st, why = 'UP', 'upstream Business Tycoon file'
    REC.append(dict(r=r, role=role, meta=meta, cat=cat, st=st, why=why, master=master))

# import copies inherit the category of their master
by_path = {x['r']['path']: x for x in REC}
for x in REC:
    if x['role'] == 'import-copy' and x['master']:
        x['cat'] = by_path[x['master']]['cat']
    elif x['role'] == 'import-copy':
        x['cat'] = 'Reference sheets'
    x['issues'] = file_issues(x['r'], x['cat'], x['role'], x['st'])

# ── counts ─────────────────────────────────────────────────────────────────
total = len(REC)
unique = len({x['r'].get('sha256') for x in REC})
roles = collections.Counter(x['role'] for x in REC)
statuses = collections.Counter(x['st'] for x in REC)
fmt = collections.Counter(x['r'].get('format') for x in REC)
alpha_c = collections.Counter(x['r'].get('alpha') for x in REC)
size_bytes = sum(x['r'].get('bytes', 0) for x in REC)

def by_cat(roleset):
    c = collections.Counter()
    for x in REC:
        if x['role'] in roleset:
            c[x['cat']] += 1
    return c

M_CAT = by_cat({'master'})
S_CAT = by_cat({'sliced'})
R_CAT = by_cat({'runtime'})
U_CAT = by_cat({'user-split'})
D_CAT = by_cat({'import-copy'})
ST_CAT = collections.defaultdict(collections.Counter)
for x in REC:
    if x['role'] == 'master':
        ST_CAT[x['cat']][x['st']] += 1

SHEET_ITEMS = {  # items inside sheet masters (from the manifests / slicing)
    'items.products': 15, 'ui.icons': 15, 'env.tileset_roads': 28, 'env.props': 58, 'char.customers': 9,
    'char.employees': 5, 'vehicles.sheet': 4, 'ui.hud.currency_bars': 12, 'ui.hud.progress_bars': 16,
    'ui.panels.popups_toasts': 14, 'ui.panels.frames': 29, 'ui.buttons.states': 30, 'ui.buttons.controls': 14,
    'ui.icons.navigation': 8, 'ui.icons.rewards': 8, 'ui.achievements.badges': 8, 'char.walk_a': 16,
}
for x in REC:
    if x['meta'] and x['role'] == 'master':
        x['items'] = SHEET_ITEMS.get(x['meta']['id'], 1)
        if x['meta'].get('kind') == 'anim_sheet':
            x['items'] = 1

def md_table(head, rows):
    out = ['| ' + ' | '.join(head) + ' |', '|' + '|'.join(['---'] * len(head)) + '|']
    for r in rows:
        out.append('| ' + ' | '.join(str(c).replace('|', '\\|') for c in r) + ' |')
    return '\n'.join(out)

def short(p):
    return '`' + p + '`'

def dims(r):
    return '%d×%d' % (r['width'], r['height']) if r.get('width') else '-'

def row(x):
    r = x['r']
    note = x['why']
    if x['issues']:
        note = (note + '; ' if note else '') + '; '.join(x['issues'])
    return [short(r['path']), dims(r), r.get('format', '-'), alpha_label(r), '%d' % round(r.get('bytes', 0) / 1024),
            STATUS_TXT[x['st']], note]

# ═══════════════ COMPLETE_ASSET_INVENTORY.md ═══════════════
L = []
L.append('# Monetise iKasi — Complete Asset Inventory\n')
L.append('Generated by `tools/asset-audit/scan-library.py` + `write-audit-docs.py` on every image file in the repository '
         '(excluding `.git`). Transparency is **measured from pixels** (share of fully transparent pixels), not read '
         'from the file mode. Raw data: `monetise-ikasi-artwork/asset-inventory.json`. '
         'Nothing was generated, replaced, deleted or overwritten. See `ASSET_CATEGORIES.md` for category totals and '
         '`ASSET_ISSUES.md` for problems.\n')
L.append('## 1. Totals\n')
L.append(md_table(['Measure', 'Count'], [
    ['Image files found', total],
    ['Unique images (by checksum)', unique],
    ['Disk size of all image files', '%.0f MB' % (size_bytes / 1048576)],
    ['Master artwork (`monetise-ikasi-artwork/`, excluding `_sliced`)', roles['master']],
    ['Auto-sliced UI pieces (`monetise-ikasi-artwork/ui/_sliced/`)', roles['sliced']],
    ['Runtime copies (`assets/ui`, `assets/world`, `assets/brand`)', roles['runtime']],
    ['Owner Photoshop layer cuts (`ui assets/`)', roles['user-split']],
    ["Import copies (`png's/`, `more images/`) — byte-identical duplicates of masters", roles['import-copy']],
    ['Upstream Business Tycoon images (not Monetise art)', roles['upstream']],
]))
L.append('\n**Formats:** ' + ', '.join('%s %d' % (k, v) for k, v in fmt.most_common()))
L.append('\n\n**Transparency (all files):** true alpha %d · alpha channel but fully opaque %d · no alpha %d'
         % (alpha_c['true'], alpha_c['channel-but-opaque'], alpha_c['none']))
L.append('\n\n**Status legend:** Ready = usable as is (runtime copy exists or is not needed); Ready after export = '
         'good source, needs trimming/scaling/atlas only; Needs correction = manual slicing, matting, re-layout or an '
         'owner decision first; Blocked = third-party marks; Reference only; Duplicate copy; Alternative cut; Upstream.\n')
L.append('\n## 2. Files by category\n')
L.append('Each section lists every file. Import copies (`png\'s/`, `more images/`) are listed once in §3 because they '
         'are byte-identical to a master. "Alpha" is the measured share of fully transparent pixels.\n')
HEAD = ['File', 'Size', 'Fmt', 'Alpha', 'KB', 'Status', 'Notes']
ORDER = {'master': 0, 'user-split': 1, 'sliced': 2, 'runtime': 3, 'upstream': 4}
for cat in CATS:
    items = [x for x in REC if x['cat'] == cat and x['role'] != 'import-copy']
    if not items:
        continue
    items.sort(key=lambda x: (ORDER[x['role']], x['r']['path']))
    L.append('\n### %s (%d files)\n' % (cat, len(items)))
    cur = None
    for x in items:
        pass
    rows = []
    for role in ('master', 'user-split', 'sliced', 'runtime', 'upstream'):
        sub = [x for x in items if x['role'] == role]
        if not sub:
            continue
        label = {'master': 'Master artwork', 'user-split': 'Owner layer cuts', 'sliced': 'Auto-sliced pieces',
                 'runtime': 'Runtime copies', 'upstream': 'Upstream'}[role]
        L.append('\n**%s (%d)**\n' % (label, len(sub)))
        L.append(md_table(HEAD, [row(x) for x in sub]))
        L.append('')
L.append('\n## 3. Import copies (duplicates)\n')
L.append('Byte-identical copies of masters, kept as the owner supplied them. Safe to ignore for integration.\n')
dups = sorted([x for x in REC if x['role'] == 'import-copy'], key=lambda x: x['r']['path'])
L.append(md_table(['File', 'Size', 'Fmt', 'Same as'], [[short(x['r']['path']), dims(x['r']), x['r']['format'],
                                                        short(x['master']) if x['master'] else 'no master found'] for x in dups]))
open('docs/COMPLETE_ASSET_INVENTORY.md', 'w').write('\n'.join(L) + '\n')

# ═══════════════ ASSET_CATEGORIES.md ═══════════════
C = []
C.append('# Monetise iKasi — Asset Categories\n')
C.append('Every image is placed in one category (the *Buildings* umbrella row is a roll-up; its files are listed under '
         'Business buildings, Residential houses, Taxi rank and Building condition states). Counts are **files**; '
         '"items" is how many separate sprites/icons/pieces the master files contain.\n')
C.append('## 1. Summary\n')
rows = []
INTENT = {
    'Township environment': 'Mood/reference scenes for the township look. Not game assets.',
    'Roads and pavements': 'Ground layer of the map (road, dirt, pavement).',
    'Environment props': 'Scatter props on the street; load-shedding props for the power-cut event.',
    'Buildings (umbrella)': 'Roll-up of all building art.',
    'Spaza interior props': 'Furniture/equipment shown inside or beside the spaza shop (build mode).',
    'Business buildings': 'The player’s businesses, level 1 day view.',
    'Residential houses': 'Neighbourhood/rental properties.',
    'Taxi rank': 'Transport hub that drives walk-in traffic.',
    'Characters': 'Generic customer and employee sprite sheets (static).',
    'Character animations': 'Walk, idle, sit and work cycles.',
    'Business-specific customers': 'Customers shown buying at a specific business.',
    'Employees': 'Staff sprites by role.',
    'Vehicles': 'Minibus taxis and delivery vehicles.',
    'Products': 'Stock items shown in shop UI and stock panels.',
    'UI panels': 'Window frames, headers, ornaments.',
    'UI buttons': 'Action buttons (3 states) and square control buttons.',
    'HUD elements': 'Top-bar stat bars, bottom navigation, HUD icons.',
    'Dialogs and notifications': 'Popup frames, toasts, tooltips, customer emotes.',
    'Progress bars': 'Bar frames and colour fills.',
    'Additional icons': 'Loan, build, utility, reward and achievement icons.',
    'Visual effects': 'Full-screen overlays and effects.',
    'Building condition states': 'Night, damaged and under-construction versions of buildings.',
    'App icon and splash screen': 'Launcher icon, logo, splash.',
    'Reference sheets': 'Style guide and mock-ups; not for runtime.',
    'Upstream (not Monetise art)': 'Original Business Tycoon images, left untouched.',
}
umbrella_m = sum(M_CAT[c] for c in ('Business buildings', 'Residential houses', 'Taxi rank', 'Building condition states'))
for cat in CATS:
    if cat == 'Buildings (umbrella)':
        rows.append([cat, umbrella_m, '-', '-', '-', INTENT[cat]])
        continue
    if cat == 'Upstream (not Monetise art)':
        rows.append([cat, '%d (untouched)' % roles['upstream'], '-', '-', '-', INTENT[cat]])
        continue
    rows.append([cat, M_CAT[cat], S_CAT[cat] or '-', U_CAT[cat] or '-', R_CAT[cat] or '-', INTENT[cat]])
C.append(md_table(['Category', 'Master files', 'Sliced', 'Owner cuts', 'Runtime', 'Purpose'], rows))
C.append('\nImport copies (duplicates, not counted above): %d. Totals: masters %d · sliced %d · owner cuts %d · runtime %d '
         '· upstream %d.\n' % (roles['import-copy'], roles['master'], roles['sliced'], roles['user-split'],
                               roles['runtime'], roles['upstream']))
C.append('\n## 2. Readiness of master files per category\n')
C.append('Statuses apply to the master files. A sheet marked Ready has been sliced/exported, so its pieces are the '
         'deliverable.\n')
rows = []
for cat in CATS:
    if cat in ('Buildings (umbrella)', 'Upstream (not Monetise art)'):
        continue
    s = ST_CAT[cat]
    if not M_CAT[cat]:
        rows.append([cat, 0, '-', '-', '-', '-'])
        continue
    rows.append([cat, M_CAT[cat], s['A'] or '-', s['B'] or '-', s['C'] or '-', (s['IP'] + s['REF']) or '-'])
C.append(md_table(['Category', 'Masters', 'Ready', 'Ready after export', 'Needs correction', 'Blocked / reference'], rows))
tot = collections.Counter()
for cat in CATS:
    tot.update(ST_CAT[cat])
C.append('\n**Master totals:** Ready %d · Ready after export %d · Needs correction %d · Blocked %d · Reference %d.\n'
         % (tot['A'], tot['B'], tot['C'], tot['IP'], tot['REF']))

C.append('\n## 3. Category detail\n')
for cat in CATS:
    if cat in ('Buildings (umbrella)', 'Upstream (not Monetise art)'):
        continue
    ms = sorted([x for x in REC if x['cat'] == cat and x['role'] == 'master'], key=lambda x: x['r']['path'])
    C.append('\n### %s\n' % cat)
    C.append('%s\n' % INTENT[cat])
    if not ms:
        C.append('*No master files. Nothing supplied yet.*\n')
        continue
    items = sum(x.get('items', 1) for x in ms)
    C.append('%d master file(s), about %d item(s).\n' % (len(ms), items))
    C.append(md_table(['Master', 'Id', 'Items', 'Status', 'Note'],
                      [[short(x['r']['path'][len(ART):]), (x['meta'] or {}).get('id', ''), x.get('items', 1),
                        STATUS_TXT[x['st']], (x['why'] or '').replace('\n', ' ')] for x in ms]))
open('docs/ASSET_CATEGORIES.md', 'w').write('\n'.join(C) + '\n')

# ── summary for the issues / mapping docs and the chat report ───────────────
summary = dict(total=total, unique=unique, roles=dict(roles), formats=dict(fmt), alpha=dict(alpha_c),
               master_status=dict(tot), by_cat_master=dict(M_CAT), by_cat_sliced=dict(S_CAT),
               by_cat_runtime=dict(R_CAT), by_cat_user=dict(U_CAT), size_mb=round(size_bytes / 1048576))

# ═══════════════ findings blocks for ASSET_ISSUES.md / ASSET_MAPPING.md ═══════════════
def block_into(path, marker, text, after=None):
    start, end = '<!-- %s START -->' % marker, '<!-- %s END -->' % marker
    body = open(path).read()
    new = start + '\n' + text.rstrip() + '\n' + end
    if start in body:
        body = re.sub(re.escape(start) + r'.*?' + re.escape(end), lambda m: new, body, flags=re.S)
    elif after and after in body:
        i = body.index(after) + len(after)
        body = body[:i] + '\n\n' + new + '\n' + body[i:]
    else:
        body = body.rstrip() + '\n\n---\n\n' + new + '\n'
    open(path, 'w').write(body)

CONTENT = {x['r']['path']: x['r'].get('content') for x in REC}
masters = [x for x in REC if x['role'] == 'master']

# --- building matrix ---
BIZ = [('spaza', 'Spaza shop'), ('kota-shop', 'Kota shop'), ('barber-shop', 'Barber shop (brick)'),
       ('fresh-cuts-container', 'Fresh Cuts barber (container)'), ('car-wash', 'Car wash'), ('salon', 'Hair salon'),
       ('shisha-nyama', 'Shisha nyama'), ('repairs-kiosk', 'Repairs kiosk')]
def biz_state(path):
    rel = path[len(ART) + len('buildings/'):]
    parts = rel.split('/')
    b = parts[0]
    if b == 'barber-shop' and len(parts) > 1 and parts[1] == 'fresh-cuts-container':
        b = 'fresh-cuts-container'
        parts = parts[1:]
    st = next((s for s in ('night', 'damaged', 'construction') if s in parts), 'day')
    return b, st
mat = collections.defaultdict(lambda: collections.defaultdict(list))
for x in masters:
    if x['cat'] in ('Business buildings', 'Building condition states') and 'buildings/' in x['r']['path']:
        b, st = biz_state(x['r']['path'])
        if b == 'spaza' and 'variants' in x['r']['path']:
            continue
        mat[b][st].append(x)
def cell(b, st):
    xs = mat[b][st]
    if not xs:
        return '**missing**'
    blocked = any(y['st'] == 'IP' for y in xs)
    n = len(xs)
    t = '%d%s' % (n, ' (L1–L4)' if (b == 'spaza' and st == 'day') else '')
    return t + (' blocked' if blocked and st == 'day' and b != 'spaza' else (' (L2–L4 blocked)' if b == 'spaza' and st == 'day' else ''))
mrows = [[label, cell(k, 'day'), cell(k, 'night'), cell(k, 'damaged'), cell(k, 'construction')] for k, label in BIZ]
mrows.append(['Taxi rank', '1', '**missing**', '**missing**', '**missing**'])
mrows.append(['Houses (8 designs)', '8', '**missing**', '**missing**', '**missing**'])

def wid(x):
    c = CONTENT.get(x['r']['path'])
    return c['w'] if c else None
srows = []
for k, label in BIZ:
    day = [wid(x) for x in mat[k]['day'] if x['st'] != 'IP' or k != 'spaza' or 'level-1' in x['r']['path']]
    base = None
    for x in mat[k]['day']:
        if (k != 'spaza') or 'level-1' in x['r']['path']:
            base = wid(x)
    cells = []
    for st in ('night', 'damaged', 'construction'):
        xs = mat[k][st]
        w = wid(xs[0]) if xs else None
        cells.append('%d px (×%.2f)' % (w, w / base) if w and base else '-')
    srows.append([label, '%d px' % base if base else '-'] + cells)

# --- animation table ---
ANIM = [
    ('anim.barber_walk', 'Barber (black T-shirt, apron)', 'employee', '10×4'),
    ('anim.customer_walk_a', 'Man, straw hat, rainbow jacket, shopping bag', 'customer', '12×4'),
    ('anim.customer_walk_b', 'Elderly woman with stick and baskets', 'customer', '10×4'),
    ('anim.customer_walk_c', 'Mother holding a child’s hand (two figures)', 'customer', 'irregular'),
    ('anim.customer_walk_d', 'School learner, navy uniform, backpack', 'customer', '12×4'),
    ('anim.customer_walk_e', 'Courier in blue jacket carrying a parcel', 'customer', '12×4'),
    ('anim.customer_walk_f', 'Man, khaki safari hat, satchel', 'customer', '12×4'),
    ('anim.customer_walk_g', 'Shop assistant (yellow apron) — **an employee, id says customer**', 'employee', '10×4'),
    ('anim.customer_walk_h', 'Businesswoman, navy suit, brown handbag', 'customer', 'irregular / merged'),
    ('anim.customer_walk_i', 'Car-wash attendant (navy overalls, yellow boots) — **an employee, id says customer**', 'employee', '10×4'),
    ('anim.customer_walk_j', 'Construction worker (hard hat, orange vest)', 'worker', '12×4'),
    ('anim.stylist_walk', 'Hair stylist (brown apron)', 'employee', '10×4, frames merged'),
    ('anim.employee_walk', 'Kota cook (white cap, apron)', 'employee', '3 directions × 8, irregular'),
    ('anim.employees_idle', 'Idle poses: assistant, cook, barber, car-wash, stylist', 'employee', 'irregular'),
    ('anim.sitting', 'Seated poses on stools, crates, chairs (5 roles)', 'employee', 'irregular'),
    ('anim.business_actions', 'Work actions: serving, cooking, cutting, washing, styling', 'employee', 'irregular'),
    ('char.walk_a', 'Man, green/yellow jacket, bucket hat (batch 1)', 'customer', '4 dir × 4, 680×383 cells'),
]
b2m = {a['id']: a for a in json.load(open(ART + 'asset-manifest-batch2.json'))['assets']}
arows = []
for aid, who, kind, grid in ANIM:
    a = b2m.get(aid)
    if a:
        fr = '%s frames, %d–%d px tall' % (a.get('detected_frames'), a['frame_height_range'][0], a['frame_height_range'][1])
        sz = '%d×%d' % (a['width'], a['height'])
    else:
        fr = '16 frames, ~340 px tall'
        sz = '2720×1530'
    verdict = 'Slice by grid' if grid in ('12×4', '10×4') else 'Manual slicing'
    arows.append([aid, who, kind, sz, grid, fr, verdict])

COV = [
    ('Shop assistant (yellow apron)', 'yes', 'yes (g)', 'yes', 'yes', 'yes'),
    ('Kota cook', 'yes (+1 single)', '3 dir only', 'yes', 'yes', 'yes'),
    ('Barber', 'yes', 'yes', 'yes', 'yes', 'yes'),
    ('Car-wash attendant', 'yes', 'yes (i)', 'yes', 'yes', 'yes'),
    ('Hair stylist', 'yes', 'yes (merged)', 'yes', 'yes', 'yes'),
    ('Shisha nyama staff', '**no**', '**no**', '**no**', '**no**', '**no**'),
    ('Repairs technician', '**no**', '**no**', '**no**', '**no**', '**no**'),
    ('Taxi driver / marshal', '**no**', '**no**', '**no**', '**no**', '**no**'),
    ('Security guard', '**no**', '**no**', '**no**', '**no**', '**no**'),
    ('Construction worker', 'yes (customer sheet)', 'yes (j)', '**no**', '**no**', '**no**'),
    ('Courier', 'yes (single)', 'yes (e)', '**no**', '**no**', '**no**'),
    ('Customers (7 walkers, 9 sheet + 7 single poses)', 'yes', '7 characters', '**no**', '**no**', 'buying poses only'),
]

# --- missing / correction lists ---
c_list = sorted([x for x in masters if x['st'] == 'C'], key=lambda x: x['r']['path'])
ip_list = sorted([x for x in masters if x['st'] == 'IP'], key=lambda x: x['r']['path'])
ref_list = sorted([x for x in masters if x['st'] == 'REF'], key=lambda x: x['r']['path'])
noalpha = sorted([x for x in masters if x['r'].get('alpha') == 'none'], key=lambda x: x['r']['path'])
na_cat = collections.Counter(x['cat'] for x in noalpha)
dim_c = collections.Counter((x['r']['width'], x['r']['height']) for x in masters)

I = []
I.append('## Complete library audit — 17 Dec 2026\n')
I.append('Full scan of **%d image files** (%d unique) in the repository. Details: `COMPLETE_ASSET_INVENTORY.md` (every file), '
         '`ASSET_CATEGORIES.md` (per category). Counts elsewhere in this document pre-date later batches and are superseded by '
         'this section. Nothing was altered by the audit.\n' % (total, unique))
I.append('### A. Result at a glance\n')
I.append(md_table(['Group', 'Files', 'Meaning'], [
    ['Master artwork', roles['master'], 'Originals in `monetise-ikasi-artwork/` (+ %d import duplicates)' % roles['import-copy']],
    ['  Ready', tot['A'], 'Already exported or sliced; runtime copies exist'],
    ['  Ready after export', tot['B'], 'Good, transparent, needs only trim/scale/atlas (plus per-asset scale for buildings)'],
    ['  Needs correction', tot['C'], 'Manual slicing, matting, scale decision or owner decision first'],
    ['  Blocked (trademarks)', tot['IP'], 'Held back; replacements requested'],
    ['  Reference only', tot['REF'], 'Mood scenes / style guide'],
    ['Auto-sliced UI pieces', roles['sliced'], 'Derived from 8 sheets'],
    ['Runtime copies', roles['runtime'], 'In `assets/`; none referenced by game code yet'],
    ['Owner Photoshop cuts', roles['user-split'], '`ui assets/` (HUD 12, popups 14); equivalent to auto-slices'],
    ['Upstream', roles['upstream'], 'Business Tycoon originals; untouched'],
]))
I.append('\n### B. Assets requiring correction\n')
I.append('**Needs correction (%d masters)**\n' % len(c_list))
I.append(md_table(['File', 'Id', 'Problem'], [[short(x['r']['path'][len(ART):]), (x['meta'] or {}).get('id', ''), x['why']] for x in c_list]))
I.append('\n**Blocked by third-party trademarks (%d)**: ' % len(ip_list) + '; '.join(
    '`%s` (%s)' % (os.path.basename(x['r']['path']), (x['meta'] or {}).get('ip') or 'see §2 above') for x in ip_list) + '\n')
I.append('\n**No genuine transparency (%d masters)** — opaque JPG or flat background: ' % len(noalpha) +
         ', '.join('%s %d' % (c, n) for c, n in na_cat.most_common()) +
         '. Fixed so far: 21 single icons and the HUD icon sheet (matted, exported). Still opaque: 4 app icons (fine as launcher masters), '
         'achievement badges (8, dark background), style guide and 2 township scenes (reference).\n')
I.append('\n### C. Character animation consistency\n')
I.append('Rows of every walk sheet are screen directions: front, back and two side rows (left/right, not verified per sheet). '
         'There are **no isometric diagonal** frames, but the engine paths are 8-directional. Front and back rows show little leg '
         'motion; the side rows carry the real stride. Each sheet is a different character; none matches the batch-1 sprite sheets.\n')
I.append(md_table(['Id', 'Character', 'Type', 'Sheet', 'Layout', 'Detected', 'Action'], arows))
I.append('\n**Id correction:** `anim.customer_walk_g` and `anim.customer_walk_i` depict employees (shop assistant, car-wash attendant). '
         'Ids are unchanged to keep the manifests stable; use the role column above.\n')
I.append('\n**Coverage by role** (static pose / walk / idle / sit / work):\n')
I.append(md_table(['Role', 'Static', 'Walk', 'Idle', 'Sit', 'Work'], [list(c) for c in COV]))
I.append('\n**Missing cycles:** run/wave/carry/pay for any role; idle, sit and work for all customers and for the courier and construction worker; '
         'walk cycles for the 7 business-specific customer poses (the walkers appear to be different people from the buying-pose singles; not confirmed); 8-direction (diagonal) frames for every walk; '
         'no sheet has a consistent frame count (10 or 12 per direction).\n')
I.append('\n**Character scale** (figure height in source pixels; each class was drawn at a different size, so each needs its own scale factor):\n')
I.append(md_table(['Set', 'Figure height', 'Compared with walk sheets (~340 px)'], [
    ['Batch-1 walker `char.walk_a`', '≈340 px', '1.0×'],
    ['Batch-2 walk sheets (12×4 / 10×4)', '≈290–390 px', '≈1.0×'],
    ['Batch-1 customers sheet (static)', '727–815 px', '≈2.3×'],
    ['Batch-1 employees sheet (static)', '1036–1059 px', '≈3.1×'],
    ['Employee walk / idle sheets', '434–486 px / 686–722 px', '1.3× / 2.1×'],
    ['Seated and action sheets', '400–1500 px (irregular)', 'varies'],
    ['Batch-2 single customer/cook sprites', '1820–1925 px', '≈5.6×'],
]))
I.append('\nA character class needs one agreed on-screen height (for example 1 tile = 64 px wide, person ≈ 1.1 tiles tall); '
         'a per-sheet scale factor then normalises everything. Frame **counts** are inconsistent (10 vs 12 per direction) and need '
         'per-clip frame rates.\n')
I.append('\n### D. Building state coverage\n')
I.append(md_table(['Business', 'Day', 'Night', 'Damaged', 'Construction'], mrows))
I.append('\nNot supplied at all: upgrade levels beyond L1 for every business except the (blocked) spaza L2–L4; night/damaged/construction '
         'for the taxi rank and houses; extra views for rotation; the dark spaza variant is unplaced.\n')
I.append('\n**State scale vs the day building** (width of the drawn content, ratio to the day view). A state that is not ×1.00 would "jump" when swapped:\n')
I.append(md_table(['Business', 'Day', 'Night', 'Damaged', 'Construction'], srows))
I.append('\nBatch-2 images were each fitted to their 2048² canvas, so the same building differs by up to **±25%** between its day and state images.\n')
I.append('\n### E. Transparency, dimensions and memory\n')
I.append(md_table(['Check', 'Finding'], [
    ['Measured alpha', 'true alpha %d · alpha channel but opaque %d (28 ground tiles are intentionally opaque) · no alpha %d' % (alpha_c['true'], alpha_c['channel-but-opaque'], alpha_c['none'])],
    ['Master dimensions', ', '.join('%d×%d ×%d' % (w, h, n) for (w, h), n in dim_c.most_common())],
    ['Memory', '%d masters decode to 12–18 MB each as RGBA (2720×1530 = 16 MB, 2752×1536 = 16 MB). Never load masters in the game; only `assets/` copies' % sum(1 for x in masters if x['r'].get('decoded_mb', 0) > 12)],
    ['Faint alpha haze', 'Nav sheet 25 %, twilight overlay 11 %, HUD sheet 10 %, popups/panels ~2 % of pixels have alpha 1–24; trimmed away by thresholding'],
    ['PWA icons', '`manifest.json` declares `og-image.jpg` (**1200×630**, JPEG, not square) as both 192×192 and 512×512 icons; it is the upstream placeholder'],
    ['Splash screen', 'none supplied; the logo (2720×1530 canvas, content ≈47%) is the only candidate'],
    ['App icon', '4 options: 3 full-bleed 2048² (usable as masters), 1 with white margin and baked rounded square (unusable). No 192/512/maskable files yet'],
]))
I.append('\n### F. UI completeness\n')
I.append(md_table(['Needed by the game', 'Supplied', 'Gap'], [
    ['Buttons (primary/secondary/danger, 3 states)', '10 types × 3 states + 14 control buttons', 'No labels (draw text in game); no toggle, checkbox, slider, input field, scrollbar, tab bar'],
    ['Panels and dialogs', '9 frames, 8 headers, 6 popups, 4 toasts, 4 tooltips, 10 corner ornaments', 'Borders are painted-in (not 9-slice kits); no list-row/card, no modal backdrop, no divider'],
    ['HUD', '12 stat bars, 8 bottom-nav buttons', 'Value wells are baked black (text on top); no minimap frame, no speed-control set, no clock face'],
    ['Progress', '8 frames + 8 fills', 'Complete for horizontal bars; no radial/timer ring'],
    ['Icons', '15 HUD + 21 single + 8 rewards + 8 nav + 5 status', 'Overlapping sets in 3 styles; no currency "R" glyph icon; achievements not matted'],
    ['Notifications', '4 emotes, 4 toasts', 'Emote set lacks anger/love/tired/waiting'],
    ['Typography', 'none', 'No fonts supplied'],
    ['Effects', 'twilight overlay only', 'No money-pop, dust, smoke, steam, sparkle, confetti, rain, damage smoke'],
    ['Branding', 'logo + 4 icon options', 'No splash, no loading screen, no adaptive-icon layers, no store graphics'],
]))
I.append('\n### G. Still missing (consolidated)\n')
I.append(md_table(['Area', 'Missing'], [
    ['Trademark-free replacements', 'Spaza L2–L4 (Coca-Cola, ice-cream freezer logo), car wash (JoJo tanks), salon (DStv), vehicles (Toyota, Hyundai, VW)'],
    ['Spaza interior props', 'Counter/serving hatch with burglar bars, till/cash register, airtime/data stand, phone-charging station, price board, security gate, unbranded ice-cream freezer, shelving for non-food. 11 props exist (fridge, chest freezer, wall shelves, product rack, hanging snack rack, bread rack, water rack, soda crates, storage boxes, scale, baskets)'],
    ['Business-specific props', 'Nothing for kota, barber (chair, mirror), car wash (hose, bay), salon (basin, dryer), shisha nyama (braai, grill), repairs (bench, tools)'],
    ['Products', 'Only the 15 spaza stock icons; none for kota menu items, hair services, car-wash services, braai/shisha, repair parts'],
    ['Buildings', 'Upgrade levels (L2+) for non-spaza businesses; states for taxi rank and houses; extra views; isometric ground tiles; taxi-rank vehicles'],
    ['Roads and environment', 'Isometric re-render of the 28 tiles; road markings, kerbs, crossings; trees, bins, signs, fences, washing lines; slicing of the ~58 props on the provisional sheet; a standalone daytime streetlight (only the dimmed load-shedding one is a separate file)'],
    ['Characters', 'Staff for shisha nyama, repairs, taxi, security; all idle/sit/work for customers; diagonal walk frames; one consistent scale'],
    ['Vehicles', 'Any unbranded vehicles (all 4 are blocked); delivery bike/van; per-direction views'],
    ['Effects', 'Money pop, dust, smoke, steam, rain, level-up, construction dust'],
    ['Branding', 'Splash/loading screen, adaptive icon layers, 192/512/maskable PNGs, store screenshots'],
    ['Fonts and sound', 'No fonts; audio is upstream placeholder music only'],
]))
I.append('\n### H. Other findings\n')
I.append('- **Duplicates:** %d byte-identical import copies (`png\'s/` 86, `more images/` 34). The 26 Photoshop layers in `ui assets/` are new cuts of two sheets already sliced automatically.\n'
         '- **Two barber designs** (brick Barber Shop and Fresh Cuts container) — decide whether both ship.\n'
         '- **Text baked into art:** shop signs (KASI CAR WASH, KASI BEAUTY & HAIR SALON, MONETISE iKasi SHISA NYAMA, KASI KOTAS apron). Fixed language; not localisable.\n'
         '- **Naming:** generated hash names; use manifest ids, never filenames, in code.\n' % roles['import-copy'])
block_into('docs/ASSET_ISSUES.md', 'AUDIT-2026-12-17', '\n'.join(I), after='Severity: **B** = blocks connecting that asset, **M** = must be decided/fixed before shipping, **m** = minor.')

# --- mapping block ---
MAPR = [
    ['Roads and pavements', '`environment/pavements/…tileset…png`', '`assets/world/ground/tile_01…28.png`', '`src/renderer/floor.js`, `src/map.js`', 'Ready with condition: top-down squares, 2:1 affine draw or iso re-render'],
    ['Business buildings', '12 day views', '`assets/world/buildings/{spaza_l1,kota_shop,barber_shop}.png` (+ manifest anchors)', '`src/renderer/furniture.js` (depth sort), `src/config.js` room/company defs', '3 ready; 3 ready after export (scale and anchor); 1 needs a decision; 5 blocked'],
    ['Building condition states', '24 night/damaged/construction', 'not exported', 'day/night cycle in `src/simulation.js`; `src/events.js` (damage); project phase', 'Ready after export; per-asset scale ±25%'],
    ['Residential houses / taxi rank', '8 houses, 1 rank', 'not exported', 'neighbourhood decoration, visitor spawn point (`src/visitor.js`)', 'Ready after export'],
    ['Spaza interior props', '11 props', 'not exported', '`src/renderer/furniture.js`, `src/config.js` furniture catalog', 'Ready after export; counter and till missing'],
    ['Environment props', 'props sheet (58) + 4 load-shedding', 'not exported', '`src/renderer/effects.js` / floor decoration', 'Sheet needs manual slicing; load-shedding ready after export'],
    ['Characters and employees', '2 sheets + 8 singles', 'not exported', '`src/renderer/agents.js`, `src/agent.js`, `src/recruitment.js` (portraits)', 'Needs scale normalisation'],
    ['Character animations', '17 sheets', 'not exported', '`src/renderer/agents.js` states: walk/idle/sit/work; `src/visitor.js`', '9 regular sheets ready after export; 8 need manual slicing; 4-direction only'],
    ['Products', '1 sheet / 15 icons', '`assets/ui/items/*.png` (15)', '`src/ui/panels.js`, `src/config.js` product list', 'Ready'],
    ['UI buttons', '2 sheets', '`assets/ui/buttons/*` (30), `assets/ui/controls/*` (14)', 'DOM/CSS in `index.html`, `src/ui/*`', 'Ready'],
    ['HUD elements', 'HUD sheet, nav sheet, HUD icon sheet', '`assets/ui/hud/*` (12), `assets/ui/nav/*` (8), `assets/ui/icons/*` (15)', 'top bar in `index.html`, `src/ui/hud-popover.js`, `src/ui/speed.js`', 'Ready'],
    ['UI panels', 'frames sheet', '`assets/ui/panels/*` (29)', '`src/ui/panels.js`, `build-panel.js`, `equipment-panel.js`', 'Ready; 9-slice margins to be set'],
    ['Dialogs and notifications', 'popups sheet, 4 emotes', '`assets/ui/popups/*` (14); emotes not exported', '`src/ui/toast.js`, event modal in `index.html`, speech bubbles in `agents.js`', 'Popups ready; emotes ready after export'],
    ['Progress bars', 'progress sheet', '`assets/ui/progress/*` (16)', 'project progress in `src/ui/panels.js`', 'Ready'],
    ['Additional icons', '21 + 8 rewards + 8 achievements + 5 status', '`assets/ui/icons_ext/*` (21), `assets/ui/rewards/*` (8)', '`src/ui/loan.js`, `build-panel.js`, `strategy-panel.js`', '29 ready; achievements need matting; 5 status icons ready after export'],
    ['Visual effects', 'twilight overlay', 'not exported', '`src/renderer/effects.js` (day/night tint)', 'Ready after export; effects missing'],
    ['App icon and splash', '4 icons + logo', '`assets/brand/logo.png`', '`manifest.json`, `index.html`, `sw.js` precache (bump `CACHE_VERSION`)', 'Icon sizes and splash missing'],
    ['Vehicles', '1 sheet (4)', 'blocked', 'traffic/taxi decoration', 'Blocked'],
]
M = ['## 8. Post-audit mapping (17 Dec 2026)\n',
     'Category → where the art lives → runtime copy → proposed engine hook. Hooks are **proposals**; nothing is connected until a roadmap milestone is approved (`docs/TECHNICAL_ROADMAP.md`). '
     'Use manifest ids (`assets/asset-manifest.json`), never hashed filenames.\n',
     md_table(['Category', 'Source', 'Runtime copy', 'Engine hook (proposed)', 'Status'], MAPR),
     '\n**Runtime manifest:** `assets/asset-manifest.json` lists %d entries (`ui-export` group: 152). Id prefixes: `building.*`, `branding.*`, `item.*`, `ui.icon.*`, `env.tile*`, `ui.btn.*`, `ui.ctl.*`, `ui.nav.*`, `ui.hud.*`, `ui.reward.*`, `ui.progress.*`, `ui.dlg.*`, `ui.panel.*`.\n' % len(RUNTIME),
     '**Integration order suggested:** (1) icon/UI set into the DOM UI (lowest risk, no engine change), (2) logo and app icon sizes, (3) ground tiles, (4) spaza L1 and kota/barber sprites with anchors, (5) states, (6) characters after scale normalisation.\n']
block_into('docs/ASSET_MAPPING.md', 'AUDIT-2026-12-17', '\n'.join(M))

summary['correction'] = [(x['meta'] or {}).get('id', x['r']['path']) for x in c_list]
json.dump(summary, open('/tmp/audit-summary.json', 'w'), indent=1)
print(json.dumps(summary, indent=1))

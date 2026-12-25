#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 3c — character manifest + docs/CHARACTER_MANIFEST.md (dev tool)
#
# Identity, role and animation assignment are decided here from the visual
# comparison done during Phase 2 (see the 'evidence' fields); measurements
# come from p2-characters*.py. An animation is only attached to a character
# when it depicts that character (same sheet, or a costume-for-costume match
# marked 'confirmed-visual'). Everything else is listed as unlinked or as
# 'probable' pending owner confirmation.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

W = json.load(open(PIPE + 'character-measurements.json'))
S = json.load(open(PIPE + 'character-measurements-static.json'))
walk = {s['sheet_id']: s for s in W['sheets']}
statics = {f['label']: f for sh in S['static_sheets'] for f in sh.get('figures', [])}
singles = {s['label']: s for s in S['singles']}
idle = {r['role']: r for r in S['idle']['roles']}
act = {r['role']: r for r in S['actions']['roles']}

# Facing of the two side rows, from a visual spot-check of one frame per row (L = face points left).
# 'mixed' = frames inside the row point both ways, so the row cannot be mapped to W/E automatically.
FACING = {
    'anim.barber_walk': ('L', 'L'), 'anim.customer_walk_a': ('R', 'R'), 'anim.customer_walk_b': ('L', 'R'),
    'anim.customer_walk_c': ('R', 'R'), 'anim.customer_walk_d': ('R', 'L'), 'anim.customer_walk_e': ('L', 'L'),
    'anim.customer_walk_f': ('L', 'R'), 'anim.customer_walk_g': ('R', 'mixed'), 'anim.customer_walk_h': ('R', 'R'),
    'anim.customer_walk_i': ('L', 'L'), 'anim.customer_walk_j': ('R', 'R'), 'anim.stylist_walk': ('R', 'L'),
    'anim.employee_walk': ('L', 'R'), 'char.walk_a': ('R', 'R'),
}

def walk_state(sid, who):
    s = walk[sid]
    f = FACING[sid]
    return dict(
        type='walk', source_sheet_id=sid, source_file=s['source'], source_size=s['source_size'],
        grid='%dx%d' % (s['grid']['rows'], s['grid']['cols']), frames_total=s['frames_total'],
        frame_size_source_px=[round(s['cell'][0] / s['runtime_factor']), round(s['cell'][1] / s['runtime_factor'])],
        character_height_source_px=s['figure_height_px'], ground_baseline=s['baseline'],
        scale_factor=s['scale_factor'], runtime_factor=s['runtime_factor'],
        runtime_cell=s['cell'], runtime_anchor=s['anchor'], spritesheet=s['spritesheet'],
        views='4 screen directions (front/back/two side rows), not isometric 8-direction',
        clips=[dict(name=c['name'], source_row=c['source_row'], frames=c['frames'], frames_dir=c['dir']) for c in s['clips']],
        side_facing_review=dict(row3_or_group1=f[0], row4_or_group2=f[1], method='visual spot-check of one frame per row',
                                status='needs manual confirmation' if 'mixed' in f else 'provisional',
                                note=('row 4 mixes left- and right-facing frames' if 'mixed' in f else
                                      'both side rows face the same way; the opposite direction must be produced by mirroring' if f[0] == f[1] else
                                      'rows face opposite ways')),
        identity_evidence=who)

def idle_state(role):
    r = idle[role]
    return dict(type='idle', source_sheet_id='anim.employees_idle', source_file=S['idle']['source'], frames=r['frames'],
                character_height_source_px=r['figure_height_px'], scale_factor=r['scale_factor'], runtime_cell=r['cell'],
                runtime_anchor=r['anchor'], spritesheet=r['spritesheet'], view='front',
                note='front-facing idle/gesture loop (talking/working pose), 3-4 frames')

def action_state(role):
    r = act[role]
    return dict(type='business_actions', source_sheet_id='anim.business_actions', source_file=S['actions']['source'], frames=r['frames'],
                character_height_source_px=None, scale_factor=None, runtime_cell=r['cell'], runtime_anchor=r['anchor'], spritesheet=r['spritesheet'],
                view='front, waist-up bust', note=r['scale_note'])

SIT = dict(type='sit', source_sheet_id='anim.sitting', source_file=S['flagged'][0]['source'], status='MANUAL', note=S['flagged'][0]['problem'])

def static_state(item, src_id):
    return dict(type='static', source_sheet_id=src_id, source_file=item['source'] if 'source' in item else None, file=item['file'],
                character_height_source_px=item['figure_height_px'], ground_baseline=item['baseline'], scale_factor=item['scale_factor'],
                runtime_factor=item['runtime_factor'], runtime_size=item['size'], runtime_anchor=item['anchor'])

def static_from_sheet(label, sheet_id):
    sh = [x for x in S['static_sheets'] if x['sheet_id'] == sheet_id][0]
    f = [x for x in sh['figures'] if x['label'] == label][0]
    d = static_state(f, sheet_id); d['source_file'] = sh['source']; return d

CAST_B_NOTE = 'Costume, hair, tools and proportions match across the walk, idle and business-action sheets (visual comparison, Phase 2).'
chars = []
def add(**k): chars.append(k)

# ── Employees: cast B (batch 2) — one costume per role, shared by walk / idle / action sheets ────────
add(id='emp_shop_assistant', name='Shop assistant (yellow apron)', role='employee', business='spaza / retail',
    corrected_from=dict(id='anim.customer_walk_g', previous_label='customer', reason='yellow apron + name tag; same costume as the idle/action shop assistant'),
    description='Young woman, curly hair, yellow apron with green trim, jeans, dark sneakers; holds a card terminal in idle/action.',
    states=dict(walk=walk_state('anim.customer_walk_g', CAST_B_NOTE), idle=idle_state('shop_assistant'), business_actions=action_state('shop_assistant'), sit=SIT),
    link_confidence='confirmed-visual')
add(id='emp_kota_cook', name='Kota cook (blue apron, white cap)', role='employee', business='kota takeaway',
    description='Heavy-set man, white cap, cream tee, worn blue-grey apron, jeans; spatula and kota in idle/action.',
    states=dict(walk=walk_state('anim.employee_walk', CAST_B_NOTE), idle=idle_state('kota_cook'), business_actions=action_state('kota_cook'), sit=SIT),
    link_confidence='confirmed-visual')
add(id='emp_barber', name='Barber (black tee and apron)', role='employee', business='barber shop',
    description='Man with fade and beard, black tee, black tool apron, joggers; clippers and comb.',
    states=dict(walk=walk_state('anim.barber_walk', CAST_B_NOTE), idle=idle_state('barber'), business_actions=action_state('barber'), sit=SIT),
    link_confidence='confirmed-visual')
add(id='emp_car_wash_attendant', name='Car wash attendant (blue apron, yellow boots)', role='employee', business='car wash',
    corrected_from=dict(id='anim.customer_walk_i', previous_label='customer', reason='blue apron, rubber gloves, yellow boots; same costume as the idle/action attendant'),
    description='Man in cap, navy tee, blue waterproof apron, gloves, yellow boots; pressure hose and sponge.',
    states=dict(walk=walk_state('anim.customer_walk_i', CAST_B_NOTE), idle=idle_state('car_wash_attendant'), business_actions=action_state('car_wash_attendant'), sit=SIT),
    link_confidence='confirmed-visual')
add(id='emp_hair_stylist', name='Hair stylist (African-print top, black apron)', role='employee', business='hair salon',
    description='Woman with braided updo, African-print blouse, black apron, black trousers; spray bottle and comb.',
    states=dict(walk=walk_state('anim.stylist_walk', CAST_B_NOTE), idle=idle_state('hair_stylist'), business_actions=action_state('hair_stylist'), sit=SIT),
    link_confidence='confirmed-visual')

# ── Employees: cast A (batch 1 static) and the second cook single — different people, no animation ──────
for label, nm, desc, biz in [
    ('shop_attendant', 'Shop attendant (green apron, elder)', 'Older woman, patterned headwrap, green apron over print dress.', 'spaza / retail'),
    ('kota_cook', 'Kota cook (cap, striped apron)', 'Man in dark cap and striped apron, holding a kota and spatula.', 'kota takeaway'),
    ('barber', 'Barber (brown apron)', 'Man with fade, brown leather apron, clippers and comb.', 'barber shop'),
    ('car_wash_attendant', 'Car wash attendant (blue overalls, hat)', 'Man in cap, blue overalls, yellow gloves, hose and sponge.', 'car wash'),
    ('hair_stylist', 'Hair stylist (braids, black apron)', 'Woman with long braids, black apron, jeans, comb and clipper.', 'hair salon')]:
    add(id='emp_static_' + label, name=nm, role='employee', business=biz, description=desc,
        states=dict(static=static_from_sheet(label, 'char.employees')), link_confidence='static-only',
        note='Different person from the animated %s: costume differs, so none of the walk/idle/action sheets are assigned.' % label.replace('_', ' '))
add(id='emp_kota_cook_2', name='Kota cook (KASI KOTA apron)', role='employee', business='kota takeaway',
    description='Man in black cap and black "KASI KOTA" apron, holding a kota and tongs.',
    states=dict(static=static_state(singles['kota_cook_2'], 'char.employee.kota_cook_2') | dict(source_file=singles['kota_cook_2']['source'])),
    link_confidence='static-only', note='Not the same cook as emp_kota_cook (cap, apron and build differ).')

# ── Customers: walkers ───────────────────────────────────────────────────────────────────────────────
def cwalk(i, sid, name, role, desc, extra=None, **k):
    c = dict(id=i, name=name, role=role, description=desc, states=dict(walk=walk_state(sid, 'Single sheet: every frame depicts this character.')), link_confidence='confirmed-same-sheet')
    c.update(k)
    if extra:
        c['states'].update(extra)
    chars.append(c)

cwalk('cus_bucket_hat_rainbow', 'anim.customer_walk_a', 'Shopper (bucket hat, rainbow jacket)', 'customer', 'Young adult, beige bucket hat, pastel rainbow hooded jacket, shopping bags.')
cwalk('cus_gogo_brown_shawl', 'anim.customer_walk_b', 'Gogo (brown shawl, walking stick)', 'customer', 'Elderly woman, patterned headscarf, brown shawl, walking stick and basket.')
cwalk('cus_mother_child', 'anim.customer_walk_c', 'Mother and child (group)', 'customer', 'Woman in orange headwrap with shopping bag holding a toddler\'s hand. One sprite = two figures.',
      note='Group sprite: anchor and height are the mother\'s; the child shares the frame.')
cwalk('cus_schoolgirl', 'anim.customer_walk_d', 'Learner (navy uniform, backpack)', 'customer', 'Schoolgirl with braids, navy blazer and pleated skirt, grey backpack, exercise book.')
cwalk('cus_courier', 'anim.customer_walk_e', 'Courier (denim jacket, parcels)', 'customer', 'Young man in denim jacket and chinos carrying parcels and a clipboard.',
      suggested_use='delivery / courier visitor; not a shopper archetype')
cwalk('cus_khaki_hat_floral', 'anim.customer_walk_f', 'Man (khaki hat, floral shirt, satchel)', 'customer', 'Man in khaki bucket hat, cream floral shirt, cargo trousers, cross-body satchel.',
      possible_matches=[dict(other='char.customer.driver_lunch', confidence='probable (hat, shirt, trousers match); NOT yet assigned - owner to confirm')])
cwalk('cus_businesswoman', 'anim.customer_walk_h', 'Businesswoman (navy suit, brown handbag)', 'customer', 'Woman with short natural hair, navy suit, tan handbag, phone.')
cwalk('cus_construction_worker', 'anim.customer_walk_j', 'Construction worker (yellow hard hat)', 'customer', 'Man in yellow hard hat, orange hi-vis vest, jeans, rolled plans.',
      possible_matches=[dict(other='char.customer.worker_food', confidence='probable (hard hat, vest, jeans match); NOT yet assigned - owner to confirm')],
      suggested_use='customer, or contractor visual for the construction build state')
cwalk('cus_varsity_bucket_hat', 'char.walk_a', 'Youth (green varsity jacket, patterned bucket hat)', 'customer', 'Teen in patterned bucket hat, green and yellow varsity jacket, rolled jeans, colourful sneakers. Batch-1 art style (outlined).',
      note='Batch-1 sheet; style differs from batch-2 walkers.')

# ── Customers: static singles and batch-1 static sheet (no animation) ──────────────────────────────
for lab, nm, desc in [
    ('delivery_collector', 'Delivery collector (bucket hat, teal jacket)', 'Man in bucket hat, teal/yellow jacket, phone and package.'),
    ('driver_lunch', 'Driver buying lunch (khaki hat)', 'Man in khaki bucket hat, cream floral shirt, cargo trousers, holding lunch.'),
    ('kota_buyer_hat', 'Kota buyer (green camo hat and jacket)', 'Man in camo bucket hat and green jacket carrying a kota.'),
    ('parent_food', 'Parent buying food (doek, orange skirt)', 'Woman in orange head wrap, navy top, patterned skirt, bread bag and cola bottle.'),
    ('student_kota', 'Student buying kota (navy blazer)', 'Boy in navy blazer and tie, backpack, holding a kota.'),
    ('worker_food', 'Worker buying food (hard hat)', 'Man in yellow hard hat, orange vest, tool belt, holding lunch.'),
    ('professional_kota', 'Young professional (blazer, kota bag)', 'Man in navy blazer and chinos with phone and takeaway bag.')]:
    c = dict(id='cus_static_' + lab, name=nm, role='customer', description=desc,
             states=dict(static=static_state(singles[lab], 'char.customer.' + lab) | dict(source_file=singles[lab]['source'])), link_confidence='static-only')
    if lab == 'driver_lunch':
        c['possible_matches'] = [dict(other='cus_khaki_hat_floral', confidence='probable; NOT yet assigned - owner to confirm')]
    if lab == 'worker_food':
        c['possible_matches'] = [dict(other='cus_construction_worker', confidence='probable; NOT yet assigned - owner to confirm')]
    chars.append(c)
for lab, nm, desc in [
    ('student', 'Student (green blazer)', 'Boy in green blazer and tie, backpack, books.'),
    ('businesswoman', 'Businesswoman (braids, navy suit)', 'Woman with long braids, navy suit, tan bag, phone.'),
    ('mother_and_child', 'Mother and child (static)', 'Woman in patterned dress with shopping bag and a toddler in yellow tee.'),
    ('man_bucket_hat', 'Man (bucket hat, floral shirt)', 'Man in beige bucket hat, floral shirt, jeans, keys.'),
    ('young_man_cap_tablet', 'Young man (cap, tablet)', 'Young man in cap and varsity jacket with tablet and satchel.'),
    ('construction_worker', 'Worker (hi-vis, white hard hat)', 'Man in white hard hat, blue hi-vis coverall, gloves, plans.'),
    ('gogo_elder', 'Gogo (blue dress, stick)', 'Elderly woman, blue headscarf and dress, beige cardigan, stick and handbag.'),
    ('teen_shopper', 'Teen shopper (black bucket hat)', 'Teen in black bucket hat, bomber jacket, cargo trousers, shopping bags.')]:
    chars.append(dict(id='cus_static_b1_' + lab, name=nm, role='customer', description=desc,
                      states=dict(static=static_from_sheet(lab, 'char.customers')), link_confidence='static-only',
                      note='Batch-1 static cast: none of these match a batch-2 walker (checked costume by costume), so they have no walk cycle.'))

out = dict(
    version=1,
    reference=dict(height_px=W['reference_height_px'], space='S1: pixel scale of the batch-1 spaza L1 building (door ~380 px; adult ~0.85 x door)',
                   runtime_scale=W['runtime_scale'], rule='runtime_factor = scale_factor x runtime_scale; matches the exported building scale of 0.5'),
    id_corrections=[
        dict(old_id='anim.customer_walk_g', new_character='emp_shop_assistant', role='employee', was='customer'),
        dict(old_id='anim.customer_walk_i', new_character='emp_car_wash_attendant', role='employee', was='customer')],
    unlinked_sources=[dict(source_sheet_id='anim.sitting', reason=S['flagged'][0]['problem'])],
    characters=chars)
json.dump(out, open(PIPE + 'character-manifest.json', 'w'), indent=1)
log_step('character-manifest', [dict(op='write-manifest', inputs=[PIPE + 'character-measurements.json', PIPE + 'character-measurements-static.json'],
                                     outputs=[PIPE + 'character-manifest.json'], result='%d characters' % len(chars))])

# ── docs ───────────────────────────────────────────────────────────────────
def row(c):
    st = c['states']
    anim = ', '.join(k for k in st if k != 'static' and st[k].get('status') != 'MANUAL')
    ref = st.get('walk') or st.get('static')
    sf = ref.get('scale_factor')
    return '| `%s` | %s | %s | %s | %s | %s |' % (c['id'], c['name'], c['role'], anim or 'static only', sf if sf is not None else '-', c['link_confidence'])

L = ['# Character manifest', '',
     'Generated by `tools/asset-audit/p2-character-manifest.py` from `art-pipeline/character-manifest.json`. Measurements: `art-pipeline/character-measurements*.json`.', '',
     '## Reference scale', '',
     '- All characters are scaled to a figure height of **%d px in "S1 space"**, the pixel scale of the batch-1 spaza L1 building (its door is about 380 px tall; an adult is about 0.85 x a door).' % W['reference_height_px'],
     '- `scale_factor` brings a source sprite to S1 space. `runtime_factor = scale_factor x 0.5`, the same 0.5 used for the exported buildings, so characters and buildings share one scale.',
     '- Source figure heights differ enormously (walk sheets about 320-480 px, batch-1 static about 700-1060 px, singles about 1740-1900 px), hence scale factors from 0.17 to 1.0. These are measured values; the art was not redrawn.',
     '- Height is measured from the top of the head to the ground baseline. Baseline = centre of the baked ground-shadow ellipse where one exists, otherwise the bottom of the feet.',
     '- Whether the final in-game scale (S1 x 0.5 is about 162 px tall) suits the 64 px tile grid is a rendering decision for the first integration milestone.', '',
     '## Identity corrections', '',
     '| Source id | Was labelled | Correct identity | Evidence |', '|---|---|---|---|',
     '| `anim.customer_walk_g` | customer | **employee**: `emp_shop_assistant` | Yellow apron with green trim and name tag, identical to the shop assistant in the idle and action sheets. |',
     '| `anim.customer_walk_i` | customer | **employee**: `emp_car_wash_attendant` | Blue waterproof apron, gloves and yellow boots, identical to the car wash attendant in the idle and action sheets. |', '',
     'Original filenames are untouched; the character manifest carries the corrected identity.', '',
     '## Two employee casts', '',
     'The batch-1 static employee sheet and the batch-2 animated employees are **different people** (different aprons, hair, builds). The five animated employees (walk, idle and business-action sheets) are one consistent cast. The batch-1 static five have no animation. Animations are attached only where the costume matches.', '',
     '## Characters (%d)' % len(chars), '',
     '| id | Name | Role | Animation states | Scale factor | Link confidence |', '|---|---|---|---|---|---|'] + [row(c) for c in chars] + ['']

L += ['## Walk sheets', '',
      '| Character | Source file (short) | Frames | Frame (source px) | Height (px) | Baseline | Scale | Side rows face (row 3 / row 4) |', '|---|---|---|---|---|---|---|---|']
for c in chars:
    w = c['states'].get('walk')
    if not w:
        continue
    f = w['side_facing_review']
    L.append('| `%s` | `%s` | %d (%s) | %dx%d | %.0f | %s | %s | %s / %s%s |' % (
        c['id'], os.path.basename(w['source_file'])[:34], w['frames_total'], w['grid'], w['frame_size_source_px'][0], w['frame_size_source_px'][1],
        w['character_height_source_px'], w['ground_baseline'], w['scale_factor'], f['row3_or_group1'], f['row4_or_group2'], '  (needs manual check)' if f['status'].startswith('needs') else ''))
L += ['',
      '**Direction and animation type.** All walk sheets are 4-screen-direction cycles: row 1 front (towards camera), row 2 back, rows 3 and 4 side views (`employee_walk` has 3 rows: the side row holds two 4-frame groups). They are not isometric 8-direction sheets. In most sheets both side rows face the **same** way, so the opposite side needs mirroring; five sheets (`b`, `d`, `f`, stylist and the two groups of `employee_walk`) show genuinely opposite sides. `L`/`R` is the direction the face points, from a one-frame visual check per row; per-frame facing is not reliable on these AI-generated sheets (`customer_walk_g` row 4 mixes both) so side-clip direction must be confirmed manually before engine use. Automatic detection was tried and rejected as unreliable.', '',
      'Clips are named by source row (`S`, `N`, `side_row3`, `side_row4`) so nothing is mislabelled. Frames: `art-pipeline/frames/<source stem>/<clip>/NN.png`; repacked sheets: `art-pipeline/spritesheets/<source stem>__walk.png` (rows = clips in order S, N, side rows; columns = frames). Each sheet has one uniform cell and one anchor (the ground point).', '',
      '## Idle, action and sitting sheets', '',
      '- **Idle** (`anim.employees_idle`): front-facing gesture loops, 2-4 frames per role (shop assistant 4, cook 3, barber 3, car wash 2, stylist 3). Scale per role from its own figure height.',
      '- **Business actions** (`anim.business_actions`): 5 roles x 4 waist-up poses (e.g. tap terminal, grill, clip, spray hose, comb). Busts have no feet baseline, so no height-based scale; they are for UI or overlay use.',
      '- **Sitting** (`anim.sitting`): **not cut**. The sheet has baked tile borders, uneven tile widths (3 tiles in the left half, 4 in the right, some tiles holding two figures). It shows a stand, crouch and sit sequence for the same five employee roles and needs manual slicing.', '',
      '## Possible cross-sheet matches (unconfirmed, not applied)', '',
      '- `cus_khaki_hat_floral` (walk f) and `cus_static_driver_lunch`: khaki bucket hat, cream floral shirt, cargo trousers.',
      '- `cus_construction_worker` (walk j) and `cus_static_worker_food`: yellow hard hat, orange vest, jeans.',
      'If you confirm either pair, the static portrait can inherit the walk cycle; until then they stay separate.', '',
      '## Not matched', '',
      '- Batch-1 static customers (8) match no walker. The schoolgirl, businesswoman, mother, gogo and construction worker walkers are different people from the static student, businesswoman, mother, gogo and worker.',
      '- `student_kota` (boy), `professional_kota` (man), `parent_food`, `kota_buyer_hat`, `delivery_collector` have no walk cycle.',
      '- Group sprite `cus_mother_child` is one two-figure sprite; it cannot be split into separate characters without new art.', '',
      '## Needs manual attention', '',
      '- Confirm side-row facing for all walk sheets (especially `emp_shop_assistant` row 4).',
      '- Cut `anim.sitting` by hand.',
      '- Baked ground shadows remain in the art for 7 of the 14 walk sheets and all static figures; they are consistent within a sheet but differ in colour between sheets.',
      '- The two cooks, and the two employee casts, need an owner decision on which cast the game uses per role.', '']
open('docs/CHARACTER_MANIFEST.md', 'w').write('\n'.join(L))
print(len(chars), 'characters;', 'docs/CHARACTER_MANIFEST.md written')

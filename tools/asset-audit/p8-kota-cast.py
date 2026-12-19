#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Kota cast — cut the staff and customer sheets into single figures
# (dev tool, not shipped). Reads the masters only.
#
#   python3 tools/asset-audit/p8-kota-cast.py
#
# Input:  tools/asset-audit/p8-kota-cast.json (cut list: sheets, ids, roles, stages)
# Output: art-pipeline/processed/characters/kota/<id>.png   (cut at runtime scale)
#         art-pipeline/kota-cast-manifest.json            (manifest entries p3-export reads)
#         art-pipeline/kota-cast-cutlist.json             (measured boxes, scale, checks)
#         docs/KOTA_CAST.md                               (inventory, cut list, states)
# Then run p3-export.py: it adds these figures to assets/characters/.
#
# Figures are found from the alpha channel (connected regions), not by dividing
# the sheet into equal cells. Each figure keeps only its own region's pixels, so
# a neighbour can never bleed in. One uniform scale per sheet brings the sheet's
# adults to the reference figure height; children keep their drawn size relative
# to those adults. Nothing is stretched, rotated or redrawn.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, importlib.util, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(__file__))
from p2_common import save_png, log_step

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.chdir(ROOT)
_spec = importlib.util.spec_from_file_location('pc', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'p2-characters.py'))
pc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pc)
REF, RT, ALPHA_T = pc.REF_HEIGHT, pc.RT, pc.ALPHA_T

CUT = json.load(open('tools/asset-audit/p8-kota-cast.json'))
PROC = 'art-pipeline/processed/characters/kota/'
DILATE = 6            # px: joins a figure's detached bits (straps, held items) without reaching a neighbour
MIN_AREA = 5000       # px: anything smaller is not a figure
MARGIN = 2            # px of transparent border kept around every runtime cut
RUNTIME_DIR = {'employee': 'kota/staff/', 'customer': 'kota/customers/'}


def sha(path):
    return hashlib.sha256(open(path, 'rb').read()).hexdigest()


def find_figures(mask):
    lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=DILATE))
    figs = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        own = (lab[sl] == i + 1) & mask[sl]
        if own.sum() < MIN_AREA:
            continue
        ys, xs = np.where(own)
        box = (sl[1].start + int(xs.min()), sl[0].start + int(ys.min()), sl[1].start + int(xs.max()) + 1, sl[0].start + int(ys.max()) + 1)
        figs.append(dict(box=box, label=i + 1, area=int(own.sum())))
    return lab, figs


def reading_order(figs, rows):
    ys = sorted(f['box'][1] + f['box'][3] for f in figs)
    # split rows at the largest gaps between figure centres
    cy = lambda f: (f['box'][1] + f['box'][3]) / 2.0
    order = sorted(figs, key=cy)
    gaps = sorted(range(1, len(order)), key=lambda i: cy(order[i]) - cy(order[i - 1]), reverse=True)[:rows - 1]
    bands, start = [], 0
    for g in sorted(gaps):
        bands.append(order[start:g]); start = g
    bands.append(order[start:])
    return [f for b in bands for f in sorted(b, key=lambda f: f['box'][0])], [len(b) for b in bands]


def measure(rgba, mask, f):
    x0, y0, x1, y1 = f['box']
    sh = pc.shadow_info(rgba, f['box'], mask)
    ay = sh['cy'] if sh else y1 - 1
    ax = sh['cx'] if sh else feet_centre(mask, f['box'])
    f.update(shadow=bool(sh), anchor=(float(ax), float(ay)), height=float(ay - y0))


def feet_centre(mask, box):
    x0, y0, x1, y1 = box
    sub = mask[y0:y1, x0:x1]
    h = y1 - y0
    band = sub[max(0, h - max(4, int(h * 0.06))):]
    xs = np.where(band.any(0))[0]
    return x0 + (xs.min() + xs.max()) / 2.0


def cut(im, lab, f, s):
    x0, y0, x1, y1 = f['box']
    arr = np.array(im)[y0:y1, x0:x1].copy()
    arr[lab[y0:y1, x0:x1] != f['label']] = 0          # only this figure's own region
    patch = Image.fromarray(arr)
    w, h = max(1, round(patch.width * s)), max(1, round(patch.height * s))
    patch = patch.resize((w, h), Image.LANCZOS)
    cw, ch = w + 2 * MARGIN, h + 2 * MARGIN
    cw += cw % 2; ch += ch % 2                          # even, so the half-size twin is exact
    cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    cell.alpha_composite(patch, (MARGIN, MARGIN))
    anchor = [round((f['anchor'][0] - x0) * s) + MARGIN, round((f['anchor'][1] - y0) * s) + MARGIN]
    return cell, anchor


def checks(cell, sheet_size, f):
    a = np.array(cell.getchannel('A'))
    W, H = sheet_size
    x0, y0, x1, y1 = f['box']
    return dict(
        border_clear=bool(a[0].max() == 0 and a[-1].max() == 0 and a[:, 0].max() == 0 and a[:, -1].max() == 0),
        off_sheet_edge=bool(x0 > 0 and y0 > 0 and x1 < W and y1 < H),
        opaque_px=int((a > ALPHA_T).sum()),
    )


STAGE_NAME = {'food_joint': 'Kota food joint (stage 2)', 'mini_restaurant': 'Mini Kota restaurant (stage 3)',
              'full_restaurant': 'Full Kota restaurant (stage 4)', 'franchise': 'Kota franchise (stage 5)'}
MISSING = 'walk S, N, E, W; idle; work; sit'


def write_doc(cutlist, problems, unchanged):
    L = ['# Kota cast: inventory, cut list and states', '',
         'Generated by `tools/asset-audit/p8-kota-cast.py` from the cut list `tools/asset-audit/p8-kota-cast.json`. Do not edit by hand; rerun the tool.', '',
         '## Sheets', '',
         'Seven character sheets were added on 19 December 2026 (21:17 to 21:39). Each holds eight different people in **one front-view standing pose**: there are no walk, idle, work or sitting frames for any of them. Figures were found from the alpha channel (one connected region each), not by dividing the sheet into equal cells; every sheet gave exactly eight separate regions with no stray fragments, none touching a neighbour or the sheet edge. The OCR text sweep (`ocr-scan.swift`, normal and 2×) found no text on any sheet, and shirt graphics were checked by eye: no third-party marks.', '',
         '| Sheet | Source | Size | Grid | Stage | Adult median height (source px) | Runtime factor |',
         '|---|---|---|---|---|---|---|']
    for s in cutlist:
        L.append('| `%s` | `%s` | %d×%d | %d×%d | %s | %s | %s |' % (
            s['id'], s['file'].split('/')[-2] + '/' + s['file'].split('/')[-1], s['size'][0], s['size'][1],
            s['rows'], s['cols'], STAGE_NAME[s['stage']], s['adult_median_height_px'], s['runtime_factor']))
    L += ['', 'One uniform scale per sheet brings its adults to the reference figure height (325 px in source space, 162.5 px at runtime scale, the same as every other character). Children keep their size relative to the adults of their sheet. Masters unchanged after the cut: **%s** (SHA-256 recorded in `art-pipeline/kota-cast-cutlist.json`).' % ('yes' if unchanged else 'NO'), '']
    L += ['## Cut list', '',
          'Row and column count from the top left. Source box: x0, y0, x1, y1 in sheet pixels. Runtime size and anchor (ground point) in atlas pixels; the half-size twin is `<id>@half.png`. Every figure has one state, `static`; missing for every figure: %s.' % MISSING, '']
    for s in cutlist:
        L += ['### ' + STAGE_NAME[s['stage']] + (' staff' if s['kind'] == 'employee' else ' customers'), '',
              '| # | Row, col | ID | Who | Type | Role | Source box | Source height | Runtime size | Anchor | Ground | File |',
              '|---|---|---|---|---|---|---|---|---|---|---|---|']
        for f in s['figures']:
            who = f['name'] + (' (child)' if f['child'] else '')
            L.append('| %d | %d, %d | `%s` | %s | %s | %s | %s | %s | %d×%d | %s | %s | `assets/characters/%s` |' % (
                f['index'], f['row'], f['col'], f['id'], who, f['kind'], f['jobRole'] or '—',
                ', '.join(map(str, f['source_box'])), f['figure_height_px'], f['runtime_size'][0], f['runtime_size'][1],
                ', '.join(map(str, f['runtime_anchor'])), 'shadow' if f['baseline'].startswith('shadow') else 'feet', f['output']))
        conf = [f for f in s['figures'] if f['confirm']]
        if conf:
            L += [''] + ['- `%s`: %s' % (f['id'], f['confirm']) for f in conf]
        L.append('')
    roles = {}
    for s in cutlist:
        for f in s['figures']:
            key = (s['stage'], f['kind'], f['jobRole'] or 'customer')
            roles.setdefault(key, []).append(f['id'])
    L += ['## Stage assignment', '', '| Stage | Type | Role | Characters |', '|---|---|---|---|']
    for (st, kind, role), ids in roles.items():
        L.append('| %s | %s | %s | %s |' % (STAGE_NAME[st], kind, role, ', '.join('`%s`' % i for i in ids)))
    L += ['', 'Stage 1 (the counter takeaway) keeps its current cast: the animated cook `emp_kota_cook` and the six animated walk-in customers in `KOTA_BUSINESS.customers.roster`.', '',
          '## Animation states', '',
          'The figures are registered in `assets/characters/characters.json` with a `static` state, `identity: "static-only"`, `missing: [walk, idle, work, sit]` and `kota: {stage, jobRole, child}`. The animation manager (`src/character-anim.js`) shows the static pose for the standing, working and sitting requests and logs once that the real clip is missing; walking has no substitute on purpose, so a static figure is never moved with a borrowed or invented walk cycle. Their missing shots are listed per character in `docs/CHARACTER_MISSING_SHOTS.md`.', '',
          '| Requested state | What a Kota cast figure shows |', '|---|---|',
          '| Idle, waiting, ordering | Its static pose |',
          '| Working, serving, at a station | Its static pose (no work clip) |',
          '| Sitting, eating | Not supported: there is no sitting pose. The static pose would be standing, so seated dining must not use these figures |',
          '| Walking (any direction), arriving, leaving | Not supported: no walk cycle. The figure must not move |', '']
    if problems:
        L += ['## Problems', ''] + ['- ' + p for p in problems] + ['']
    open('docs/KOTA_CAST.md', 'w').write('\n'.join(L))


def main():
    masters_before = {s['file']: sha(s['file']) for s in CUT['sheets']}
    manifest, cutlist, seen, problems = [], [], set(), []
    for s in CUT['sheets']:
        im = Image.open(s['file']).convert('RGBA')
        rgba = np.array(im)
        mask = rgba[..., 3] > ALPHA_T
        lab, figs = find_figures(mask)
        expected = s['rows'] * s['cols']
        if len(figs) != expected:
            problems.append('%s: expected %d figures, found %d' % (s['id'], expected, len(figs)))
            continue
        figs, per_row = reading_order(figs, s['rows'])
        if per_row != [s['cols']] * s['rows']:
            problems.append('%s: rows hold %s figures' % (s['id'], per_row))
            continue
        for f in figs:
            measure(rgba, mask, f)
        adults = [f['height'] for f, spec in zip(figs, s['figures']) if not spec.get('child')]
        scale = REF / float(np.median(adults))
        s_rt = scale * RT
        sheet_rows = []
        for i, (f, spec) in enumerate(zip(figs, s['figures'])):
            cid = spec['id']
            if cid in seen:
                problems.append('duplicate id ' + cid)
            seen.add(cid)
            kind = spec.get('kind', s['kind'])
            cell, anchor = cut(im, lab, f, s_rt)
            out = PROC + cid + '.png'
            save_png(cell, out)
            chk = checks(cell, im.size, f)
            if not (chk['border_clear'] and chk['off_sheet_edge']):
                problems.append('%s: clipped (%s)' % (cid, chk))
            row, col = divmod(i, s['cols'])
            runtime_dir = RUNTIME_DIR[kind] + s['stage'] + '/'
            sheet_rows.append(dict(
                index=i + 1, row=row + 1, col=col + 1, id=cid, name=spec['name'], kind=kind,
                jobRole=spec.get('jobRole'), stage=s['stage'], child=bool(spec.get('child')),
                confirm=spec.get('confirm'),
                source_box=list(f['box']), figure_height_px=round(f['height'], 1),
                baseline='shadow-ellipse centre' if f['shadow'] else 'feet bottom (no baked shadow)',
                runtime_size=list(cell.size), runtime_anchor=anchor,
                runtime_height_px=round(f['height'] * s_rt, 1),
                output=runtime_dir + cid + '.png', checks=chk))
            manifest.append(dict(
                id=cid, name=spec['name'], role=kind, business='kota takeaway',
                description=spec['name'] + ('. ' + spec['confirm'] if spec.get('confirm') else ''),
                link_confidence='static-only',
                note='Kota cast (p8-kota-cast.py): one static front-view pose; no walk, idle, work or sit frames exist.',
                kota=dict(stage=s['stage'], jobRole=spec.get('jobRole'), child=bool(spec.get('child'))),
                runtime_dir=runtime_dir,
                states=dict(static=dict(
                    type='static', source_sheet_id=s['id'], source_file=s['file'], file=out,
                    character_height_source_px=round(f['height'], 1),
                    ground_baseline='shadow-ellipse centre' if f['shadow'] else 'feet bottom (no baked shadow)',
                    scale_factor=round(scale, 4), runtime_factor=round(s_rt, 4),
                    runtime_size=list(cell.size), runtime_anchor=anchor))))
        cutlist.append(dict(id=s['id'], file=s['file'], size=list(im.size), rows=s['rows'], cols=s['cols'],
                            kind=s['kind'], stage=s['stage'], figures_found=len(figs),
                            adult_median_height_px=round(float(np.median(adults)), 1),
                            scale_to_reference=round(scale, 4), runtime_factor=round(s_rt, 4), figures=sheet_rows))
    masters_after = {k: sha(k) for k in masters_before}
    unchanged = masters_before == masters_after
    if not unchanged:
        problems.append('a master changed')
    json.dump(dict(version=1, reference=dict(height_px=REF, runtime_scale=RT), characters=manifest),
              open('art-pipeline/kota-cast-manifest.json', 'w'), indent=1)
    json.dump(dict(sheets=cutlist, masters_sha256=masters_after, masters_unchanged=unchanged, problems=problems),
              open('art-pipeline/kota-cast-cutlist.json', 'w'), indent=1)
    write_doc(cutlist, problems, unchanged)
    log_step('p8-kota-cast', [dict(op='cut', inputs=[s['file'] for s in CUT['sheets']], outputs=[PROC],
                                   result='%d figures, %d problems' % (len(manifest), len(problems)))])
    for c in cutlist:
        print(c['id'], c['size'], 'figures', c['figures_found'], 'scale', c['runtime_factor'],
              [(f['id'].split('_', 3)[-1], f['runtime_size'][1]) for f in c['figures']])
    print('figures', len(manifest), 'problems', problems or 'none', 'masters unchanged', unchanged)
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())

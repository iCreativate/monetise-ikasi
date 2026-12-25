#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 3b — static characters, idle / action sheets (dev tool)
#
# Static singles and the two batch-1 sheets are cut per figure; the idle and
# business-action sheets are cut per role. Everything is measured against the
# same reference height as the walk sheets (p2-characters.py). The 'sitting'
# sheet has baked tile borders and uneven tiles; it is flagged for manual work
# rather than cut unreliably.
# ═══════════════════════════════════════════════════════════════════════════
import importlib.util, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *
spec = importlib.util.spec_from_file_location('pc', os.path.join(os.path.dirname(__file__), 'p2-characters.py'))
pc = importlib.util.module_from_spec(spec); spec.loader.exec_module(pc)
REF, RT, ALPHA_T = pc.REF_HEIGHT, pc.RT, pc.ALPHA_T

def figure_from_box(im, rgba, mask, box):
    sh = pc.shadow_info(rgba, box, mask)
    x0, y0, x1, y1 = box
    ay = sh['cy'] if sh else y1 - 3
    ax = sh['cx'] if sh else (x0 + x1) / 2.0
    return dict(box=box, shadow=sh, anchor_x=ax, anchor_y=ay, top=y0, height=ay - y0)

def cut(im, mask, f, scale, name_path):
    x0, y0, x1, y1 = f['box']
    m = np.zeros(mask.shape, bool); m[y0:y1, x0:x1] = True
    if f['box'] in REGIONS:
        lab, k = REGIONS[f['box']]
        m &= (lab == k)
    arr = np.array(im); arr[~m] = 0
    patch = Image.fromarray(arr).crop((x0, y0, x1, y1))
    s = scale * RT
    w, h = max(1, round(patch.width * s)), max(1, round(patch.height * s))
    out = patch.resize((w, h), Image.LANCZOS)
    save_png(out, name_path)
    return dict(file=name_path, size=[w, h], anchor=[round((f['anchor_x'] - x0) * s), round((f['anchor_y'] - y0) * s)])

REGIONS = {}   # box -> (label image, label id): lets a cut keep only its own figure's pixels

def components(mask, dil, min_area):
    lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=dil))
    objs = ndimage.find_objects(lab)
    out = []
    for i, sl in enumerate(objs):
        sub = (lab[sl] == i + 1) & mask[sl]
        if sub.sum() < min_area:
            continue
        ys, xs = np.where(sub)
        out.append((sl[1].start + int(xs.min()), sl[0].start + int(ys.min()), sl[1].start + int(xs.max()) + 1, sl[0].start + int(ys.max()) + 1))
        REGIONS[out[-1]] = (lab, i + 1)
    return out

def reading_order(boxes, tol):
    boxes = sorted(boxes, key=lambda b: (b[1] + b[3]) / 2)
    rows, cur = [], []
    for b in boxes:
        if cur and abs((b[1] + b[3]) / 2 - np.mean([(c[1] + c[3]) / 2 for c in cur])) > tol:
            rows.append(sorted(cur)); cur = []
        cur.append(b)
    if cur:
        rows.append(sorted(cur))
    return [b for r in rows for b in r]

def static_sheet(sid, nexpected, dil, tol, names):
    path = pc.src(sid)
    im, mask = pc.load_mask(path); rgba = np.array(im)
    boxes = reading_order(components(mask, dil, 20000), tol)
    stem = os.path.splitext(os.path.basename(path))[0]
    if len(boxes) != nexpected:
        return dict(sheet_id=sid, source=path, flagged='expected %d figures, found %d' % (nexpected, len(boxes))), []
    figs = []
    heights = []
    for b in boxes:
        f = figure_from_box(im, rgba, mask, b); heights.append(f['height']); figs.append(f)
    res = []
    for i, (f, nm) in enumerate(zip(figs, names)):
        scale = REF / f['height']
        o = cut(im, mask, f, scale, DIRS['processed'] + 'characters/%s__%02d_%s.png' % (stem, i + 1, nm))
        res.append(dict(index=i + 1, label=nm, source_box=list(f['box']), figure_height_px=round(f['height'], 1),
                        baseline='shadow-ellipse centre' if f['shadow'] else 'feet bottom (no baked shadow)',
                        scale_factor=round(scale, 4), runtime_factor=round(scale * RT, 4), **o))
    return dict(sheet_id=sid, source=path, source_size=list(im.size), figures=res), res

def static_single(sid, label):
    path = pc.src(sid)
    im, mask = pc.load_mask(path); rgba = np.array(im)
    ys, xs = np.where(mask)
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    f = figure_from_box(im, rgba, mask, box)
    scale = REF / f['height']
    stem = os.path.splitext(os.path.basename(path))[0]
    o = cut(im, mask, f, scale, DIRS['processed'] + 'characters/%s.png' % stem)
    return dict(sheet_id=sid, source=path, source_size=list(im.size), label=label, source_box=list(box),
                figure_height_px=round(f['height'], 1),
                baseline='shadow-ellipse centre' if f['shadow'] else 'feet bottom (no baked shadow)',
                scale_factor=round(scale, 4), runtime_factor=round(scale * RT, 4), **o)

def role_sheet(sid, kind, rows_cols, roles):
    # rows_cols: list of per-row column counts; roles: list of (role, row, c0, c1)
    path = pc.src(sid)
    im, mask = pc.load_mask(path); rgba = np.array(im)
    ys = np.where(mask.any(1))[0]; lo, hi = int(ys.min()), int(ys.max()) + 1
    nr = len(rows_cols)
    rcuts = pc.split_points(mask.sum(1), nr - 1, 60, lo, hi) if nr > 1 else []
    rb = [lo] + rcuts + [hi]
    cells = {}
    for r, spec_r in enumerate(rows_cols):
        nc, method = spec_r if isinstance(spec_r, tuple) else (spec_r, 'even')
        band = mask[rb[r]:rb[r + 1]]
        xs = np.where(band.any(0))[0]
        xlo, xhi = int(xs.min()), int(xs.max()) + 1
        if method == 'gaps':
            # irregular spacing: frames are separated by empty columns
            occ = band.any(0); groups = []; st = None
            for x, v in enumerate(occ):
                if v and st is None: st = x
                if not v and st is not None: groups.append([st, x]); st = None
            if st is not None: groups.append([st, len(occ)])
            merged = []
            for g in groups:
                if merged and g[0] - merged[-1][1] < 10: merged[-1][1] = g[1]
                else: merged.append(g)
            if len(merged) != nc:
                for c in range(nc): cells[(r, c)] = None
                continue
            cuts = [(merged[i][1] + merged[i + 1][0]) // 2 for i in range(nc - 1)]
        else:
            cuts = pc.split_points(band.sum(0), nc - 1, 40, xlo, xhi)
        cb = [xlo] + cuts + [xhi]
        for c in range(nc):
            sub = band[:, cb[c]:cb[c + 1]]
            if not sub.any():
                cells[(r, c)] = None; continue
            yy, xx = np.where(sub)
            cells[(r, c)] = (cb[c] + int(xx.min()), rb[r] + int(yy.min()), cb[c] + int(xx.max()) + 1, rb[r] + int(yy.max()) + 1, cb[c], cb[c + 1], rb[r], rb[r + 1])
    stem = os.path.splitext(os.path.basename(path))[0]
    out_roles = []
    for role, r, c0, c1 in roles:
        cs = [cells[(r, c)] for c in range(c0, c1) if cells.get((r, c))]
        if len(cs) != c1 - c0:
            out_roles.append(dict(role=role, flagged='missing cells')); continue
        fs = []
        for c in cs:
            box = c[:4]
            f = figure_from_box(im, rgba, mask, box) if kind == 'idle' else dict(box=box, shadow=None, anchor_x=(box[0] + box[2]) / 2.0, anchor_y=box[3], top=box[1], height=box[3] - box[1])
            f['cell'] = c[4:]
            fs.append(f)
        H = float(np.median([f['height'] for f in fs]))
        left = max(f['anchor_x'] - f['box'][0] for f in fs); right = max(f['box'][2] - f['anchor_x'] for f in fs)
        up = max(f['anchor_y'] - f['box'][1] for f in fs); down = max(f['box'][3] - f['anchor_y'] for f in fs)
        cw, ch = int(np.ceil(left + right)) + 12, int(np.ceil(up + down)) + 12
        ax, ay = int(round(left)) + 6, int(round(up)) + 6
        scale = REF / H if kind == 'idle' else None
        s = (scale if scale else 0.5) * RT
        ocw, och = max(1, round(cw * s)), max(1, round(ch * s))
        files = []
        for i, f in enumerate(fs):
            x0, y0, x1, y1 = f['box']
            m = np.zeros(mask.shape, bool); m[y0:y1, x0:x1] = True
            arr = np.array(im); arr[~m] = 0
            patch = Image.fromarray(arr).crop((x0, y0, x1, y1))
            cell = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
            cell.alpha_composite(patch, (int(round(ax - (f['anchor_x'] - x0))), int(round(ay - (f['anchor_y'] - y0)))))
            cell = cell.resize((ocw, och), Image.LANCZOS)
            p = DIRS['frames'] + '%s/%s/%02d.png' % (stem, role, i)
            save_png(cell, p); files.append(p)
        sheet = Image.new('RGBA', (ocw * len(files), och), (0, 0, 0, 0))
        for i, p in enumerate(files):
            sheet.alpha_composite(Image.open(p), (i * ocw, 0))
        sp = DIRS['spritesheets'] + '%s__%s.png' % (stem, role)
        save_png(sheet, sp)
        out_roles.append(dict(role=role, frames=len(files), source_row=r + 1, source_cols=[c0 + 1, c1],
                              figure_height_px=round(H, 1) if kind == 'idle' else None,
                              scale_factor=round(scale, 4) if scale else None,
                              scale_note=None if scale else 'waist-up bust; no feet baseline, so no height-based scale. Exported at 0.5 x runtime scale for UI/overlay use.',
                              cell=[ocw, och], anchor=[round(ax * s), round(ay * s)], spritesheet=sp, files=files,
                              baseline='shadow-ellipse centre / feet bottom' if kind == 'idle' else 'bottom edge of bust (cropped at waist)'))
    return dict(sheet_id=sid, source=path, source_size=list(im.size), kind=kind, roles=out_roles)

def main():
    entries, out = [], {}
    cust, _ = static_sheet('char.customers', 8, 3, 200,
                           ['student', 'businesswoman', 'mother_and_child', 'man_bucket_hat', 'young_man_cap_tablet', 'construction_worker', 'gogo_elder', 'teen_shopper'])
    emp, _ = static_sheet('char.employees', 5, 8, 200, ['shop_attendant', 'kota_cook', 'barber', 'car_wash_attendant', 'hair_stylist'])
    out['static_sheets'] = [cust, emp]
    singles = [('char.customer.delivery_collector', 'delivery_collector'), ('char.customer.driver_lunch', 'driver_lunch'),
               ('char.customer.kota_buyer_hat', 'kota_buyer_hat'), ('char.customer.parent_food', 'parent_food'),
               ('char.customer.student_kota', 'student_kota'), ('char.customer.worker_food', 'worker_food'),
               ('char.customer.professional_kota', 'professional_kota'), ('char.employee.kota_cook_2', 'kota_cook_2')]
    out['singles'] = [static_single(i, l) for i, l in singles]
    out['idle'] = role_sheet('anim.employees_idle', 'idle', [(7, 'gaps'), (8, 'even')],
                             [('shop_assistant', 0, 0, 4), ('kota_cook', 0, 4, 7), ('barber', 1, 0, 3), ('car_wash_attendant', 1, 3, 5), ('hair_stylist', 1, 5, 8)])
    out['actions'] = role_sheet('anim.business_actions', 'action', [4, 4, 4, 4, 4],
                                [('shop_assistant', 0, 0, 4), ('kota_cook', 1, 0, 4), ('barber', 2, 0, 4), ('car_wash_attendant', 3, 0, 4), ('hair_stylist', 4, 0, 4)])
    out['flagged'] = [dict(sheet_id='anim.sitting', source=pc.src('anim.sitting'),
                           problem='baked tile borders and uneven tile widths (3 tiles left half, 4 right half, some tiles hold two figures); not cut automatically. Manual slicing needed.')]
    json.dump(out, open(PIPE + 'character-measurements-static.json', 'w'), indent=1)
    for s in out['static_sheets']:
        print(s['sheet_id'], s.get('flagged') or [(f['label'], f['figure_height_px'], f['scale_factor']) for f in s['figures']])
    for s in out['singles']:
        print(s['label'], s['figure_height_px'], s['scale_factor'], s['baseline'])
    for k in ('idle', 'actions'):
        print(k, [(r['role'], r.get('frames'), r.get('figure_height_px'), r.get('flagged')) for r in out[k]['roles']])
    n = len(cust.get('figures', [])) + len(emp.get('figures', [])) + len(out['singles'])
    log_step('characters-static', [dict(op='cut+normalise', inputs=['batch-1/2 character sheets and singles'], outputs=[DIRS['processed'] + 'characters/'],
                                        result='%d static figures; idle %d roles; actions %d roles; sitting flagged manual' % (n, len(out['idle']['roles']), len(out['actions']['roles'])))])

if __name__ == '__main__':
    main()

#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 4 — building variant registration (dev tool, not shipped)
#
# Every business has a day image plus night / damaged / construction images
# that were generated separately and each fitted to its own canvas, so the
# same building differs by up to +-27 % in size between states. This script
# finds, for each state, the uniform scale s and translation that best map its
# silhouette onto the day image (silhouette IoU over a scale x translation
# search), then:
#   * records s, the ground anchor (bottom-centre of the day silhouette,
#     mapped into each state) and the IoU as a confidence,
#   * exports each state resampled so all states of a building share one pixel
#     scale and one anchor (originals untouched; no non-uniform stretch),
#   * writes an alignment overlay for visual verification.
# States stay separate files (switchable variants). Different buildings are
# NOT forced to the same size.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, sys
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

ALPHA_T = 24
RT = 0.5
B = ART + 'buildings/'

GROUPS = [
    # key, label, base path, base scale-space, states
    ('spaza', 'Spaza shop', B + 'spaza/level-1/Spaza Shop 1.png', 'S1',
     [('level-2', 'upgrade', B + 'spaza/level-2/Spaza Shop 2.png'), ('level-3', 'upgrade', B + 'spaza/level-3/Spaza Shop 3.png'),
      ('level-4', 'upgrade', B + 'spaza/level-4/Spaza Shop 4.png'),
      ('night', 'night', B + 'spaza/night/Create_building_night_state_9c3d514c_2K.png'),
      ('damaged', 'damaged', B + 'spaza/damaged/Creating_damaged_building_state_d07421f3_2K.png'),
      ('construction', 'construction', B + 'spaza/construction/Building_under_construction_with__b223c34c_2K.png'),
      ('variant-dark', 'alternative design', B + 'spaza/variants/Spaza_shop_game_asset_aba0ccd4_2K.png')]),
    ('barber-brick', 'Barber shop (brick)', B + 'barber-shop/Barber Shop.png', 'S1',
     [('night', 'night', B + 'barber-shop/night/Create_night_building_state_6af00f6a_2K.png'),
      ('damaged', 'damaged', B + 'barber-shop/damaged/Create_damaged_building_state_bcd6f2f2_2K.png'),
      ('construction', 'construction', B + 'barber-shop/construction/Building_under_construction_scaf__8d1e2e97_2K.png')]),
    ('barber-fresh-cuts', 'Fresh Cuts container barber', B + 'barber-shop/fresh-cuts-container/Create_container_barber_shop_bui__f076beb8_2K.png', 'provisional',
     [('night', 'night', B + 'barber-shop/fresh-cuts-container/night/Create_building_night_state_19f4efa2_2K.png'),
      ('damaged', 'damaged', B + 'barber-shop/fresh-cuts-container/damaged/Create_damaged_building_state_f8bba40f_2K.png'),
      ('construction', 'construction', B + 'barber-shop/fresh-cuts-container/construction/Creating_building_under_construc__9c9b3a5f_2K.png')]),
    ('car-wash', 'Car wash', B + 'car-wash/Car Wash.png', 'S1',
     [('night', 'night', B + 'car-wash/night/Create_building_night_state_fb6f6bc1_2K.png'),
      ('damaged', 'damaged', B + 'car-wash/damaged/Create_damaged_building_state_3d7594c8_2K.png'),
      ('construction', 'construction', B + 'car-wash/construction/Building_under_construction_1983a96e_2K.png')]),
    ('kota-shop', 'Kota shop', B + 'kota-shop/Kota Shop.png', 'S1',
     [('night', 'night', B + 'kota-shop/night/Create_building_night_state_79da1c36_2K.png'),
      ('damaged', 'damaged', B + 'kota-shop/damaged/Create_damaged_building_state_9fdd3afd_2K.png'),
      ('construction', 'construction', B + 'kota-shop/construction/Building_under_construction_scaf__f5ca8ae5_2K.png')]),
    ('salon', 'Hair salon', B + 'salon/Hair_salon_storefront.png', 'S1',
     [('night', 'night', B + 'salon/night/Create_building_night_state_c629e40b_2K.png'),
      ('damaged', 'damaged', B + 'salon/damaged/Create_damaged_building_state_4153f6ba_2K.png'),
      ('construction', 'construction', B + 'salon/construction/Building_under_construction_with__f1d418ce_2K.png')]),
    ('repairs-kiosk', 'Repairs kiosk', B + 'repairs-kiosk/Create_a_standalone_township_REPAIRS_749d194a_2K.png', 'provisional',
     [('night', 'night', B + 'repairs-kiosk/night/Create_building_night_state_ae9d8810_2K.png'),
      ('damaged', 'damaged', B + 'repairs-kiosk/damaged/Create_damaged_building_state_310dc4e2_2K.png'),
      ('construction', 'construction', B + 'repairs-kiosk/construction/Building_under_construction_scaf__a6a8bcc0_2K.png')]),
    ('shisha-nyama', 'Shisha nyama', B + 'shisha-nyama/Create_South_African_township_bu__7d34f671_2K.png', 'provisional',
     [('night', 'night', B + 'shisha-nyama/night/Building_night_lighting_design_9207fc7c_2K.png'),
      ('damaged', 'damaged', B + 'shisha-nyama/damaged/Create_damaged_building_state_44b9b630_2K.png'),
      ('construction', 'construction', B + 'shisha-nyama/construction/Building_under_construction_with__04f4bc19_2K.png')]),
]
SINGLES = [('taxi-rank', 'Taxi rank', B + 'taxi-rank/Create_modular_taxi_rank_asset_4604aab2_2K.png')] + \
          [('house-%d' % (i + 1), 'House %d' % (i + 1), p) for i, p in enumerate(sorted(
              os.path.join(B + 'houses', f) for f in os.listdir(B + 'houses') if f.endswith('.png')))]

def load(path):
    im = Image.open(path).convert('RGBA')
    m = np.array(im.getchannel('A')) > ALPHA_T
    ys, xs = np.where(m)
    return im, m, (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)

def small(mask, r):
    im = Image.fromarray((mask * 255).astype(np.uint8))
    return np.array(im.resize((max(1, int(mask.shape[1] * r)), max(1, int(mask.shape[0] * r))), Image.BILINEAR)) > 127

def best_shift(base, st, s, r):
    # all-translation overlap by FFT -> best IoU for state scaled by s on a mask grid of resolution r
    h, w = st.shape
    sm = np.array(Image.fromarray((st * 255).astype(np.uint8)).resize((max(1, round(w * s)), max(1, round(h * s))), Image.BILINEAR)) > 127
    ov = fftconvolve(base.astype(np.float32), sm[::-1, ::-1].astype(np.float32), mode='full')
    area = base.sum() + sm.sum() - ov
    iou = ov / np.maximum(area, 1)
    i, j = np.unravel_index(np.argmax(iou), iou.shape)
    return float(iou[i, j]), (j - (sm.shape[1] - 1), i - (sm.shape[0] - 1))

def register(bm, sm):
    # coarse
    r1 = 0.125
    b1, s1 = small(bm, r1), small(sm, r1)
    best = (0, 1.0, (0, 0))
    for s in np.arange(0.5, 2.001, 0.02):
        iou, sh = best_shift(b1, s1, s, r1)
        if iou > best[0]:
            best = (iou, float(s), sh)
    # refine
    r2 = 0.25
    b2, s2 = small(bm, r2), small(sm, r2)
    best2 = (0, best[1], (0, 0))
    for s in np.arange(best[1] - 0.04, best[1] + 0.0401, 0.004):
        iou, sh = best_shift(b2, s2, s, r2)
        if iou > best2[0]:
            best2 = (iou, float(s), sh)
    iou, s, sh = best2
    return iou, s, (sh[0] / r2, sh[1] / r2)

def fmt_conf(iou):
    return 'high' if iou >= 0.90 else 'medium' if iou >= 0.80 else 'low'

def export(im, box, scale_total, anchor_src, path):
    x0, y0, x1, y1 = box
    crop = im.crop(box)
    w, h = max(1, round(crop.width * scale_total)), max(1, round(crop.height * scale_total))
    out = crop.resize((w, h), Image.LANCZOS)
    save_png(out, path)
    return dict(file=path, size=[w, h], anchor=[round((anchor_src[0] - x0) * scale_total), round((anchor_src[1] - y0) * scale_total)])

def main():
    entries, manifest = [], dict(reference_space='S1 = pixel scale of the batch-1 spaza L1 building', runtime_scale=RT, buildings=[], standalone=[])
    for key, label, base_path, space, states in GROUPS:
        bim, bmask, bbox = load(base_path)
        bw, bh = bbox[2] - bbox[0], bbox[3] - bbox[1]
        ba = ((bbox[0] + bbox[2]) / 2.0, float(bbox[3]))          # ground anchor: bottom-centre of the day silhouette
        stem_b = os.path.basename(base_path)
        base_out = export(bim, bbox, RT, ba, PIPE + 'buildings/%s/day/%s' % (key, stem_b))
        rec = dict(id=key, name=label, scale_space=space,
                   scale_note=('batch-1 day image; shares the spaza L1 pixel scale (S1)' if space == 'S1' else
                               'batch-2 day image fitted to its own canvas: its scale relative to S1 is UNKNOWN (provisional 1.0)'),
                   day=dict(source=base_path, source_size=list(bim.size), bbox=list(bbox), width_px=bw, height_px=bh, anchor_source=[ba[0], ba[1]],
                            scale_to_base=1.0, runtime_scale=RT, **base_out), states=[])
        for sname, kind, p in states:
            sim, smask, sbox = load(p)
            iou, s, t = register(bmask, smask)
            # base anchor expressed in the state's own pixel space
            sa = ((ba[0] - t[0]) / s, (ba[1] - t[1]) / s)
            out = export(sim, sbox, s * RT, sa, PIPE + 'buildings/%s/%s/%s' % (key, sname, os.path.basename(p)))
            # how far the state's registered silhouette reaches beyond the day silhouette (scaffolding, debris)
            mx0, my0 = sbox[0] * s + t[0], sbox[1] * s + t[1]
            mx1, my1 = sbox[2] * s + t[0], sbox[3] * s + t[1]
            rec['states'].append(dict(
                name=sname, kind=kind, source=p, source_size=list(sim.size), bbox=list(sbox),
                width_px=sbox[2] - sbox[0], height_px=sbox[3] - sbox[1],
                scale_to_base=round(s, 4), translation_to_base=[round(t[0], 1), round(t[1], 1)], silhouette_iou=round(iou, 3), confidence=fmt_conf(iou),
                anchor_source=[round(sa[0], 1), round(sa[1], 1)], runtime_scale=round(s * RT, 4), registered_bbox_in_base=[round(mx0), round(my0), round(mx1), round(my1)],
                extends_beyond_day=dict(left=round(bbox[0] - mx0), top=round(bbox[1] - my0), right=round(mx1 - bbox[2]), bottom=round(my1 - bbox[3])), **out))
            print('%-18s %-13s s=%.3f iou=%.3f %s' % (key, sname, s, iou, fmt_conf(iou)))
            entries.append(dict(op='register+export', inputs=[p, base_path], outputs=[out['file']],
                                params=dict(scale_to_base=round(s, 4), iou=round(iou, 3)), result=fmt_conf(iou)))
        manifest['buildings'].append(rec)
    for key, label, p in SINGLES:
        im, m, box = load(p)
        out = export(im, box, RT, ((box[0] + box[2]) / 2.0, float(box[3])), PIPE + 'buildings/%s/day/%s' % (key, os.path.basename(p)))
        manifest['standalone'].append(dict(id=key, name=label, source=p, source_size=list(im.size), bbox=list(box), width_px=box[2] - box[0], height_px=box[3] - box[1],
                                           scale_space='provisional', runtime_scale=RT, **out))
        entries.append(dict(op='export', inputs=[p], outputs=[out['file']], result='standalone; scale provisional'))
    json.dump(manifest, open(PIPE + 'building-manifest.json', 'w'), indent=1)
    log_step('buildings', entries)

if __name__ == '__main__':
    main()

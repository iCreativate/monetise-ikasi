#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — whole-library image scanner (dev tool, not shipped)
#
# Walks every image file in the repository (excluding .git) and records
# filename, location, size, format, colour mode, TRUE transparency (measured
# from pixels, not from the file's mode), content bounding box, background
# flatness, checksum and decoded memory cost. Read-only: nothing is modified.
#
# Output: monetise-ikasi-artwork/asset-inventory.json (raw scan data).
# Docs are produced by tools/asset-audit/write-audit-docs.py from this file.
#
# Requires: python3, Pillow, numpy.  Run from the repo root.
# ═══════════════════════════════════════════════════════════════════════════
import hashlib, json, os, sys
import numpy as np
from PIL import Image

EXT = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.ico')
SKIP_DIRS = {'.git', 'node_modules', '.claude'}
OUT = 'monetise-ikasi-artwork/asset-inventory.json'
ALPHA_T = 24

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()

def scan(p):
    rec = dict(path=p, bytes=os.path.getsize(p), sha256=sha(p))
    if p.lower().endswith('.svg'):
        rec.update(format='svg', width=None, height=None, mode=None, alpha='vector')
        return rec
    im = Image.open(p)
    rec.update(format=(im.format or '').lower(), width=im.width, height=im.height, mode=im.mode,
               frames=getattr(im, 'n_frames', 1))
    rec['decoded_mb'] = round(im.width * im.height * 4 / 1048576, 1)
    rgba = im.convert('RGBA')
    a = np.array(rgba.getchannel('A'))
    has_ch = im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info
    t0 = float((a == 0).mean() * 100)
    semi = float(((a > 0) & (a < 255)).mean() * 100)
    noise = float(((a > 0) & (a <= ALPHA_T)).mean() * 100)
    rec.update(alpha_channel=bool(has_ch), transparent_pct=round(t0, 1), semi_pct=round(semi, 1),
               noise_pct=round(noise, 2))
    if t0 >= 1.0:
        rec['alpha'] = 'true'
    elif has_ch:
        rec['alpha'] = 'channel-but-opaque'
    else:
        rec['alpha'] = 'none'
    m = a > ALPHA_T
    if m.any():
        ys, xs = np.where(m)
        rec['content'] = dict(x=int(xs.min()), y=int(ys.min()), w=int(xs.max() + 1 - xs.min()),
                              h=int(ys.max() + 1 - ys.min()))
    # flat background check on the four corners (opaque art on a plain page)
    k = max(8, min(im.width, im.height) // 50)
    boxes = [(0, 0, k, k), (im.width - k, 0, im.width, k), (0, im.height - k, k, im.height),
             (im.width - k, im.height - k, im.width, im.height)]
    patches = [np.array(rgba.crop(b).convert('RGB')).reshape(-1, 3).astype(float) for b in boxes]
    rec['corner_std'] = round(float(np.mean([c.std(axis=0).mean() for c in patches])), 1)
    rec['corner_rgb'] = [int(v) for v in np.mean([c.mean(axis=0) for c in patches], axis=0)]
    return rec

def main():
    files = []
    for root, dirs, fs in os.walk('.'):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in fs:
            if f.lower().endswith(EXT):
                files.append(os.path.normpath(os.path.join(root, f)))
    files.sort()
    part = OUT + '.partial'
    done = {r['path']: r for r in json.load(open(part))} if os.path.exists(part) else {}
    out = []
    for i, p in enumerate(files):
        if p in done:
            out.append(done[p])
            continue
        try:
            out.append(scan(p))
        except Exception as e:  # keep going; record the failure
            out.append(dict(path=p, error=str(e)))
        if i % 25 == 0:
            print(i, '/', len(files), flush=True)
            json.dump(out, open(part, 'w'))
    json.dump(out, open(OUT, 'w'), indent=1)
    if os.path.exists(part):
        os.remove(part)
    print('scanned', len(out), 'files ->', OUT)

if __name__ == '__main__':
    main()

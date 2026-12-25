#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 9 — validation (dev tool, not shipped)
# Re-runnable checks over everything Phase 2 produced. Writes
# art-pipeline/validation-report.json and exits non-zero on any FAIL.
# ═══════════════════════════════════════════════════════════════════════════
import glob, json, os, re, subprocess, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

R = []          # (check, status, detail)
def rec(check, ok, detail, warn=False):
    R.append(dict(check=check, status='PASS' if ok else ('WARN' if warn else 'FAIL'), detail=detail))
    print('%-5s %-46s %s' % (R[-1]['status'], check, detail))

# 1. every processed image loads; RGBA sprites have transparent corners
dirs = [DIRS['processed'], DIRS['spritesheets'], DIRS['frames'], DIRS['buildings'], DIRS['ui'], 'assets/ui/achievements/', 'assets/icons/']
files = [f for d in dirs for f in glob.glob(d + '**/*.png', recursive=True)] + glob.glob(DIRS['buildings'] + '**/*.jpg', recursive=True)
bad, n = [], 0
for f in files:
    try:
        Image.open(f).load(); n += 1
    except Exception as e:
        bad.append((f, str(e)))
rec('all processed images load', not bad, '%d files, %d failed %s' % (n, len(bad), bad[:3]))

# 2. alpha: sprite-type outputs must have real transparency
nosprite = []
sprite_files = glob.glob(DIRS['frames'] + '**/*.png', recursive=True) + glob.glob(DIRS['spritesheets'] + '*.png') + \
               [f for f in glob.glob(DIRS['buildings'] + '**/*.png', recursive=True) if '/_alignment/' not in f] + glob.glob(DIRS['processed'] + 'characters/*.png') + glob.glob('assets/ui/achievements/*.png')
for f in sprite_files:
    a = np.array(Image.open(f).convert('RGBA').getchannel('A'))
    if a.min() != 0 or (a == 0).mean() < 0.02:
        nosprite.append(f)
    else:
        h, w = a.shape
        if max(a[0, 0], a[0, w - 1]) > 8:           # top corners of a cut-out are always empty
            nosprite.append(f + ' (corner opaque)')
rec('alpha present and corners clear', not nosprite, '%d sprite outputs checked, %d problems %s' % (len(sprite_files), len(nosprite), nosprite[:3]))

# 3. sprite sheet dimensions
CM = json.load(open(PIPE + 'character-measurements.json')); CS = json.load(open(PIPE + 'character-measurements-static.json'))
badsheet = []
for s in CM['sheets']:
    w, h = Image.open(s['spritesheet']).size
    ncol = max(c['frames'] for c in s['clips']); nrow = len(s['clips'])
    if (w, h) != (ncol * s['cell'][0], nrow * s['cell'][1]):
        badsheet.append(s['spritesheet'])
    for c in s['clips']:
        for fn in c['files']:
            if Image.open(c['dir'] + fn).size != tuple(s['cell']):
                badsheet.append(c['dir'] + fn); break
for key in ('idle', 'actions'):
    for r in CS[key]['roles']:
        if 'spritesheet' in r:
            w, h = Image.open(r['spritesheet']).size
            if (w, h) != (r['frames'] * r['cell'][0], r['cell'][1]):
                badsheet.append(r['spritesheet'])
rec('sprite sheet dimensions = frames x cell', not badsheet, '%d walk sheets + %d role sheets, %d mismatches %s' % (len(CM['sheets']), sum(len(CS[k]['roles']) for k in ('idle', 'actions')), len(badsheet), badsheet[:3]))
frames = sum(s['frames_total'] for s in CM['sheets'])
rec('walk frame counts', all(s['frames_total'] == sum(c['frames'] for c in s['clips']) for s in CM['sheets']), '%d walk frames across %d sheets' % (frames, len(CM['sheets'])))

# 4. building alignment
BM = json.load(open(PIPE + 'building-manifest.json'))
weak, ok_n, tot = [], 0, 0
for b in BM['buildings']:
    for s in b['states']:
        tot += 1
        al = s['alignment']
        if s['name'] == 'variant-dark':
            continue
        if s['silhouette_iou'] >= 0.80 and abs(al['bottom_edge_delta_px']) <= 60 and 0.85 <= al['width_ratio_vs_day'] <= 1.15 and abs(al['anchor_residual_px'][0]) <= 30 and abs(al['anchor_residual_px'][1]) <= 30:
            ok_n += 1
        else:
            weak.append('%s/%s (iou %.2f)' % (b['id'], s['name'], s['silhouette_iou']))
rec('building variants align to day base', not weak, '%d/%d states within tolerance (IoU>=0.80, width 0.85-1.15x, centroid <=30 px); outside: %s' % (ok_n, tot - 1, weak), warn=True)
missing = [f for b in BM['buildings'] for f in [b['day']['file']] + [s['file'] for s in b['states']] if not os.path.exists(f)] + [s['file'] for s in BM['standalone'] if not os.path.exists(s['file'])]
rec('building manifest files exist', not missing, '%d missing' % len(missing))

# 5. masters unmodified
CK = json.load(open(PIPE + 'master-checksums.json'))
entries = CK['files'] if isinstance(CK, dict) and 'files' in CK else CK
changed, gone = [], []
items = entries.items() if isinstance(entries, dict) else [(e['path'], e) for e in entries]
for p, e in items:
    want = e['sha256'] if isinstance(e, dict) else e
    if not os.path.exists(p):
        gone.append(p)
    elif sha(p) != want:
        changed.append(p)
rec('no master modified', not changed and not gone, '%d masters checked, %d changed, %d missing %s' % (len(items), len(changed), len(gone), (changed + gone)[:3]))

# 6. references
RT = json.load(open('assets/asset-manifest.json'))
miss = [a['url'] for a in RT['assets'] if not os.path.exists(a['url'])]
rec('runtime manifest urls exist', not miss, '%d assets, %d missing %s' % (len(RT['assets']), len(miss), miss[:3]))
blocked = set(RT.get('build_exclusions', {}).get('blocked_sources', []))
leak = [a['id'] for a in RT['assets'] if a.get('source') in blocked]
rec('no blocked (trademark) asset in the runtime build', not leak and bool(blocked), '%d blocked sources registered, %d leaked %s' % (len(blocked), len(leak), leak[:3]))
CMAN = json.load(open(PIPE + 'character-manifest.json'))
cmiss = []
for c in CMAN['characters']:
    for st in c['states'].values():
        for k in ('file', 'spritesheet', 'source_file'):
            if st.get(k) and not os.path.exists(st[k]):
                cmiss.append(st[k])
rec('character manifest files exist', not cmiss, '%d characters, %d missing %s' % (len(CMAN['characters']), len(cmiss), cmiss[:3]))
MJ = json.load(open('manifest.json'))
ibad = []
for ic in MJ['icons']:
    if not os.path.exists(ic['src']):
        ibad.append(ic['src'] + ' (missing)'); continue
    im = Image.open(ic['src'])
    if '%dx%d' % im.size != ic['sizes'] or ic['type'] != 'image/png' or im.format != 'PNG':
        ibad.append(ic['src'] + ' (size/type)')
    if ic.get('purpose') not in ('any', 'maskable'):
        ibad.append(ic['src'] + ' (purpose)')
rec('manifest.json icons valid', not ibad and not any('og-image' in i['src'] for i in MJ['icons']), '%d icons, purposes %s, problems %s' % (len(MJ['icons']), sorted({i['purpose'] for i in MJ['icons']}), ibad))
# every relative import in src resolves
broken = []
for f in glob.glob('src/**/*.js', recursive=True):
    for m in re.finditer(r"from\s+'(\.[^']+)'|import\('(\.[^']+)'\)", open(f).read()):
        t = os.path.normpath(os.path.join(os.path.dirname(f), m.group(1) or m.group(2)))
        if not os.path.exists(t):
            broken.append((f, t))
rec('JS import paths resolve', not broken, '%d broken %s' % (len(broken), broken[:3]))
pre = re.findall(r"'(\./[^']+)'", open('sw.js').read().split('PRECACHE_URLS')[1].split('];')[0])
rec('sw.js precache entries exist', all(os.path.exists(p) for p in pre if p != './'), '%d entries' % len(pre))

# 7. syntax
fail = []
for f in sorted(glob.glob('src/**/*.js', recursive=True)):
    r = subprocess.run(['node', '--input-type=module', '--check'], stdin=open(f), capture_output=True)
    if r.returncode:
        fail.append(f)
rec('node syntax check of src/*.js', not fail, '%d files, %d failed %s' % (len(glob.glob('src/**/*.js', recursive=True)), len(fail), fail[:3]))

json.dump(R, open(PIPE + 'validation-report.json', 'w'), indent=1)
log_step('validate', [dict(op='validate', result='%d PASS, %d WARN, %d FAIL' % tuple(sum(1 for r in R if r['status'] == s) for s in ('PASS', 'WARN', 'FAIL')))])
sys.exit(1 if any(r['status'] == 'FAIL' for r in R) else 0)

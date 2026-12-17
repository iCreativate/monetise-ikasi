# ═══════════════════════════════════════════════════════════════════════════
# Monetise iKasi — Phase 2 shared helpers (dev tool, not shipped)
# Paths, the asset-processing log, checksums and safe-write guards.
# Masters (monetise-ikasi-artwork/, png's/, more images/) are only ever READ.
# ═══════════════════════════════════════════════════════════════════════════
import datetime, hashlib, json, os

ART = 'monetise-ikasi-artwork/'
PIPE = 'art-pipeline/'
DIRS = {
    'masters': ART,                       # read-only originals
    'processed': PIPE + 'processed/',     # corrected single images (transparency fixes etc.)
    'spritesheets': PIPE + 'spritesheets/',
    'frames': PIPE + 'frames/',
    'buildings': PIPE + 'buildings/',
    'ui': PIPE + 'ui/',
    'placeholders': PIPE + 'placeholders/',
}
LOG = PIPE + 'processing-log.json'
PROTECTED = (ART, "png's/", 'more images/', 'ui assets/')

def sha(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()

def guard(path):
    # Refuse to write into master folders (the _sliced derivatives are the one allowed exception).
    p = os.path.normpath(path) + ('/' if os.path.isdir(path) else '')
    for root in PROTECTED:
        if p.startswith(root) and '/_sliced/' not in p:
            raise PermissionError('refusing to write into master area: ' + path)

def save_png(img, path):
    guard(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'PNG', optimize=True)

def load_log():
    return json.load(open(LOG)) if os.path.exists(LOG) else []

def log_step(step, entries):
    # Replace any earlier entries of the same step so reruns stay idempotent.
    rows = [r for r in load_log() if r.get('step') != step]
    now = datetime.datetime.now().isoformat(timespec='seconds')
    for e in entries:
        e = dict(e); e['step'] = step; e['time'] = now
        rows.append(e)
    os.makedirs(PIPE, exist_ok=True)
    json.dump(rows, open(LOG, 'w'), indent=1)

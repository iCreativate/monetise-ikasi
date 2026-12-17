#!/usr/bin/env python3
# ═══════════════════════════════════════════════════════════════════════════
# Phase 2 step 1 — safe asset workflow (dev tool, not shipped)
# Creates art-pipeline/{processed,spritesheets,frames,buildings,ui,placeholders},
# records a checksum baseline of every master file and makes the masters
# read-only on disk (chmod a-w on files). Originals are never rewritten.
# Run from the repo root.
# ═══════════════════════════════════════════════════════════════════════════
import json, os, stat, sys
sys.path.insert(0, os.path.dirname(__file__))
from p2_common import *

def main():
    for k, d in DIRS.items():
        if k != 'masters':
            os.makedirs(d, exist_ok=True)
    inv = json.load(open(ART + 'asset-inventory.json'))
    masters = {}
    locked = 0
    for r in inv:
        p = r['path']
        if p.startswith(ART) and '/_sliced/' not in p or p.startswith(("png's/", 'more images/', 'ui assets/')):
            masters[p] = r['sha256']
            m = os.stat(p).st_mode
            if m & (stat.S_IWUSR | stat.S_IWGRP | stat.S_IWOTH):
                os.chmod(p, m & ~(stat.S_IWUSR | stat.S_IWGRP | stat.S_IWOTH))
                locked += 1
    json.dump(masters, open(PIPE + 'master-checksums.json', 'w'), indent=0, sort_keys=True)
    log_step('setup', [dict(op='baseline', result='%d master files checksummed, %d made read-only' % (len(masters), locked))])
    print(len(masters), 'masters checksummed;', locked, 'newly read-only')

if __name__ == '__main__':
    main()

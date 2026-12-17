# Character animation integration report

Status: **prepared, not wired in.** The procedural renderer is unchanged. Nothing in `src/renderer/` or `src/agent.js` / `src/visitor.js` uses the new manager yet. Wiring needs owner approval after this report (see "Decisions needed").

Scope: the 35 existing character images (see `CHARACTER_MANIFEST.md`). No character was generated or redrawn. Source masters are untouched.

## What was built

| Item | File |
|------|------|
| Runtime atlases (full + `@half` LOD) and data | `assets/characters/**`, `assets/characters/characters.json` (about 18 MB) |
| Animation manager (`CharacterLibrary`, `CharacterAnimator`, `dirFromDelta`, `sortByDepth`, `drawCharactersSorted`) | `src/character-anim.js` |
| Timing, business cast, provisional on-screen height | `src/character-config.js` |
| Exporter, analysis, validation | `tools/asset-audit/p3-export.py`, `p3-analyze.py`, `p3-validate.py` |
| Hand-maintained facing table (one entry per walk clip) | `tools/asset-audit/p3-facing.json` |
| Logic tests (Node) | `tools/character-anim-test.mjs` |
| Visual viewer + render tests (browser) | `tools/character-viewer.html` |

## States, directions and fallback

States: `idle`, `working`, `sitting`, `walking`. Directions: `S` (toward viewer), `N` (away), `E` (facing screen right), `W` (facing screen left).

A character only gets a state it actually has art for. Missing states are **flagged, never borrowed from another character**. The only substitutions are within the same character:

| State | Tries, in order |
|-------|-----------------|
| idle | idle, static pose, neutral walk frame ("hold") |
| working | work, idle, static pose |
| sitting | sit, idle, static pose |
| walking | walk only (static-only characters report "no walk" and the game must not move them as sprites) |

`animator.status()` reports which key was used and whether it is a substitute, so the game can show or log it.

## Availability matrix

| Group | Characters | idle | working | sitting | walking |
|-------|-----------|------|---------|---------|---------|
| Animated employees | shop assistant, kota cook, barber, car wash attendant, hair stylist | real | real (waist-up bust) | real (baked seat) | real, 4 views |
| Walking customers | rainbow shopper, gogo, mother + child, schoolgirl, courier, khaki hat man, businesswoman, construction worker, varsity bucket hat | substitute (neutral walk frame) | missing | missing | real, 4 views |
| Static employees | 6 (5 look-alikes + second kota cook) | substitute (static pose) | substitute | substitute | **missing** |
| Static customers | 15 | substitute (static pose) | substitute | substitute | **missing** |

So: walking exists for **14 of 35** characters. 21 have no walk cycle and cannot move as sprites; they can only stand in place until walk art is supplied.

## Walking animation to identity mapping

Each walk sheet was cut per clip and exported under the identity of its own sheet. Test `no cross-character walk atlas sharing` guards this. `customer_walk_g` and `customer_walk_i` were found to be employees (shop assistant, car wash attendant) and are mapped as such.

No walk cycle was given to a different character because of similar size or appearance. The 21 characters without a matching sheet are flagged missing.

## Missing and inconsistent animations

Ordered by how much they affect play.

1. **Mother + child, side view: every second frame shows only the child.** In the source sheet the mother is missing on alternating frames of both side rows, so the side walk flickers between "mother and child" and "child". The S and N views are fine. Needs corrected art. Until then, treat E/W for this character as unreliable.
2. **21 characters have no walk cycle** (all static-only employees and customers). Missing, not substituted.
3. **Customers have no idle, work or sit.** Stationary customers use a frozen neutral walk frame. Acceptable for queueing, but they never sit or interact.
4. **Work art is waist-up only** (a bust). It floats above the ground, which is intended for use behind a counter or workstation, not for a standing figure. Registration of the car wash attendant and the stylist is weaker (some frames scored below 0.65); the kota cook has two frames with similar weak scores.
5. **Sit art contains a baked-in seat** (stool, crate or chair). The seated head can be up to 19 % larger than the standing head. The car wash attendant has no stand-up/sit-down transition, only the seated frames, so the game cuts directly.
6. **Short walk cycles.** The varsity bucket hat customer has only 4 frames per direction; the kota cook has 4 frames per side direction (two groups of 4, one facing each way). The cycle length is fixed at 0.9 s so these play at a lower frame rate; they look choppier than the 10 and 12 frame cycles.
7. **Side-facing is low confidence** for the shop assistant, barber, businesswoman and rainbow shopper (frames in one row appear to face both ways), and one row of the car wash attendant and the stylist is mixed. The rainbow shopper's facing could not be established at all (`unknown`). The manager mirrors the best row and records `reliability: mixed | unknown`. Fix is data-only: edit `tools/asset-audit/p3-facing.json` after checking in the viewer, then re-run `p3-export.py`.
8. **Source scale differs by row.** In many sheets the side and back rows were drawn smaller than the front row (up to 44 % for the stylist). Each clip is scaled uniformly (no stretching) to the same figure height. See `rowScaleCorrection` in `characters.json`. After correction, figure height is within 6 % across views, states and sheets (validation: 0 failures).
9. **Baked shadow ellipses** in customers a, b, c, e, f, h and j. The manager anchors on the shadow centre and does not draw its own shadow for them.
10. **Costume resemblance.** The Phase 2 trademark register did not cover the character sheets. Two looks should be reviewed by eye before release: the shop assistant (canvas sneaker resembling a well-known brand) and the barber (chunky sneaker). A text/OCR pass over the character sheets was not done.
11. **Weight.** About 18 MB of PNG atlases, not palettised. `CharacterLibrary.preload(ids, keys, withHalf)` loads per character, so only the characters in play need to be fetched. `sw.js` precache is unchanged and must not list these.

## Walk direction coverage

| Character | Frames per direction | E / W source | Reliability |
|-----------|----------------------|--------------|-------------|
| shop assistant | 10 | native / mirrored | mixed |
| kota cook | 8 front/back, 4 sides | native / native | ok |
| barber | 10 | native / mirrored | mixed |
| car wash attendant | 10 | mirrored / native | ok |
| hair stylist | 10 | native / mirrored | ok |
| rainbow shopper | 12 | native / mirrored | unknown |
| gogo | 10 | native / mirrored | ok |
| mother + child | 8 | native / mirrored | ok (but see item 1) |
| schoolgirl | 12 | native / native | ok |
| courier | 12 | mirrored / native | ok |
| khaki hat man | 12 | native / native | ok |
| businesswoman | 10 | mirrored / native | mixed |
| construction worker | 12 | native / mirrored | ok |
| varsity bucket hat | 4 | native / native | ok |

Where a side was mirrored, the manager mirrors about the anchor x so the feet do not slide.

## Business mapping (suggested, owner to confirm)

Defined in `BUSINESS_CAST` in `src/character-config.js`. Employees are the animated sheet for that trade. Customers are picked from costume and props shown in the art, not from the art's intended use, because no source file says which business it was drawn for.

| Business | Animated employee | Static employee art | Walking customers suggested |
|----------|-------------------|---------------------|------------------------------|
| Kota takeaway | kota cook | static kota cook, kota cook 2 | schoolgirl, construction worker, courier, khaki hat man, mother + child, varsity |
| Barber shop | barber | static barber | khaki hat man, construction worker, courier, varsity |
| Car wash | car wash attendant | static car wash attendant | businesswoman, courier, khaki hat man |
| Hair salon | hair stylist | static hair stylist | businesswoman, gogo, mother + child |
| Spaza shop (existing) | shop assistant | static shop attendant | gogo, mother + child, schoolgirl, rainbow shopper |

Business ids (`kota_takeaway`, `barber_shop`, `car_wash`, `hair_salon`) are provisional and will be aligned with the real company-type ids at the wiring milestone. Static customers are also mapped in config, but they cannot walk.

## Rendering rules applied

- **Anchor** is the ground baseline point. For sheets with a baked shadow it is the shadow centre. All frames of a character share one cell size and anchor, so the feet do not move between frames.
- **Scale** is one uniform factor per clip (no stretch). Draw scale = wanted height px x zoom / reference figure height. The half-size atlas is used when scale is 0.5 or less; the full atlas is used while the half atlas loads.
- **Timing**: walk cycle 0.9 s regardless of frame count; idle 4 fps; work 2 fps; sit transition 6 fps; state cross-fade 0.12 s; direction cross-fade 0.08 s.
- **Transitions**: a character changing from walking to another state finishes its current step to a neutral frame (feet together, at most 0.6 of a cycle) before cross-fading. Standing up plays the sit transition in reverse.
- **Direction**: `dirFromDelta(dx, dy)` maps tile-space movement to a screen view, with hysteresis (margin 1.15) so a heading on a boundary does not flicker. Axis-aligned tile moves give side views; diagonal tile moves give front/back views.
- **Depth**: `sortByDepth` uses `x + y`, then `y`, then insertion order, the same key as `src/renderer/index.js`. `drawCharactersSorted` is for interleaving with furniture when wired in.
- **Draw is read-only**: drawing never changes simulation state.

## Verification

| Check | Result |
|-------|--------|
| `node tools/character-anim-test.mjs` | 14,134 passed, 0 failed |
| `python3 tools/asset-audit/p3-validate.py` (pixels: non-empty, not clipped, feet on ground line, height within 6 %) | 40 states checked, 0 failures |
| `tools/character-viewer.html` render tests in a browser (every character x state x direction, LOD switch, zoom invariance, transitions) | 335 passed, 0 failed |
| Viewer scene (depth-sorted, employees cycling state) | looked at by eye; characters occlude crates correctly |

The viewer run first found two real problems, both fixed: the mother + child side clips were scaled up by about 16 % because their height was a median across alternating tall and short frames, and a test threshold assumed a seated figure is always shorter than a standing one. Run the viewer with:

```bash
python3 -m http.server 8000
# open http://localhost:8000/tools/character-viewer.html
```

Regenerating the assets:

```bash
python3 tools/asset-audit/p3-export.py
python3 tools/asset-audit/p3-validate.py
node tools/character-anim-test.mjs
```

## Using the manager

```js
import { characterLibrary, loadCharacterLibrary, CharacterAnimator, dirFromDelta } from './character-anim.js';
import { BUSINESS_CAST, CHARACTER_HEIGHT_PX } from './character-config.js';

await loadCharacterLibrary();
const cast = BUSINESS_CAST.barber_shop;
await characterLibrary.preload([cast.employee], ['idle', 'work', 'sit', 'walk'], true);

const anim = new CharacterAnimator(cast.employee, characterLibrary, { heightPx: CHARACTER_HEIGHT_PX });
anim.setState('walking');
anim.setDirection(dirFromDelta(dx, dy));
anim.update(dt);                 // dt in seconds
anim.draw(ctx, screenX, screenY, G.zoom);   // returns false when nothing could be drawn
```

If `draw` returns false, the caller keeps its existing procedural drawing.

## Decisions needed before wiring

1. Confirm or edit the business cast, especially the customer suggestions.
2. Confirm the on-screen character height. `CHARACTER_HEIGHT_PX = 46` is provisional (tile is 64 x 32).
3. Mother + child: replace the side clips, or restrict that customer to front/back only.
4. Walk art for the 21 static-only characters: supply, or accept that they stand still.
5. Confirm side-facing for the mixed and unknown rows by eye in the viewer.
6. Approve wiring `src/renderer/agents.js` and `src/renderer/` visitor drawing to use the manager, with the procedural drawing kept as the fallback.

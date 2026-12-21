# Character animation standards

The rules every new character frame must meet before it is accepted. They apply to all artwork briefed under `CHARACTER_ARTWORK_PRODUCTION_PLAN.md` and listed in `CHARACTER_SHOT_CHECKLIST.md`.

The numbers come from the current runtime (`src/character-anim.js`, `src/character-config.js`, `assets/characters/characters.json`) and from what went wrong in the existing sheets (`CHARACTER_ANIMATION_REPORT.md`).

## 1. Identity (non-negotiable)

1. **One character per sheet.** A sheet shows exactly one character ID, or one fixed group sprite (`cus_mother_child`, `cus_static_b1_mother_and_child`).
2. **Never borrow.** No pose, frame, limb or animation may be copied, traced or adapted from another character, even one of similar build or scale. Reusing the **same** character's own approved frames is allowed.
3. **Identity lock.** Every frame must keep the character's:
   - face, skin tone, hairstyle or headwear;
   - clothing (cut, colours, prints, logos-free details);
   - accessories and props (bag, stick, satchel, clipboard, kota, tools), carried in the **same hand** in every frame and every view;
   - body proportions and build (height, head-to-body ratio, weight).
4. **Reference first.** Before any frame is drawn, the character's reference image (the source file named in the plan) and, for characters without views, an approved **model sheet** (turnaround: front, back, left and right profile, neutral standing pose) are the only source of truth.
5. **Match the source style.** Batch-1 characters are drawn with outlines (`cus_varsity_bucket_hat` and every `*_b1_*` and `emp_static_*` character). Batch-2 characters are painterly (all other animated characters, `emp_kota_cook_2` and the `cus_static_*` singles). New frames use the style of the character's own source, not a house style.
6. **No new identities by accident.** If a new frame no longer reads as the same person side by side with the reference, it is rejected.
7. **IDs are stable.** A character keeps its ID when it gains animation. `emp_static_*` and `cus_static_*` keep the word `static` in the ID even after animation is added; changing an ID needs a documented correction in `CHARACTER_MANIFEST.md`.

## 2. Delivery format

| Item | Standard |
|------|----------|
| File type | PNG, RGBA, 8 bits per channel, sRGB. |
| Background | Fully transparent. No checkerboard, no white or grey matte, no halo. Antialiased edges with straight (not premultiplied) alpha. |
| Layout | Grid sheet: one state per file, one row per direction, frames left to right in playback order. Row order: S, N, E, W. |
| Cell size | Every cell in a sheet is the same size. Single figure: **384 x 512 px**. Group sprite: **640 x 512 px**. |
| Figure height | **400 px** from the top of the head (or headwear) to the ground baseline, standing, in every shot of that character. Tolerance: ±1 % between any two shots of the same character. |
| Ground baseline | y = **480 px** in the cell (32 px left below it for a ground shadow). |
| Anchor | x = cell centre (**192 px**; 320 px for group sprites) on the baseline. The figure's support point stays on the anchor. |
| Padding | At least 8 px of empty cell on every side of the figure in every frame. Nothing may touch or cross the cell edge (props and spray included). |
| Gaps | No empty cells inside a row; a row's length is its frame count. |
| Naming | `<character_id>__<state>__<views>__<frames>f__v<NN>.png`, for example `emp_kota_cook__walk__EW__8f__v01.png`. |
| Folder | `monetise-ikasi-artwork/characters/production/<character_id>/`. |
| Model sheet | `<character_id>__model__SNEW__v<NN>.png`, same cell and scale rules. |
| Masters | Existing masters are read-only. New versions never overwrite an earlier file; increase `vNN`. |

400 px is about 2.5 times the runtime reference height (162.5 px, `figureHeightPx`), so there is room for the half-size LOD atlas and future zoom.

### Ground shadow

- **New characters and promoted static characters:** no baked shadow. The runtime can draw its own.
- **Completing a character whose existing shots have a baked shadow** (`bakedShadow: true` in `characters.json`: `cus_bucket_hat_rainbow`, `cus_gogo_brown_shawl`, `cus_mother_child`, `cus_courier`, `cus_khaki_hat_floral`, `cus_businesswoman`, `cus_construction_worker`): match the existing shadow, an ellipse of the same width centred on the anchor, so a character does not gain or lose a shadow between states.

## 3. Views (directions)

| View | Meaning on screen |
|------|-------------------|
| S | Facing the viewer (walking towards the bottom of the screen). |
| N | Back to the viewer (walking towards the top of the screen). |
| E | Right profile: facing and walking towards screen right. |
| W | Left profile: facing and walking towards screen left. |

- **Every frame in a row faces the same way.** Several existing side rows mix left- and right-facing frames; that is the most common defect found so far and fails acceptance.
- E and W are delivered as **separate, natively drawn rows**. A W row may be a mirror of the same character's own E row only when the character is left-right symmetrical **and** the owner signs it off. Characters with a one-sided prop (handbag, satchel, walking stick, clipboard, bag held in one hand, tool apron pocket) always need both rows drawn.
- Diagonal views are not required. With four views the engine maps diagonal movement to S or N and axis-aligned movement to E or W (`dirFromDelta`).
- A walk atlas that has all eight views (S, SW, W, NW, N, NE, E, SE; the Kota food-joint staff) is played in eight directions (`dirFromDelta8`): each of the pathfinder's eight tile moves has its own view (+x is SE, +y is SW, +x+y is S, +x−y is E), with 8° of hysteresis at sector edges. Missing diagonal rows are never faked; such a character keeps the four-view mapping.

## 4. Walk

| Rule | Standard |
|------|----------|
| Frames | **8 per view** (S, N, E, W). Existing cycles of 10 or 12 frames are kept; do not shorten them. |
| Key poses | Frame 0 right-foot contact, 1 down, 2 passing, 3 up, 4 left-foot contact, 5 down, 6 passing, 7 up. |
| In place | Walk on the spot. The body's centre may drift no more than 2 px between frames; the runtime moves the character, not the art. |
| Baseline | The supporting foot touches the baseline (±1 px) in every frame. No floating, no sinking. |
| Bob | Head bob within 2 to 4 % of figure height (8 to 16 px at 400 px). |
| Loop | Frame 7 must lead into frame 0 with the same spacing as any other pair. No pop, no jump, no slide. |
| Pace | All 8 frames are evenly spaced in time. The runtime plays a full cycle in 0.9 s whatever the frame count. |
| Props | Same prop, same hand, same side in all frames and views. |
| Group sprites | Both figures in every frame, on one shared baseline. The pair keeps its arrangement relative to the direction of travel (for example the child always on the trailing side, holding hands) in every frame of a row. |

## 5. Idle

| Rule | Standard |
|------|----------|
| Frames | **At least 4**, front view (S). |
| Motion | Subtle and natural: breathing (shoulders and chest move 1 to 2 % of height), one blink frame, a small weight shift or prop adjustment. |
| Position | Feet locked on the baseline (±1 px); the figure's centre moves no more than 2 px. |
| Loop | The last frame leads back into the first. It must also look right played back and forth. |
| First frame | Neutral standing pose, matching the character's walk at rest, so stopping blends cleanly. |
| Timing | Played at 4 fps (4 frames = a 1 s loop). Longer idles: add frames, not holds. |

## 6. Work (employees only)

| Rule | Standard |
|------|----------|
| Who | Employees only. Customers get no work animation unless the plan asks for it. |
| Frames | **At least 4**, front view (S), loopable. |
| Framing | **Full body, feet on the baseline** for all new work art. The existing waist-up busts stay in use as they are. |
| Role match | The action shows the character's real job (below), with that character's own props. |
| Timing | Played at 2 fps today (each frame holds 0.5 s); draw clear, readable key poses rather than in-betweens. |

| Business | Required work actions (choose at least 4 frames covering them) |
|----------|----------------|
| Spaza shop | Taking payment on the card terminal or at the till, handing over goods, packing or reaching a shelf. |
| Kota takeaway | Cutting or hollowing the bread, frying or turning chips and polony, filling the kota, handing it over. |
| Barber shop | Clipper pass, comb and line-up, brushing off the neck, showing the mirror. |
| Car wash | Pressure-hose spray, sponge or wash-mitt scrub, rinse, wipe or dry with a cloth. |
| Hair salon | Spray bottle, combing or sectioning, braiding or plaiting hands, holding up the mirror. |

## 7. Sit (only where the plan requires it)

| Rule | Standard |
|------|----------|
| Who | Only characters whose role needs it (see the checklist). Never added to every character by default. |
| Frames | **At least 4**: standing (matches idle frame 0), 1 or 2 lowering frames, seated. A seated idle (2 frames, breathing) is welcome. |
| Transition | Sitting down plays forward; the runtime plays the same frames backwards to stand up, so every in-between must read correctly in both directions. |
| Seat | New sit art has **no baked furniture**. The hips rest at a seat height of **26 % of figure height (104 px above the baseline at 400 px)**; the furniture is drawn by the game. Existing sit art with baked stools, crates and chairs is kept. |
| Feet | Feet stay on the baseline in every frame, including seated. |
| Scale | The seated figure is the same scale as the standing figure: the head is the same size as in the idle frames (the existing sits drift up to 19 %). |
| View | Front (S). |

Seat-less sitting needs a seat-height value in the runtime data; adding it is a code change for the integration phase, not for artists.

## 8. Timing reference (current runtime)

| Item | Value | Source |
|------|-------|--------|
| Walk cycle | 0.9 s per cycle | `characters.json` `cycleSeconds` |
| Idle | 4 fps | `CHARACTER_TIMING` |
| Work | 2 fps | `CHARACTER_TIMING` |
| Sit transition | 6 fps | `CHARACTER_TIMING` |
| State cross-fade | 0.12 s | `CHARACTER_TIMING.fadeSeconds` |
| Direction cross-fade | 0.08 s | `CHARACTER_TIMING.directionFadeSeconds` |
| Stop from walking | Waits for a feet-together frame, up to 0.6 of a cycle | `CHARACTER_TIMING.maxStopWaitCycles` |

## 9. Trademarks and text

- No real-world logos, brand marks, brand-like stripes or swooshes, or readable third-party text on clothing, shoes, bags, bottles, phones or tools.
- Drinks and food packaging stay generic (for example a plain red bottle, no script).
- Fictional in-game brands are allowed where already approved (`KASI KOTA` apron, `Jozi Fizz`).
- Any new marks are checked against `docs/TRADEMARK_REPLACEMENTS.md` before acceptance.

## 10. Future directional views (documented, not required now)

Idle, work and sit are front-only for all five animated employees, and every new idle, work and sit in this phase is front-only too. Facing a standing, working or seated character N, E or W later will need:

- idle: N, E, W, at least 4 frames each;
- work (employees): N, E, W, at least 4 frames each, with the same action;
- sit (where required): N, E, W, at least 4 frames each.

The same rules apply to every view. The rows are listed as `future` in the checklist. No engine changes are made for them in this phase.

## 11. Acceptance checks

A delivered sheet is accepted only when all of these pass.

**Measured (scripts in `tools/asset-audit/`, extended in the integration phase):**

- every cell the same size; nothing touches a cell edge; transparent background;
- figure height within ±1 % of 400 px across all of the character's shots;
- supporting foot on the baseline (±1 px) in every frame;
- centre drift no more than 2 px within a walk or idle row;
- every frame in a side row faces the same way (the per-frame facing check from `p3-export.py`);
- loop seam: the change from the last frame to the first is no larger than the largest change between neighbouring frames.

**Reviewed by eye (`tools/character-viewer.html` once exported):**

- side by side with the reference: same person, same clothes, same props in the same hand;
- loop played at 1x and 0.5x: no pop, slide or flicker;
- stopping and starting, sitting down and standing up, look smooth;
- style matches the character's own source batch.

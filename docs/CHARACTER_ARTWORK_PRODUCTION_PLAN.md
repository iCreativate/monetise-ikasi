# Character artwork production plan (Phase 4A)

Status: **planning only.** No artwork has been generated and no game code has changed in this phase. Existing character assets stay exactly as they are.

Companion documents:

- `CHARACTER_DECISIONS.md`: approved production decisions and remaining blocked items.
- `CHARACTER_SHOT_CHECKLIST.md`: every character, state and view, with existing and target frame counts and status (generated).
- `CHARACTER_ANIMATION_STANDARDS.md`: the rules every new frame must meet.
- `CHARACTER_MISSING_SHOTS.md`, `CHARACTER_ANIMATION_REPORT.md`, `CHARACTER_MANIFEST.md`: the audit this plan builds on.

Inputs read: `assets/characters/characters.json` (build `dcb74e8abe`), the P3 missing-shots report, the source sheets under `monetise-ikasi-artwork/characters/`, `src/character-anim.js`, `src/character-config.js` (`BUSINESS_CAST`, `CHARACTER_TIMING`) and `docs/TECHNICAL_ROADMAP.md`.

## 1. Rules for this work

1. No pose, frame or animation is borrowed, copied or adapted from another character. A character may only reuse its **own** approved frames.
2. Every character keeps its identity: face, skin tone, hair, clothing, accessories, props, proportions and source art style.
3. No animation is assigned to a character because of appearance. Where two IDs may be the same person (section 6), nothing is shared until the owner decides and the decision is documented.
4. All working animation assets are kept. New art is added beside them; nothing is overwritten or deleted.
5. No engine or gameplay changes in this phase.
6. No artwork is generated in this phase.
7. Static characters are kept, whether or not they gain animation.
8. Character IDs stay as they are (section 7).

## 2. Where things stand

| Group | Characters | Walk (4 views) | Idle | Work | Sit |
|-------|-----------|----------------|------|------|-----|
| Animated employees | 5 | yes (kota cook sides only 4 frames) | yes, 2 to 4 frames | yes, waist-up busts | yes, with baked seats (car wash: no transition) |
| Walking customers | 9 | yes (mother and child sides 3 frames, varsity 4 frames) | none (frozen walk frame) | not needed | none |
| Static employees | 6 | none | none | none | none |
| Static customers | 15 | none | none | not needed | none |

**Totals (from the checklist):**

| Scope | Value |
|-------|-------|
| Mandatory shots required | 139 |
| Frames to draw for them (at most) | 908 |
| Shots on hold | 0 |
| Shots not needed (`cus_static_worker_food` is a pose of `cus_construction_worker`) | 5 |
| Shots blocked (blocked artwork requirement) | 1 |

Optional polish and future views are listed separately in the checklist and are not counted in these totals.

## 3. Mandatory versus optional

**Mandatory** means a character cannot do its job in the game without the shot. It is either missing or below the standard for that character's role:

- walk, all 4 views, at least 8 frames: every character (everyone walks to or around a business);
- idle, front, at least 4 frames: every character (customers queue, staff wait);
- work, front, at least 4 frames: every employee;
- sit, front, at least 4 frames with transitions:
  - the animated employees (they already have it; the car wash attendant's needs fixing);
  - customers of the barber shop and hair salon, who sit in the service chair.

Kota, spaza and car wash customers do not sit.

**Optional polish** improves shots that already work:

- full-body work frames to replace the waist-up busts;
- redrawn side walks so no frames need flipping;
- more stride in the kota cook's front and back walk;
- standing sit frames without the seat beside the figure;
- 4-frame idles for the barber and stylist (the owner accepted 3);
- sit for static employees, only if breaks are designed.

**Future views** are idle, work and sit facing N, E and W. They are documented, not produced, in this phase (standards section 10).

## 4. Production order

Order follows the confirmed business release order (`CHARACTER_DECISIONS.md` section 4):

1. Spaza shop (Wave 1)
2. Kota takeaway (Wave 2)
3. Barber shop (Wave 3)
4. Car wash (Wave 3)
5. Hair salon (Wave 3)

Waves 1 and 2 are locked in this order (do not swap spaza and kota). Second hires (Wave 4) and more customer variety (Wave 5) follow.

### Complete first: wave 1, spaza shop (6 shots, at most 32 frames)

These characters are on screen from the first minute.

| Order | Character | Shots | Why first |
|-------|-----------|-------|-----------|
| 1 | `cus_mother_child` | walk E, W 3 → 8; idle S 0 → 4 | Visible defect today (3-frame side walk). In the spaza and kota casts (temporarily removed from hair salon). |
| 2 | `cus_gogo_brown_shawl` | idle S 0 → 4 | Spaza regular; also in the salon cast. |
| 3 | `cus_schoolgirl` | idle S 0 → 4 | Spaza and kota customer. |
| 4 | `cus_bucket_hat_rainbow` | idle S 0 → 4 | Spaza customer. |
| — | `emp_shop_assistant` | none | Owner accepted all existing shots. |

### Wave 2: kota takeaway (11 shots, at most 68 frames)

| Order | Character | Shots |
|-------|-----------|-------|
| 1 | `emp_kota_cook` | walk E, W 4 → 8 (owner request); idle S 3 → 4 |
| 2 | `cus_varsity_bucket_hat` | walk S, N, E, W 4 → 8; idle S 0 → 4 |
| 3 | `cus_courier` | idle S 0 → 4 |
| 4 | `cus_khaki_hat_floral` | idle S 0 → 4 (distinct from `cus_static_driver_lunch`) |
| 5 | `cus_construction_worker` | idle S 0 → 4 (main version; `cus_static_worker_food` is his lunch pose) |

### Wave 3: barber shop, car wash, hair salon (9 shots, at most 36 frames; 1 blocked)

Ordered by the confirmed release sequence: barber shop (3), car wash (4), hair salon (5).

| Order | Character | Shots |
|-------|-----------|-------|
| 1 | Barber-chair sits, S 0 → 4 each | `cus_courier`, `cus_varsity_bucket_hat`, `cus_khaki_hat_floral`, `cus_construction_worker` |
| — | `emp_barber` | none (owner accepted) |
| 2 | `emp_car_wash_attendant` | idle S 2 → 4; sit S with proper sit-down and stand-up transitions, 3 → at least 4 (owner request) |
| 3 | `cus_businesswoman` | idle S 0 → 4; salon-chair sit S 0 → 4 |
| 4 | Salon-chair sit, S 0 → 4 | `cus_gogo_brown_shawl` |
| — | `emp_hair_stylist` | none (owner accepted) |
| blocked | `cus_mother_child` salon sit | Blocked artwork requirement: temporarily removed from hair salon cast; preferred future artwork is one coherent sprite showing the mother seated with the child standing beside her |

### Wave 4: second hire per business (36 shots, at most 240 frames)

Each character needs a model sheet first (they exist only as one front pose), then:

- walk in all 4 views at 8 frames;
- idle at 4 frames;
- work at 4 frames.

| Order | Character | Business |
|-------|-----------|----------|
| 1 | `emp_static_shop_attendant` | Spaza shop |
| 2 | `emp_kota_cook_2` | Kota takeaway (painterly; closest to the animated cast) |
| 3 | `emp_static_kota_cook` | Kota takeaway |
| 4 | `emp_static_barber` | Barber shop |
| 5 | `emp_static_hair_stylist` | Hair salon |
| 6 | `emp_static_car_wash_attendant` | Car wash |

The static employees are batch-1 outlined art, a different cast and style from the animated employees. Per the approved art-style decision (`CHARACTER_DECISIONS.md` section 3), both styles are preserved; do not restyle or repaint them. Visual compatibility is maintained through consistent scale, ground alignment, shadows, lighting and rendering.

### Wave 5: more customer variety (77 shots, at most 532 frames)

Each character needs a model sheet first, then:

- walk in all 4 views at 8 frames;
- idle at 4 frames;
- a chair sit for barber and salon customers.

| Order | Character | Business(es) | Sit |
|-------|-----------|--------------|-----|
| 1 | `cus_static_b1_student` | Spaza | no |
| 2 | `cus_static_b1_mother_and_child` | Spaza | no (group sprite) |
| 3 | `cus_static_b1_gogo_elder` | Spaza, salon | yes |
| 4 | `cus_static_b1_teen_shopper` | Spaza | no |
| 5 | `cus_static_student_kota` | Kota | no |
| 6 | `cus_static_kota_buyer_hat` | Kota | no |
| 7 | `cus_static_delivery_collector` | Kota | no |
| 8 | `cus_static_parent_food` | Kota, salon | yes |
| 9 | `cus_static_professional_kota` | Kota, barber | yes |
| 10 | `cus_static_b1_man_bucket_hat` | Barber, car wash | yes |
| 11 | `cus_static_b1_young_man_cap_tablet` | Barber | yes |
| 12 | `cus_static_b1_construction_worker` | Barber | yes |
| 13 | `cus_static_b1_businesswoman` | Salon | yes |
| 14 | `cus_static_driver_lunch` | Kota, car wash | no |
| — | `cus_static_worker_food` | Kota | not needed: a pose of `cus_construction_worker`, no animation of its own |

## 5. Per-character identity lock

The brief for every shot must quote the identity line and attach the reference file. Paths are relative to `monetise-ikasi-artwork/characters/`.

### Employees

| Character | Identity to keep | Reference |
|-----------|------------------|-----------|
| `emp_shop_assistant` | Young woman, curly hair, yellow apron with green trim and name tag, jeans, dark sneakers; card terminal. Painterly. | `animations/customers/Create_walking_animation_sprite___23bfa90c_2K.png`, idle and action sheets |
| `emp_kota_cook` | Heavy-set man, white cap, cream tee, worn blue-grey apron, jeans; spatula, kota. Painterly. | `animations/employees/Create_employee_walking_animatio__f8b16ff9_2K.png`, `Create_idle_animation_sprite_sheet_682a9853_2K.png` |
| `emp_barber` | Man with fade and beard, black tee, black tool apron, joggers; clippers and comb. Painterly. | `animations/employees/Barber_walking_animation_sprite___84f03e28_2K.png` |
| `emp_car_wash_attendant` | Man in cap, navy tee, blue waterproof apron, gloves, yellow boots; pressure hose and sponge. Painterly. | `animations/customers/Create_walking_animation_sprite___518710ec_2K.png`, `animations/employees/Create_idle_animation_sprite_sheet_682a9853_2K.png`, `animations/Create_sitting_sprite_sheet_b67233e1_2K.png` |
| `emp_hair_stylist` | Woman with braided updo, African-print blouse, black apron, black trousers; spray bottle and comb. Painterly. | `animations/employees/Stylist_walking_animation_sprite__c2e43c17_2K.png` |
| `emp_static_shop_attendant` | Older woman, patterned headwrap, green apron over print dress. Batch-1 outlined. | `employees/Business_employee_character_sprite.png` |
| `emp_static_kota_cook` | Man in dark cap and striped apron, kota and spatula. Batch-1 outlined. | `employees/Business_employee_character_sprite.png` |
| `emp_static_barber` | Man with fade, brown leather apron, clippers and comb. Batch-1 outlined. | `employees/Business_employee_character_sprite.png` |
| `emp_static_car_wash_attendant` | Man in cap, blue overalls, yellow gloves, hose and sponge. Batch-1 outlined. | `employees/Business_employee_character_sprite.png` |
| `emp_static_hair_stylist` | Woman with long braids, black apron, jeans, comb and clipper. Batch-1 outlined. | `employees/Business_employee_character_sprite.png` |
| `emp_kota_cook_2` | Man in black cap and black `KASI KOTA` apron, kota and tongs. Painterly. | `employees/Create_character_sprite_for_game_da189a7c_2K.png` |

### Customers

| Character | Identity to keep | Reference |
|-----------|------------------|-----------|
| `cus_bucket_hat_rainbow` | Young adult, beige bucket hat, pastel rainbow hooded jacket, shopping bags. Painterly, baked shadow. | `animations/customers/Character_walking_animation_spri__4586d613_2K.png` |
| `cus_gogo_brown_shawl` | Elderly woman, patterned headscarf, brown fringed shawl, walking stick and basket. Painterly, baked shadow. | `animations/customers/Character_walking_animation_spri__72cd4996_2K.png` |
| `cus_mother_child` | Woman in orange headwrap, orange top, patterned skirt, shopping bag, holding a toddler's hand (toddler: cream and orange tee, denim shorts). One sprite, two figures. Painterly, baked shadow. | `animations/customers/Character_walking_animation_spri__8595d254_2K.png` |
| `cus_schoolgirl` | Schoolgirl with braids, navy blazer and pleated skirt, grey backpack, exercise book. Painterly. | `animations/customers/Create_walking_animation_sprite___08ee53f4_2K.png` |
| `cus_courier` | Young man, denim jacket, chinos, parcels and clipboard. Painterly, baked shadow. | `animations/customers/Create_walking_animation_sprite___0b602ed8_2K.png` |
| `cus_khaki_hat_floral` | Man with chin beard, plain beige bucket hat, cream floral shirt over cream tee, olive cargo trousers, brown cross-body satchel. Painterly, baked shadow. Not the same person as `cus_static_driver_lunch`. | `animations/customers/Create_walking_animation_sprite___0c077635_2K.png` |
| `cus_businesswoman` | Woman, short natural hair, earrings, navy suit, tan handbag, phone. Painterly, baked shadow. | `animations/customers/Create_walking_animation_sprite___4a7b5fb8_2K.png` |
| `cus_construction_worker` | Man with beard, yellow hard hat, orange hi-vis vest with silver stripes, beige tee, denim bib overalls, tool belt, yellow work gloves, rolled plans. Painterly, baked shadow. Same person as `cus_static_worker_food`. | `animations/customers/Create_walking_animation_sprite___618408d6_2K.png` |
| `cus_varsity_bucket_hat` | Teen, patterned bucket hat, green and yellow varsity jacket, rolled jeans, colourful sneakers. Batch-1 outlined. | `animations/Walking_animation_sprite.png` |
| `cus_static_delivery_collector` | Man in bucket hat, teal and yellow jacket, phone and package. Painterly. | `customers/Character_sprite_collecting_deli__61afcc11_2K.png` |
| `cus_static_driver_lunch` | Man with full beard and moustache, camo-pattern bucket hat, cream floral shirt, olive cargo trousers, waist bag, holding lunch and cash. Painterly. Not the same person as `cus_khaki_hat_floral`. | `customers/Driver_buying_lunch_illustration_8df4c9d5_2K.png` |
| `cus_static_kota_buyer_hat` | Man in camo bucket hat and green jacket, carrying a kota. Painterly. | `customers/Illustrated_character_sprite_for__a566c0b0_2K.png` |
| `cus_static_parent_food` | Woman in orange head wrap, navy top, patterned skirt, bread bag, unbranded red bottle. Painterly. | `customers/Parent_buying_food_character_sprite_ad408b67_2K.png` |
| `cus_static_student_kota` | Boy in navy blazer and tie, backpack, holding a kota. Painterly. | `customers/Student_buying_kota_takeaway_sprite_171e141c_2K.png` |
| `cus_static_worker_food` | Pose of `cus_construction_worker` holding lunch and cash (jeans with reflective knee bands in this drawing). Never on screen at the same time as him. Painterly. | `customers/Worker_buying_food_at_takeaway_7b55f16a_2K.png` |
| `cus_static_professional_kota` | Man in navy blazer and chinos, phone and takeaway bag. Painterly. | `customers/Young_professional_collecting_ko__9b061907_2K.png` |
| `cus_static_b1_student` | Boy in green blazer and tie, backpack, books. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_businesswoman` | Woman with long braids, navy suit, tan bag, phone. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_mother_and_child` | Woman in patterned dress with shopping bag and a toddler in a yellow tee. One sprite, two figures. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_man_bucket_hat` | Man in beige bucket hat, floral shirt, jeans, keys. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_young_man_cap_tablet` | Young man in cap and varsity jacket, tablet and satchel. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_construction_worker` | Man in white hard hat, blue hi-vis coverall, gloves, plans. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_gogo_elder` | Elderly woman, blue headscarf and dress, beige cardigan, walking stick and handbag. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |
| `cus_static_b1_teen_shopper` | Teen in black bucket hat, bomber jacket, cargo trousers, shopping bags. Batch-1 outlined. | `customers/A_character_sprite_collection.png` |

## 6. Approved decisions and remaining open items

Full record: `CHARACTER_DECISIONS.md`.

1. **Possible duplicate characters (decided after side-by-side comparison).** All four IDs and their files stay as they are; nothing is renamed or merged in the data.
   - A: `cus_static_driver_lunch` and `cus_khaki_hat_floral` are **different people**. Their shots are scheduled normally.
   - B: `cus_static_worker_food` and `cus_construction_worker` are **the same person**. `cus_construction_worker` is the main version; `cus_static_worker_food` is his holding-lunch pose, gets no walk or idle of its own, and must never be on screen at the same time as him. Optional polish: redraw the pose in his overalls and gloves.
2. **Checked and judged different people** (no action needed):
   - `cus_static_b1_man_bucket_hat` and `cus_khaki_hat_floral` (jeans, outlined style);
   - `cus_static_parent_food` and the mother in `cus_mother_child` (navy top, different skirt);
   - `cus_static_b1_mother_and_child` and `cus_mother_child` (a different family);
   - `cus_static_b1_gogo_elder` and `cus_gogo_brown_shawl`;
   - `cus_static_b1_businesswoman` and `cus_businesswoman`;
   - `cus_static_b1_construction_worker` and `cus_construction_worker`.
3. **Mother and child in the salon (blocked artwork requirement).** `cus_mother_child` has been temporarily removed from `BUSINESS_CAST.hair_salon.customers` in `src/character-config.js` and remains in `spaza_shop` and `kota_takeaway`. The preferred future artwork is one coherent character sprite showing the mother seated with the child standing beside her. Do not combine unrelated sprites or invent a replacement.
4. **Art style preservation (approved).** Preserve both existing art styles: outlined for static employees and first-batch customers; painterly for the animated cast. Do not globally restyle, repaint or replace characters. Maintain compatibility through consistent scale, ground alignment, shadows, lighting and rendering.
5. **Business release order (approved).** Confirmed initial release order: 1. Spaza shop, 2. Kota takeaway, 3. Barber shop, 4. Car wash, 5. Hair salon. Waves 1 and 2 are locked in this order.

## 7. IDs

All 35 character IDs stay unchanged. Static characters that gain animation keep their IDs, `emp_static_*` and `cus_static_*` included. The word `static` then describes the source, not the capability. Any change needs a documented correction in `CHARACTER_MANIFEST.md`.

## 8. How each character goes through production

1. **Brief.** One brief per character, with:
   - the identity line and reference file (section 5);
   - the shots from the checklist;
   - the standards document attached.
2. **Model sheet** (static characters, and any character gaining new views): front, back, left and right profile, neutral pose. **Owner approval required before frames.**
3. **Shots.** Delivered to `monetise-ikasi-artwork/characters/production/<character_id>/` with versioned names; masters are not touched.
4. **Acceptance.** The checks in standards section 11. Identity is reviewed side by side with the reference; rejected frames go back with notes.
5. **Integration.** A later phase, with approval. The exporter and runtime need small additions there:
   - more than one walk source per character;
   - full-body work;
   - seat-less sit with a seat height.

   No code changes are made now.
6. **Checklist update.** Edit `tools/asset-audit/p4-production.json` if a decision changes, then re-run `python3 tools/asset-audit/p4-shot-checklist.py`. Statuses update from `characters.json` automatically after integration.

## 9. Risks

| Risk | Effect | Mitigation |
|------|--------|-----------|
| Identity drift in generated frames (face, clothing, props, hand) | The character stops reading as the same person between shots | Model sheet first; side-by-side review; identity line in every brief |
| Mixed facing within a row (seen in 9 of 13 existing side sheets) | The character turns around mid-step | Standard section 3; per-frame facing check at acceptance |
| Scale drift between shots (existing rows differ by up to 44 %) | The character changes size when turning or sitting | Fixed 400 px figure height and baseline; measured at acceptance |
| Group sprites (mother and child) | Figures swap sides or one disappears | Group rules in standards section 4 |
| Volume: 872 frames | Long production, inconsistent batches | Waves in roadmap order; finish one character completely before the next |
| Download size (atlases are about 18 MB today) | Slow first load on mobile | Per-character lazy loading already exists; plan palette or WebP compression at integration |
| Trademarks on clothing, shoes or bottles | Cannot ship | Standards section 9; check before acceptance |

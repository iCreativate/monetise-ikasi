# Character production decisions

Approved decisions governing Phase 4A character artwork production. These decisions are binding on `CHARACTER_ARTWORK_PRODUCTION_PLAN.md`, `CHARACTER_SHOT_CHECKLIST.md`, `CHARACTER_ANIMATION_STANDARDS.md` and `BUSINESS_CAST` in `src/character-config.js`.

No original artwork was modified, no character identities were merged, no images were generated and no gameplay changes were made.

---

## 1. Possible duplicate characters

**Initial decision (superseded by the confirmation below):** Keep all four character IDs separate and on hold for new production, grouped as two comparisons awaiting visual identity confirmation:

- Comparison A: `cus_static_driver_lunch` and `cus_khaki_hat_floral`
- Comparison B: `cus_static_worker_food` and `cus_construction_worker`

**Rules:**
- Do not merge, rename, share assets or assume either pair represents the same person.
- Existing working walk animations for `cus_khaki_hat_floral` and `cus_construction_worker` remain preserved and usable.
- New shots for all four IDs (14 shots total in `CHARACTER_SHOT_CHECKLIST.md`: idle and sit for the two walking IDs; walk and idle for the two static IDs) remain **on hold** until visual identity confirmation is recorded.

**Comparison sheets:** `python3 tools/asset-audit/p4-identity-compare.py` writes `art-pipeline/p4/identity-compare-A.png` and `identity-compare-B.png` (git-ignored). Each sheet shows the static pose beside the walk front, back and side frames at equal height, with enlarged heads, built from the original 2K sources without modifying them. Observed differences:

- A: camo-pattern versus plain beige bucket hat; waist bag versus cross-body satchel; full beard and moustache versus chin beard. Shirt, trousers and shoes match.
- B: jeans with reflective knee bands versus denim bib overalls; no gloves versus work gloves. Hard hat, hi-vis vest, tool belt and beard match.

**Visual identity confirmation (owner, after reviewing the sheets):**

- **Comparison A — different people.** `cus_static_driver_lunch` and `cus_khaki_hat_floral` are separate characters. The hold is released; their shots are scheduled normally (khaki: idle in wave 2, barber-chair sit in wave 3; driver: walk and idle in wave 5).
- **Comparison B — same person.** `cus_construction_worker` is the main version. `cus_static_worker_food` is his holding-lunch pose, not a separate customer:
  - both IDs and all files stay as they are; nothing is renamed, merged or deleted;
  - `cus_static_worker_food` gets no walk or idle of its own (5 shots marked "not needed"); `cus_construction_worker` keeps idle (wave 2) and barber-chair sit (wave 3);
  - the two must never be on screen at the same time (`exclusiveWith` in `tools/asset-audit/p4-production.json`). This is recorded for when characters are wired into the game; no game code was changed;
  - optional polish: redraw the lunch pose in his overalls and gloves so he always looks the same.

**Status:** Decided — 9 shots released from hold, 5 shots not needed, 0 on hold.

---

## 2. Mother and child — hair salon cast

**Decision:** Remove `cus_mother_child` from the active `hair_salon` customer cast temporarily (`BUSINESS_CAST.hair_salon.customers` in `src/character-config.js`).

**Rules:**
- Keep `cus_mother_child` active in other applicable business casts (`spaza_shop`, `kota_takeaway`).
- The preferred future artwork for salon re-entry is **one coherent character sprite showing the mother seated with the child standing beside her**.
- Do not combine unrelated sprites or invent a replacement.
- The salon sit shot (`cus_mother_child` sit S) is marked **blocked** in `CHARACTER_SHOT_CHECKLIST.md` as a blocked artwork requirement.

**Status:** Blocked artwork requirement (cast updated; salon re-entry awaits dedicated seated group artwork).

---

## 3. Art style preservation

**Decision:** Preserve both existing art styles across the character roster:

- Static employees (`emp_static_*`) and first-batch customers (`cus_varsity_bucket_hat`, `cus_static_b1_*`): **outlined style**.
- Animated character cast (`emp_shop_assistant`, `emp_kota_cook`, `emp_barber`, `emp_car_wash_attendant`, `emp_hair_stylist`, `emp_kota_cook_2`, painterly walking and static customers): **painterly style**.

**Rules:**
- Do not globally restyle, repaint or replace characters.
- Maintain visual compatibility across both styles through consistent scale (400 px reference figure height), ground alignment, shadows, lighting and rendering.

**Status:** Approved and closed.

---

## 4. Business release order

**Decision:** Confirmed initial business release order:

1. Spaza shop
2. Kota takeaway
3. Barber shop
4. Car wash
5. Hair salon

**Rules:**
- Do not swap the spaza (Wave 1) and kota (Wave 2) production waves.
- Within Wave 3 (diversify), production follows the confirmed order: barber shop (3), car wash (4), hair salon (5).

**Status:** Approved and closed.

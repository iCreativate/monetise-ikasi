# Spaza customers

Customers are visitor NPCs (`src/visitor.js`) with a character from the existing library, a shopping plan and a budget. Decisions live in `src/customer.js` (pure, tested in Node); `src/business.js` connects them to the game; numbers and lines are in `SPAZA_BUSINESS.customers` and `SPAZA_BUSINESS.strings` (`src/business-config.js`). Office visitors are unchanged.

## Visit

| State | What happens |
|-------|--------------|
| `entering` | Appears on a street entry point (`TOWNSHIP_WORLD.plan.customerEntries`) and fades in. |
| `walking_to_door` | Walks the road and yard to the shop door (bottom door, facing Main Road). |
| `queuing_outside` | Shop full (`maxInside`, 6): takes a free tile just outside the door, faces the door, re-checks every 30 ticks. Patience drains at half rate. |
| `browsing_shelf` | Goes to the free browse tile nearest the display that holds the first thing on their list, faces it and looks for 30–70 ticks, then decides (below). |
| `waiting_for_counter` | Basket chosen but all 3 counter spots are taken: waits by the shelf, retries every 15 ticks. Patience drains. |
| `entering_room` | Walks to a free counter spot and faces the till. |
| `seated_waiting` → `agent_arriving` → `in_conversation` | Waits for Thandi (or the owner), asks for the basket, hears the total, pays. The sale goes through the ledger when the conversation ends. |
| `wrapping_up` → `leaving` → `fading_out` → `gone` | Says goodbye, walks to a street exit point (picked the same way as entries) and fades out. |

Paths are A\* over the walkable grid. Shelves, fridges, racks, the counter and walls are not walkable, and diagonal moves never cut a blocked corner. Shoppers step to the centre of their tile before a new route and snap onto path nodes instead of overshooting at 4× speed, so they never clip a corner.

## Decisions

- **Who arrives.** Weighted pick from `customers.roster`. The four approved spaza customers weigh 3. Four other walking customers weigh 1.5; they come from the kota, barber, car wash and hair salon casts (`BUSINESS_CAST` is unchanged). Everyone on the map is a different person while a roster character is free; only when all eight are out can a second copy of someone appear, never a third (`maxSameCharacter: 2`; set 1 for strict uniqueness, which caps the map at 8 customers and lowers sales).
- **What they want.** 1–4 products (per profile) drawn by `demand × likes[product]` (products not liked use `others`), quantity 1…`maxPerBasket`.
- **Spending money.** Whole rands in the profile's `budget` range. At the shelf the list is filled in order: never more than the shelf holds, and quantities are cut until the basket fits the budget. Customers cannot buy out-of-stock products or spend more than they carry; the ledger still rejects anything invalid.
- **Leaving without buying.**
  - nothing on the list is in stock → *nothing* (walk-out, −0.4 reputation);
  - in stock but over budget → *too dear*;
  - 4% *just looking*;
  - something on the list sold out → 25% *walk out* to buy it all elsewhere.
  Each says why ("Eish, no bread and milk today.", "Hayi, I'll come back on payday.").
- **Patience.** `patienceTicks` 600 of waiting at normal patience, scaled by the profile (`patience` 0.65–1.4). Normal service waits are about 40 ticks; impatience only bites when nobody can serve.
- **Counter.** The basket is re-trimmed to the shelf before the total is quoted and again before payment (another customer may have taken the last loaf).

`G.business.customerStats` counts arrivals, paid visits and each reason for leaving (plain data).

## Profiles

| Character | Profile | Budget | Items | Likes | Patience | Speed |
|-----------|---------|--------|-------|-------|----------|-------|
| `cus_gogo_brown_shawl` | daily groceries | R90–200 | 2–4 | bread, milk, sugar, rice, oil, eggs, soap | 1.4 | 0.8 |
| `cus_mother_child` | family shopping | R90–200 | 2–4 | bread, milk, eggs, sweets, chips, soap | 0.85 | 0.85 |
| `cus_schoolgirl` | snacks on the way home | R20–50 | 1–3 | chips, sweets, chocolate, cool drink, water | 0.7 | 1.1 |
| `cus_bucket_hat_rainbow` | shopping bags in hand | R60–160 | 2–4 | soap, cool drink, bread, chips | 1.0 | 1.0 |
| `cus_courier` | quick stop between deliveries | R30–80 | 1–3 | cool drink, water, chips, chocolate | 0.65 | 1.15 |
| `cus_khaki_hat_floral` | bread and a cool drink | R50–140 | 2–4 | bread, cool drink, milk, sugar | 1.1 | 0.9 |
| `cus_businesswoman` | on the way to work | R40–120 | 1–3 | water, chocolate, milk, cool drink | 0.75 | 1.0 |
| `cus_construction_worker` | lunch from the site | R50–130 | 2–4 | bread, cool drink, chips, eggs, water | 0.9 | 1.0 |

Average basket with full shelves: R57.50 (the previous demand-only basket averaged R59.50).

## Animation

Every roster character has only a walk cycle (4 views; W mirrored where the sheet has no W). Customers play `walk` while moving and stand on **their own** neutral walk frame otherwise (the animator's idle → walk "hold" fallback). Nothing is borrowed from another character, and no new frames are drawn. Playback speed follows movement speed, so the gogo walks slower than the courier. Facing comes from movement; when standing, customers face the shelf they browse, the till or the shop door. Scale is the shared `CHARACTER_HEIGHT_PX`; depth sorting is the renderer's usual x + y with furniture and staff. If the character data or an atlas fails to load, the procedural figure is drawn instead.

Not used for moving customers: the `cus_static_*` poses (no walk cycle) and `cus_varsity_bucket_hat` (outlined first-batch style and a 4-frame walk; available if the style mix is acceptable).

## Outstanding artwork

These would replace the neutral-walk-frame stand-ins; see `docs/CHARACTER_MISSING_SHOTS.md` and `docs/CHARACTER_SHOT_CHECKLIST.md`.

- Idle (standing, 4 views) for all eight roster customers, used when queuing, browsing and at the counter.
- A browse/reach pose (looking at or taking from a shelf) for the roster customers.
- A paying pose (handing over money) for the roster customers.
- `cus_mother_child` side walks have only 3 frames (E/W); a full side cycle would smooth it.
- Walk cycles for the static-only spaza cast (`cus_static_b1_student`, `cus_static_b1_mother_and_child`, `cus_static_b1_gogo_elder`, `cus_static_b1_teen_shopper`) if they should walk in.

## Performance

Measured in the browser with the real game code: 14 customers on the map cost about 0.007 ms of simulation per tick. A fresh street route (entry to door) costs at most 0.03 ms. Routes are cached (64 entries) and reused while every tile on them is still walkable. Animators live in a `WeakMap` beside each NPC, so nothing per-customer is allocated per frame. The map holds at most 14 customers (`maxVisitors`) and 6 in the shop.

## Measured balance

15 days, reordering whenever shelf + storeroom falls below a shelf's worth:

| | Sales/day | Revenue/day | Net/day | Walk-outs/day |
|---|---|---|---|---|
| Before (counter only, lobby spawn) | 8.6 | R488 | +R7 | 0 |
| Street entry, browsing, budgets (two runs) | 7.6–7.9 | R427–446 | −R3 to −R9 | 0.2 |

About 10% fewer sales: each visit is longer (street walk, browsing). Knobs: `maxInside`, `browseTicks`, the entry points, `maxSameCharacter`, budgets.

Never reordering for 12 days: 111 arrivals, 51 paid, 37 *nothing*, 11 *walk out*, 3 *just looking*, reputation down to 20. With nobody able to serve for 1,500 ticks, 8 customers gave up (*impatient*). No customer stood on a non-walkable tile, no basket exceeded its budget, and no character appeared more than twice at once.

## Tests

`node tools/customer-test.mjs` runs 16 checks:
- the roster uses the approved IDs, has no duplicates, and every customer exists with its own 4-view walk;
- profiles are sane;
- every product has a real display and a spoken name;
- picking prefers free characters and respects the copy cap;
- budgets are whole rands;
- wants stay in range and follow preferences;
- across 4,000 random baskets, none is over budget or over the shelf;
- out-of-stock and unaffordable items are reported;
- quantities are cut to fit the money;
- each way of leaving fires as expected;
- the counter re-trim works;
- the chosen basket sells through the ledger for exactly its total.

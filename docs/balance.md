# Economy Balance Simulator

Two tools. `tools/township-measure.mjs` measures the township businesses by playing the real game; `tools/balance-sim.js` (below) models only the upstream office game.

## Township measurement

```bash
node tools/township-measure.mjs --days 12 --business both   # spaza | kota | both | barber
```

Starts a static server and headless Chrome (needs Google Chrome and python3; set `CHROME` for another binary), starts a fresh township game and plays it the way an attentive player would: buy, buy all equipment, stock, hire one person, open, and restock every morning. The Kota's unlock and price are covered by injected cash so its trading can be measured on its own. The simulation is stepped directly at in-game speed 4 (`simulationTick(4)`, 150 steps a day). Per day it prints reputation and each business's customers, revenue, cost of sales, running costs and net profit, plus any cash that moved outside every business's books. Customer arrivals are random: compare averages over several days.

### Baseline (22 Dec 2026, before the stabilisation fixes)

| Run | Customers a day | Revenue a day | Net a day |
|-----|-----------------|---------------|-----------|
| Spaza only, level 1, one assistant (12 days) | 6.6 paid of 8.7 | R396 | **+R9** |
| Spaza and Kota together, Kota level 1, one cook (8–12 days) | Kota 1.4–1.5 sales | Kota R43–47 | Kota **−R166 to −R170** |
| Kota only, level 1, one cook (3 days) | 4.3 sales | R173 | **−R89** |

- The spaza breaks even at best. Every day's profit is small against R120 of running costs, so the R16,400 needed to open the Kota takes many weeks or a loan.
- The Kota loses money at level 1. Its arrival target is 26 customers a day at reputation 50 (about 19 at the measured reputation of 36), but about 5 arrive. Cause: `maxSameCharacter: 1` with a 6-character roster allows at most 6 Kota customers on the map, a visit is mostly walking along the street, and spaza customers use some of the same characters (`food-customer.js` `spawnFoodCustomer` returns null when no character is free). The visitor cap (8) never binds.
- No cash moved outside the books in the combined run. In a Kota-only run R20 a day is charged by `calculateDailyCosts` but booked by no ledger, because the spaza ledger that normally takes the remainder does not exist.
- These are measurements of the code as it was, not balancing decisions.

### After the stabilisation fixes

| Run | Customers a day | Revenue a day | Net a day |
|-----|-----------------|---------------|-----------|
| Spaza only, after the owner stopped serving customers (12 days) | 5.4 paid of 8.2 | R336 | **−R12** |
| Spaza only, after reputation stopped being rounded each day (12 days) | 5.4 paid of 8.3 | R307 | **−R19** (reputation 35 → 43) |
| Spaza and Kota together after all stabilisation fixes (12 days) | Spaza 5.3 paid of 8.1; Kota 1.75 sales | Spaza R333; Kota R57 | Spaza **−R11**; Kota **−R162** |

- Neither business paid at level 1 with one employee. Phase 3 below found the cause was service speed, not margins.
- Earlier runs could show a small amount "off the books" on some days. That was the tool, not the game: the page's frame loop calls `simulationTick(0)` between measured days and a customer can still pay then. The tool now carries its cash mark across days.
- The owner had been serving about one customer a day for free. Without that the spaza loses a little every day it trades, so it needs balancing (stabilisation phase 3).

### Phase 3: service speed (22 Dec 2026)

Prices and ingredient costs were left alone: a quarter kota already makes 64% and the spaza about 34% on cost. Both businesses lost money because too few customers got served in a 600-tick day. A probe counting where each customer spends their time found:

- **Kota.** A customer who appeared on the street reserved a hatch spot for the whole walk in (about 250 ticks), so the two hatch spots were held by people still walking while customers already there queued. Customers who had ordered also walked to a waiting spot and back, holding the hatch longer than the cooking took. The cook was idle most of the day with finished orders waiting.
- **Spaza.** The level 1 kiosk serves one customer at a time. After each sale the assistant stayed tied to the customer for a fixed 30-tick wrap-up, and customers outside re-checked the door only every 30 ticks.

Changes: a Kota customer walks to the hatch without reserving it and takes a free hatch or waiting spot on arrival; queuing customers leave two waiting spots for people whose food is cooking; a customer whose order is already cooking waits at the hatch. Spaza customers use `wrapUpTicks` (12) and re-check the door every `counterRetryTicks` (15). Config: spaza `linePauses` [32, 28, 24] → [16, 12, 10]; Kota `orderPauses` [28, 24] → [18, 14], `collectPause` 20 → 12, `maxVisitors` 8 → 14, `maxSameCharacter` 1 → 3 (six walkers at level 1, shared with the spaza).

| Run (12 days, level 1, one employee each) | Customers a day | Revenue a day | Net a day |
|-----|-----------------|---------------|-----------|
| Spaza only | 10.3 paid of 11.6 | R596 | **+R80** |
| Kota only | 11.3 sales | R425 | **+R60** |
| Both together | Spaza 8.0 paid of 8.5; Kota 11.3 sales | Spaza R489; Kota R415 | Spaza **+R39**; Kota **+R57** |

Trials on the way: the code changes alone left the Kota at −R67 and the spaza at −R7 a day; more Kota customers without the hatch fixes stopped at about 8 sales a day however short the pauses. Together the spaza earns less than alone because the Kota uses some of its customer characters.

### Business books, step A (22 Dec 2026)

Running costs are now charged per owned business, the same lines its ledger books (`docs/FINANCE.md`). Each business's own costs are unchanged (spaza R120 a day at level 1: assistant R100, rent R20; Kota R195: cook R130, rent R30, gas and power R35), so its net profit is unchanged. What changed is the wallet: office costs that were charged on top in a township run (and the spaza room's R20 rent in a game that owns only the Kota) are gone, so "cash off the books" is R0 in every run. Re-measured over 20 days, level 1, one employee each:

| Run | Customers a day | Revenue a day | Net a day |
|-----|-----------------|---------------|-----------|
| Spaza only | 10.4 paid of 11.3 | R572 | **+R69** |
| Kota only | 11.2 sales | R427 | **+R70** |
| Both together | Spaza 8.3 paid of 8.5; Kota 11.7 sales | Spaza R505; Kota R429 | Spaza **+R45**; Kota **+R67** |

Within the day-to-day spread of the phase 3 runs (10-day runs of the same build gave spaza +R62 and Kota +R39). `tools/finance-check.mjs` confirms each day that the cash moved equals the books.

### Barber shop (24 Dec 2026)

`--business barber`: the barber alone, level 1, one barber, starting reputation. First tuning (arrival target 14 a day, 8 customers on the map, street entries as far as x 16) gave 3.5 customers and R166 a day, net **−R28**: most of a visit was the walk along School Street, so the visitor cap bound. With 20 a day, 12 on the map, nearer street entries and slightly higher student and courier budgets, 8 days gave **5.4 customers, R271 revenue, net +R71 a day**. One barber is busy for about a third of the day, so a second chair and barber (R5,000 and R140 a day) only pay once reputation or the premises level brings more customers.

Level 2 retune (24 Dec 2026, `--level 2 --staff …`, added to the tool with `--verbose` visitor states). Fully staffed, level 2 lost about R300 a day on 2–4 customers, for three reasons found in the visitor states: (1) six roster characters at two each capped the map at 12, so the level 2 and 3 visitor limits were unreachable (now five each); (2) customers walked to the counter to pay, so finished customers held chairs waiting for the counter while booked customers held the counter waiting for a chair, and most gave up (now they pay in the chair: impatient walk-outs fell from 34 to 0 over 8 days); (3) customers walked to a chair only after their barber started, leaving the chair empty for the walk (now they sit as soon as they book, and a barber starts on whoever is seated: one barber went from about 5 to 8–9 customers a day). Level 2 traffic ×2.2 (was 1.6) with 24 on the map, level 3 ×3.2 with 30, level 1 15 on the map. 10 days each: level 1 one barber +R108 to +R136; level 2 one barber +R251, two barbers +R210, three barbers and a receptionist **−R112**; level 3 three barbers −R30 (many lounge customers leave over budget for the design and colour services; not yet tuned).

Level 3 tune (24 Dec 2026). Level 3 with three barbers lost about R63 a day. Two causes, found by counting where customers and chairs spent each step: (1) a barber could start on a booked customer still looking for a chair and then stood idle, while the chairs filled with customers no one was working on, so a full team worked like one barber (fixed: a barber starts only on a seated customer, `food.js`); (2) the fade with design (R90) and the colour (R130) were also asked for by customers who did not name them, and most of those, and the student who did, could not afford them (about 5 walk-outs a day). Now only customers who like them ask, and level 3 customers have 30% more to spend (`budgetMult: 1.3`). A visitor cap of 40 at level 3 sold about 1.5 more a day but doubled impatient walk-outs, so it stays at 30. Mean of three 10-day runs each: level 1 one barber +R198 (was about +R104: the seating fix removed about 10 impatient walk-outs per run); level 2 one barber +R235, two barbers +R129; level 3 one barber +R309, two +R290, three +R133. Not yet tuned: a chair is held while its customer walks over from the counter (about 100 ticks against 30–55 for a service), so any barber shop serves about 10–12 a day, extra barbers mostly wait, and the upgrades pay back slowly (level 2 about R35 a day over level 1, level 3 about R75 over level 2). Letting the nearest waiting customer step up to the counter lifted level 1 to about +R221 and level 3 sales by about 1.5 a day; it is left out because it also changes levels 1–2 and the Kota.

Barber walking limit (24 Dec 2026). Counting where chairs and the counter spent each step showed every barber shop limited by walking: a chair is held while its customer walks over from the counter (about 90 of 160 ticks), and the two counter places were mostly held by waiting customers walking up to them. Changes: (1) a free counter place goes to the waiting customer nearest it (also the Kota's hatch; Kota level 1 unchanged within noise: about 11 sales, +R34 a day against +R38); (2) a booked customer with every chair taken waits on the free waiting spot nearest a chair; (3) more chairs as the shop grows: 2, 4 and 6 (was 2, 3 and 4); (4) a third counter place at levels 2 and 3. More chairs alone sold almost nothing more, because the counter then bound; with the third place the chairs fill. A visitor cap of 40 at level 3 added about 2.5 sales a day (+R100) but doubled impatient walk-outs and puts many more sprites on the map, so it stays at 30. Level 3 now costs R32,000 (was R40,000). Mean of two or three 10-day runs: level 1 one barber +R200; level 2 one barber +R317, two +R296; level 3 one barber +R496, two +R495, three +R319. Level 2 pays back in about 128 days (+R117 a day over level 1) and level 3 in about 179 (+R179 over level 2). Faster walking (×1.5 for barber customers) was the strongest single lever (level 3 two barbers about +R525 before the chairs) but would make barber customers walk faster than everyone else.

### Player-set prices, step B1 (22 Dec 2026)

Prices are tuned so the market (list) price is the best price for each item on its own (`docs/FINANCE.md`, table there). At list prices nothing changes: 20 days, both businesses, spaza +R40 and Kota +R65 a day (spaza 8.2 paid of 8.5; Kota 11.5 sales), within the spread above. `tools/finance-check.mjs --price-share 1.1` plays with every price 10 % over list and checks every sale is charged at the player's price.

### Spaza profitability audit and Daily Auto-Stock (25 Dec 2026)

`tools/spaza-audit.mjs` plays a fresh spaza and prints each closed day's books against the cash moved. Players reported the spaza losing money. The audit found **no accounting error**:
- cash moved equals takings − running costs − stock bought on every day; a mismatch only shows when an order placed at the next morning's opening falls in the next day's books, and the days add up exactly;
- stock bought is never booked as a cost, and cost of goods is never counted twice;
- no product sells below its unit cost, delivery fees included.

The losses came from three things:
1. **Delivery fees from fragmented auto-ordering.** Smart Operations ordered hourly, per item, below the free-delivery amount. Fees averaged **R69 a day, about 45% of gross profit**, and net profit fell to +R32 a day.
2. **Staff beyond demand.** At level 2 a cashier (R110 a day) costs about what the extra customers bring in, so the shop breaks even.
3. **Cash against profit.** Cash falls on restock days while the books show a profit, which reads as losing money. The Manage panel now shows both and the difference.

The correction changes how stock is bought; prices, costs and demand are unchanged, and no money is added. Daily Auto-Stock (`docs/PROCUREMENT.md`) batches a supplier's items into one delivery, drops the fee at free delivery, lifts every low product above its minimum before filling any to target, and spends within a daily budget, never touching tonight's running costs.

10 days each, level 1, one shop assistant (R120 a day in running costs) unless noted. Runs of the same setup vary by about ±R15 a day.

| Buying style | Net a day | Fees a day | Deliveries a day |
|--------------|-----------|------------|------------------|
| Instant Buy each morning (no fee) | +R56 to +R69 | R0 | 0 |
| Deliveries panel each morning, one order per supplier | +R59 to +R62 | R31 | 1.2 |
| Old Smart Operations auto-ordering | **+R32** | **R69** | many |
| Daily Auto-Stock, R1,000 budget | **+R69 to +R74** | R7 to R15 | 0.8 to 1.1 |
| Daily Auto-Stock, R300 budget | +R5 to +R7 | R52 | 1.9 |
| Daily Auto-Stock, R1,000, level 2 | +R46 | R8 | 0.8 |
| Daily Auto-Stock, R1,000, level 2 with a cashier | **−R1** | R8 | 1.1 |

- At R1,000, auto-stock does as well as buying by hand with no fee.
- A small budget still works and never overspends, but it buys in small amounts that pay the fee more often.
- Level 2 with a cashier is a genuine loss at today's demand (gross R234 against R235 running costs); the auto-stock notices point this out ("gross profit but a net loss").

## Office game simulator

### Quick Start

```bash
node tools/balance-sim.js
```

Simulates 30 days of gameplay for all 9 company types with an "optimal-ish" hiring/expansion strategy. No dependencies — runs standalone with inline config extracted from `src/config.js`.

### What It Models

- **Starting state**: $10,000 cash, reputation 35, starting rooms + 1 agent per room
- **Hiring schedule**: 1 new agent every 3 days, cycling through delivery and growth offices
- **Room expansion**: auto-builds rooms when hiring into new office types
- **Daily costs**: room upkeep + agent salaries
- **Revenue streams**:
  - Project completions (delivery/growth agents, weighted by office role)
  - Walk-in customer sales (fashion_retail with walkinMultiplier)
  - MRR growth (SaaS/exponential models)
  - Organic funnel (reputation-driven visitor pipeline)
- **Cost centers**: infrastructure offices (support, HR, finance, legal, IT, R&D, warehouse) have negative project pay — they cost money but provide passive bonuses
- **Infrastructure bonuses**: legal +15% project pay, IT +8% efficiency, finance (tracked)
- **Company bonuses**: projectPayMultiplier, reputationPayMultiplier, walkinMultiplier, organicMultiplier, hireCostDiscount, etc.
- **Reputation**: support agents increase it, absence decays it

### Output

1. **Summary table** — Day 10/20/30 profit, total revenue, reputation, valuation per company
2. **Cash balance chart** — Start vs end cash, min/max, bankruptcy warnings
3. **Fashion Store breakdown** — Detailed daily log (revenue, walk-in, costs, profit, cash, rep)
4. **Balance warnings** — Flags for bankruptcy, low revenue, below-median performance

### Limitations

- Hiring schedule is fixed (every 3 days) — real players adapt to cash flow
- Revenue model is simplified (avg pay / avg time * weight) — doesn't model project queue, agent idle time, or multi-phase work
- Walk-in revenue is estimated from probability curves, not full visitor state machine
- No random events, loans, or strategic decisions modeled
- Infrastructure bonuses are approximated (actual game applies them differently per project)

### Keeping It Updated

When changing `src/config.js` values (project pay, salaries, room costs, company bonuses), update the corresponding inline constants at the top of `tools/balance-sim.js`. Key sections:

| Simulator Constant | Source in config.js |
|---|---|
| `AVG_PROJECT_PAY` | Average of `basePay` across `PROJECT_TEMPLATES` per office |
| `AVG_COST_PAY` | Average of negative `basePay` for `cost: true` templates per office |
| `AVG_PROJECT_TIME` | Average of `time` across `PROJECT_TEMPLATES` per office |
| `AGENT_SALARY` | Direct copy from config |
| `ROOM_COSTS` | Direct copy from config |
| `COMPANY_TYPES` | Subset — bonuses, available, startUnlocked |

### Economy Design Notes

### Revenue vs Cost Centers

Offices are categorized into three tiers:

- **Delivery** (weight 1.0) — core revenue-generating work (seo, engineering, shopfront, etc.)
- **Growth** (weight 0.3) — pipeline/funnel work that amplifies delivery (sales, marketing, pr)
- **Infrastructure** (weight 0.15) — cost centers with negative project pay but passive bonuses

Infrastructure offices never generate direct profit. Their value comes from passive effects:
- **Legal**: +15% pay on all completed projects
- **IT**: +8% global efficiency
- **Finance**: budget visibility (future feature)
- **HR**: reduced hiring costs, better candidates
- **Support**: reputation maintenance (prevents decay)
- **R&D**: breakthrough innovations, random pay multipliers

Players must decide when the passive bonus ROI justifies the ongoing cost.

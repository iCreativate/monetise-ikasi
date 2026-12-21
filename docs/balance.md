# Economy Balance Simulator

Two tools. `tools/township-measure.mjs` measures the township businesses by playing the real game; `tools/balance-sim.js` (below) models only the upstream office game.

## Township measurement

```bash
node tools/township-measure.mjs --days 12 --business both   # spaza | kota | both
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

- Neither business pays at level 1 with one employee. The Kota's arrivals are still limited by its 6-character roster (see the baseline notes); that and the spaza's margins are the first balancing work.
- Earlier runs could show a small amount "off the books" on some days. That was the tool, not the game: the page's frame loop calls `simulationTick(0)` between measured days and a customer can still pay then. The tool now carries its cash mark across days.
- The owner had been serving about one customer a day for free. Without that the spaza loses a little every day it trades, so it needs balancing (stabilisation phase 3).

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

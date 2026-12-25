# Save system, idle income and player progression

Township runs save to the device and continue on the next visit. While the game is closed, the spaza keeps trading on the stock it holds. Players earn XP from real trading, missions and achievements, and climb five ranks.

## Modules

| File | Role |
|------|------|
| `src/save-config.js` | Storage keys, autosave interval, idle-income settings (`OFFLINE`) |
| `src/save-format.js` | Pure: envelope, checksum, version migrations, shape validation, ledger fitting (`normaliseBusiness`) |
| `src/offline.js` | Pure: time-away window, away demand, `tradeWhileAway()` simulation |
| `src/save.js` | Connects `G` to `localStorage`: snapshot, write with backup, read with fallback, restore, settle time away, autosave and tab handling |
| `src/save-events.js` | `requestSave(reason)`: gameplay modules ask for a save without importing storage code |
| `src/progress-config.js` | XP rates, level thresholds, ranks, missions, achievements |
| `src/progress.js` | XP, level, rank, mission and achievement evaluation, rewards |
| `src/ui/game-panels/save.js` | Save panel, load warnings, "Welcome back" summary |
| `src/ui/game-panels/achievements.js` | Achievements panel |
| `tools/save-test.mjs` | Node tests (22) for the pure modules |

## Save structure

One `localStorage` entry, `monetise-ikasi.save`, holds a JSON envelope:

```
{ format: 'monetise-ikasi-save', version: 4, savedAt, lastActiveAt, sessionId, checksum, data }
```

- `savedAt` and `lastActiveAt` are milliseconds since 1970 (device clock).
- `sessionId` identifies the browser tab that wrote the save.
- `checksum` is FNV-1a over the `data` JSON. It detects damage, not cheating: the save is on the player's own device.

`data` (version 15):

| Field | Contents |
|-------|----------|
| `companyType` | Business type picked at start |
| `money`, `totalRevenue`, `reputation`, `debt`, `loanCount`, `gameWon` | Economy |
| `day`, `dayTicks`, `week` | Calendar, including progress through the current day |
| `business` | Ledger of the owned playable business, `null` until one is bought: per product `shelf`, `store`, `avgCostCents`, `soldTotal`, the product's books `boughtUnits`, `revenueCents`, `cogsCents`, `wasteUnits`, `wasteCents` (`docs/FINANCE.md`), optional `inStock { ticks, from }` (open ticks the product had stock and `soldTotal` when counting began, `docs/DECISIONS.md`; dropped if it does not fit the sales); `today`, `yesterday`, `lifetime` accounts; `recentTx`, `nextTxId` (duplicate-sale protection keeps working after a load); `openingStockCents`; `customerStats`; `stats { daysClosed, profitableDays, expensesCents, costs }` (trading days, profitable days, every day-close running cost since purchase, and the same split into `wagesCents`, `rentCents`, `utilitiesCents`, `upkeepCents`; `costs` is `null` for a save made before version 7 until its next day close); `history[]` (the last 30 closed days, `docs/FINANCE.md`); `prices { productId: cents }` (prices the player set; none = list price); `yesterday.costs` (that day's cost lines); optional `today.lostBy` / `yesterday.lostBy { reason: count }` (lost sales by reason) and `yesterday.unpaid { billsCents, owedCents, wagesUnpaid }` (day report, `docs/FINANCE.md`); optional `today.work` / `yesterday.work { roleKey: { staffTicks, busyTicks } }` (how busy staff were, `docs/WORKFORCE.md`); `demand { ticks, arrivals }` (live play only) |
| `ledgers` | Ledgers of owned food businesses by id (`kind: 'food'`): per ingredient `store`, `avgCostCents`, `usedTotal`, optional `inStock` (as for the shop, from `usedTotal`); `today`, `yesterday`, `lifetime` accounts (revenue, cost of goods, purchases, waste, sales, orders cooked, lost sales; optional `lostBy`, `work` and `yesterday.unpaid` as for the shop); `recentTx`, `nextTxId`; `customerStats`; `stats` (as for the shop, with `costs`); `history[]`; `prices { menuItemId: cents }` (`docs/KOTA_BUSINESS.md`, `docs/FINANCE.md`) |
| `staff` | Every employee except the owner: `roleKey`, `name`, `characterId`, `stationRoom`, `businessId` (the business they work for), `salary`, `mood`, `energy`, `skill`, `unpaidDays`, `hiredDay` |
| `world` | `plots` (plot statuses) and `expansions` (land bought, in purchase order) |
| `progress` | `level`, `bonusXp`, `completed[]`, `claimed[]` (missions), `achievements { id: day earned }` |
| `empire` | Owned businesses: `businesses { id: { plotId, status ('setup' / 'operational' / 'closed'), purchasedDay, openedDay (null until opened), level (premises level, 1 if unknown), upgrades[], equipment[], costs { purchaseCents, setupCents, upgradesCents, premisesCents } } }` and `log[]` (last 100 purchases, hires, openings and closings) (`src/empire.js`, `docs/BUSINESS_FRAMEWORK.md`); `automation { tier, on, budgetCents, reserveCents, branch, vacancies[], last }` (`docs/AUTOMATION.md`); per business `arrears { rentCents, utilitiesCents, upkeepCents }`, `arrearsDays`, `closedFor` (`'arrears'` when the landlord closed it); `loan` (`null` or `{ principalCents, feeCents, lateFeesCents, paidCents, instalmentCents, dueCents, nextDueDay, takenDay, missed }`) and `distress { bankruptDays }` (`docs/FINANCE.md`); `procurement { orders[], history[], settings, limits, spent, enabled, deferred, short, nextId }`: deliveries booked, the order history, and Daily Auto-Stock's switches, budgets, product rules, today's spending and deferred or short products (`docs/PROCUREMENT.md`; optional, older saves load with none); `milestones { reached[] }`: each `{ businessId, level, day, notified }` once a business met the requirements of a premises level, and whether its notice was shown (`docs/GROWTH.md`; optional, older saves start with none and are notified once for any level already met); per business `buildTicksLeft`: game ticks left on a premises rebuild in progress, so a reload carries on with the builders instead of finishing or restarting them (optional) |
| `notices` | Notification log (last 60) |
| `firedEventIds` | One-off random events already seen |

**Not saved** (rebuilt or temporary): customers on the map, food orders in progress, particles, camera position and zoom, selection, open panels, game speed, and the owner's figure (recreated). Rooms are not saved: township rooms come from the fixed plan, and the township UI cannot place new ones. The premises room is rebuilt from the saved premises level on load (`syncAllPremisesLayouts`, `docs/SPAZA_PREMISES.md`).

On load, ownership is restored first (upgrades set shelf and storeroom capacities) and fitted to the business catalogue: unknown businesses, upgrades and equipment are dropped, and so is an upgrade whose prerequisite is missing (`normaliseEmpire`). A save with no business (a new game before the first purchase) loads with cash only. Idle income is settled only for an operational business.

Then the ledger is fitted to the current catalogue, using the definition with the owned upgrades applied:
- products added since the save start empty;
- products no longer sold are dropped;
- a shelf above its capacity spills into the storeroom;
- missing counters start at zero.

## Versions and migrations

`SAVE_VERSION` is 15. `MIGRATIONS[n]` turns version *n* data into *n + 1*, and loading applies every step in order. A save from a **newer** version is never loaded or overwritten; this tab then runs without saving and tells the player.

| Version | Change |
|---------|--------|
| 1 | First format: the state of commit `9c79a6b` (missions without achievements, ledger without day stats or demand counters). No version-1 save was ever written by a released build; it is kept as the reference migration and tested. |
| 2 | Adds `progress.achievements`, `business.stats` (days closed are rebuilt as `day − 1`) and `business.demand` |
| 3 | Adds `empire`: the running business becomes an owned business on its catalogue plot with no upgrades |
| 4 | Business lifecycle. An existing owner keeps the business **open**, with every item of equipment, its plot marked owned, cash, stock and staff unchanged, and zero recorded purchase costs (the game gave it to them). Adds `empire.log`. Only new games start with R5,000 and no business |
| 5 | Premises levels. Every owned business starts at `level: 1` with `costs.premisesCents: 0`; nothing else changes |
| 6 | More than one business. Adds `ledgers: {}` and gives every staff member `businessId` (the business in `business`, or `null` with no business). On load each owned food ledger is fitted to its definition (`normaliseFoodLedger`), and staff of a business no longer owned are dropped |
| 7 | Business books. Adds `history: []` to the shop ledger and every food ledger. Money already booked is unchanged: lifetime running costs keep their total, and the split by cost line starts at the next day close. Day accounts gain `capitalCents` (0 for old days). On load a history longer than 30 days is trimmed and damaged rows are cleaned |
| 8 | Player-set prices. Adds `prices: {}` (everything at list price) to the shop ledger and every food ledger. On load, prices of items no longer sold are dropped and the rest are clamped to the allowed range |
| 9 | Equipment wear. Every owned business gets `condition: {}` (everything in good order) |
| 10 | Stock spoilage batches. Nothing changes in the data; held stock gets fresh batches on load |
| 11 | Unpaid wages. Staff gain `unpaidDays` (0 on load) |
| 12 | Hire day. Staff gain `hiredDay` (`null` for people hired before) (`docs/WORKFORCE.md`) |
| 13 | Automation. Adds `empire.automation` with no tier bought and the default limits (`docs/AUTOMATION.md`) |
| 14 | Running out of cash. Every owned business gains `arrears` (nothing owed), `arrearsDays: 0`, `closedFor: null`; the empire gains `loan` and `distress { bankruptDays: 0 }`. Office-game `debt` becomes a loan with no fee repaid in 4 instalments, and `debt` is set to 0 (`docs/FINANCE.md`) |
| 15 | Daily Auto-Stock and per-product books. Where Smart Operations (automation tier 2 or above, switched on) was ordering stock, auto-stock is switched on for the same businesses: every owned business with Multi-Branch, otherwise the chosen branch or the first owned business. Budgets, rules and orders are unchanged. Per-product books start at zero (`docs/PROCUREMENT.md`, `docs/FINANCE.md`) |

To change the format:
1. bump `SAVE_VERSION`;
2. add `MIGRATIONS[old]`;
3. extend `validateData()`;
4. add a test in `tools/save-test.mjs`.

## When the game saves

| Trigger | How |
|---------|-----|
| Start of a run, and right after settling time away | Immediately |
| Every 30 seconds | Interval |
| Tab hidden, app sent to background, page closed | `visibilitychange`, `pagehide` |
| Stock order, land bought, mission claimed, achievement or level earned, day closed | `requestSave()`, written 1.5 s later so a burst writes once |
| "Save now" in More → Save game | Immediately |

Every write first copies the previous readable save to `monetise-ikasi.save.backup`.

## Damaged, missing and conflicting saves

| Situation | Result |
|-----------|--------|
| No save | Normal start: welcome screen, then business picker |
| Main save damaged (bad JSON, checksum mismatch, wrong shape) | Damaged text kept in `monetise-ikasi.save.corrupt`; the backup is loaded; warning toast |
| Main save and backup both damaged | New game; a dialog explains; damaged copy kept |
| Save from a newer version | New game without saving; the newer save is not touched; a dialog explains |
| Browser blocks storage (some private modes) | Game runs; Save panel and a toast say progress will be lost |
| Write fails (storage full) | Game keeps running; the Save panel shows the problem; the next save retries |
| Same game opened in a second tab | The older tab sees the other tab's save, stops saving and shows a warning, so the two never overwrite each other |
| Bankruptcy | The save is deleted: the run is over |
| Restart (Settings or Save panel, with confirmation) | Save and backup deleted, saving stopped, page reloaded |

## Idle income

### Rules

1. **Time away** is now minus `lastActiveAt`:
   - It is never negative: if the clock moved back, it counts as 0.
   - At most **8 hours** count (`OFFLINE.maxHours`).
   - Absences under 2 minutes are not settled.
2. **Game time:** each real hour away is one game day (`gameDaysPerHour`). Live play runs a day in about 10 seconds at 1×, so being away always earns far less per real minute than playing.
3. **Every open business trades** on one shared clock (`runAway` in `src/offline.js`): the spaza (`shopTrader`) and each food business (`foodTrader`). A business that is closed or still being set up does not trade, but its rent and wages are still charged, as in live play. With no business open, no time passes.
4. **Customers per day away** are based on each business's own live demand, measured only during live play:
   - The base rate is `demand.arrivals / live days`.
   - It is capped at the arrival rate the current reputation allows (`perDay × max(0.2, reputation / 50)`).
   - It is multiplied by `awayEfficiency` 0.75.
   - Until there is one live day of history, the base rate is the fallback of 6, so 4.5 customers a day.
   - Arrivals are spread evenly through the day; there is no random flat amount.
   - A food business also cannot serve more orders than its cooks can make (`kitchenOrdersPerDay`: cooks × orders per cook ÷ average preparation time). It needs at least one cook whose equipment is owned.
5. **Each spaza customer** goes through the same code as a live customer:
   - Thandi first refills the shelves from the storeroom.
   - Profile, budget and wish list are chosen as live (`customer.js`).
   - The shelf decision is the live one (`decideAtShelf`). Customers can find nothing, find it too dear, only browse, or walk out because something is missing.
   - A sale is the ledger's all-or-nothing `sellBasket`. **No stock, no sale.**
6. **Each food customer** orders from the menu on sale with the live order choice (`chooseFoodOrder`: likes, budget, number of items). The kitchen takes the ingredients from the storeroom by recipe (`startCooking`) and the customer pays on collection (`sellOrder`). An order the storeroom cannot make is a lost sale. No tips are earned while away.
7. **Each day that ends while away** goes through the live day-cycle steps:
   - the day number advances;
   - wages and rent are charged (`calculateDailyCosts()`, including the first-room grace period);
   - every business's accounts close (`closeDay`, `closeFoodDays`) with its own costs, and day stats count it;
   - every fifth day the week advances and loan interest is added to debt.
8. **A business stops trading early** when its stock is gone (spaza shelves and storeroom, or no menu item the storeroom can make) or when a whole day inside the absence ends without a single sale (what is left is not what customers want). The others keep trading. **The clock stops**, and nothing more happens until the player is back, when every business has stopped or cash is at or below zero after paying a day.
9. Reputation does not change while away.
10. Unchanged while away: random events, staff mood and energy, and stock orders. The player buys stock; the shop never orders it.

XP from sales made while away comes automatically from the ledger, like live XP. Missions and achievements reached while away are recorded when play resumes.

### Duplicate earnings

Time away is always measured from `lastActiveAt`, and `lastActiveAt` only moves forward:
- It is stamped with the current time on every save while the page is visible. Autosaves in a hidden tab keep the stamp from the moment the tab was hidden, because the game loop does not run there.
- It is set to "now" in the same write that records a settlement.

Consequences:
- Reopening the game straight after a settlement finds nothing to pay.
- A hidden tab doesn't run the game loop. Its hidden time is settled once on return, and the save on hiding stamps the start of the absence.
- Winding the clock back does not move the stamp back, so the same hours cannot be paid twice.
- Winding the clock forward pays at most 8 hours, and only through real sales of stock the player bought.
- A second tab cannot double-pay either. It loads the save, settles and saves; the first tab then becomes read-only.

### Summary

On return, a "Welcome back!" dialog pauses the game and shows:
- time away (with "only 8 h count" when capped);
- how long the shop traded and how many days closed;
- customers served and lost;
- takings;
- wages and rent;
- loan interest (if any);
- cash change;
- profit after the cost of the stock sold;
- XP earned;
- why the shop closed, if it did.

Profit is shown as well as cash because selling stock that was already paid for raises cash even on a loss-making day.

### Measured (spaza catalogue, reputation 33, 40 seeded runs each, `tools/save-test.mjs` helpers)

| Away | Stock at start | Served | Takings | Wages & rent | Cash change | Profit after stock used |
|------|----------------|--------|---------|--------------|-------------|-------------------------|
| 1 h | Opening stock | 5.8 | R327 | R120 | +R207 | −R36 |
| 8 h | Opening stock | 37 | R1,664 | R960 | +R704 | −R512 |
| 8 h | Full storeroom | 44 | R2,482 | R960 | +R1,522 | −R321 |

In the browser, 3 hours away from a part-stocked shop paid 9 customers, R306 takings and R360 wages (cash −R54). The 30-hour test counted 8 hours, and the shop closed when it sold out.

## Player progression

**XP** is derived from the trading ledgers (the spaza's and every food business's) every time it is read, plus stored reward XP:
- +5 per customer served;
- +1 per R10 of takings;
- mission rewards (claimed by the player);
- achievement rewards (paid automatically).

A typical spaza customer is worth about 9 XP. Mission and achievement goals for customers served, takings and best day's takings add up every business; goals that count days (profitable days, days trading) use the business with the most, so two businesses open on one day still count one day. Stock goals count the spaza only. Rewards are XP only, never cash, so they can't inflate the economy.

**Levels** need `[0, 100, 250, 500, 850, 1300, 1900, 2700, 3800, 5200, 7000, 9500, 12500, 16500, 21500]` total XP.

**Ranks:**

| Rank | From level |
|------|-----------|
| Hustler | 1 |
| Entrepreneur | 4 |
| Business Owner | 7 |
| Mogul | 10 |
| Tycoon | 13 |

The new rank is announced on level-up and shown on the Missions level card (with the next rank) and in the HUD level tooltip.

**Missions** (11) are claimed by the player:
- first customer;
- first wholesale order;
- 10 customers;
- first profitable day;
- R500 in one day;
- hold R2,500 of stock;
- 50 customers;
- R5,000 takings;
- buy the back yard;
- 100 customers;
- R25,000 total revenue (kota site).

Completion latches, so a goal met for a moment stays done.

**Achievements** (14) are awarded automatically, once, in bronze, silver and gold tiers:
- customers served: 25, 250 and 1,000;
- takings: R10k, R50k and R250k;
- profitable days: 3, 10 and 30;
- days traded: 7, 30 and 100;
- stock held: R4,000 and R5,500 (the maximum the spaza can hold is about R5,950).

Each is stored as `achievements[id] = day earned`, and the XP is added in the same step.

**Rewards once:**
- A mission pays only if it is completed and not yet in `claimed`.
- An achievement pays only if its id is not yet in `achievements`.
- Both lists are saved, and a reload re-evaluates without paying again (tested in the browser).
- `progress.level` only rises, so a level-up message cannot repeat.

### Pace (browser, shop kept stocked, missions claimed at once)

| Day | Level | Rank | Served | Daily net |
|-----|-------|------|--------|-----------|
| 6 | 4 | Entrepreneur | 30 | +R14 (first profitable day) |
| 9 | 5 | Entrepreneur | 50 | +R7 |
| 16 | 6 | Entrepreneur | 93 | −R37 |

Business Owner (level 7, 1,900 XP) follows around day 22 at that rate. Mogul and Tycoon need about 5,200 and 12,500 XP; the spaza alone gets there only after a very long run, so they are meant for the later businesses.

## Tests

`node tools/save-test.mjs` runs 40 tests (the version 7 migration and the round trip of business history are in `tools/finance-test.mjs`, `docs/FINANCE.md`):
- **Format:**
  - round trip of every field;
  - missing save;
  - truncated, edited and foreign saves rejected;
  - newer version refused;
  - malformed data rejected;
  - v1, v2 and v3 → v4 migrations (an existing spaza owner keeps the open, equipped shop);
  - v4 → v5 migration (premises level 1, nothing spent on premises); premises level round-trips and an unknown level falls back to 1;
  - a new game with nothing bought, and a business under setup, round-trip;
  - ownership fitted to the catalogue;
  - ledger fitted to the catalogue;
  - restored ledger keeps rejecting old transaction ids.
- **Idle:**
  - 8-hour cap (20 h pays exactly what 8 h pays);
  - clock backwards and short breaks pay nothing;
  - no stock means no revenue and no wages;
  - stock, COGS and cash add up exactly;
  - days are charged and counted;
  - part days carry over;
  - closes on no cash, on selling out, and after a day without sales (but not on a part day);
  - away demand follows live demand;
  - deterministic with a seed.
- **Duplicates:**
  - save → load → settle → save → load pays once;
  - clock wound back and forward cannot repeat a payment.

Browser checks (headless Chrome, no console errors):
- New game writes a save.
- Reload restores cash, day, ledger, staff (Thandi), the back yard, missions, claims, achievements and notices, and skips the welcome screens.
- 3 hours away shows the summary with the game paused, and an immediate reload pays nothing more.
- 30 hours away counts 8.
- A damaged main save loads the backup.
- Both damaged starts a new game.
- A v1 save loads and is re-saved as v2.
- A v2 save loads with the spaza owned and no upgrades; upgrades bought later survive a reload with their larger shelves intact.
- A second tab makes this tab read-only.
- Restart deletes the save.
- An achievement pays 20 XP once across repeated checks and a reload.

## Limitations

- Saves live on one device and browser. Clearing site data deletes them; there is no cloud save or export yet.
- The device clock is trusted. Moving it forward earns at most 8 hours of real trading per move, limited by the stock the player bought.
- Speed is not saved: a loaded game starts at 1×.
- The office (non-township) game is not saved.
- Food businesses (the Kota) do not trade while the player is away. Their daily costs (rent, wages, utilities) are still charged for each day away and booked to their own ledger.

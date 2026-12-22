# Business books (profit and loss)

Every owned business keeps its own books, in cents: the spaza in `G.business` (`src/inventory.js`), each food business in `G.ledgers[id]` (`src/kitchen.js`). `src/finance.js` works out which running costs belong to which business and summarises the history; the ledgers book the money. All businesses share one wallet, `G.money`.

## What is booked where

| Money | When | Booked as | In net profit |
|-------|------|-----------|---------------|
| Takings | A customer pays (spaza checkout, Kota collection, idle trading) | `revenueCents` | Yes |
| Stock and ingredients bought | Order placed (cash leaves now) | `purchasesCents`; the stock is held at average cost | No, only when sold |
| Cost of goods | Item sold, or food wasted (cooked and not collected) | `cogsCents` (`wasteCents` shows the waste part) | Yes |
| Wages | Day close | `costs.wagesCents`: salaries of the business's own staff (`staffOf`); the owner draws none | Yes |
| Rent | Day close | `costs.rentCents`: `ROOM_COSTS` of the rooms whose `premisesOf` is the business; the first room on the map is free for the first 7 days (`ECONOMY.grace_period_days`) | Yes |
| Utilities | Day close | `costs.utilitiesCents`: `utilitiesPerDay` of the definition (Kota gas and power R35; spaza none) | Yes |
| Upkeep | Day close | `costs.upkeepCents`: running cost of owned upgrades and the premises level | Yes |
| Capital: purchase, equipment, upgrades, premises | Bought | `capitalCents` for the day, and `G.empire.businesses[id].costs` | No, it is an investment |

Gross profit = takings − cost of goods. Net profit = gross profit − (wages + rent + utilities + upkeep).

Running costs are charged once per business per day, when the day closes, while the business is owned: in setup, open or temporarily closed (a closed business takes nothing and still pays). A business not owned pays nothing. In a township run `calculateDailyCosts()` is the sum of the owned businesses' cost lines (`townshipDailyCosts`), and the same lines are booked to each ledger (`allCostLines()` is computed once per close and passed to both), so the cash charged always equals the costs booked. Office costs (perks, marketing, rooms not belonging to a business) are not charged in a township run.

Day close (`closeLedgerDay` in `inventory.js`, used by both ledger kinds):
- `yesterday` = the day's accounts plus `costs` (the four lines), `expensesCents`, `grossCents`, `netCents`;
- `stats.expensesCents` and `stats.costs` add the day (lifetime totals);
- `history` keeps the last `FINANCE.historyDays` (30) closed days, newest last: day, takings, cost of goods, gross, the four cost lines, expenses, net, stock bought, capital, waste, sales, lost sales;
- a new day starts at zero.

Time away closes days the same way (`save.js` `endDay`), so idle days appear in the history.

## Cash reconciliation

With no loans or events, for any period:

    cash change = takings − stock bought − capital − running costs
    net profit  = takings − cost of goods − running costs
    stock held at the end = stock held at the start + stock bought − cost of goods

`tools/finance-check.mjs` checks all three in the real game.

## Dashboard (Businesses → Manage)

- **Money today:** takings, stock bought, capital spent, running costs due at close, shared cash.
- **Profit and loss today:** takings, cost of goods, gross profit, wages, rent, utilities, upkeep (today's rate, charged at close), net, sales, customers lost, food wasted.
- **Yesterday:** takings, cost of goods, running costs, net profit, sales.
- **Last 30 days:** a bar per closed day (profit up, loss down); trend chip (improving / steady / falling: the average net of the last 7 days against the 7 before, or against the day before with fewer days; within 10 % or R1 is steady, `FINANCE.trendDays`, `FINANCE.flatTrendShare`); net profit over the last 7 days, profitable days, best and worst day, takings, running costs, stock bought and capital over the period.
- **Investment:** purchase, setup (equipment), upgrades, premises, total invested, value.
- **Lifetime:** takings, cost of goods, gross profit, each cost line, earlier costs (running costs from before version 7 saves, which were not split by line; hidden when zero), running costs, net profit, stock bought, employees, upgrades.

## Not done yet

Step A only. Waiting for approval (Step B): player-set prices within a range with demand reacting; equipment wear, service cost and slowdown; spoilage of stock; consequences of running out of cash beyond the existing bankruptcy. Step C: rules for service businesses (barber, hair salon, car wash) and the shisanyama. Those four businesses are not playable yet (art), so the books have been checked on the spaza and the Kota only.

## Tests

- `node tools/finance-test.mjs` (11 tests): cost lines and net; stock bought is not a running cost; capital never reaches net; each day booked once (lifetime = sum of days); 30-day cap; a bare amount booked as upkeep; kitchen lines, recipe use and waste; a random month of both ledgers reconciles cash, profit and stock to the cent; history survives save and load; long or damaged history cleaned; v6 → v7 migration.
- `node tools/finance-check.mjs [--days 6] [--business spaza|kota|both] [--shot out.png]` (headless Chrome): every day, each business's booked cost lines equal its own costs, wages equal its staff's salaries, net = takings − cost of goods − costs, the day is in history, the day's charge equals the sum of the cost lines and the cash moved equals the books; the Kota is closed on day 3 and takes nothing while still paying R195; since the start, cash and stock held reconcile; history and cost lines survive a save and reload; no console errors; optional screenshot of each dashboard.

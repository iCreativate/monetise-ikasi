# Estimates before decisions

Before the player hires, buys, prices or orders stock, the game shows what the decision is likely to change. Every number is labelled **Estimate** and comes from the player's own figures; the day close and the business's books give the actual result.

| File | Role |
|------|------|
| `src/forecast.js` | Pure maths (no `G`, no DOM): cash cover, average sales, stock outlook with FIFO spoilage, price outlook, hire outlook, equipment wear outlook. |
| `src/decisions.js` | Runtime: feeds a business's own figures into `forecast.js` (`stockEstimate`, `hireEstimate`, `purchaseEstimate`, `wearEstimate`, `daysTraded`, `itemRatePerDay`). In-stock time is counted by `countInStock` (`inventory.js`) in `business.js`, `food.js` and `offline.js`. |
| `src/ui/game-panels/decision-ui.js` | `confirmHire`, `confirmPurchase`, `stockLine`, `spoilLine`, `wearLine`. |
| `GAME_UI.strings.decide` (`src/ui-config.js`) | All copy. |

## What is shown

- **Hiring** (Employees → Hire, and the setup checklist): a confirmation with the wage, the headcount in that role before → after, the business's wages and all running costs a day before → after, and how many days cash covers running costs before → after (a warning when it will not cover one day). Cancelling hires no one.
- **Buying** equipment (setup checklist, or buying back a sold item), fittings (Growth and Build) and premises levels: the cost, any change in running costs, the cash left, and how many days cash then covers running costs (a warning when it will not cover one day). Buying a business and stock orders already showed the cash left.
- **Prices** (product order view and menu/service lists): besides the share of customers who still buy and the margin, an estimate per 10 customers who want the item: how many buy and the gross profit, against the same at the market price; and, when the business's prices together move footfall, the share of the usual customers who come (`trafficFactor`).
- **Stock** (Inventory list, order view, Kitchen/Services ingredient rows):
  - *Lasts about N days at your average sales*: units held ÷ average units sold (or used) a day over the open time the item had stock (`inStock`, counted while open and while away), so days it was sold out do not pull the average down. Until it has had stock for `FORECAST.minStockedDays` (a quarter of a day), the average since the business opened, counting today's part day, is used. Before any sale: "No sales yet to estimate how long it lasts". Shown in warning colour below one day.
  - *N may spoil before they sell (first in D days)*: for perishables, batches are taken oldest first at the average rate; whatever cannot sell before its batch expires is counted. Spoiling stock does not count towards days left.
  - In the order view, the same after the order (the order arrives as one fresh batch), so an order too big for a perishable shows the spoilage before buying.
- **Equipment** (Manage → Equipment & maintenance, each card): *slows work in about N and likely to break in about M trading day(s) at your average sales*; once worn, *likely to break in about M trading day(s)*. Each close at an open business wears `perDay + perSale × sales` (`maintenance.js`), so N is the first close that takes it below `MAINTENANCE.wornBelow` and M the first that takes it to 0, at the business's average sales a day since opening. Shown in warning colour at 3 days or fewer; nothing once broken.

## Limits

- Estimates use averages since opening; a premises upgrade, new prices or empty shelves change real sales.
- The hire estimate shows cost, not extra sales: whether more staff pay depends on demand. How busy staff actually were is shown on employee cards and in the day report (`docs/WORKFORCE.md`, "How busy staff are").
- Wear days count trading days only: a closed business does not wear its equipment.
- Stock estimates count open time with stock, not demand: an item that sold out early every day still looks slower than it would be with more stock.

## Tests

- `node tools/forecast-test.mjs` (13 tests): cash cover, average a day, days left, FIFO spoilage (and the part of today left), order outlook, price outlook for products and menu items (dearer: fewer buyers and less footfall; cheaper: less gross each), hire outlook, equipment wear outlook (days to worn and broken, already worn, not wearing, no sales), in-stock time (counting, save cleaning, trading while away).
- `node tools/workload-check.mjs` also checks the equipment card lines and that the days to break follow the wear rules.
- `node tools/decisions-check.mjs [--shot out.png]` (headless Chrome, spaza after a day's trading): days-left estimate from the product's own sales; inventory list and order view lines; spoil warning for bread expiring tonight; price estimate and footfall line; the hire dialog's lines, cancel and confirm; an equipment purchase dialog with cash left and cover; a purchase with upkeep; no console errors.

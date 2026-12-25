# Business decision scenarios

`tools/scenario-check.mjs` plays ten player decisions in headless Chrome, each from a fresh game, and checks two things: the outcome the decision should have, and what the player is told before deciding (estimates, `docs/DECISIONS.md`) and after (the day report, `docs/FINANCE.md`).

```bash
node tools/scenario-check.mjs                 # all ten, about 30 seconds
node tools/scenario-check.mjs --only overstaffing,underpricing
```

Helpers loaded by the page are in `tools/scenario-lib.js`: open a spaza or the Kota, trade whole days, restock each morning, read the day report. Days are traded with a seeded random stream, so a baseline and a decision see the same customers and differ only by the decision. Setup uses a seed too, but the game may tick a little while loading, so the figures can differ slightly between runs; the checks compare outcomes, not exact amounts.

## The scenarios

| Scenario | Decision | Told before | Outcome checked | Told after |
|----------|----------|-------------|-----------------|------------|
| Overstaffing | Two assistants on a quiet spaza (reputation 10) | Hire dialog: wages and cash cover | R200 a day in wages; the assistants are busy under a fifth of the open day (at reputation 20 it was 20–39% depending on the day, either side of the 30% idle line) | Day report: *idle most of the day (wages paid for waiting)* |
| Understaffing | One assistant on a busy spaza (reputation 100) | — | The assistant is busy over 90% of the open day | Day report: *barely a pause (customers may wait; another hire may help)*; anyone who gave up waiting is listed with *more staff or faster equipment* |
| Excessive pricing | Every product at the top of its range, for a week | Price estimate: fewer buyers and fewer customers coming | Fewer customers served, reputation falls behind, less gross profit than at market prices | Lost sales by reason |
| Underpricing | Every product at the bottom of its range, for a week | Price estimate: less gross per 10 customers than at the market price | Gross margin on takings drops by about half; gross profit falls even though a few more buy | Day report books |
| Stock shortage | Half the products left empty | Stock list: no days of stock left | Customers leave because what they wanted was out | Day report: *order more stock* / *keep every item stocked* |
| Overstocking | Storeroom filled with every perishable on a quiet spaza | Order view: *N may spoil before they sell* | Stock spoils and is thrown away | Day report: *Waste: R… of stock spoiled or thrown away* |
| Premature expansion | Kota bought with almost all the cash | Purchase estimate: cash will not cover a day of running costs | No cash left to equip it; it pays rent every day and earns nothing | Day report: Kota's rent paid (or owed) against no takings |
| Poor investment | Storeroom racks and a second fridge on a quiet spaza | Purchase estimate: R8 a day more running costs and the cash left | Upkeep up R8 a day; the R3,700 is capital (not in net profit); takings barely move | Day report cost lines |
| Maintenance neglect | Shelving left to wear out | Equipment card: *likely to break in about 1 trading day* | It breaks at the next close, slowing service until it is repaired | Toast: *… broke down! Service it to get back to full trade.* |
| Successful recovery | A day without cash, then a loan, arrears paid, shelves restocked each morning | Loan terms; arrears warnings | The spaza keeps trading with nothing owed, makes a profit over four days and cash is positive again | Day report: unpaid bills on the bad day, then the daily profit |

## Findings

- **Prices and a full counter.** With reputation held fixed for two days, the top price made more gross profit than the market price: one assistant already serves as many customers as they can, so fewer buyers cost little. Over a week with reputation free to move, dear prices lose: reputation fell from 35 to 18 (against 47 at market prices), customers served fell from 73 to 52 and gross profit halved. The scenario therefore trades a week without pinning reputation.
- **Stock estimates after a stock-out.** "Lasts about N days" and the spoilage warning use average sales since opening. When an item was sold out for part of that time, the average was too low, so the estimate could predict more spoilage than happened (bread: 19 loaves predicted, 1 thrown away). **Fixed:** the average now uses only open time the item had stock (`docs/DECISIONS.md`); `tools/decisions-check.mjs` checks it after a stock-out.
- **Understaffing at level 1.** The spaza's customer cap and patience mean a busy one-assistant kiosk rarely loses customers to waiting; the cost shows as a stretched assistant and customers queuing. The day report says so.

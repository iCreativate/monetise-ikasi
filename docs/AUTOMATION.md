# Automation

Automation tiers the player buys **once, with in-game Rand**. There are no real-money purchases and no subscriptions. Each tier keeps the jobs of the tiers before it.

## Tiers

Tiers are set in `AUTOMATION.tiers` in `src/business-config.js` and must be bought in order.

| Tier | Cost | Needs | What it does |
|------|------|-------|--------------|
| Basic Staff Automation | R4,000 | 1 business | Fills a job when someone quits (with someone new, never the person who left). Also fills any required job (a set-up role) that has no one in it. |
| Smart Operations Automation | R12,000 | player level 4 | Services equipment below condition 60, most worn first (at the day close). Auto-orders stock and supplies for **delivery** once every game hour, by each item's minimum, target, supplier and priority, within each business's daily auto-order limit (`docs/PROCUREMENT.md`). |
| Advanced Business Automation | R35,000 | player level 6 | Hires one extra person into the role with the most free workstations. This only happens when at least 3 customers walked away yesterday and the last 3 closed days made money in total. |
| Multi-Branch Automation | R90,000 | 2 businesses | Runs automation at every open business. Without it, automation runs at one business the player picks; by default that is the first open one. |

The purchase appears in the empire log (`kind: 'automation'`). It is not booked to any business, because it serves the whole empire.

## When it runs and what limits it

`runAutomation()` (`src/automation.js`) runs once after every live day close, after payroll and the books. It does not run during time away.

- **Operating status:** only open (operational) businesses are covered. A closed business, or a chosen branch that is closed, is left alone. The **Automation on** switch pauses everything.
- **Daily spending limit** (player choice, default R500): the most automation may spend in one run. Services count in full. A hire counts one day of its wage. Stock deliveries have their own per-business daily limit in the Deliveries panel.
- **Reserve** (player choice, default R1,000): automation never spends below this cash balance, auto-ordered deliveries included. A hire also needs 3 days of its wage above the reserve.
- **Capacity, staff requirements and equipment:** hires go through `checkHire` and `hireStaff`, the same checks as the Hire button. Automation can't hire past the workstations, before the needed equipment, or below a role's premises level. Auto-ordered deliveries go through the same `placeOrder` as the player's, so storeroom space (including stock already on order) and cash still apply.
- **Wages:** hires join payroll like any other hire and are paid at every day close.

Order of work in a day-close run: first refill staff, then service equipment, then extra hires. Stock is not bought at the day close; it is ordered hourly for delivery (`src/procurement.js`). A job held back by cash stays on the list for the next run. A vacancy that can't be filled for a structural reason (no workstation, missing equipment, premises level) is dropped.

## Status in the UI

Employees panel → **Automation**:
- the level owned, and where automation runs (or that it is paused or that no covered business is open);
- the last run: its actions, money spent, new wages, and whether the daily limit or the reserve held something back;
- the number of jobs waiting to be filled;
- the on/off switch, the daily limit, the reserve, and the business to automate (before Multi-Branch);
- each tier with its owned, buy or requirement state.

## Code

| File | Role |
|------|------|
| `src/automation-rules.js` | Pure: `emptyAutomation`, `checkTierPurchase`, `coveredBusinesses`, `dayAllowance`, `canAffordHire`, `demandForHire`, `serviceDue`, `noteVacancy` |
| `src/automation.js` | State in `G.empire.automation`, `buyAutomationTier`, `setAutomation`, `recordVacancy` (called when payroll makes someone quit), `getAutomationStatus`, `runAutomation` |
| `src/ui/game-panels/employees.js` | Automation section |

## Saves

Save version 13 stores `empire.automation`:

```
{ tier, on, budgetCents, reserveCents, branch, vacancies: [{ businessId, roleKey, day, name }], last }
```

`normaliseAutomation` (`src/save-format.js`) cleans it on load:
- the tier is clamped to the catalogue;
- negative limits fall back to the defaults;
- a branch or vacancy for a business no longer owned is dropped.

Version 12 saves migrate with no tier bought.

## Verification

- `node tools/automation-test.mjs`: pure rules and save migration and cleaning.
- `node tools/automation-check.mjs [--shot out.png]`: live headless-Chrome check covering:
  - buying the tiers in order;
  - refilling a quit at the next day close;
  - servicing at the day close; stock auto-ordered for delivery within the limit and the reserve, arriving in a window;
  - pausing;
  - demand hires and workstation limits;
  - one branch versus Multi-Branch;
  - closed businesses;
  - save and reload;
  - no console errors.

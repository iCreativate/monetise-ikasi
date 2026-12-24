# Workforce and recruitment

How staff capacity, hiring, roles, dismissal and reassignment work across township businesses.

## Workstations and capacity

Staff limits are not hardcoded per role. Every business in `src/business-catalog.js` declares its `workstations`:

```js
workstations: {
  cook_line: { name: 'Cooking station', from: { deep_fryer: 1, griddle: 1, second_fryer: 1 }, byLevel: { 3: 1, 4: 2, 5: 3 } },
}
```

- `from`: places added by owned equipment or upgrades.
- `byLevel`: places added by the business's premises level (the highest entry at or below the current level applies).
- Each role in `employees[]` lists the `stations` it takes a place in, plus any `minLevel` and `needs` (equipment or upgrades).
- Any number of people can share a role while every one of its stations has a free place. Equipment, upgrades and premises levels unlock more places.
- `workstationCapacity`, `workstationUse`, `hiringSlots` and `nextHire` in `src/business-registry.js` are pure functions over the catalogue and current staff.

## Playable roles

**Spaza Shop** (`spaza_shop`):
- `shop_assistant` (R100/day): serves customers at the counter and restocks shelves.
- `spaza_cashier` (R110/day, needs `counter_till`): serves at the till faster (`linePauseMult: 0.75`); does not restock. Cashiers are dispatched first when free.
- `spaza_stock_assistant` (R90/day, needs `storeroom_racks`): restocks shelves in larger loads (12 units per action instead of 6); does not serve.
- `spaza_supervisor` (R150/day, premises level 2+): serves and speeds up counter lines for everyone on shift (`staffSpeedMult: 0.9`).

**Kota Takeaway** (`kota_takeaway`):
- All existing roles (cooks, prep assistants, cashiers, kitchen assistants, servers, hosts, managers, delivery riders) share the kitchen's workstation pools (`cook_line`, `prep`, `till`, `pass`, `floor`, `host`, `office`, `dispatch`).
- Multiple order takers serve customers at the hatch concurrently (one customer per order taker).
- When several staff share a fixed post in a cut-away layout (`interior-config.js`), they stand beside each other using `WORKFORCE.postSpread` (`src/business-config.js`).

**Service businesses** (`barber_shop`, `car_wash`, `hair_salon`):
- Configured with workstations and multiple roles (barbers, assistants, receptionists; wash attendants, drying/finishing attendants, supervisors; stylists, assistants, receptionists) in `src/business-catalog.js`. They remain `status: 'planned'` and cannot be opened or hired in-game yet.

## Artwork reuse and names

No placeholder art is invented. A character may play several employees: cast roles (`def.staff[role].cast`) spread hires across their cast before repeating; single-character roles reuse the role's existing walking character. Every employee gets a unique name across the player's team (`WORKFORCE.staffNames` as fallback).

## Hiring, dismissing and moving

- `hireStaff(businessId, roleKey)` in `src/ownership.js` hires into a role when `checkHire` passes.
- `dismissStaff(agentId)` removes the employee immediately; any customer they were walking to is returned to waiting, and their wage stops at once.
- `reassignStaff(agentId, toBusinessId, roleKey)` moves an employee to another role at the same or another owned business (their own current place does not block the move). Their wage, employer and station update; they keep their name and take the new role's art when their old art does not belong to it.
- An employee belongs to one business at a time (`agent.businessId`).
- Automation tiers can fill jobs, reorder stock, service equipment and add hires automatically through these same checks (`docs/AUTOMATION.md`).

## How busy staff are

While a business is open, every tick adds each employee's time to `ledger.today.work[roleKey] = { staffTicks, busyTicks }` (`countWork` in `src/inventory.js`); the day close carries it to `yesterday` like the rest of the day.

- **Spaza:** busy while serving a customer, or moving stock to the shelf (`WORKFORCE.utilisation.restockTicksPerUnit` ticks a unit, `src/business.js`).
- **Kitchens and the barber:** the share of slots in use (`src/food.js`): cooks (and barbers) by orders cooking ÷ cooking slots, kitchen hands by their own orders, prep assistants by all cooking, order-window staff by customers ordering or collecting ÷ staff at the window. Two cooks sharing one order are each half busy. Staff off shift (on a break, out of the room) count as not busy.
- **Judged** by `workload()` in `src/day-report-rules.js`: under `idleBelow` (30%) of the open day is *idle most of the day (wages paid for waiting)*, over `stretchedAbove` (85%) *barely a pause (customers may wait; another hire may help)*, otherwise *steadily busy*. Roles with under `minTicks` of staff time are not judged.
- **Shown** on each employee card (today so far, for their role) and in the day report (yesterday, every role).
- Saved as optional plain data on the day (`docs/SAVE_SYSTEM.md`); no version change.

## Saves

Save version 12 (`src/save-format.js`) stores `hiredDay` on each saved staff entry. Version 11 saves migrate with `hiredDay: null`; existing spaza assistants keep `roleKey: 'shop_assistant'`.

## Verification

- `node tools/workforce-test.mjs` — pure rules for spaza, Kota, barber, car wash, salon, payroll and v11→v12 migration.
- `node tools/day-report-test.mjs` — staff time counting, `workload()` levels and save cleaning.
- `node tools/workload-check.mjs` — live check: every hired role gets staff time, shares stay within 0–100%, a slow day with two assistants shows them idle most of the day on the employee cards and in the day report, Kota roles get a share, staff time survives a save and reload, and the equipment wear estimates.
- `node tools/workforce-check.mjs` — live browser check in headless Chrome covering multiple hires per role, mixed roles, capacity limits, upgrades unlocking capacity, trading, wages, dismissal, reassignment and save/reload.

# Stock procurement and deliveries

Businesses order stock from suppliers, and the stock arrives later in a delivery window. Orders are paid when they are placed. Nothing arrives instantly unless the player uses the existing **Buy** buttons, which stand for collecting stock yourself: that is still instant and has no delivery fee.

## The clock

A game day (`ECONOMY.day_ticks`, 600 ticks) runs from **06:00 to 20:00** (`PROCUREMENT.clock`). The night between a day close and the next morning takes no game time. The HUD shows the day and the time ("Day 3 · 09:40").

## Delivery windows

| Window | Hours |
|--------|-------|
| Morning | 08:00–10:00 |
| Midday | 12:00–14:00 |
| Afternoon | 16:00–18:00 |

Within a window, a supplier's stops are 30 minutes apart (`stopMinutes`): 4 stops per window. A busy window spills into the supplier's next window, so deliveries spread across the day. An order is booked into the first free stop at least the supplier's **lead time** after it was placed. Bookings go up to 5 days ahead.

**On the way:** an order shows as on the way once its delivery truck sets off (see below), or once its window opens if that is earlier, and arrives at its stop time. It can't be cancelled from then.

**Missed:** a business that is closed when its delivery arrives misses it. The delivery moves to the supplier's next window and the player is told. After 3 misses the supplier cancels and refunds the order in full.

## Suppliers (Phase 6: per business)

Fictional names, set in `src/procurement-config.js`. The price of an item is its normal wholesale or unit cost; suppliers differ in windows, lead time and delivery fee.

| Supplier | Windows | Lead time | Fee | Free over |
|----------|---------|-----------|-----|-----------|
| Kasi Cash & Carry | midday, afternoon | 2 h | R35 | R800 |
| Sunrise Bakery & Dairy | morning | 3 h | R20 | R400 |
| Ekasi Butchery & Bakery | morning, midday | 3 h | R30 | R600 |
| Fade Pro Barber Supplies | afternoon | 4 h | R40 | R500 |

| Business | Default supplier | Item-specific suppliers (first is the default) |
|----------|------------------|-----------------------------------------------|
| Spaza Shop | Kasi Cash & Carry | bread, milk, eggs: Sunrise Bakery & Dairy or Cash & Carry |
| Kota Takeaway | Kasi Cash & Carry | quarter loaf, cheese, egg: Ekasi Butchery & Bakery or Cash & Carry; polony, Russian, chicken wings: Ekasi Butchery only |
| Barber Shop | Fade Pro Barber Supplies | none |

## Money and the books

- **Paying:** placing an order takes goods plus fee from cash and books both as the business's stock purchases that day (`today.purchasesCents`), the same line as buying stock. An order needs enough cash; it can't overdraw.
- **Delivery:** the stock goes into the storeroom with no further charge. The fee is spread over the lines by value and averaged into each item's unit cost (landed cost), so cost of goods includes delivery. Perishable stock starts its shelf life on delivery.
- **Cancelling:** the player can cancel until the truck is on its way, for a full refund. A refund (or a supplier cancellation) is booked as a purchase return, like selling stock back (`docs/FINANCE.md`).
- **Storeroom space:** units on order count against the storeroom. A delivery can't be booked past it, and while a delivery is booked the instant Buy buttons respect it too, so a delivery always fits.

## Daily Auto-Stock

Every business can order its own stock for delivery. It is free and available from the start. The player switches it on per business in the **Auto Stock** panel (from Inventory or Deliveries) and sets a **daily stock budget** (default R1,000). The budget is a cap, not a target: auto-stock only buys what the rules ask for. It used to come with Smart Operations Automation; that tier now only services equipment (`docs/AUTOMATION.md`).

It runs once every game hour at each owned business that is open and switched on (`runAutoOrders`, from `tickProcurement`).

Each item has its own rules (Auto Stock panel):

| Rule | Default |
|------|---------|
| Auto on or off | on |
| Minimum (reorder point) | half the item's usual order |
| Target (refill to) | two usual orders, at most what the business can hold |
| Maximum (never hold more) | what the business can hold |
| Daily cap for this item | none (R0 = no cap) |
| Supplier | the item's first supplier |
| Priority | normal (high, normal, low) |

`fitSetting` keeps 0 ≤ minimum < target ≤ maximum ≤ what the business can hold.

### How a run buys (`planAutoStock`, pure)

1. **Triggers:** an item is due when its stock is **at or below its minimum** and nothing for it is on order. An item already on order is never ordered again, so a rerun, a reload or a new hour can't duplicate an order.
2. **Riders:** a due item's order also tops up that supplier's other auto items that are above their minimum but below target. Their stock then arrives in the same delivery and pays one fee, not several.
3. **Order of buying:** due items first, then by priority.
4. **Money available:** the smaller of what is left of today's budget and the cash above **tonight's running costs** (`townshipDailyCosts`). Auto-stock never spends the money needed for wages and rent.
5. **Two passes:**
   - First, every due item is lifted **just above its minimum**, so one product can't use the budget another needs to stay in stock.
   - Then every line is filled toward its target with what is left, never past the maximum, the free storeroom space or the item's daily cap.
6. **Fees:** each supplier's fee is reserved with its first line. It is dropped again once the goods reach that supplier's free-delivery amount.
7. **One order per supplier,** placed through the same `placeOrder` as the player's: paid now, booked as stock bought, and delivered in a window. Nothing arrives before the truck.
8. **Deferred:** a due item that gets nothing, or stays at or below its minimum, is deferred with a reason. It is tried again the next hour.

| Reason | Meaning |
|--------|---------|
| `budget` | Today's budget is used up |
| `cash` | Not enough cash above tonight's running costs |
| `daily_cap` | The item's own daily cap is reached |
| `space` | The storeroom has no room, or stock is at the maximum |
| `supplier` | The supplier has no delivery free in the next days |

**The day:** spending is recorded per business and per item for the day (`spent[id] = { day, cents, items }`). It starts again from zero each morning. Orders still on their way stay booked.

**Changing the budget:** a change applies to what is left of today (budget minus today's spending). Raising it orders nothing by itself; the next hourly run uses it. Cutting it cancels nothing already booked.

**Notices** (each shown once per day and business; `src/ui-config.js` `procurement.auto`):
- what was ordered, from whom, for how much and when it arrives;
- products deferred, and why;
- the budget reached;
- a product short for 3 days in a row;
- after the day close: a gross profit but a net loss;
- most of the budget spent on a slow seller that holds 5 or more days of stock.

## Auto Stock panel

`src/ui/game-panels/auto-stock-ui.js`, opened from **Auto Stock** in the spaza's Inventory or in any business's Deliveries panel. It shows:
- the on/off switch and the daily budget (typed in rands);
- today's spending, what is left, deliveries on their way, all stock bought today (manual too) and the cash auto-stock may use;
- products deferred today with the reason, and products short for 3 days or more;
- each product's rules: auto, minimum, target, maximum, daily cap and priority;
- the auto-stock purchases, booked and delivered.

## Deliveries panel

Opened from **Deliveries** in the spaza's Inventory or in a Kota's kitchen or barber's services screen. It shows:
- **Clock and status:** the time now, how deliveries work, and whether Daily Auto-Stock is on (or why it is paused), with an **Auto Stock** button.
- **Today's auto-stock:** spending against the daily budget.
- **Deliveries booked:** supplier, items, goods and fee, status (booked or on the way), arrival time, misses, auto or manual, and **Cancel**.
- **Each item:** stock against its minimum and target, units on order, supplier and unit price, and a quote for the next order (quantity, goods, fee, arrival) with an **Order** button. **Settings** opens the item's auto-order settings.
- **Order history:** the last 30 delivered or cancelled orders (with the reason), from the saved orders only.

## Delivery trucks

Every booked delivery has a truck on the map (`src/truck-rules.js`, drawn by `src/renderer/trucks.js`):
- **Driving in:** it drives in on the far lane of the business's road, at 4 tiles per game hour from 14 tiles back. It never sets off before the order was placed; an order placed late starts nearer and fades in. The order shows as on the way from the moment it sets off.
- **Unloading:** it pulls into the lane by the shop and parks there **exactly at the stop time**, when the stock reaches the storeroom. It unloads for 2 game hours.
- **Leaving:** it drives on and fades out.

A game hour is under a second at normal speed, so these speeds are about a pedestrian's pace on screen. The numbers are in `PROCUREMENT.trucks` (`src/procurement-config.js`).

| Business | Road | Parks at (tile) | Drives on |
|---|---|---|---|
| Spaza Shop | Main Road | x 29, y 34 | y 35 |
| Kota Takeaway | School Street | x 28, y 13 | y 14 |
| Barber Shop | School Street | x 38, y 13 | y 14 |

Trucks parked at the same business at once queue 3 tiles apart back along the road. A truck's position is worked out every frame from the saved order (or, for the drive away, the delivered order in the history) and the clock. Nothing about trucks is saved, so a reload shows each truck where its timetable puts it.

**Art:** the teal truck from `monetise-ikasi-artwork/vehicles/Township_vehicle_sprite.png`, from a copy with its maker's badge painted out (`tools/asset-audit/p10-retouch.py`, approved by the owner), exported by `p11-vehicles-export.py` to `assets/world/vehicles/delivery_truck.png`.
- The art faces +x only and is mirrored for +y. It can't show a truck driving away from the camera (−x or −y), so every route drives in +x; all three businesses' roads run along x.
- The minibus and hatchback on the same sheet still carry badges and aren't used.
- Until the image loads (or if it fails), no truck is drawn and deliveries work the same.

**Limits:**
- A delivery missed because the business was closed moves to a later window. Its truck disappears when it reaches the shop and comes again for the new stop.
- Deliveries due while the player was away have no truck.
- Trucks don't steer around people or each other: walkers and trucks share the road, and each is drawn in depth order.

## Saves

`empire.procurement` (older saves load with nothing on order and default settings; save version 15 turns on auto-stock where Smart Operations used to order, see `docs/SAVE_SYSTEM.md`):

```
{ orders: [{ id, businessId, supplierId, lines: [{ itemId, qty, goodsCents }], goodsCents, feeCents, auto,
             placedDay, placedHour, day, window, hour, rolled, status: 'scheduled' | 'on_the_way' }],
  history: [{ id, businessId, supplierId, lines, goodsCents, feeCents, auto, placedDay, day, hour, rolled,
              outcome: 'delivered' | 'cancelled', reason }],
  settings: { businessId: { itemId: { auto, min, target, max, dayCapCents, supplier, priority } } },
  limits: { businessId: budgetCents }, spent: { businessId: { day, cents, items: { itemId: cents } } },
  enabled: { businessId: true }, deferred: { businessId: { day, hour, items: [{ itemId, reason, qty, wanted }] } },
  short: { businessId: { itemId: { day, days } } }, nextId }
```

`normaliseProcurement` (`src/procurement-rules.js`) drops orders, settings and switches for businesses no longer owned, unknown suppliers and bad lines, and never reuses an order id. Notices already shown are not saved, so a reload can show a day's notice again.

**Time away:** deliveries due while the player was away arrive on return, after the away trading. Their stock was not sold while away, and no auto-orders are placed while away.

## Code

| File | Role |
|------|------|
| `src/procurement-config.js` | Clock, windows, suppliers, which supplier stocks what, defaults |
| `src/procurement-rules.js` | Pure: clock, `scheduleDelivery`, `rollDelivery`, `deliveryFeeCents`, `landedCosts`, `fitSetting`, `planAutoStock`, `autoOrderQty`, `fitToLimit`, `pendingUnits`, `normaliseProcurement` |
| `src/procurement.js` | Runtime: `placeOrder`, `quoteOrder`, `cancelDelivery`, `processDeliveries`, `setAutoStock`, `autoOrderFor`, `runAutoOrders`, `autoStockDayClose`, `tickProcurement` (every frame, from `simulation.js`), settings, `getProcurementView` |
| `src/ui/game-panels/auto-stock-ui.js` | Auto Stock panel |
| `src/inventory.js` `receiveStock`, `src/kitchen.js` `receiveIngredients` | Put paid-for stock into the storeroom (also the last step of an instant purchase) |
| `src/ui/game-panels/deliveries.js` | Deliveries panel |
| `src/truck-rules.js` | Pure: a truck's timetable (`truckTimes`), when an order is on the way (`onTheWayFrom`), parking slots, position at a moment (`truckPose`, `trucksAt`) |
| `src/renderer/trucks.js` | Loads the truck art and adds each truck to the depth-sorted drawing; `truckDeliveries` and `tradingNow` in `procurement.js` feed it |

## Verification

- `node tools/procurement-test.mjs`: clock, scheduling and spill-over, missed windows, fees, landed cost, receiving stock, auto-order sizing, settings, limits and priorities, the auto-stock plan (budget, two passes, priority, cash, daily cap, maximum, storeroom, supplier, riders, free delivery), save cleaning.
- `node tools/auto-stock-check.mjs [--shot out.png]`: in the live game:
  - one day's books from the real transactions: takings = units × price, stock down by units sold, cost of sales, gross, running costs, net, and cash moved = takings − running costs − stock bought;
  - at R1,000, every low product is ordered within the budget, one delivery per supplier, paid and booked once, nothing early, no duplicates;
  - a small budget buys the high-priority product first; cash, budget used up, a full storeroom and a daily cap all hold and are reported;
  - the delivery brings what was paid for; the next day starts a new allowance and keeps booked orders; budget changes neither order nor cancel;
  - a save and reload keeps cash, stock, orders, the switch, the budget, today's spending and the rules, with no duplicate order;
  - the panel's budget field and switch work, with no console errors.
- `node tools/automation-check.mjs`: in the live game:
  - auto-stock orders are paid and booked at once, but nothing arrives early;
  - every delivery arrives inside a window and stocks the shop;
  - the daily budget, tonight's running costs and the off switch all hold;
  - a cancelled order is refunded and unbooked;
  - a closed business misses its window and gets the delivery in the next one;
  - booked deliveries survive a save and reload.
- `node tools/truck-test.mjs`: truck timetable, never before the order, on the way from departure, parking exactly at the stop, lanes and direction, parking slots.
- `node tools/truck-check.mjs [--shot out.png]`: in the live game, an order from the Deliveries panel gets a truck that drives in, can no longer be cancelled, parks at the spaza as the stock arrives, drives off and leaves. It also covers a cancelled order having no truck, the Kota and barber trucks parking at their own shops, and a reload.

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

**On the way:** an order shows as on the way once its window opens, and arrives at its stop time.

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

## Auto-ordering (Smart Operations Automation)

Auto-ordering comes with **Smart Operations Automation** (`docs/AUTOMATION.md`). It replaces that tier's old instant day-close restock. It runs once every game hour at each business automation covers: open businesses only, the chosen branch before Multi-Branch, and nothing while automation is paused.

Each item has its own settings (Deliveries panel):

| Setting | Default |
|---------|---------|
| Auto-order on or off | on |
| Minimum | half the item's usual order |
| Target | two usual orders, at most what the business can hold |
| Supplier | the item's first supplier |
| Priority | normal (high, normal, low) |

The rules:
- An item is ordered when its stock is **at or below its minimum** and nothing for it is already on order.
- The quantity takes it up to the target, within the free storeroom space.
- One order is placed per supplier.
- Each business has a **daily auto-order limit** (default R1,500), and automation's bank **reserve** is never spent.
- When a limit binds, high-priority items are kept and low-priority ones are trimmed first, and the player is told once that day.

## Deliveries panel

Opened from **Deliveries** in the spaza's Inventory or in a Kota's kitchen or barber's services screen. It shows:
- **Clock and status:** the time now, how deliveries work, and whether auto-ordering is running (or why not).
- **Daily limit:** the auto-order limit and today's auto spending.
- **Deliveries booked:** supplier, items, goods and fee, status (booked or on the way), arrival time, misses, auto or manual, and **Cancel**.
- **Each item:** stock against its minimum and target, units on order, supplier and unit price, and a quote for the next order (quantity, goods, fee, arrival) with an **Order** button. **Settings** opens the item's auto-order settings.
- **Order history:** the last 30 delivered or cancelled orders (with the reason), from the saved orders only.

## Delivery trucks (Phase 4: not drawn yet)

No truck is drawn on the map yet. The only delivery-truck art, `monetise-ikasi-artwork/vehicles/Township_vehicle_sprite.png`, is blocked (manufacturer badge, `docs/ASSET_ISSUES.md`) and has one facing only. The project rules don't allow placeholder art. Once unbranded art with several directions is supplied, a truck can follow each order: it leaves when the window opens (`on_the_way`), drives along the road tiles (`isRoadTile`) to the business, unloads at the stop time and leaves. The timing and state it needs already exist.

## Saves

`empire.procurement` (no version bump; older saves load with nothing on order and default settings):

```
{ orders: [{ id, businessId, supplierId, lines: [{ itemId, qty, goodsCents }], goodsCents, feeCents, auto,
             placedDay, placedHour, day, window, hour, rolled, status: 'scheduled' | 'on_the_way' }],
  history: [{ id, businessId, supplierId, lines, goodsCents, feeCents, auto, placedDay, day, hour, rolled,
              outcome: 'delivered' | 'cancelled', reason }],
  settings: { businessId: { itemId: { auto, min, target, supplier, priority } } },
  limits: { businessId: cents }, spent: { businessId: { day, cents } }, nextId }
```

`normaliseProcurement` (`src/procurement-rules.js`) drops orders and settings for businesses no longer owned, unknown suppliers and bad lines, and never reuses an order id.

**Time away:** deliveries due while the player was away arrive on return, after the away trading. Their stock was not sold while away, and no auto-orders are placed while away.

## Code

| File | Role |
|------|------|
| `src/procurement-config.js` | Clock, windows, suppliers, which supplier stocks what, defaults |
| `src/procurement-rules.js` | Pure: clock, `scheduleDelivery`, `rollDelivery`, `deliveryFeeCents`, `landedCosts`, `fitSetting`, `autoOrderQty`, `fitToLimit`, `pendingUnits`, `normaliseProcurement` |
| `src/procurement.js` | Runtime: `placeOrder`, `quoteOrder`, `cancelDelivery`, `processDeliveries`, `runAutoOrders`, `tickProcurement` (every frame, from `simulation.js`), settings, `getProcurementView` |
| `src/inventory.js` `receiveStock`, `src/kitchen.js` `receiveIngredients` | Put paid-for stock into the storeroom (also the last step of an instant purchase) |
| `src/ui/game-panels/deliveries.js` | Deliveries panel |

## Verification

- `node tools/procurement-test.mjs`: clock, scheduling and spill-over, missed windows, fees, landed cost, receiving stock, auto-order sizing, settings, limits and priorities, save cleaning.
- `node tools/automation-check.mjs`: in the live game:
  - auto-orders are paid and booked at once, but nothing arrives early;
  - every delivery arrives inside a window and stocks the shop;
  - the daily limit, the reserve and pausing all hold;
  - a cancelled order is refunded and unbooked;
  - a closed business misses its window and gets the delivery in the next one;
  - booked deliveries survive a save and reload.

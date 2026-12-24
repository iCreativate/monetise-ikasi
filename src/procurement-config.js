// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Stock procurement and deliveries (balance data)
// ═══════════════════════════════════════════════════════════════
// Suppliers, their delivery windows and fees, and which supplier stocks
// what for each business. Rules: procurement-rules.js; runtime:
// procurement.js (docs/PROCUREMENT.md).

export const PROCUREMENT = {
  // The trading day (ECONOMY.day_ticks) runs from openHour to closeHour;
  // the night between day close and the next morning takes no game time.
  clock: { openHour: 6, closeHour: 20 },

  // Delivery windows in game hours. A supplier's stops in one window are
  // spaced stopMinutes apart, so a busy window spills into the next.
  windows: [
    { id: 'morning', from: 8, to: 10 },
    { id: 'midday', from: 12, to: 14 },
    { id: 'afternoon', from: 16, to: 18 },
  ],
  stopMinutes: 30,

  // A delivery the business cannot take (closed) is moved to the next
  // window; after maxRolls moves it is cancelled and refunded in full.
  maxRolls: 3,
  // Delivered and cancelled orders kept for the order history.
  historyMax: 30,
  // How far ahead a delivery may be booked.
  maxDaysAhead: 5,

  // feeCents: per delivery, waived when the goods come to freeOverCents.
  // leadHours: trading hours between ordering and the window opening.
  suppliers: {
    kasi_wholesale: {
      name: 'Kasi Cash & Carry', icon: '🚚',
      windows: ['midday', 'afternoon'], leadHours: 2, feeCents: 3500, freeOverCents: 80000,
    },
    sunrise_bakery: {
      name: 'Sunrise Bakery & Dairy', icon: '🍞',
      windows: ['morning'], leadHours: 3, feeCents: 2000, freeOverCents: 40000,
    },
    ekasi_butchery: {
      name: 'Ekasi Butchery & Bakery', icon: '🥩',
      windows: ['morning', 'midday'], leadHours: 3, feeCents: 3000, freeOverCents: 60000,
    },
    fade_pro: {
      name: 'Fade Pro Barber Supplies', icon: '💈',
      windows: ['afternoon'], leadHours: 4, feeCents: 4000, freeOverCents: 50000,
    },
  },

  // Per business: the default supplier, and items with their own list
  // (first is the default). Prices are the item's wholesale/unit cost.
  businesses: {
    spaza_shop: {
      default: 'kasi_wholesale',
      items: {
        bread: ['sunrise_bakery', 'kasi_wholesale'],
        milk: ['sunrise_bakery', 'kasi_wholesale'],
        eggs: ['sunrise_bakery', 'kasi_wholesale'],
      },
    },
    kota_takeaway: {
      default: 'kasi_wholesale',
      items: {
        bread_quarter: ['ekasi_butchery', 'kasi_wholesale'],
        polony_slice: ['ekasi_butchery'],
        russian: ['ekasi_butchery'],
        cheese_slice: ['ekasi_butchery', 'kasi_wholesale'],
        egg: ['ekasi_butchery', 'kasi_wholesale'],
        chicken_wing: ['ekasi_butchery'],
      },
    },
    barber_shop: { default: 'fade_pro', items: {} },
  },

  // Auto-ordering (Smart Operations automation). Per business, per day.
  defaultSpendLimitCents: 150000,
  priorities: ['high', 'normal', 'low'],
};

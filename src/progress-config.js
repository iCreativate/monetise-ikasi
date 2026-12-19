// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Player XP, levels and missions
// ═══════════════════════════════════════════════════════════════
// XP is earned from real trading (sales and takings) plus claimed
// mission rewards. Mission rewards are XP only, so the economy is
// unchanged. Goal types are evaluated in src/progress.js.

export const PLAYER_XP = {
  perSale: 10,          // XP per customer served
  randsPerXp: 10,       // 1 XP per R10 of takings
  // Total XP needed to reach each level; index 0 is level 1.
  levels: [0, 100, 250, 450, 750, 1150, 1700, 2400, 3300, 4400, 5800, 7500, 9600, 12200, 15400],
  titles: [
    'Corner hustler', 'Spaza starter', 'Street trader', 'Kasi regular', 'Trusted shopkeeper',
    'Local favourite', 'Block boss', 'Kasi entrepreneur', 'Township tycoon', 'Business builder',
    'Empire starter', 'Regional name', 'Mzansi mogul', 'Continental player', 'Global empire',
  ],
};

// goal.type:
//   sales        lifetime customers served
//   revenue      lifetime spaza takings (rands)
//   dayRevenue   takings in a single day (rands)
//   stockOrder   stock bought after opening (rands)
//   profitDay    a closed day with net profit (target 1)
//   expansion    land bought (goal.id)
//   totalRevenue company total revenue (rands)
// {target} in text is replaced with the formatted target.
export const MISSIONS = [
  { id: 'first_sale', title: 'First customer', text: 'Serve your first customer.', goal: { type: 'sales', target: 1 }, xp: 25 },
  { id: 'first_order', title: 'Call the wholesaler', text: 'Buy stock from the wholesaler.', goal: { type: 'stockOrder', target: 1 }, xp: 40 },
  { id: 'ten_customers', title: 'Busy counter', text: 'Serve 10 customers.', goal: { type: 'sales', target: 10 }, xp: 50 },
  { id: 'day_takings_500', title: 'Good day', text: 'Take {target} in a single day.', goal: { type: 'dayRevenue', target: 500 }, xp: 60 },
  { id: 'profit_day', title: 'In the green', text: 'Close a day with a net profit.', goal: { type: 'profitDay', target: 1 }, xp: 75 },
  { id: 'fifty_customers', title: 'Kasi favourite', text: 'Serve 50 customers.', goal: { type: 'sales', target: 50 }, xp: 100 },
  { id: 'revenue_5k', title: 'Five thousand', text: 'Take {target} in total.', goal: { type: 'revenue', target: 5000 }, xp: 120 },
  { id: 'backyard', title: 'Room to grow', text: 'Buy the back yard behind the spaza.', goal: { type: 'expansion', id: 'spaza_backyard', target: 1 }, xp: 120 },
  { id: 'hundred_customers', title: 'The whole street knows you', text: 'Serve 100 customers.', goal: { type: 'sales', target: 100 }, xp: 150 },
  { id: 'kota_unlock', title: 'Next hustle', text: 'Reach {target} total revenue to unlock the kota site.', goal: { type: 'totalRevenue', target: 25000 }, xp: 250 },
];

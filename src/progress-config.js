// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Player XP, ranks, missions and achievements
// ═══════════════════════════════════════════════════════════════
// XP is earned from real trading (sales and takings) plus mission and
// achievement rewards. Rewards are XP only, so the economy is unchanged.
// Goal types are evaluated in src/progress.js.

export const PLAYER_XP = {
  perSale: 5,           // XP per customer served
  randsPerXp: 10,       // 1 XP per R10 of takings
  // Total XP needed to reach each level; index 0 is level 1. A served
  // spaza customer is worth about 9 XP (5 + a R38 basket), so with the
  // early rewards: Entrepreneur near the end of the first week, Business
  // Owner around day 25; Mogul and Tycoon need the later businesses.
  levels: [0, 100, 250, 500, 850, 1300, 1900, 2700, 3800, 5200, 7000, 9500, 12500, 16500, 21500],
};

// Rank shown beside the level. The spaza alone carries a player to about
// Business Owner; Mogul and Tycoon need the later businesses.
export const RANKS = [
  { id: 'hustler',        title: 'Hustler',        minLevel: 1 },
  { id: 'entrepreneur',   title: 'Entrepreneur',   minLevel: 4 },
  { id: 'business_owner', title: 'Business Owner', minLevel: 7 },
  { id: 'mogul',          title: 'Mogul',          minLevel: 10 },
  { id: 'tycoon',         title: 'Tycoon',         minLevel: 13 },
];

// goal.type:
//   sales           lifetime customers served
//   revenue         lifetime spaza takings (rands)
//   dayRevenue      takings in a single day (rands)
//   stockOrder      stock bought after opening (target 1)
//   profitableDays  days closed with a net profit
//   daysOpen        trading days closed
//   stockValue      stock held right now, at cost (rands)
//   expansion       land bought (goal.id)
//   totalRevenue    company total revenue (rands)
// {target} in text is replaced with the formatted target.

// Missions are claimed by the player, in any order.
export const MISSIONS = [
  { id: 'first_business', title: 'Your own business', text: 'Buy your first business from the marketplace.', goal: { type: 'businessesOwned', target: 1 }, xp: 30 },
  { id: 'open_business', title: 'Open for trade', text: 'Equip, stock and staff your business, then open it.', goal: { type: 'businessesOpened', target: 1 }, xp: 40 },
  { id: 'first_sale', title: 'First customer', text: 'Serve your first customer.', goal: { type: 'sales', target: 1 }, xp: 25 },
  { id: 'first_order', title: 'Call the wholesaler', text: 'Buy stock from the wholesaler.', goal: { type: 'stockOrder', target: 1 }, xp: 40 },
  { id: 'ten_customers', title: 'Busy counter', text: 'Serve 10 customers.', goal: { type: 'sales', target: 10 }, xp: 50 },
  { id: 'profit_day', title: 'In the green', text: 'Close a day with a net profit.', goal: { type: 'profitableDays', target: 1 }, xp: 75 },
  { id: 'day_takings_500', title: 'Good day', text: 'Take {target} in a single day.', goal: { type: 'dayRevenue', target: 500 }, xp: 60 },
  { id: 'grow_inventory', title: 'Full shelves', text: 'Hold {target} of stock at once.', goal: { type: 'stockValue', target: 2500 }, xp: 80 },
  { id: 'fifty_customers', title: 'Kasi favourite', text: 'Serve 50 customers.', goal: { type: 'sales', target: 50 }, xp: 100 },
  { id: 'revenue_5k', title: 'Five thousand', text: 'Take {target} in total.', goal: { type: 'revenue', target: 5000 }, xp: 120 },
  { id: 'backyard', title: 'Room to grow', text: 'Buy the back yard behind the spaza.', goal: { type: 'expansion', id: 'spaza_backyard', target: 1 }, xp: 120 },
  { id: 'hundred_customers', title: 'The whole street knows you', text: 'Serve 100 customers.', goal: { type: 'sales', target: 100 }, xp: 150 },
  { id: 'kota_unlock', title: 'Next hustle', text: 'Reach {target} total revenue to unlock the kota site.', goal: { type: 'totalRevenue', target: 25000 }, xp: 250 },
];

// Achievements are awarded automatically, once, the moment the goal is met.
// art: key in GAME_UI.achievementArt. tier: bronze | silver | gold.
export const ACHIEVEMENTS = [
  { id: 'regulars',      title: 'Regulars',             text: 'Serve {target} customers.',            goal: { type: 'sales', target: 25 },             tier: 'bronze', art: 'popularity', xp: 20 },
  { id: 'crowd_puller',  title: 'Crowd puller',         text: 'Serve {target} customers.',            goal: { type: 'sales', target: 250 },            tier: 'silver', art: 'popularity', xp: 60 },
  { id: 'kasi_legend',   title: 'Kasi legend',          text: 'Serve {target} customers.',            goal: { type: 'sales', target: 1000 },           tier: 'gold',   art: 'popularity', xp: 150 },
  { id: 'takings_10k',   title: 'Busy till',            text: 'Take {target} in total.',              goal: { type: 'revenue', target: 10000 },        tier: 'bronze', art: 'profit',     xp: 20 },
  { id: 'takings_50k',   title: 'Money talks',          text: 'Take {target} in total.',              goal: { type: 'revenue', target: 50000 },        tier: 'silver', art: 'profit',     xp: 60 },
  { id: 'takings_250k',  title: 'Quarter million',      text: 'Take {target} in total.',              goal: { type: 'revenue', target: 250000 },       tier: 'gold',   art: 'platinum',   xp: 150 },
  { id: 'profit_3',      title: 'In the black',         text: 'Close {target} profitable days.',      goal: { type: 'profitableDays', target: 3 },     tier: 'bronze', art: 'growth',     xp: 20 },
  { id: 'profit_10',     title: 'Steady earner',        text: 'Close {target} profitable days.',      goal: { type: 'profitableDays', target: 10 },    tier: 'silver', art: 'growth',     xp: 60 },
  { id: 'profit_30',     title: 'Money machine',        text: 'Close {target} profitable days.',      goal: { type: 'profitableDays', target: 30 },    tier: 'gold',   art: 'growth',     xp: 150 },
  { id: 'open_week',     title: 'Open for business',    text: 'Trade for {target} days.',             goal: { type: 'daysOpen', target: 7 },           tier: 'bronze', art: 'bronze',     xp: 20 },
  { id: 'open_month',    title: 'Part of the street',   text: 'Trade for {target} days.',             goal: { type: 'daysOpen', target: 30 },          tier: 'silver', art: 'silver',     xp: 60 },
  { id: 'open_100',      title: 'Kasi institution',     text: 'Trade for {target} days.',             goal: { type: 'daysOpen', target: 100 },         tier: 'gold',   art: 'gold',       xp: 150 },
  { id: 'stocked_4k',    title: 'Well stocked',         text: 'Hold {target} of stock at once.',      goal: { type: 'stockValue', target: 4000 },      tier: 'silver', art: 'premium',    xp: 40 },
  { id: 'stocked_full',  title: 'Packed to the roof',   text: 'Hold {target} of stock at once.',      goal: { type: 'stockValue', target: 5500 },      tier: 'gold',   art: 'premium',    xp: 80 },
];

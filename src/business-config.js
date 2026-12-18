// ═══════════════════════════════════════════════════════════════
// Business definitions — playable businesses and their catalogues
// ═══════════════════════════════════════════════════════════════
// Prices are Rand balancing defaults for gameplay, not claims about
// real supplier prices. Amounts are rands with at most two decimals;
// the inventory ledger converts them to integer cents.
//
// Product fields:
//   wholesale   cost per unit when the player orders stock
//   price       selling price per unit
//   shelfCap    units that fit on the shop shelves
//   storeCap    units that fit in the storeroom (ordered stock lands here)
//   reorderQty  units per order
//   demand      relative chance a customer wants this item (0..1)
//   maxPerBasket upper bound a single customer takes
//   openingQty  units bought from the opening stock budget

export const SPAZA_BUSINESS = {
  id: 'spaza_shop',
  name: 'Spaza Shop',
  companyType: 'fashion_retail',  // reuses the retail room/role set (relabelled "Spaza Shop" in the township)

  startCash: 5000,
  openingStockBudget: 1500,

  // Projects pay money with no stock behind them, so the spaza runs on sales only.
  clientProjects: false,

  assistant: {
    roleKey: 'shop_assistant',
    characterId: 'emp_shop_assistant',
    name: 'Thandi',
    dailyWage: 100,
    stationRoom: 'shopfront',  // waits behind the counter between customers
  },

  customers: {
    perDay: 20,              // arrival target at reputation 50; actual sales are capped by service speed
    reputationRef: 50,
    maxVisitors: 14,         // customers on the map at once (walking in, queuing, leaving)
    walkSpeedMult: 1.8,      // quick in-and-out visits; office visitors stroll at 1.0
    linePauses: [32, 28, 24], // ticks per counter line (ask, total, pay): sets service speed
    counterRoom: 'shopfront',
    counterCapacity: 3,      // customers inside at once, capped by the room's customer spots
    minItems: 1,
    maxItems: 4,
    lostSaleReputation: 0.4, // reputation lost when a customer finds nothing they wanted
    saleReputation: 0.25,    // reputation is rounded daily after decay, so smaller gains vanish
  },

  restock: {
    intervalTicks: 25,       // an assistant moves stock from storeroom to shelf this often
    unitsPerAction: 6,
  },

  lowStockFraction: 0.25,    // warn when shelf + storeroom falls to this share of shelfCap

  products: [
    { id: 'soft_drink',  name: 'Cool drink 500 ml',    icon: '🥤', wholesale: 9.50,  price: 14.00, shelfCap: 24, storeCap: 72, reorderQty: 24, demand: 0.85, maxPerBasket: 3, openingQty: 24 },
    { id: 'water',       name: 'Bottled water 500 ml', icon: '💧', wholesale: 5.00,  price: 8.00,  shelfCap: 12, storeCap: 48, reorderQty: 12, demand: 0.40, maxPerBasket: 2, openingQty: 12 },
    { id: 'bread',       name: 'Bread loaf',           icon: '🍞', wholesale: 15.50, price: 19.00, shelfCap: 12, storeCap: 24, reorderQty: 10, demand: 0.90, maxPerBasket: 2, openingQty: 10 },
    { id: 'milk',        name: 'Milk 1 L',             icon: '🥛', wholesale: 16.00, price: 20.00, shelfCap: 10, storeCap: 24, reorderQty: 8,  demand: 0.65, maxPerBasket: 2, openingQty: 8 },
    { id: 'eggs',        name: 'Eggs (6)',             icon: '🥚', wholesale: 19.00, price: 25.00, shelfCap: 8,  storeCap: 18, reorderQty: 6,  demand: 0.40, maxPerBasket: 1, openingQty: 6 },
    { id: 'chips',       name: 'Chips packet',         icon: '🍟', wholesale: 6.50,  price: 10.00, shelfCap: 24, storeCap: 60, reorderQty: 20, demand: 0.70, maxPerBasket: 3, openingQty: 20 },
    { id: 'sweets',      name: 'Sweets pack',          icon: '🍬', wholesale: 4.00,  price: 6.00,  shelfCap: 24, storeCap: 60, reorderQty: 20, demand: 0.55, maxPerBasket: 3, openingQty: 20 },
    { id: 'chocolate',   name: 'Chocolate bar',        icon: '🍫', wholesale: 9.00,  price: 13.00, shelfCap: 16, storeCap: 36, reorderQty: 12, demand: 0.40, maxPerBasket: 2, openingQty: 12 },
    { id: 'cooking_oil', name: 'Cooking oil 750 ml',   icon: '🫒', wholesale: 28.00, price: 35.00, shelfCap: 6,  storeCap: 12, reorderQty: 4,  demand: 0.20, maxPerBasket: 1, openingQty: 4 },
    { id: 'sugar',       name: 'Sugar 1 kg',           icon: '🧂', wholesale: 20.00, price: 25.00, shelfCap: 6,  storeCap: 15, reorderQty: 5,  demand: 0.25, maxPerBasket: 1, openingQty: 5 },
    { id: 'rice',        name: 'Rice 1 kg',            icon: '🍚', wholesale: 22.00, price: 28.00, shelfCap: 6,  storeCap: 15, reorderQty: 5,  demand: 0.25, maxPerBasket: 1, openingQty: 5 },
    { id: 'household',   name: 'Household essentials', icon: '🧼', wholesale: 12.00, price: 16.00, shelfCap: 10, storeCap: 24, reorderQty: 8,  demand: 0.35, maxPerBasket: 2, openingQty: 8 },
  ],

  strings: {
    briefing: {
      desc: 'You own a spaza shop. You start with <strong style="color:#50c878">{cash}</strong> cash, and up to {budget} of it goes on opening stock when you start.',
      goal: '🎯 GOAL: Keep the shelves stocked and the shop profitable',
      steps: [
        'Customers buy from the shelves. Thandi serves them and refills shelves from the storeroom.',
        'Open <b>🏪 Shop</b> to see takings, profit and stock, and to order more stock.',
        'Wages and rent are paid at the end of each day. Watch your net profit.',
      ],
      tip: '💡 Stock you buy counts as stock value, not an expense. It reaches profit as cost of goods when sold.',
    },
    panelTitle: 'Spaza Shop',
    openButton: '🏪 Shop',
    openingStock: 'Opening stock bought: {amount} of your {budget} budget.',
    lowStock: '⚠️ Running low: {name}',
    outOfStock: '❌ Sold out: {name}',
    orderOk: 'Ordered {qty} × {name} for {amount}',
    restocked: 'Shelves restocked ({units} units)',
    nothingToRestock: 'Shelves are already full or the storeroom is empty',
    dashboard: {
      today: 'Today',
      yesterday: 'Yesterday (closed)',
      cash: 'Cash',
      inventory: 'Stock value (cost)',
      revenue: 'Revenue',
      expenses: 'Daily expenses',
      cogs: 'Cost of goods sold',
      gross: 'Gross profit',
      net: 'Net profit',
      stockBought: 'Stock bought',
      sales: 'Sales',
      lost: 'Walk-outs',
      expensesNote: 'Wages and rent are charged at the end of each day. Stock you buy is not an expense: it becomes stock value and reaches profit as cost of goods when sold.',
      lowStock: 'Running low',
      allStocked: 'All products stocked.',
      products: 'Stock',
      restock: '↻ Restock shelves',
      order: 'Order {qty}<br>{amount}',
      full: 'Storeroom full',
      cantAfford: 'Not enough cash',
      productLine: 'Shelf {shelf}/{shelfCap} · Store {store}/{storeCap}',
      priceLine: 'Cost {cost} · Sell {price} · {margin}% margin · {demand} demand',
      demand: { high: 'high', medium: 'medium', low: 'low' },
    },
    reasons: {
      unknown_product: 'Unknown product',
      invalid_quantity: 'Invalid quantity',
      insufficient_funds: 'Not enough cash',
      storeroom_full: 'Storeroom is full',
      out_of_stock: 'Not enough stock on the shelf',
      invalid_price: 'Invalid price',
      duplicate_transaction: 'Sale already recorded',
      empty_basket: 'Nothing to sell',
    },
    customerAsk: ['Sawubona! Can I get {items}?', 'Molo! {items}, please.', 'Howzit! I need {items}.', 'Heita! Do you have {items}?'],
    assistantTotal: ['That\'s {total}, please.', 'Sharp, {total}.', '{total} altogether.'],
    customerPays: ['Here you go. Thanks!', 'Ngiyabonga!', 'Sharp sharp!'],
    customerNothing: ['Do you have {items}?', 'Any {items} today?'],
    assistantSoldOut: ['Sorry, we\'re out of that.', 'Eish, sold out. Come back later.'],
    customerLeavesEmpty: ['Eish, okay.', 'I\'ll try next door.'],
  },
};

export const BUSINESSES = {
  spaza_shop: SPAZA_BUSINESS,
};

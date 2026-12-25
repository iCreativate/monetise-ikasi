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
//   openingQty  units in a sensible first order when setting the shop up
//   display     shop prop customers look at for this product (src/interior-config.js)
//   spoken      how customers say it ("Can I get 2 × bread?")

export const SPAZA_BUSINESS = {
  id: 'spaza_shop',
  name: 'Spaza Shop',
  companyType: 'fashion_retail',  // reuses the retail room/role set (relabelled "Spaza Shop" in the township)

  // Projects pay money with no stock behind them, so the spaza runs on sales only.
  clientProjects: false,
  // Office-game tutorial tips and company "level" intros refer to rooms and
  // systems the spaza does not have; the game UI has its own player level.
  officeTutorial: false,
  // The office game's random events (VC and angel money, grants, floods,
  // sweat-equity hires) add cash and staff outside the ledger and pause the
  // game with an office dialog. A township event pack is roadmap Milestone 6.
  officeEvents: false,

  assistant: {
    roleKey: 'shop_assistant',
    title: 'Shop assistant',
    characterId: 'emp_shop_assistant',
    name: 'Thandi',
    dailyWage: 100,
    stationRoom: 'shopfront',  // waits behind the counter between customers
  },

  // Staff roles (capacity, equipment and premises level are in the
  // catalogue's employees and workstations). Everyone waits behind the counter.
  //   names          first names given to hires, in order (STAFF_NAMES after)
  //   serves         serves customers at the counter
  //   restocks       moves stock from the storeroom to the shelves
  //   restockUnits   units per top-up (restock.unitsPerAction otherwise)
  //   linePauseMult  shortens each counter line for the customers they serve
  //   staffSpeedMult every counter line while they are on shift (one supervisor counts)
  staff: {
    shop_assistant: { names: ['Thandi', 'Zodwa', 'Lindiwe'], characterId: 'emp_shop_assistant', dailyWage: 100,
      stationRoom: 'shopfront', serves: true, restocks: true },
    spaza_cashier: { names: ['Refilwe', 'Nandi', 'Khanyi'], characterId: 'emp_shop_assistant', dailyWage: 110,
      stationRoom: 'shopfront', serves: true, linePauseMult: 0.75 },
    spaza_stock_assistant: { names: ['Busi', 'Nokuthula'], characterId: 'emp_shop_assistant', dailyWage: 90,
      stationRoom: 'shopfront', restocks: true, restockUnits: 12 },
    spaza_supervisor: { names: ['Mam\' Grace', 'Mam\' Joyce'], characterId: 'emp_shop_assistant', dailyWage: 150,
      stationRoom: 'shopfront', serves: true, staffSpeedMult: 0.9 },
  },

  customers: {
    perDay: 20,              // arrival target at reputation 50; actual sales are capped by service speed
    reputationRef: 50,
    maxVisitors: 14,         // customers on the map at once (walking in, queuing, leaving); roster x maxSameCharacter also caps it
    walkSpeedMult: 2.7,      // walking is most of a visit, so this sets how many shoppers a day get served; office visitors stroll at 1.0
    linePauses: [16, 12, 10], // ticks per counter line (ask, total, pay): sets service speed
    counterRoom: 'shopfront',
    counterCapacity: 3,      // customers inside at once, capped by the room's customer spots
    minItems: 1,
    maxItems: 4,
    lostSaleReputation: 0.4, // reputation lost when a customer finds nothing they wanted
    saleReputation: 0.25,    // per paid customer; the daily decay is 0.3 once anyone is hired

    maxInside: 6,            // customers inside the shop at once (browsing + at the counter); capped by browse + counter spots
    browseTicks: [30, 70],   // time spent looking at a shelf before deciding
    counterRetryTicks: 15,   // how often a browsing or queuing customer checks for room at the counter
    wrapUpTicks: 12,         // after paying, before the assistant is free for the next customer
    justLookingChance: 0.04, // browses, then leaves without buying anything
    missingWalkOutChance: 0.25, // something on the list is sold out: buys nothing, goes elsewhere
    fadeTicks: 18,           // fade in at the street entry point, fade out at the exit
    patienceTicks: 600,      // waiting time a normal-patience customer accepts (queue outside counts half)

    // Walking customers. Everyone on the map is a different person while a
    // roster character is free; only when all are out does a second copy of
    // someone appear (set 1 to never repeat; fewer customers then fit on the map).
    maxSameCharacter: 2,
    // Only characters with a walk cycle: static-pose customers cannot move
    // (docs/CHARACTER_MISSING_SHOTS.md).
    //   weight    relative chance of being the next arrival
    //   budget    spending money in rands [min, max]
    //   items     how many different products they want [min, max]
    //   likes     demand multiplier per product; others = multiplier for the rest
    //   patience  1 = normal; higher drains slower
    //   speed     walking speed multiplier on top of walkSpeedMult
    roster: [
      { characterId: 'cus_gogo_brown_shawl', profile: 'daily groceries', weight: 3,
        budget: [90, 200], items: [2, 4], patience: 1.4, speed: 0.8, others: 0.5,
        likes: { bread: 3, milk: 2.5, sugar: 3, rice: 3, cooking_oil: 3, eggs: 2, household: 2 } },
      { characterId: 'cus_mother_child', profile: 'family shopping', weight: 3,
        budget: [90, 200], items: [2, 4], patience: 0.85, speed: 0.85, others: 0.6,
        likes: { bread: 2.5, milk: 2.5, eggs: 2, chips: 1.5, sweets: 2, household: 1.5 } },
      { characterId: 'cus_schoolgirl', profile: 'snacks on the way home', weight: 3,
        budget: [20, 50], items: [1, 3], patience: 0.7, speed: 1.1, others: 0.2,
        likes: { chips: 3, sweets: 3, chocolate: 2.5, soft_drink: 2, water: 1.5 } },
      { characterId: 'cus_bucket_hat_rainbow', profile: 'shopping bags in hand', weight: 3,
        budget: [60, 160], items: [2, 4], patience: 1, speed: 1, others: 1,
        likes: { soft_drink: 1.5, bread: 1.5, household: 2, chips: 1.2 } },
      { characterId: 'cus_courier', profile: 'quick stop between deliveries', weight: 1.5,
        budget: [30, 80], items: [1, 3], patience: 0.65, speed: 1.15, others: 0.3,
        likes: { soft_drink: 3, water: 3, chips: 2, chocolate: 1.5 } },
      { characterId: 'cus_khaki_hat_floral', profile: 'bread and a cool drink', weight: 1.5,
        budget: [50, 140], items: [2, 4], patience: 1.1, speed: 0.9, others: 0.6,
        likes: { bread: 2, soft_drink: 2, milk: 1.5, sugar: 1.5 } },
      { characterId: 'cus_businesswoman', profile: 'on the way to work', weight: 1.5,
        budget: [40, 120], items: [1, 3], patience: 0.75, speed: 1, others: 0.4,
        likes: { water: 3, chocolate: 2, milk: 1.5, soft_drink: 1.5 } },
      { characterId: 'cus_construction_worker', profile: 'lunch from the site', weight: 1.5,
        budget: [50, 130], items: [2, 4], patience: 0.9, speed: 1, others: 0.5,
        likes: { bread: 3, soft_drink: 2.5, chips: 2, eggs: 1.5, water: 1.5 } },
    ],
  },

  restock: {
    intervalTicks: 25,       // an assistant moves stock from storeroom to shelf this often
    unitsPerAction: 6,
  },

  lowStockFraction: 0.25,    // warn when shelf + storeroom falls to this share of shelfCap

  products: [
    { id: 'soft_drink',  name: 'Cool drink 500 ml',    icon: '🥤', wholesale: 9.50,  price: 15.50, needs: ['drinks_fridge'], shelfCap: 24, storeCap: 72, reorderQty: 24, demand: 0.85, maxPerBasket: 3, openingQty: 24, display: 'spaza_drinks_fridge', spoken: 'cool drink' },
    { id: 'water',       name: 'Bottled water 500 ml', icon: '💧', wholesale: 5.00,  price: 9.00,  shelfCap: 12, storeCap: 48, reorderQty: 12, demand: 0.40, maxPerBasket: 2, openingQty: 12, display: 'spaza_water_rack', spoken: 'water' },
    { id: 'bread',       name: 'Bread loaf',           icon: '🍞', wholesale: 15.50, price: 21.00, shelfLifeDays: 4, shelfCap: 12, storeCap: 24, reorderQty: 10, demand: 0.90, maxPerBasket: 2, openingQty: 10, display: 'spaza_bread_rack', spoken: 'bread' },
    { id: 'milk',        name: 'Milk 1 L',             icon: '🥛', wholesale: 16.00, price: 22.00, needs: ['drinks_fridge'], shelfLifeDays: 6, shelfCap: 10, storeCap: 24, reorderQty: 8,  demand: 0.65, maxPerBasket: 2, openingQty: 8, display: 'spaza_drinks_fridge', spoken: 'milk' },
    { id: 'eggs',        name: 'Eggs (6)',             icon: '🥚', wholesale: 19.00, price: 27.50, shelfLifeDays: 10, shelfCap: 8,  storeCap: 18, reorderQty: 6,  demand: 0.40, maxPerBasket: 1, openingQty: 6, display: 'spaza_display_rack', spoken: 'eggs' },
    { id: 'chips',       name: 'Chips packet',         icon: '🍟', wholesale: 6.50,  price: 11.00, shelfCap: 24, storeCap: 60, reorderQty: 20, demand: 0.70, maxPerBasket: 3, openingQty: 20, display: 'spaza_snack_rack', spoken: 'chips' },
    { id: 'sweets',      name: 'Sweets pack',          icon: '🍬', wholesale: 4.00,  price: 6.50,  shelfCap: 24, storeCap: 60, reorderQty: 20, demand: 0.55, maxPerBasket: 3, openingQty: 20, display: 'spaza_display_rack', spoken: 'sweets' },
    { id: 'chocolate',   name: 'Chocolate bar',        icon: '🍫', wholesale: 9.00,  price: 14.50, shelfCap: 16, storeCap: 36, reorderQty: 12, demand: 0.40, maxPerBasket: 2, openingQty: 12, display: 'spaza_display_rack', spoken: 'chocolate' },
    { id: 'cooking_oil', name: 'Cooking oil 750 ml',   icon: '🫒', wholesale: 28.00, price: 38.50, shelfCap: 6,  storeCap: 12, reorderQty: 4,  demand: 0.20, maxPerBasket: 1, openingQty: 4, display: 'spaza_wall_shelves', spoken: 'cooking oil' },
    { id: 'sugar',       name: 'Sugar 1 kg',           icon: '🧂', wholesale: 20.00, price: 27.50, shelfCap: 6,  storeCap: 15, reorderQty: 5,  demand: 0.25, maxPerBasket: 1, openingQty: 5, display: 'spaza_wall_shelves', spoken: 'sugar' },
    { id: 'rice',        name: 'Rice 1 kg',            icon: '🍚', wholesale: 22.00, price: 31.00, shelfCap: 6,  storeCap: 15, reorderQty: 5,  demand: 0.25, maxPerBasket: 1, openingQty: 5, display: 'spaza_wall_shelves', spoken: 'rice' },
    { id: 'household',   name: 'Household essentials', icon: '🧼', wholesale: 12.00, price: 17.50, shelfCap: 10, storeCap: 24, reorderQty: 8,  demand: 0.35, maxPerBasket: 2, openingQty: 8, display: 'spaza_wall_shelves', spoken: 'soap' },
    // Categories that need a bigger shop (minLevel: premises level). Until
    // then they are not stocked, ordered or asked for.
    { id: 'maize_meal',  name: 'Maize meal 2.5 kg',    icon: '🌽', minLevel: 2, wholesale: 32.00, price: 44.00, shelfCap: 6,  storeCap: 15, reorderQty: 5, openingQty: 5,  demand: 0.30, maxPerBasket: 1, display: 'spaza_wall_shelves', spoken: 'mielie meal' },
    { id: 'canned_fish', name: 'Pilchards tin',        icon: '🐟', minLevel: 2, wholesale: 21.00, price: 29.50, shelfCap: 8,  storeCap: 24, reorderQty: 8, openingQty: 8,  demand: 0.25, maxPerBasket: 2, display: 'spaza_wall_shelves', spoken: 'pilchards' },
    { id: 'toiletries',  name: 'Toiletries',           icon: '🪥', minLevel: 3, wholesale: 18.00, price: 27.00, shelfCap: 10, storeCap: 24, reorderQty: 8, openingQty: 8,  demand: 0.30, maxPerBasket: 2, display: 'spaza_display_rack', spoken: 'toothpaste' },
    { id: 'nappies',     name: 'Nappies pack',         icon: '👶', minLevel: 3, wholesale: 85.00, price: 115.00, shelfCap: 4, storeCap: 10, reorderQty: 4, openingQty: 4,  demand: 0.12, maxPerBasket: 1, display: 'spaza_wall_shelves', spoken: 'nappies' },
    { id: 'vegetables',  name: 'Fresh vegetables bag', icon: '🥬', minLevel: 5, wholesale: 20.00, price: 30.00, shelfLifeDays: 5, shelfCap: 10, storeCap: 20, reorderQty: 8, openingQty: 8, demand: 0.35, maxPerBasket: 1, display: 'spaza_display_rack', spoken: 'veggies' },
    { id: 'frozen_chicken', name: 'Frozen chicken 2 kg', icon: '🍗', minLevel: 5, wholesale: 75.00, price: 99.00, needs: ['drinks_fridge'], shelfLifeDays: 8, shelfCap: 6, storeCap: 12, reorderQty: 4, openingQty: 4, demand: 0.20, maxPerBasket: 1, display: 'spaza_drinks_fridge', spoken: 'chicken' },
  ],

  strings: {
    panelTitle: 'Spaza Shop',
    openButton: '🏪 Shop',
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
    // Said at the shelf when the customer leaves without going to the counter.
    shelfLeave: {
      nothing: ['Eish, no {items} today.', 'No {items}? I\'ll try next door.'],
      too_dear: ['Eish, not enough money today.', 'Hayi, I\'ll come back on payday.'],
      just_looking: ['Just looking, thanks.', 'Only checking prices.'],
      walk_out: ['No {items}... I\'ll get it all next door.', 'Eish, I\'ll go where they have {items}.'],
    },
    customerQueue: ['Busy today!', 'Eish, the queue.', 'I\'ll wait.'],
    customerPaid: ['Sharp! 👍', 'Ngiyabonga! 😊', 'See you tomorrow!'],
    customerImpatient: ['Eish, too slow. 😤', 'I\'ll go next door.', 'Hayi... 😒'],
  },
};

// ─── Kota takeaway (made-to-order food) ────────────────────
// A food business sells menu items cooked from ingredients (kitchen.js,
// food.js). Prices, recipes and ingredient costs match the catalogue entry
// (business-catalog.js); figures are Rand balancing defaults.
export const KOTA_BUSINESS = {
  id: 'kota_takeaway',
  name: 'Kota Takeaway',
  model: 'food',
  premisesRoom: 'kota_kitchen',
  utilitiesPerDay: 35,       // gas and electricity for the fryers, charged every day the shop is owned
  staffArrivalSteps: 5,      // new and returning staff appear this many pavement steps from the door and walk in

  // Staff roles. Wages match AGENT_SALARY and the catalogue (where each
  // role's premises level and needed equipment are set).
  //   stationRoom  the room type they work in
  //   station      their fixed post in that premises' layout (interior-config
  //                stations); where the layout has none, they walk to a work tile
  //   cast         who can be hired, in order (one character, one person)
  //   cooks        works any order: kota, chips, russians, drinks
  //   makes        only orders made entirely of these items
  //   prepSpeed    added to every cook's speed while on shift (0.25 = +25%)
  //   takesOrders  takes the orders and the money instead of a cook;
  //                orderPauseMult / collectPauseMult shorten each customer's turn
  staff: {
    kota_cook: { name: 'Sipho', characterId: 'emp_kota_cook', dailyWage: 130, stationRoom: 'kota_kitchen', station: 'grill', cooks: true },
    kota_line_cook: {
      cast: [{ characterId: 'emp_kota_fj_cook_cap', name: 'Thabo' }, { characterId: 'emp_kota_fj_cook_headwrap', name: 'Nomvula' }],
      dailyWage: 130, stationRoom: 'kota_kitchen', station: 'stove', cooks: true,
    },
    kota_prep: {
      cast: [{ characterId: 'emp_kota_fj_prep_gloves', name: 'Lwazi' }, { characterId: 'emp_kota_fj_prep_braids', name: 'Ayanda' }],
      dailyWage: 95, stationRoom: 'kota_kitchen', station: 'prep', prepSpeed: 0.25,
    },
    kota_cashier: {
      cast: [{ characterId: 'emp_kota_fj_cashier_f', name: 'Zanele' }, { characterId: 'emp_kota_fj_cashier_m', name: 'Bongani' }],
      dailyWage: 100, stationRoom: 'kota_kitchen', station: 'window', takesOrders: true, orderPauseMult: 0.6, collectPauseMult: 0.6,
    },
    kota_kitchen_hand: {
      cast: [{ characterId: 'emp_kota_fj_kitchen_beanie', name: 'Sbu' }, { characterId: 'emp_kota_fj_kitchen_scarf', name: 'Thandi' }],
      dailyWage: 90, stationRoom: 'kota_kitchen', station: 'chips', makes: ['slap_chips', 'cold_drink'],
    },
    kota_head_cook: {
      cast: [{ characterId: 'emp_kota_mr_head_cook_m', name: 'Mandla' }, { characterId: 'emp_kota_mr_head_cook_f', name: 'Lindiwe' }],
      dailyWage: 160, stationRoom: 'kota_kitchen', station: 'head_cook', cooks: true, prepSpeed: 0.2,
    },
    kota_server: {
      cast: [{ characterId: 'emp_kota_mr_waiter', name: 'Kagiso' }, { characterId: 'emp_kota_mr_waitress', name: 'Naledi' }],
      dailyWage: 105, stationRoom: 'kota_kitchen', station: 'server', dineTipMult: 0.1, collectPauseMult: 0.75,
    },
    kota_dining_cashier: {
      cast: [{ characterId: 'emp_kota_mr_cashier_f', name: 'Lerato' }, { characterId: 'emp_kota_mr_cashier_m', name: 'Sizwe' }],
      dailyWage: 100, stationRoom: 'kota_kitchen', station: 'counter_till', takesOrders: true, orderPauseMult: 0.55, collectPauseMult: 0.55,
    },
    kota_fry_cook: {
      cast: [{ characterId: 'emp_kota_mr_kitchen_green', name: 'Bheki' }, { characterId: 'emp_kota_mr_kitchen_hairnet', name: 'Palesa' }],
      dailyWage: 90, stationRoom: 'kota_kitchen', station: 'pass_chips', makes: ['slap_chips', 'cold_drink'],
    },
    kota_manager: {
      cast: [{ characterId: 'emp_kota_fr_manager_m', name: 'Vusi' }, { characterId: 'emp_kota_fr_manager_f', name: 'Nomsa' }],
      dailyWage: 200, stationRoom: 'kota_kitchen', station: 'manager', prepSpeed: 0.25, dineTipMult: 0.08,
    },
    kota_senior_chef: {
      cast: [{ characterId: 'emp_kota_fr_chef_m', name: 'Jabulani' }, { characterId: 'emp_kota_fr_chef_f', name: 'Zinhle' }],
      dailyWage: 185, stationRoom: 'kota_kitchen', station: 'senior_chef', cooks: true, prepSpeed: 0.25,
    },
    kota_host: {
      cast: [{ characterId: 'emp_kota_fr_host_f', name: 'Precious' }, { characterId: 'emp_kota_fr_host_m', name: 'Sello' }],
      dailyWage: 120, stationRoom: 'kota_kitchen', station: 'host', takesOrders: true, orderPauseMult: 0.5, collectPauseMult: 0.5,
    },
    kota_senior_server: {
      cast: [{ characterId: 'emp_kota_fr_server_m', name: 'Tshepo' }, { characterId: 'emp_kota_fr_server_f', name: 'Mpho' }],
      dailyWage: 125, stationRoom: 'kota_kitchen', station: 'senior_server', dineTipMult: 0.12, collectPauseMult: 0.7,
    },
    kota_branch_manager: {
      cast: [{ characterId: 'emp_kota_fc_manager_m', name: 'Themba' }, { characterId: 'emp_kota_fc_manager_f', name: 'Kgomotso' }],
      dailyWage: 240, stationRoom: 'kota_kitchen', station: 'branch_manager', prepSpeed: 0.3, dineTipMult: 0.1,
    },
    kota_franchise_chef: {
      cast: [{ characterId: 'emp_kota_fc_chef_m', name: 'Musa' }, { characterId: 'emp_kota_fc_chef_f', name: 'Dineo' }],
      dailyWage: 210, stationRoom: 'kota_kitchen', station: 'franchise_chef', cooks: true, prepSpeed: 0.3,
    },
    kota_delivery: {
      cast: [{ characterId: 'emp_kota_fc_delivery_m', name: 'Sifiso' }, { characterId: 'emp_kota_fc_delivery_f', name: 'Boitumelo' }],
      dailyWage: 140, stationRoom: 'kota_kitchen', station: 'delivery', dineTipMult: 0.15, collectPauseMult: 0.65,
    },
  },

  kitchen: {
    cookSpeed: 1,            // preparation ticks a cook works off per tick
    slotsPerCook: 1,         // orders one cook works on at once (the Second fryer upgrade adds one)
  },

  // prepTicks: cooking time for one (a game day is 600 ticks). needs: the
  // equipment it is made on; it is off the menu without it.
  menu: [
    { id: 'kota_quarter',  name: 'Quarter kota',      spoken: 'a quarter kota',       price: 30, prepTicks: 20, needs: ['deep_fryer', 'griddle'],
      recipe: { bread_quarter: 1, chips_portion: 1, polony_slice: 2, atchar: 1 } },
    { id: 'kota_full',     name: 'Full house kota',   spoken: 'a full house kota',    price: 55, prepTicks: 30, needs: ['deep_fryer', 'griddle'],
      recipe: { bread_quarter: 1, chips_portion: 1, polony_slice: 2, atchar: 1, russian: 1, cheese_slice: 1, egg: 1 } },
    { id: 'slap_chips',    name: 'Slap chips',        spoken: 'slap chips',           price: 20, prepTicks: 14, needs: ['deep_fryer'],
      recipe: { chips_portion: 1 } },
    { id: 'russian_chips', name: 'Russian and chips', spoken: 'a russian and chips',  price: 35, prepTicks: 20, needs: ['deep_fryer', 'griddle'],
      recipe: { russian: 1, chips_portion: 1 } },
    { id: 'cold_drink',    name: 'Cold drink',        spoken: 'a cold drink',         price: 14, prepTicks: 0,  needs: ['drinks_fridge'],
      recipe: { canned_drink: 1 } },
    // Dishes of bigger stages (minLevel: premises level). appeal: order
    // weight for customers whose likes do not name the item.
    { id: 'double_russian', name: 'Double russian kota', spoken: 'a double russian kota', price: 65, prepTicks: 32, needs: ['deep_fryer', 'griddle'], minLevel: 2, appeal: 1.2,
      recipe: { bread_quarter: 1, chips_portion: 1, russian: 2, cheese_slice: 1, atchar: 1 } },
    { id: 'wings_chips',   name: 'Chicken wings and chips', spoken: 'wings and chips', price: 60, prepTicks: 28, needs: ['deep_fryer'], minLevel: 3, appeal: 1.4,
      recipe: { chicken_wing: 4, chips_portion: 1 } },
    { id: 'family_platter', name: 'Family kota platter', spoken: 'the family platter', price: 150, prepTicks: 55, needs: ['deep_fryer', 'griddle'], minLevel: 4, appeal: 0.8,
      recipe: { bread_quarter: 2, chips_portion: 3, polony_slice: 4, russian: 2, cheese_slice: 2, egg: 2, atchar: 2 } },
    { id: 'delivery_combo', name: 'Kota combo with drink', spoken: 'a kota combo', price: 70, prepTicks: 30, needs: ['deep_fryer', 'griddle', 'drinks_fridge'], minLevel: 5, appeal: 1.5,
      recipe: { bread_quarter: 1, chips_portion: 1, polony_slice: 2, atchar: 1, russian: 1, cheese_slice: 1, canned_drink: 1 } },
  ],

  ingredients: [
    { id: 'bread_quarter', name: 'Quarter loaf',    unitCost: 4.00, shelfLifeDays: 4,  storeCap: 80,  reorderQty: 40 },
    { id: 'chips_portion', name: 'Chips portion',   unitCost: 3.50, storeCap: 120, reorderQty: 60 },
    { id: 'polony_slice',  name: 'Polony slice',    unitCost: 1.20, shelfLifeDays: 6,  storeCap: 200, reorderQty: 80 },
    { id: 'atchar',        name: 'Atchar spoon',    unitCost: 0.80, storeCap: 200, reorderQty: 60 },
    { id: 'russian',       name: 'Russian sausage', unitCost: 6.50, shelfLifeDays: 7,  storeCap: 60,  reorderQty: 20 },
    { id: 'cheese_slice',  name: 'Cheese slice',    unitCost: 2.00, shelfLifeDays: 7,  storeCap: 100, reorderQty: 30 },
    { id: 'egg',           name: 'Egg',             unitCost: 2.60, shelfLifeDays: 10, storeCap: 60,  reorderQty: 24 },
    { id: 'canned_drink',  name: 'Canned drink',    unitCost: 9.50, storeCap: 48,  reorderQty: 24 },
    { id: 'chicken_wing',  name: 'Chicken wing',    unitCost: 4.50, shelfLifeDays: 4, storeCap: 80, reorderQty: 40, minLevel: 3 },
  ],
  lowStockFraction: 0.2,

  customers: {
    perDay: 26,              // arrival target at reputation 50; the kitchen's speed caps actual sales
    reputationRef: 50,
    maxVisitors: 14,         // this shop's customers on the map at once; most of them are walking to or from the street
    walkSpeedMult: 2.7,
    fadeTicks: 18,
    patienceTicks: 700,      // waiting time (queue, order and food) a normal-patience customer accepts
    orderPauses: [18, 14],   // ticks per line at the hatch: the order, the cook's reply
    collectPause: 12,        // ticks to take the food and pay
    // The level 1 roster has six walkers, shared with the spaza; fewer
    // copies leave the hatch short of customers.
    maxSameCharacter: 3,
    saleReputation: 0.25,
    lostSaleReputation: 0.4, // nothing on the menu they wanted could be made
    // Only characters with a walk cycle. likes: chance weight per menu item.
    roster: [
      { characterId: 'cus_schoolgirl', profile: 'after-school food', weight: 3, budget: [20, 40], items: [1, 2], patience: 0.8, speed: 1.1,
        likes: { slap_chips: 3, kota_quarter: 2, cold_drink: 2 } },
      { characterId: 'cus_construction_worker', profile: 'lunch from the site', weight: 3, budget: [40, 90], items: [1, 2], patience: 1, speed: 1,
        likes: { kota_full: 3, kota_quarter: 2, cold_drink: 2 } },
      { characterId: 'cus_courier', profile: 'quick stop between deliveries', weight: 2, budget: [30, 60], items: [1, 2], patience: 0.7, speed: 1.2,
        likes: { russian_chips: 2, kota_quarter: 2, cold_drink: 2 } },
      { characterId: 'cus_khaki_hat_floral', profile: 'weekend buyer', weight: 1.5, budget: [50, 120], items: [1, 3], patience: 1.2, speed: 0.9,
        likes: { kota_full: 2, russian_chips: 1.5, cold_drink: 1 } },
      { characterId: 'cus_mother_child', profile: 'family food run', weight: 2, budget: [60, 140], items: [2, 3], patience: 1, speed: 0.85,
        likes: { kota_quarter: 3, slap_chips: 2, cold_drink: 1.5 } },
      { characterId: 'cus_varsity_bucket_hat', profile: 'teen buyer', weight: 2, budget: [25, 55], items: [1, 2], patience: 0.8, speed: 1.1,
        likes: { kota_quarter: 3, cold_drink: 2 } },
    ],
    // Characters with one static pose (docs/KOTA_CAST.md): they appear at a
    // free counter or window spot, order, wait there, pay and fade out
    // (food-customer.js). minLevel: the premises level they come from. The
    // premises level's staticShare is the share of arrivals they make up.
    staticRoster: [
      { characterId: 'cus_kota_fj_hoodie', minLevel: 2, profile: 'after work', weight: 2, budget: [30, 70], items: [1, 2], patience: 0.9,
        likes: { kota_quarter: 3, slap_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fj_teal_jacket', minLevel: 2, profile: 'regular', weight: 2, budget: [40, 90], items: [1, 2], patience: 1,
        likes: { kota_full: 2, russian_chips: 2, cold_drink: 1.5 } },
      { characterId: 'cus_kota_fj_hard_hat', minLevel: 2, profile: 'lunch from the site', weight: 2.5, budget: [50, 110], items: [1, 2], patience: 0.8,
        likes: { kota_full: 3, cold_drink: 2 } },
      { characterId: 'cus_kota_fj_office', minLevel: 2, profile: 'office lunch', weight: 2, budget: [40, 90], items: [1, 2], patience: 0.7,
        likes: { kota_quarter: 2, russian_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fj_student', minLevel: 2, profile: 'student on a budget', weight: 2, budget: [20, 45], items: [1, 2], patience: 0.9,
        likes: { slap_chips: 3, kota_quarter: 2 } },
      { characterId: 'cus_kota_fj_uncle', minLevel: 2, profile: 'uncle from down the road', weight: 1.5, budget: [50, 100], items: [1, 2], patience: 1.2,
        likes: { kota_full: 3, cold_drink: 1 } },
      { characterId: 'cus_kota_fj_mama', minLevel: 2, profile: 'buying for the family', weight: 1.5, budget: [70, 150], items: [2, 3], patience: 1.1,
        likes: { kota_quarter: 3, slap_chips: 2, cold_drink: 1.5 } },
      { characterId: 'cus_kota_fj_elder', minLevel: 2, profile: 'a small something', weight: 1, budget: [20, 50], items: [1, 1], patience: 1.3,
        likes: { slap_chips: 2, kota_quarter: 1.5 } },
      // Mini restaurant cast (stage 3).
      { characterId: 'cus_kota_mr_bucket_hat', minLevel: 3, profile: 'chilling with friends', weight: 2, budget: [45, 95], items: [1, 2], patience: 1,
        likes: { kota_full: 2.5, cold_drink: 2, slap_chips: 1.5 } },
      { characterId: 'cus_kota_mr_bright_jacket', minLevel: 3, profile: 'weekend treat', weight: 2, budget: [50, 110], items: [1, 2], patience: 1,
        likes: { kota_full: 2, russian_chips: 2.5, cold_drink: 2 } },
      { characterId: 'cus_kota_mr_headphones', minLevel: 3, profile: 'student lunch', weight: 2, budget: [30, 65], items: [1, 2], patience: 0.9,
        likes: { kota_quarter: 3, slap_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_mr_businesswoman', minLevel: 3, profile: 'sit-down lunch', weight: 2, budget: [60, 130], items: [1, 2], patience: 0.8,
        likes: { kota_full: 3, cold_drink: 2 } },
      { characterId: 'cus_kota_mr_glasses', minLevel: 3, profile: 'regular diner', weight: 2, budget: [45, 100], items: [1, 2], patience: 1.1,
        likes: { russian_chips: 2.5, kota_full: 2, cold_drink: 1.5 } },
      { characterId: 'cus_kota_mr_mother', minLevel: 3, profile: 'family meal', weight: 1.5, budget: [80, 160], items: [2, 3], patience: 1.1,
        likes: { kota_quarter: 3, slap_chips: 2.5, cold_drink: 2 } },
      { characterId: 'cus_kota_mr_child', minLevel: 3, profile: 'after-school chips', weight: 1.5, budget: [20, 45], items: [1, 2], patience: 0.9,
        likes: { slap_chips: 3, cold_drink: 2 } },
      { characterId: 'cus_kota_mr_gogo', minLevel: 3, profile: 'quiet sit-down', weight: 1, budget: [35, 75], items: [1, 2], patience: 1.3,
        likes: { kota_quarter: 2.5, slap_chips: 2 } },
      // Full restaurant cast (stage 4).
      { characterId: 'cus_kota_fr_father', minLevel: 4, profile: 'family dinner', weight: 2, budget: [80, 170], items: [2, 3], patience: 1.1,
        likes: { kota_full: 3, russian_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fr_mother', minLevel: 4, profile: 'family outing', weight: 2, budget: [75, 160], items: [2, 3], patience: 1.1,
        likes: { kota_full: 2.5, kota_quarter: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fr_child', minLevel: 4, profile: 'kids meal', weight: 1.5, budget: [25, 55], items: [1, 2], patience: 0.9,
        likes: { slap_chips: 3, cold_drink: 2.5 } },
      { characterId: 'cus_kota_fr_teen_girl', minLevel: 4, profile: 'after-school hangout', weight: 2, budget: [35, 75], items: [1, 2], patience: 0.9,
        likes: { kota_quarter: 3, slap_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fr_bucket_hat', minLevel: 4, profile: 'weekend vibes', weight: 2, budget: [55, 120], items: [1, 2], patience: 1,
        likes: { kota_full: 3, cold_drink: 2 } },
      { characterId: 'cus_kota_fr_tracksuit', minLevel: 4, profile: 'lunch with friends', weight: 2, budget: [50, 110], items: [1, 2], patience: 1,
        likes: { russian_chips: 2.5, kota_full: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fr_grandpa', minLevel: 4, profile: 'Sunday lunch', weight: 1.5, budget: [50, 100], items: [1, 2], patience: 1.3,
        likes: { kota_full: 2.5, kota_quarter: 2 } },
      { characterId: 'cus_kota_fr_grandma', minLevel: 4, profile: 'Sunday lunch', weight: 1.5, budget: [50, 100], items: [1, 2], patience: 1.3,
        likes: { kota_quarter: 2.5, slap_chips: 2, cold_drink: 1.5 } },
      // Franchise cast (stage 5).
      { characterId: 'cus_kota_fc_blazer_bag', minLevel: 5, profile: 'executive takeaway', weight: 2.5, budget: [90, 190], items: [2, 3], patience: 0.9,
        likes: { kota_full: 3, russian_chips: 2, cold_drink: 2 } },
      { characterId: 'cus_kota_fc_teen', minLevel: 5, profile: 'brand fan', weight: 2, budget: [45, 95], items: [1, 2], patience: 1,
        likes: { kota_quarter: 3, slap_chips: 2.5, cold_drink: 2 } },
    ],
  },

  strings: {
    lowStock: '⚠️ Kota shop running low: {name}',
    outOfStock: '❌ Kota shop out of {name}',
    orderOk: 'Bought {qty} × {name} for {amount}',
    reasons: {
      unknown_ingredient: 'Unknown ingredient',
      invalid_quantity: 'Invalid quantity',
      insufficient_funds: 'Not enough cash',
      storeroom_full: 'Storeroom is full',
    },
    customerOrder: ['Heita! {items}, please.', 'Sawubona! Can I get {items}?', 'Howzit! {items}.', 'Molo! I\'ll have {items}.'],
    cookReply: ['Coming up! {total}.', 'Sharp, {total}. Give me a minute.', 'On the fryer! {total}.'],
    cashierReply: ['{total}, please. It\'s coming!', 'Sharp, {total}. Wait by the side.', '{total}. Next!'],
    cookReady: ['Order up! 🍟', 'Here\'s your kota!', 'Hot and fresh!'],
    handReady: ['Here you go!', 'Ready, sharp! 🍟', 'Next one ready!'],
    customerCollect: ['Ngiyabonga! 😋', 'Sharp sharp!', 'Smells lekker!'],
    customerNothing: ['No {items} today?', 'Eish, no {items}?'],
    cookSoldOut: ['Sorry, we\'re out of that.', 'Eish, finished. Come back later.'],
    customerQueue: ['Busy today!', 'Long line for kota.', 'I\'ll wait.'],
    customerImpatient: ['Eish, too slow. 😤', 'I\'m late, sorry.', 'Hayi... 😒'],
    closed: ['Eish, closed.', 'They\'re closed today.'],
  },
};

// ─── Barber shop (services in a chair) ─────────────────────
// A service business runs on the food engine (food.js): each service is a
// menu item whose prepTicks is its chair time, whose `needs` are the
// fittings it is done with and whose `recipe` is the consumables it uses
// up. Barbers are its cooks; one barber serves one customer at a time, in
// a chair (kitchen.seated). Prices and consumable costs match the
// catalogue entry (business-catalog.js); docs/BARBER_BUSINESS.md.
// Chair time: 1.25 ticks a minute (a game day is 600 ticks), so a barber
// who is never idle manages about 15-20 haircuts a day.
export const BARBER_BUSINESS = {
  id: 'barber_shop',
  name: 'Barber Shop',
  model: 'service',
  premisesRoom: 'barber_room',
  utilitiesPerDay: 20,       // electricity for clippers, lights and the steriliser
  staffArrivalSteps: 5,

  // Staff roles (fields as KOTA_BUSINESS.staff). Every role is played by
  // the one walking barber character, each person with their own name
  // (names: who is hired after `name`). Barbers stand at a work tile beside
  // a chair; the assistant and receptionist have fixed posts.
  staff: {
    barber: {
      name: 'Lucky', names: ['Tshepo', 'Sizwe', 'Kabelo'], characterId: 'emp_barber',
      dailyWage: 140, stationRoom: 'barber_room', cooks: true,
    },
    barber_assistant: {
      name: 'Junior', characterId: 'emp_barber',
      dailyWage: 80, stationRoom: 'barber_room', station: 'assist', prepSpeed: 0.15,
    },
    barber_receptionist: {
      name: 'Nandi', characterId: 'emp_barber',
      dailyWage: 90, stationRoom: 'barber_room', station: 'reception', takesOrders: true, orderPauseMult: 0.6, collectPauseMult: 0.6,
    },
    senior_barber: {
      name: 'Bra Joe', characterId: 'emp_barber',
      dailyWage: 190, stationRoom: 'barber_room', cooks: true, prepSpeed: 0.1,
    },
  },

  kitchen: {
    cookSpeed: 1,            // chair-time ticks a barber works off per tick
    slotsPerCook: 1,         // one customer in the chair at a time
    seated: true,            // work starts once the customer is in the chair
  },

  // minLevel: premises level the service is offered from. appeal: order
  // weight for customers whose likes do not name it.
  menu: [
    { id: 'haircut',    name: 'Haircut',    spoken: 'a haircut',  price: 50, prepTicks: 31, needs: ['barber_chair', 'clippers'],
      recipe: { blade: 1, neck_strip: 1 } },
    { id: 'fade',       name: 'Fade',       spoken: 'a fade',     price: 70, prepTicks: 44, needs: ['barber_chair', 'clippers'],
      recipe: { blade: 1, neck_strip: 1, clipper_spray: 1 } },
    { id: 'beard_trim', name: 'Beard trim', spoken: 'a beard trim', price: 30, prepTicks: 19, needs: ['barber_chair', 'clippers'],
      recipe: { blade: 1 } },
    { id: 'kids_cut',   name: 'Kids cut',   spoken: 'a kids cut', price: 40, prepTicks: 25, needs: ['barber_chair', 'clippers'],
      recipe: { neck_strip: 1 } },
    { id: 'line_up',    name: 'Line-up',    spoken: 'a line-up',  price: 25, prepTicks: 13, needs: ['barber_chair', 'clippers'],
      recipe: { blade: 1 } },
    { id: 'hot_towel_shave', name: 'Hot towel shave', spoken: 'a hot towel shave', price: 65, prepTicks: 40, needs: ['barber_chair', 'hot_towel_cabinet'],
      minLevel: 2, appeal: 1.1, recipe: { blade: 1, shave_cream: 1 } },
    { id: 'hair_design', name: 'Fade with design', spoken: 'a fade with a design', price: 90, prepTicks: 56, needs: ['barber_chair', 'clippers'],
      minLevel: 3, appeal: 0, recipe: { blade: 1, neck_strip: 1, clipper_spray: 1 } },
    { id: 'dye_fade',   name: 'Colour and fade', spoken: 'a colour and fade', price: 130, prepTicks: 75, needs: ['barber_chair', 'clippers', 'colour_station'],
      minLevel: 3, appeal: 0, recipe: { blade: 1, neck_strip: 1, hair_dye: 1 } },
  ],

  // Consumables (the engine's ingredients), per use.
  ingredients: [
    { id: 'blade',         name: 'Razor blade',             unitCost: 2.00,  storeCap: 200, reorderQty: 50 },
    { id: 'neck_strip',    name: 'Neck strip',              unitCost: 0.50,  storeCap: 300, reorderQty: 100 },
    { id: 'clipper_spray', name: 'Clipper spray (per use)', unitCost: 1.50,  storeCap: 150, reorderQty: 50 },
    { id: 'shave_cream',   name: 'Shaving cream (per use)', unitCost: 3.00,  storeCap: 100, reorderQty: 30, minLevel: 2 },
    { id: 'hair_dye',      name: 'Hair colour (per use)',   unitCost: 18.00, storeCap: 40,  reorderQty: 10, minLevel: 3 },
  ],
  lowStockFraction: 0.2,

  customers: {
    perDay: 20,              // arrival target at reputation 50; the chairs cap actual sales
    reputationRef: 50,
    maxVisitors: 15,         // most of them are walking to or from the street, so this caps sales
    walkSpeedMult: 2.7,
    fadeTicks: 18,
    patienceTicks: 800,      // people wait longer for a cut than for food
    orderPauses: [16, 12],   // ticks: asking for the cut, the barber's reply
    collectPause: 14,        // ticks to pay
    maxSameCharacter: 5,     // roster x this must reach the level 3 maxVisitors (30)
    saleReputation: 0.3,
    lostSaleReputation: 0.4,
    // Only characters with a walk cycle. likes: chance weight per service.
    roster: [
      { characterId: 'cus_khaki_hat_floral', profile: 'grown man, regular cut', weight: 3, budget: [50, 120], items: [1, 2], patience: 1.2, speed: 0.9,
        likes: { haircut: 3, beard_trim: 2, hot_towel_shave: 1.5 } },
      { characterId: 'cus_construction_worker', profile: 'after work', weight: 2.5, budget: [40, 90], items: [1, 1], patience: 1, speed: 1,
        likes: { haircut: 3, line_up: 1.5 } },
      { characterId: 'cus_courier', profile: 'quick line-up', weight: 2, budget: [40, 110], items: [1, 2], patience: 0.8, speed: 1.2,
        likes: { fade: 3, line_up: 2, hair_design: 1.5 } },
      { characterId: 'cus_varsity_bucket_hat', profile: 'student', weight: 3, budget: [40, 100], items: [1, 1], patience: 0.9, speed: 1.1,
        likes: { fade: 3, hair_design: 2 } },
      { characterId: 'cus_mother_child', profile: 'son\'s haircut', weight: 2, budget: [40, 80], items: [1, 1], patience: 1, speed: 0.85,
        likes: { kids_cut: 4 } },
      { characterId: 'cus_bucket_hat_rainbow', profile: 'weekend fresh cut', weight: 1.5, budget: [60, 160], items: [1, 2], patience: 1, speed: 1,
        likes: { fade: 2, dye_fade: 2, beard_trim: 1 } },
    ],
    staticRoster: [],
  },

  strings: {
    lowStock: '⚠️ Barber shop running low: {name}',
    outOfStock: '❌ Barber shop out of {name}',
    orderOk: 'Bought {qty} × {name} for {amount}',
    reasons: {
      unknown_ingredient: 'Unknown item',
      invalid_quantity: 'Invalid quantity',
      insufficient_funds: 'Not enough cash',
      storeroom_full: 'Storeroom is full',
    },
    customerOrder: ['Heita! {items}, please.', 'Sawubona! Can I get {items}?', 'Howzit! Just {items} today.'],
    cookReply: ['Sharp, {total}. Take a seat.', 'No stress, {total}. Sit down.', '{total}. You\'re next!'],
    cashierReply: ['{total}. Your barber is coming.', 'Sharp, {total}. Have a seat.', '{total}, take a seat.'],
    cookReady: ['Done! Looking sharp. 💈', 'Check the mirror!', 'Fresh! 🔥'],
    handReady: ['Done!'],
    customerCollect: ['Ngiyabonga! 😎', 'Sharp sharp!', 'Lekker cut!'],
    customerNothing: ['No {items} today?', 'Eish, you don\'t do {items}?'],
    cookSoldOut: ['Sorry, we\'re out of supplies for that.', 'Eish, can\'t do that one today.'],
    customerQueue: ['Busy today!', 'Long wait for a cut.', 'I\'ll wait.'],
    customerImpatient: ['Eish, too slow. 😤', 'I\'ll come back tomorrow.', 'Hayi... 😒'],
    closed: ['Eish, closed.', 'They\'re closed today.'],
  },
};

export const BUSINESSES = {
  spaza_shop: SPAZA_BUSINESS,
  kota_takeaway: KOTA_BUSINESS,
  barber_shop: BARBER_BUSINESS,
};

// Every business's books (finance.js).
export const FINANCE = {
  historyDays: 30,         // closed days kept per business (saved)
  trendDays: 7,            // the dashboard compares the last week with the week before
  flatTrendShare: 0.1,     // average daily net within 10% (at least R1) counts as level
};

// Equipment wear and servicing (maintenance.js). Each item of equipment
// has a condition from 100 (new or just serviced) to 0 (broken). Per-item
// numbers are in the catalogue (`equipment[].wear`); these are the rules
// and the defaults for items without them.
export const MAINTENANCE = {
  wornBelow: 50,           // below this, work it is used for slows down
  slowAtZero: 1.6,         // how much slower just before it breaks (linear from wornBelow)
  brokenSlow: 2,           // broken equipment that only slows work: twice as slow
  // Broken equipment that an item `needs` takes that item off sale.
  defaults: { perDay: 1, perSale: 0.05, callOutShare: 0.02, minCallOut: 30, pointShare: 0.0006 },
};

// Unpaid wages and low-cash warnings (payroll.js).
export const PAYROLL = {
  quitAfterDays: 3,        // consecutive unpaid days before staff quit
  moodDropPerDay: 0.25,    // mood drop per unpaid day (floor 0.2)
  speedPenaltyPerDay: 0.2, // +20% slower per unpaid day
  warnDaysCover: 2,        // warn when cash covers fewer than 2 days of running costs
};

// Running out of cash in a township run (distress-rules.js, docs/FINANCE.md).
// Rent, utilities and upkeep that cash cannot cover become arrears owed by
// that business instead of pushing cash below zero; they are collected first
// at every day close while there is cash.
export const DISTRESS = {
  closeAfterDays: 3,       // closes in a row with arrears before the landlord closes the business
  bankruptAfterDays: 7,    // closes in a row with arrears and no business trading before bankruptcy
  // A fixed-fee loan, taken only when the player chooses. The fee is known up
  // front; repayments are collected at the day close every `everyDays` days.
  loan: {
    amountsCents: [100000, 200000, 500000, 1000000, 2000000],
    maxShareOfInvested: 0.5, // at most half of what the player has invested in businesses
    feeShare: 0.15,          // R2,000 borrowed: R2,300 repaid
    instalments: 4,
    everyDays: 5,            // one game week
    lateFeeShare: 0.05,      // of the instalment, when it cannot be collected in full
    minLateFeeCents: 2000,
  },
  // Selling back to raise cash, only by the player's choice.
  resale: {
    stockShare: 0.6,         // non-perishable stock back to the wholesaler: 60% of what it cost
    equipmentShare: 0.4,     // equipment: 40% of its price, scaled by its condition
  },
};

// Estimates before decisions (decisions.js). Average sales use only the
// open time an item had stock once it has had at least minStockedDays.
export const FORECAST = { minStockedDays: 0.25 };

// Workforce (workforce.js, docs/WORKFORCE.md). When a role's own names are
// taken, a new hire gets the first of these no one at the business has.
export const WORKFORCE = {
  staffNames: [
    'Sipho', 'Thabo', 'Lerato', 'Nomsa', 'Kabelo', 'Palesa', 'Mandla', 'Zanele', 'Tumelo', 'Ayanda',
    'Bongani', 'Lindiwe', 'Themba', 'Naledi', 'Lwazi', 'Dineo', 'Sibusiso', 'Karabo', 'Nkosi', 'Mpho',
    'Andile', 'Thuli', 'Vusi', 'Lebo', 'Siyabonga', 'Nokwanda', 'Kagiso', 'Precious', 'Musa', 'Boitumelo',
  ],
  // A hire stands this far (tiles) from a colleague who already has the same fixed post.
  postSpread: [[0, 0], [0.45, 0.15], [-0.45, 0.15], [0.2, 0.45], [-0.2, 0.45], [0.45, -0.2]],
  // How busy staff were while the business was open (day-report-rules.js).
  // A role busy less than idleBelow of the open day was idle most of it;
  // above stretchedAbove there was barely a pause. Roles with less than
  // minTicks of staff time that day are not judged. Moving stock to the
  // shelf keeps a spaza assistant busy restockTicksPerUnit ticks a unit.
  utilisation: { idleBelow: 0.3, stretchedAbove: 0.85, minTicks: 60, restockTicksPerUnit: 3 },
};

// Automation tiers (automation.js, docs/AUTOMATION.md): bought once with
// in-game Rand, in order. Each tier adds its jobs to the ones before it.
// Automation runs once at every day close, only at open businesses, and
// never spends more than the player's daily limit or below their reserve.
export const AUTOMATION = {
  tiers: [
    {
      id: 'basic_staff', title: 'Basic Staff Automation', cost: 4000, requires: { owns: 1 },
      text: 'Fills a job when someone quits, and any job the business needs that has no one in it.',
    },
    {
      id: 'smart_operations', title: 'Smart Operations Automation', cost: 12000, requires: { level: 4 },
      text: 'Services equipment before it breaks. (Stock ordering is Daily Auto-Stock, free for every business in Auto Stock.)',
    },
    {
      id: 'advanced_business', title: 'Advanced Business Automation', cost: 35000, requires: { level: 6 },
      text: 'Hires one more person into a free workstation when customers walked away yesterday and the business is making money.',
    },
    {
      id: 'multi_branch', title: 'Multi-Branch Automation', cost: 90000, requires: { owns: 2 },
      text: 'Runs your automation at every business you own instead of just one.',
    },
  ],
  defaultBudget: 500,                 // Rand a day automation may spend
  defaultReserve: 1000,               // Rand it always leaves in the bank
  budgetChoices: [250, 500, 1000, 2500, 5000],
  reserveChoices: [500, 1000, 2500, 5000, 10000],
  serviceBelow: 60,                   // services equipment below this condition
  hireWageDays: 3,                    // a hire needs this many days of their wage above the reserve
  demandLostSales: 3,                 // customers lost yesterday before an extra hire
  demandProfitDays: 3,                // closed days whose average net must be above zero
  vacancyDays: 14,                    // a vacancy left by a quit is forgotten after this
  maxVacancies: 20,
};

// Prices the player sets (pricing.js). The catalogue price of each product
// or menu item is the local market price ("list price").
export const PRICING = {
  minShare: 0.8,           // lowest price allowed, as a share of the list price
  maxShare: 1.3,           // highest price allowed
  stepCents: 50,           // prices move in 50c steps
  // How quickly customers turn an item down above the list price. By
  // default an item's own sensitivity is list / (list - cost), which makes
  // the list price the most profitable price for that item on its own; an
  // item may set `elasticity` to override. Never below minElasticity.
  minElasticity: 1.5,
  // Footfall follows the shop's average price level (demand-weighted):
  // customers a day x (level ^ -trafficElasticity), within trafficRange.
  trafficElasticity: 0.6,
  trafficRange: [0.8, 1.2],
  // Reputation earned per paid customer is saleReputation x a factor:
  // 1 + fairBonus x discount below list, 1 - dearPenalty x markup above
  // it (negative above about 17% over list), never below -1.
  fairBonus: 2,
  dearPenalty: 6,
};

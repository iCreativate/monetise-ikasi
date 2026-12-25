// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business catalogue (every township business)
// ═══════════════════════════════════════════════════════════════
// One entry per business, in the approved expansion order. The spaza is
// playable: its products, staff and customers live in business-config.js
// (SPAZA_BUSINESS) and are not repeated here. Every other entry is
// configuration only: it is shown as an opportunity but cannot be opened
// until the systems in `missingSystems` exist. docs/BUSINESS_FRAMEWORK.md
// explains each field.
//
// Prices are Rand balancing defaults, not claims about real prices.
// Asset references use exact ids from the asset library:
//   building.sprite   key in assets/world/township/township.json "buildings"
//   characterId       key in assets/characters/characters.json
//   icon / art paths  files under assets/
// Buying a business pays for its premises (the plot's `price` in
// world-config.js). `setup` lists what must be done before it can open:
// its `equipment`, at least `minStockValue` rands of stock at cost, and
// one person in each staff role that is not `optional`. `estimates` are
// planning ranges shown in the marketplace, not promises.
//
// Workforce (docs/WORKFORCE.md):
//   workstations  key -> { name, from: { equipmentOrUpgradeId: places },
//                 byLevel: { premisesLevel: places } }. Places add up: the
//                 owned fittings' places plus the highest byLevel at or below
//                 the business's premises level.
//   employees[]   role, title, characterId, wagePerDay, does (what they do),
//                 stations (workstation keys: each hire takes one place in
//                 every one), needs (fittings the role works with), minLevel,
//                 optional (not needed to open), planned (headcount the
//                 marketplace cost estimates assume). Any number of people
//                 can share a role while there are free places; a character
//                 may play several of them, each with their own name.
// `status` records what the library audit found: ready (in the game
// files), blocked (exists but carries a third-party mark, see
// docs/TRADEMARK_REPLACEMENTS.md) or missing (not supplied yet).
// tools/business-catalog-test.mjs checks every claim against the files.

const ICONS = 'assets/ui/icons/';

// Upgrade effect keys the engine applies today (business-registry.js).
// Any other key is a design note for a future system.
export const SUPPORTED_UPGRADE_EFFECTS = ['storeCapMult', 'shelfCapMult', 'demandMult', 'upkeepPerDay', 'prepSlots', 'patienceMult', 'serviceSpeedMult'];

// model: retail = buys stock and resells it (supported)
//        food   = cooks orders from ingredient stock (kitchen.js, food.js)
//        service = sells time in a chair or bay, uses consumables; runs on the
//                  food engine with services as menu items (docs/BARBER_BUSINESS.md)
export const BUSINESS_CATALOG = [
  {
    id: 'spaza_shop',
    order: 1,
    name: 'Spaza Shop',
    tagline: 'Groceries, cold drinks and snacks for the street',
    status: 'playable',
    model: 'retail',
    playableDef: 'spaza_shop',          // BUSINESSES key in business-config.js
    location: { plotId: 'lot_spaza' },
    unlock: {},
    // Rent comes from the shop's room costs (economy.js); wages from the staff.
    operating: { utilitiesPerDay: 0, rentPerDay: 20 },
    equipment: [
      // wear: condition points lost per trading day and per sale, service
      // call-out and cost per point restored (rands), and what wear slows
      // ('service' at the counter, 'cooking' in the kitchen). See MAINTENANCE.
      { id: 'shelving', name: 'Shelving and display racks', cost: 800,
        wear: { perDay: 0.8, perSale: 0.02, callOut: 40, perPoint: 1, slows: 'service' } },
      { id: 'counter_till', name: 'Counter and till', cost: 900,
        wear: { perDay: 1.2, perSale: 0.08, callOut: 50, perPoint: 1.5, slows: 'service' } },
      { id: 'drinks_fridge', name: 'Drinks fridge', cost: 1300,
        wear: { perDay: 2, perSale: 0, callOut: 80, perPoint: 2 } },
    ],
    setup: { minStockValue: 1000 },
    estimates: { customersPerDay: [14, 22], revenuePerDay: [250, 450] },
    // Places staff work (see WORKSTATIONS below the catalogue). Every role
    // here takes a place behind the counter; the window kiosk has room for
    // two people, the walk-in shop three and the supermarket four.
    workstations: {
      staff_post: { name: 'Place behind the counter', byLevel: { 1: 2, 3: 3, 5: 4 } },
      till: { name: 'Till', from: { counter_till: 1 }, byLevel: { 5: 1 } },
      stockroom: { name: 'Storeroom racks', from: { storeroom_racks: 1 }, byLevel: { 3: 1 } },
      supervisor: { name: 'Supervisor post', byLevel: { 2: 1 } },
    },
    // One walking character plays every spaza role; each hire has their own name.
    employees: [
      { role: 'shop_assistant', title: 'Shop assistant', characterId: 'emp_shop_assistant', wagePerDay: 100, planned: 1,
        stations: ['staff_post'], does: 'Serves customers at the counter and restocks the shelves.' },
      { role: 'spaza_cashier', title: 'Cashier', characterId: 'emp_shop_assistant', wagePerDay: 110, optional: true,
        stations: ['staff_post', 'till'], needs: ['counter_till'], does: 'Serves customers at the till, faster than an assistant. Does not restock.' },
      { role: 'spaza_stock_assistant', title: 'Stock assistant', characterId: 'emp_shop_assistant', wagePerDay: 90, optional: true,
        stations: ['staff_post', 'stockroom'], needs: ['storeroom_racks'], does: 'Moves stock from the storeroom to the shelves in bigger loads. Does not serve.' },
      { role: 'spaza_supervisor', title: 'Supervisor', characterId: 'emp_shop_assistant', wagePerDay: 150, optional: true, minLevel: 2,
        stations: ['staff_post', 'supervisor'], does: 'Keeps the counter moving: everyone serves faster while they are on shift.' },
    ],
    upgrades: [
      {
        id: 'storeroom_racks', title: 'Storeroom racks', cost: 1500,
        text: 'Steel racks in the storeroom: 50% more space for every product.',
        effects: { storeCapMult: 1.5 },
      },
      {
        id: 'second_fridge', title: 'Second drinks fridge', cost: 2200, requires: 'storeroom_racks',
        text: 'Twice the cold drinks and water on display, and more customers ask for them. Electricity R8 a day.',
        effects: { shelfCapMult: { soft_drink: 2, water: 2 }, demandMult: { soft_drink: 1.2, water: 1.2 }, upkeepPerDay: 8 },
      },
    ],
    // Premises levels: what the shop building is (docs/SPAZA_PREMISES.md).
    // Level 1 comes with the purchase; each next level is bought once the
    // shop has opened and the requirements are met.
    //   stage    small_spaza | mini_market | supermarket
    //   access   counter (customers buy at the window and never go inside)
    //            or walk_in (customers browse the aisles and pay at a till)
    //   layout   key in world-config.js plan.premisesLayouts
    //   requires the milestone for this level (checkRequirements in
    //            business-registry.js): this business's own takings,
    //            customers served, trading and profitable days, staff,
    //            fittings owned and recent profit. Revenue alone is never
    //            enough. Thresholds follow the measured trading in
    //            docs/balance.md; see docs/GROWTH.md.
    //   effects  replace the previous level's (they do not stack):
    //            storeCapMult / shelfCapMult on every product, trafficMult on
    //            customers per day, maxInside and maxVisitors overrides,
    //            budgetMult on what each food or service customer can spend,
    //            upkeepPerDay (electricity, security) added to daily costs
    //   art      ready = this level's own clean building art is drawn;
    //            blocked = the art exists but carries third-party marks
    //            (docs/BUSINESS_ART_AUDIT.md), so `layout` shows the fallback
    premises: [
      { level: 1, stage: 'small_spaza', title: 'Small spaza', access: 'counter', layout: 'kiosk', cost: 0,
        text: 'A small township shop. Customers buy at the window.',
        effects: {}, art: 'ready' },
      { level: 2, stage: 'small_spaza', title: 'Improved spaza', access: 'counter', layout: 'kiosk', cost: 5000,
        requires: { businessRevenue: 5000, customersServed: 80, daysTrading: 7, profitableDays: 3 },
        text: 'Burglar-proofing, more shelving and a bigger storeroom. Still served at the window.',
        effects: { storeCapMult: 1.25, shelfCapMult: 1.25, trafficMult: 1.2, upkeepPerDay: 5 },
        art: 'ready', artNote: 'Scene spaza_improved: the closed and stocked pictures are copies with the IWISA and Heart marks painted out (tools/asset-audit/p10-retouch.py).' },
      { level: 3, stage: 'mini_market', title: 'Mini supermarket', access: 'walk_in', layout: 'shop', cost: 20000,
        requires: { businessRevenue: 15000, customersServed: 250, daysTrading: 20, profitableDays: 10, staff: 2, fittings: ['storeroom_racks'], recentProfit: 5 },
        text: 'A walk-in shop: customers come inside, browse the aisles and pay at the till.',
        effects: { storeCapMult: 1.75, shelfCapMult: 1.75, trafficMult: 1.6, maxInside: 6, upkeepPerDay: 30 },
        art: 'blocked', artNote: 'Mini-market art shows JoJo, Coca-Cola-style and Heart marks; the walk-in shop floor is built from the prop art instead.' },
      { level: 4, stage: 'mini_market', title: 'Mini supermarket (improved)', access: 'walk_in', layout: 'shop', cost: 15000,
        requires: { businessRevenue: 35000, customersServed: 600, daysTrading: 35, profitableDays: 20, staff: 3, recentProfit: 5 },
        text: 'More fridges and display space, and room for more shoppers at once.',
        effects: { storeCapMult: 2.25, shelfCapMult: 2.25, trafficMult: 2, maxInside: 8, maxVisitors: 18, upkeepPerDay: 40 },
        art: 'blocked', artNote: 'As level 3.' },
      { level: 5, stage: 'supermarket', title: 'Supermarket', access: 'walk_in', layout: 'market', cost: 50000,
        requires: { businessRevenue: 70000, customersServed: 1200, daysTrading: 50, profitableDays: 30, staff: 3, fittings: ['second_fridge'], recentProfit: 7 },
        text: 'A large supermarket with more aisles, two tills and many shoppers at once.',
        effects: { storeCapMult: 3.5, shelfCapMult: 3.5, trafficMult: 3, maxInside: 12, maxVisitors: 24, upkeepPerDay: 90 },
        art: 'blocked', artNote: 'Supermarket art shows Coca-Cola and Heart marks; a larger shop floor is built from the prop art instead.' },
    ],
    assets: {
      building: { sprite: 'spaza_l1', status: 'ready' },
      icon: ICONS + 'shopfront.png',
      scene: { id: 'spaza_small', status: 'ready', note: 'Small spaza cut-away (closed, empty, stocked) for premises level 1; level 2 uses spaza_improved (scene-config.js byLevel).' },
      upgradeVisuals: { status: 'blocked', note: 'Level 3-5 building art carries third-party marks; see premises[].artNote.' },
    },
    missingSystems: [],
  },

  {
    id: 'kota_takeaway',
    order: 2,
    name: 'Kota Takeaway',
    tagline: 'Quarter kotas, chips and russians from the fryer',
    status: 'playable',
    model: 'food',
    playableDef: 'kota_takeaway',
    location: { plotId: 'plot_kota' },
    unlock: { totalRevenue: 25000, level: 5 },
    operating: { utilitiesPerDay: 35, rentPerDay: 30 },   // gas and electricity for the fryers
    setup: { minStockValue: 600 },
    estimates: { customersPerDay: [20, 35], revenuePerDay: [500, 1000] },
    // Made to order. recipe: ingredient id -> units per item.
    products: [
      { id: 'kota_quarter', name: 'Quarter kota', price: 30, prepSeconds: 90, recipe: { bread_quarter: 1, chips_portion: 1, polony_slice: 2, atchar: 1 } },
      { id: 'kota_full', name: 'Full house kota', price: 55, prepSeconds: 150, recipe: { bread_quarter: 1, chips_portion: 1, polony_slice: 2, atchar: 1, russian: 1, cheese_slice: 1, egg: 1 } },
      { id: 'slap_chips', name: 'Slap chips', price: 20, prepSeconds: 60, recipe: { chips_portion: 1 } },
      { id: 'russian_chips', name: 'Russian and chips', price: 35, prepSeconds: 90, recipe: { russian: 1, chips_portion: 1 } },
      { id: 'cold_drink', name: 'Cold drink', price: 14, prepSeconds: 0, recipe: { canned_drink: 1 } },
    ],
    // Stock bought from suppliers, per unit used.
    ingredients: [
      { id: 'bread_quarter', name: 'Quarter loaf', unitCost: 4.00, storeCap: 80, perishableDays: 2 },
      { id: 'chips_portion', name: 'Chips portion', unitCost: 3.50, storeCap: 120, perishableDays: 5 },
      { id: 'polony_slice', name: 'Polony slice', unitCost: 1.20, storeCap: 200, perishableDays: 4 },
      { id: 'atchar', name: 'Atchar spoon', unitCost: 0.80, storeCap: 200, perishableDays: 14 },
      { id: 'russian', name: 'Russian sausage', unitCost: 6.50, storeCap: 60, perishableDays: 5 },
      { id: 'cheese_slice', name: 'Cheese slice', unitCost: 2.00, storeCap: 100, perishableDays: 7 },
      { id: 'egg', name: 'Egg', unitCost: 2.60, storeCap: 60, perishableDays: 10 },
      { id: 'canned_drink', name: 'Canned drink', unitCost: 9.50, storeCap: 48, perishableDays: 180 },
    ],
    equipment: [
      { id: 'deep_fryer', name: 'Double deep fryer', cost: 3500,
        wear: { perDay: 1.5, perSale: 0.08, callOut: 120, perPoint: 3, slows: 'cooking' } },
      { id: 'griddle', name: 'Flat-top griddle', cost: 2000,
        wear: { perDay: 1, perSale: 0.05, callOut: 80, perPoint: 2, slows: 'cooking' } },
      { id: 'prep_counter', name: 'Prep counter and serving hatch', cost: 1800,
        wear: { perDay: 0.6, perSale: 0.03, callOut: 40, perPoint: 1, slows: 'service' } },
      { id: 'drinks_fridge', name: 'Drinks fridge', cost: 2500,
        wear: { perDay: 1.5, perSale: 0, callOut: 80, perPoint: 2 } },
    ],
    // Places staff work: one cook per fryer, griddle or extra fryer, a
    // cashier per till, and more of each as the premises grow (the mini
    // restaurant has two tills, the full restaurant three).
    workstations: {
      cook_line: { name: 'Cooking station', from: { deep_fryer: 1, griddle: 1, second_fryer: 1 }, byLevel: { 3: 1, 4: 2, 5: 3 } },
      prep: { name: 'Prep counter', from: { prep_counter: 1 }, byLevel: { 3: 1 } },
      till: { name: 'Till', from: { till_point: 1 }, byLevel: { 3: 1, 4: 2 } },
      pass: { name: 'Chip warmer and pass', from: { chip_warmer: 1 }, byLevel: { 3: 1 } },
      floor: { name: 'Dining floor', from: { dining_area: 2, host_stand: 1 } },
      host: { name: 'Host stand', from: { host_stand: 1 } },
      office: { name: 'Manager\'s office', from: { host_stand: 1, delivery_fleet: 1 } },
      dispatch: { name: 'Delivery dispatch', from: { delivery_fleet: 2 } },
    },
    // minLevel: hired from that premises level on (not a setup step before
    // opening). needs: equipment or upgrades the role works with; it cannot
    // be filled without them. Who is hired: the role's characterId, or the
    // least-used member of its cast (business-config.js).
    employees: [
      { role: 'kota_cook', title: 'Kota cook', characterId: 'emp_kota_cook', wagePerDay: 130, planned: 1, stations: ['cook_line'],
        does: 'Takes orders and cooks everything on the menu.',
        note: 'emp_kota_cook_2 and emp_static_kota_cook are static poses only; extra cooks reuse emp_kota_cook.' },
      { role: 'kota_line_cook', title: 'Cook', wagePerDay: 130, minLevel: 2, stations: ['cook_line'], does: 'Cooks every order at the stove.',
        note: 'Food joint cast (docs/KOTA_CAST.md): static poses, works at the stove.' },
      { role: 'kota_prep', title: 'Prep assistant', wagePerDay: 95, minLevel: 2, needs: ['prep_counter'], stations: ['prep'], does: 'Preps ingredients: every cook works faster.' },
      { role: 'kota_cashier', title: 'Cashier', wagePerDay: 100, minLevel: 2, needs: ['till_point'], stations: ['till'], does: 'Takes orders and payments so the cooks keep cooking.' },
      { role: 'kota_kitchen_hand', title: 'Kitchen assistant', wagePerDay: 90, minLevel: 2, needs: ['chip_warmer'], stations: ['pass'], does: 'Serves slap chips and cold drinks from the window.' },
      // Mini restaurant cast (stage 3, docs/KOTA_CAST.md).
      { role: 'kota_head_cook', title: 'Head cook', wagePerDay: 160, minLevel: 3, needs: ['second_fryer'], stations: ['cook_line'], does: 'Runs the kitchen: cooks and speeds up every cook.' },
      { role: 'kota_server', title: 'Server', wagePerDay: 105, minLevel: 3, needs: ['dining_area'], stations: ['floor'], does: 'Brings food to tables: faster collection and tips.' },
      { role: 'kota_dining_cashier', title: 'Counter cashier', wagePerDay: 100, minLevel: 3, needs: ['till_point'], stations: ['till'], does: 'Takes orders and payments at the counter.' },
      { role: 'kota_fry_cook', title: 'Pass assistant', wagePerDay: 90, minLevel: 3, needs: ['chip_warmer'], stations: ['pass'], does: 'Serves slap chips and cold drinks at the pass.' },
      // Full restaurant cast (stage 4, docs/KOTA_CAST.md).
      { role: 'kota_manager', title: 'Restaurant manager', wagePerDay: 200, minLevel: 4, needs: ['host_stand'], stations: ['office'], does: 'Supervises the kitchen and floor: faster cooking and tips.' },
      { role: 'kota_senior_chef', title: 'Senior chef', wagePerDay: 185, minLevel: 4, needs: ['second_fryer'], stations: ['cook_line'], does: 'Cooks and speeds up every cook.' },
      { role: 'kota_host', title: 'Host', wagePerDay: 120, minLevel: 4, needs: ['host_stand'], stations: ['host'], does: 'Greets customers and takes orders quickly.' },
      { role: 'kota_senior_server', title: 'Senior server', wagePerDay: 125, minLevel: 4, needs: ['host_stand'], stations: ['floor'], does: 'Brings food to tables: faster collection and tips.' },
      // Franchise cast (stage 5, docs/KOTA_CAST.md).
      { role: 'kota_branch_manager', title: 'Branch manager', wagePerDay: 240, minLevel: 5, needs: ['delivery_fleet'], stations: ['office'], does: 'Runs the branch: faster cooking and tips.' },
      { role: 'kota_franchise_chef', title: 'Franchise chef', wagePerDay: 210, minLevel: 5, needs: ['second_fryer'], stations: ['cook_line'], does: 'Cooks and speeds up every cook.' },
      { role: 'kota_delivery', title: 'Delivery rider', wagePerDay: 140, minLevel: 5, needs: ['delivery_fleet'], stations: ['dispatch'], does: 'Delivers orders: faster collection and tips.' },
    ],
    customers: {
      cast: 'kota_takeaway',
      types: [
        { characterId: 'cus_schoolgirl', profile: 'after-school food', weight: 3, budget: [20, 40], likes: { slap_chips: 3, kota_quarter: 2, cold_drink: 2 } },
        { characterId: 'cus_construction_worker', profile: 'lunch from the site', weight: 3, budget: [40, 90], likes: { kota_full: 3, kota_quarter: 2, cold_drink: 2 } },
        { characterId: 'cus_courier', profile: 'quick stop between deliveries', weight: 2, budget: [30, 60], likes: { russian_chips: 2, kota_quarter: 2, cold_drink: 2 } },
        { characterId: 'cus_khaki_hat_floral', profile: 'weekend buyer', weight: 1.5, budget: [50, 120], likes: { kota_full: 2, russian_chips: 1.5 } },
        { characterId: 'cus_mother_child', profile: 'family food run', weight: 2, budget: [60, 140], likes: { kota_quarter: 3, slap_chips: 2 } },
        { characterId: 'cus_varsity_bucket_hat', profile: 'teen buyer', weight: 2, budget: [25, 55], likes: { kota_quarter: 3, cold_drink: 2 } },
      ],
    },
    upgrades: [
      { id: 'second_fryer', title: 'Second fryer', cost: 3000, text: 'Each cook works on two orders at once.', effects: { prepSlots: 1, upkeepPerDay: 10 } },
      { id: 'outside_seating', title: 'Outside benches', cost: 1800, requires: 'second_fryer', text: 'Somewhere to sit: customers order more full kotas and cold drinks.', effects: { demandMult: { kota_full: 1.2, cold_drink: 1.2 } } },
      // Food joint fittings (minLevel: premises level needed). A cashier
      // needs the till; a kitchen assistant needs the chip warmer.
      { id: 'till_point', title: 'Till and card machine', cost: 1500, minLevel: 2,
        text: 'A cashier takes orders and payments at the window, so the cooks keep cooking and the queue moves faster.', effects: { upkeepPerDay: 3 } },
      { id: 'chip_warmer', title: 'Chip warmer at the window', cost: 1200, minLevel: 2,
        text: 'A kitchen assistant serves slap chips and cold drinks from the window while the cooks make kotas. Electricity R6 a day.', effects: { upkeepPerDay: 6 } },
      { id: 'dining_area', title: 'Self-service dining tables', cost: 3500, minLevel: 3,
        text: 'Tables and a self-service pass inside: lets a server work and brings more full kota and russian orders.',
        effects: { upkeepPerDay: 8, demandMult: { kota_full: 1.15, russian_chips: 1.15 } } },
      { id: 'host_stand', title: 'Host stand and POS', cost: 6000, minLevel: 4,
        text: 'A front-of-house stand and POS system: lets a host, restaurant manager and senior server work and brings bigger sit-down orders.',
        effects: { upkeepPerDay: 12, demandMult: { kota_full: 1.2, russian_chips: 1.15, cold_drink: 1.15 } } },
      { id: 'delivery_fleet', title: 'Delivery scooters and dispatch', cost: 12000, minLevel: 5,
        text: 'Branded delivery scooters and a franchise dispatch board: lets a branch manager and delivery rider work and lifts takeaway demand.',
        effects: { upkeepPerDay: 20, demandMult: { kota_full: 1.25, kota_quarter: 1.2, cold_drink: 1.2 } } },
    ],
    assets: {
      building: { sprite: 'kota_shop', status: 'ready' },
      icon: ICONS + 'market_stall.png',
      scene: { status: 'ready', note: 'Stage art in monetise-ikasi-artwork/buildings/kota-shop/ (docs/KOTA_AUDIT.md).' },
      productArt: { status: 'missing', note: 'No kota, chips or russian item art.' },
    },
    // Premises stages (docs/KOTA_BUSINESS.md). layout: key in world-config.js
    // plan.premisesLayouts. access: how customers are served.
    premises: [
      { level: 1, stage: 'kota_shop', title: 'Kota shop', access: 'counter', layout: 'kota_1', cost: 0,
        text: 'A small takeaway: customers order at the hatch, wait and collect.' },
      // staticShare: share of arrivals drawn from the stage's static cast
      // (customers who appear at the counter or window instead of walking in).
      { level: 2, stage: 'food_joint', title: 'Kota food joint', access: 'takeaway', layout: 'kota_2', cost: 18000,
        requires: { businessRevenue: 8000, customersServed: 200, daysTrading: 10, profitableDays: 5, fittings: ['second_fryer'] },
        text: 'A bigger takeaway with a kitchen behind the counter and a walk-up window: room for a cook, a prep assistant, a cashier and a kitchen assistant.',
        effects: { trafficMult: 1.8, maxVisitors: 12, staticShare: 0.4, upkeepPerDay: 30 }, art: 'ready' },
      { level: 3, stage: 'mini_restaurant', title: 'Mini Kota restaurant', access: 'dine_in', layout: 'kota_3', cost: 45000,
        requires: { businessRevenue: 30000, customersServed: 700, daysTrading: 25, profitableDays: 15, staff: 3, fittings: ['till_point', 'chip_warmer'], recentProfit: 5 },
        text: 'A proper restaurant with a self-service dining hall, two tills and a larger kitchen: room for a head cook, server, counter cashier and pass assistant.',
        effects: { trafficMult: 2.6, maxVisitors: 16, staticShare: 0.5, upkeepPerDay: 55 }, art: 'ready' },
      { level: 4, stage: 'full_restaurant', title: 'Full Kota restaurant', access: 'dine_in', layout: 'kota_4', cost: 90000,
        requires: { businessRevenue: 80000, customersServed: 1800, daysTrading: 45, profitableDays: 28, staff: 5, fittings: ['dining_area'], recentProfit: 7 },
        text: 'A flagship double-volume township restaurant with three tills, a host stand and a full kitchen: room for a manager, senior chef, host and senior server.',
        effects: { trafficMult: 3.6, maxVisitors: 20, staticShare: 0.55, upkeepPerDay: 95 }, art: 'ready' },
      { level: 5, stage: 'franchise', title: 'Kota franchise flagship', access: 'dine_in', layout: 'kota_4', cost: 180000,
        requires: { businessRevenue: 200000, customersServed: 4000, daysTrading: 70, profitableDays: 45, staff: 7, fittings: ['host_stand'], recentProfit: 7 },
        text: 'Franchise headquarters with delivery dispatch and branded operations: room for a branch manager, franchise chef and delivery rider.',
        effects: { trafficMult: 5.0, maxVisitors: 24, staticShare: 0.6, upkeepPerDay: 140 }, art: 'ready' },
    ],
    missingSystems: [],
  },

  {
    id: 'barber_shop',
    order: 3,
    name: 'Barber Shop',
    tagline: 'Cuts, fades and line-ups',
    status: 'playable',
    model: 'service',
    playableDef: 'barber_shop',
    location: { plotId: 'plot_barber' },
    unlock: {},
    operating: { utilitiesPerDay: 20, rentPerDay: 25 },
    setup: { minStockValue: 200 },
    // Measured with one barber (tools/township-measure.mjs --business barber):
    // about 5 customers a day at the starting reputation, more as it grows.
    estimates: { customersPerDay: [5, 12], revenuePerDay: [250, 650] },
    // minutes: chair time. consumables: id -> units per service. The live
    // services (with their premises level) are in business-config.js
    // (BARBER_BUSINESS.menu); these are the opening services.
    services: [
      { id: 'haircut', name: 'Haircut', price: 50, minutes: 25, consumables: { blade: 1, neck_strip: 1 } },
      { id: 'fade', name: 'Fade', price: 70, minutes: 35, consumables: { blade: 1, neck_strip: 1, clipper_spray: 1 } },
      { id: 'beard_trim', name: 'Beard trim', price: 30, minutes: 15, consumables: { blade: 1 } },
      { id: 'kids_cut', name: 'Kids cut', price: 40, minutes: 20, consumables: { neck_strip: 1 } },
      { id: 'line_up', name: 'Line-up', price: 25, minutes: 10, consumables: { blade: 1 } },
    ],
    consumables: [
      { id: 'blade', name: 'Razor blade', unitCost: 2.00, storeCap: 200 },
      { id: 'neck_strip', name: 'Neck strip', unitCost: 0.50, storeCap: 300 },
      { id: 'clipper_spray', name: 'Clipper spray (per use)', unitCost: 1.50, storeCap: 150 },
    ],
    // slows: 'cooking' is the engine's word for the work itself (a haircut).
    equipment: [
      { id: 'barber_chair', name: 'Barber chair', cost: 4500,
        wear: { perDay: 0.5, perSale: 0.03, callOut: 80, perPoint: 2, slows: 'cooking' } },
      { id: 'clippers', name: 'Clippers and trimmers', cost: 1800,
        wear: { perDay: 1, perSale: 0.08, callOut: 60, perPoint: 1.5, slows: 'cooking' } },
      { id: 'mirror_station', name: 'Mirror station', cost: 1500,
        wear: { perDay: 0.3, perSale: 0.01, callOut: 40, perPoint: 1 } },
      { id: 'sterilizer', name: 'Steriliser', cost: 900,
        wear: { perDay: 0.8, perSale: 0.04, callOut: 50, perPoint: 1, slows: 'service' } },
    ],
    // One barber per chair: the first chair comes with the equipment, the
    // Second chair upgrade adds one, and the bigger premises add more.
    workstations: {
      chair: { name: 'Barber chair', from: { barber_chair: 1, second_chair: 1 }, byLevel: { 2: 2, 3: 4 } },
      assist: { name: 'Steriliser and towels', from: { sterilizer: 1 } },
      reception: { name: 'Reception desk', from: { reception_desk: 1 } },
    },
    employees: [
      { role: 'barber', title: 'Barber', characterId: 'emp_barber', wagePerDay: 140, planned: 1,
        stations: ['chair'], needs: ['clippers'], does: 'Takes customers and cuts hair in a chair.',
        note: 'emp_static_barber is a static pose only; every barber role reuses emp_barber.' },
      { role: 'barber_assistant', title: 'Barber assistant', characterId: 'emp_barber', wagePerDay: 80, optional: true, needs: ['sterilizer'],
        stations: ['assist'], does: 'Cleans tools and sweeps between cuts: every barber works faster.' },
      { role: 'barber_receptionist', title: 'Receptionist', characterId: 'emp_barber', wagePerDay: 90, optional: true, minLevel: 2, needs: ['reception_desk'],
        stations: ['reception'], does: 'Books customers in and takes payments, so the barbers keep cutting.' },
      { role: 'senior_barber', title: 'Senior barber', characterId: 'emp_barber', wagePerDay: 190, optional: true, minLevel: 3, needs: ['clippers', 'premium_clippers'],
        stations: ['chair'], does: 'Cuts hair in a chair and speeds up every barber.' },
    ],
    customers: {
      cast: 'barber_shop',
      types: [
        { characterId: 'cus_khaki_hat_floral', profile: 'adult man', weight: 3, budget: [50, 120], likes: { haircut: 3, beard_trim: 2 } },
        { characterId: 'cus_construction_worker', profile: 'adult man', weight: 2.5, budget: [40, 90], likes: { haircut: 3, line_up: 1.5 } },
        { characterId: 'cus_courier', profile: 'young man', weight: 2, budget: [40, 110], likes: { fade: 3, line_up: 2 } },
        { characterId: 'cus_varsity_bucket_hat', profile: 'student', weight: 3, budget: [40, 100], likes: { fade: 3 } },
        { characterId: 'cus_mother_child', profile: 'son\'s haircut', weight: 2, budget: [40, 80], likes: { kids_cut: 4 } },
        { characterId: 'cus_bucket_hat_rainbow', profile: 'weekend fresh cut', weight: 1.5, budget: [60, 160], likes: { fade: 2, beard_trim: 1 } },
      ],
    },
    upgrades: [
      { id: 'second_chair', title: 'Second chair', cost: 5000,
        text: 'A second chair and mirror: room for a second barber, so two customers are served at once.', effects: { upkeepPerDay: 3 } },
      { id: 'waiting_bench', title: 'Waiting bench', cost: 1200, text: 'Customers wait 40% longer before giving up.', effects: { patienceMult: 1.4 } },
      { id: 'reception_desk', title: 'Reception desk and card machine', cost: 2500, minLevel: 2,
        text: 'Lets a receptionist book customers in and take payments, so the barbers keep cutting.', effects: { upkeepPerDay: 4 } },
      { id: 'hot_towel_cabinet', title: 'Hot towel cabinet', cost: 2200, minLevel: 2,
        text: 'Adds the hot towel shave (R65) to the services. Electricity R5 a day.', effects: { upkeepPerDay: 5 } },
      { id: 'premium_clippers', title: 'Professional clipper set', cost: 3500, minLevel: 2,
        text: 'Every service is 20% quicker, and a senior barber can work here.', effects: { serviceSpeedMult: 1.2, upkeepPerDay: 3 } },
      { id: 'colour_station', title: 'Colour station', cost: 4000, minLevel: 3,
        text: 'Adds the colour and fade (R130) to the services.', effects: { upkeepPerDay: 6, demandMult: { dye_fade: 1.2 } } },
    ],
    assets: {
      building: { sprite: 'barber_shop', status: 'ready' },
      icon: ICONS + 'market_stall.png',
      interior: { status: 'missing', note: 'No barber chair, mirror or interior props: the premises are drawn procedurally (interior-config.js barber_*).' },
      serviceArt: { status: 'missing', note: 'No service icons.' },
    },
    // Premises stages (docs/BARBER_BUSINESS.md). The shop grows on its own
    // plot; every stage is the same barber shop with more chairs and room.
    premises: [
      { level: 1, stage: 'barber_shop', title: 'Barber shop', access: 'walk_in', layout: 'barber_1', cost: 0,
        text: 'A small barber shop: room for two chairs and a waiting bench.', effects: {} },
      { level: 2, stage: 'barber_reception', title: 'Barber shop with reception', access: 'walk_in', layout: 'barber_2', cost: 15000,
        requires: { businessRevenue: 8000, customersServed: 150, daysTrading: 14, profitableDays: 7, staff: 2, fittings: ['second_chair'] },
        text: 'A bigger shop: two more chairs, a third place to book in and space for a reception desk; hot towel shaves can be added.',
        effects: { trafficMult: 2.2, maxVisitors: 24, upkeepPerDay: 20 } },
      { level: 3, stage: 'barber_lounge', title: 'Barber lounge', access: 'walk_in', layout: 'barber_3', cost: 32000,
        requires: { businessRevenue: 30000, customersServed: 550, daysTrading: 35, profitableDays: 20, staff: 3, fittings: ['reception_desk', 'premium_clippers'], recentProfit: 5 },
        text: 'A full barber lounge: six chairs, a TV for the waiting customers, a senior barber and designer cuts and colour.',
        effects: { trafficMult: 3.2, maxVisitors: 30, budgetMult: 1.3, upkeepPerDay: 45 } },
    ],
    missingSystems: [],
  },

  {
    id: 'car_wash',
    order: 4,
    name: 'Car Wash',
    tagline: 'Washes, vacuums and taxi cleans',
    status: 'planned',
    model: 'service',
    playableDef: null,
    location: { plotId: 'plot_east' },
    unlock: { totalRevenue: 150000, level: 9, owns: ['barber_shop'] },
    operating: { utilitiesPerDay: 45, rentPerDay: 35 },   // water and electricity
    setup: { minStockValue: 400 },
    estimates: { customersPerDay: [8, 18], revenuePerDay: [500, 1300] },
    services: [
      { id: 'basic_wash', name: 'Outside wash', price: 60, minutes: 20, consumables: { water_load: 1, soap: 1 } },
      { id: 'wash_vacuum', name: 'Wash and vacuum', price: 90, minutes: 35, consumables: { water_load: 1, soap: 1 } },
      { id: 'full_valet', name: 'Full valet', price: 180, minutes: 75, consumables: { water_load: 2, soap: 2, wax: 1 } },
      { id: 'taxi_wash', name: 'Minibus taxi wash', price: 120, minutes: 40, consumables: { water_load: 2, soap: 1 } },
    ],
    consumables: [
      { id: 'water_load', name: 'Water (per wash)', unitCost: 4.00, storeCap: 200 },
      { id: 'soap', name: 'Car shampoo (per wash)', unitCost: 3.00, storeCap: 150 },
      { id: 'wax', name: 'Wax (per valet)', unitCost: 12.00, storeCap: 40 },
    ],
    equipment: [
      { id: 'pressure_washer', name: 'Pressure washer', cost: 6000 },
      { id: 'vacuum', name: 'Industrial vacuum', cost: 3500 },
      { id: 'water_tank', name: 'Water tank and pump', cost: 4000 },
      { id: 'wash_bay', name: 'Wash bay and drainage', cost: 5000 },
    ],
    // Two attendants wash each bay; the Second wash bay makes room for two more.
    workstations: {
      bay: { name: 'Wash bay', from: { wash_bay: 2, second_bay: 2 }, byLevel: { 2: 2, 3: 4 } },
      finishing: { name: 'Vacuum and drying point', from: { vacuum: 1, second_bay: 1 } },
      supervisor: { name: 'Supervisor', from: { second_bay: 1 } },
    },
    employees: [
      { role: 'car_wash_attendant', title: 'Wash attendant', characterId: 'emp_car_wash_attendant', wagePerDay: 110, planned: 1,
        stations: ['bay'], needs: ['pressure_washer', 'water_tank'], does: 'Washes vehicles in a bay.',
        note: 'emp_static_car_wash_attendant is a static pose only.' },
      { role: 'car_wash_finisher', title: 'Drying and finishing attendant', characterId: 'emp_car_wash_attendant', wagePerDay: 95, optional: true,
        stations: ['finishing'], does: 'Vacuums, dries and finishes washed vehicles.' },
      { role: 'car_wash_supervisor', title: 'Supervisor', characterId: 'emp_car_wash_attendant', wagePerDay: 150, optional: true,
        stations: ['supervisor'], does: 'Runs both bays and checks every vehicle before it leaves.' },
    ],
    customers: {
      cast: 'car_wash',
      types: [
        { characterId: 'cus_businesswoman', profile: 'drives to work', weight: 3, budget: [60, 200], likes: { wash_vacuum: 2, full_valet: 1.5 } },
        { characterId: 'cus_courier', profile: 'delivery vehicle', weight: 2, budget: [60, 120], likes: { basic_wash: 3 } },
        { characterId: 'cus_khaki_hat_floral', profile: 'private car owner', weight: 2, budget: [60, 200], likes: { basic_wash: 2, full_valet: 1 } },
      ],
    },
    upgrades: [
      { id: 'second_bay', title: 'Second wash bay', cost: 6000, text: 'Two vehicles at a time (needs a second attendant).', effects: { serviceSlots: 1, upkeepPerDay: 15 } },
      { id: 'shade_netting', title: 'Shade netting', cost: 1500, text: 'Customers wait in the shade.', effects: { patienceMult: 1.3 } },
    ],
    assets: {
      building: { sprite: null, status: 'blocked', note: 'All four car wash building images show a branded water tank; clean art is needed.' },
      icon: ICONS + 'delivery_truck.png',
      vehicles: { status: 'blocked', note: 'No usable car or taxi art; vehicles are needed for the wash bay.' },
      interior: { status: 'missing' },
    },
    // Growth stages (configuration only until the car wash is playable):
    // it grows by adding bays, attendants and services on the same yard,
    // not by moving into a bigger building. layout: null = no premises
    // footprint yet. Effects follow the playable businesses' keys.
    premises: [
      { level: 1, stage: 'car_wash', title: 'Car wash', access: 'walk_in', layout: null, cost: 0,
        text: 'One wash bay with a pressure washer and a water tank.', effects: {} },
      { level: 2, stage: 'car_wash_two_bay', title: 'Two-bay car wash', access: 'walk_in', layout: null, cost: 12000,
        requires: { businessRevenue: 12000, customersServed: 150, daysTrading: 14, profitableDays: 7, staff: 2, fittings: ['second_bay'] },
        text: 'A third bay with drainage, a drying point and more cars queuing at once.',
        effects: { trafficMult: 1.8, upkeepPerDay: 25 } },
      { level: 3, stage: 'valet_centre', title: 'Car wash and valet centre', access: 'walk_in', layout: null, cost: 30000,
        requires: { businessRevenue: 40000, customersServed: 500, daysTrading: 35, profitableDays: 20, staff: 4, fittings: ['shade_netting'], recentProfit: 5 },
        text: 'Four bays, a valet team and taxi fleet washes.',
        effects: { trafficMult: 2.6, budgetMult: 1.2, upkeepPerDay: 50 } },
    ],
    missingSystems: ['service_queue', 'vehicles', 'car_wash_building_art'],
  },

  {
    id: 'hair_salon',
    order: 5,
    name: 'Hair Salon',
    tagline: 'Braids, relaxers, wash and blow',
    status: 'planned',
    model: 'service',
    playableDef: null,
    location: { plotId: 'plot_corner' },
    unlock: { totalRevenue: 250000, level: 10, owns: ['car_wash'] },
    operating: { utilitiesPerDay: 30, rentPerDay: 25 },
    setup: { minStockValue: 400 },
    estimates: { customersPerDay: [5, 10], revenuePerDay: [500, 1400] },
    services: [
      { id: 'wash_blow', name: 'Wash and blow-dry', price: 120, minutes: 45, consumables: { shampoo: 1, treatment: 1 } },
      { id: 'cornrows', name: 'Cornrows', price: 150, minutes: 60, consumables: { hair_oil: 1 } },
      { id: 'relaxer', name: 'Relaxer', price: 250, minutes: 90, consumables: { relaxer_kit: 1, shampoo: 1 } },
      { id: 'braids', name: 'Box braids', price: 350, minutes: 180, consumables: { braiding_hair: 2, hair_oil: 1 } },
      { id: 'treatment', name: 'Deep treatment', price: 100, minutes: 30, consumables: { treatment: 2 } },
    ],
    consumables: [
      { id: 'shampoo', name: 'Shampoo (per wash)', unitCost: 6.00, storeCap: 100 },
      { id: 'treatment', name: 'Treatment (per use)', unitCost: 10.00, storeCap: 80 },
      { id: 'hair_oil', name: 'Hair oil (per use)', unitCost: 4.00, storeCap: 100 },
      { id: 'relaxer_kit', name: 'Relaxer kit', unitCost: 45.00, storeCap: 30 },
      { id: 'braiding_hair', name: 'Braiding hair pack', unitCost: 40.00, storeCap: 40 },
    ],
    equipment: [
      { id: 'styling_chair', name: 'Styling chair', cost: 3500 },
      { id: 'wash_basin', name: 'Wash basin', cost: 4500 },
      { id: 'hood_dryer', name: 'Hood dryer', cost: 3000 },
      { id: 'mirror_station', name: 'Mirror station', cost: 1500 },
    ],
    // One stylist per styling station; the Second styling station adds one.
    workstations: {
      station: { name: 'Styling station', from: { styling_chair: 1, second_station: 1 }, byLevel: { 2: 1, 3: 3 } },
      basin: { name: 'Wash basin', from: { wash_basin: 1 } },
      reception: { name: 'Reception and product shelf', from: { product_shelf: 1 } },
    },
    employees: [
      { role: 'hair_stylist', title: 'Hair stylist', characterId: 'emp_hair_stylist', wagePerDay: 150, planned: 1,
        stations: ['station'], needs: ['mirror_station'], does: 'Styles, braids and relaxes hair at a station.',
        note: 'emp_static_hair_stylist is a static pose only.' },
      { role: 'salon_assistant', title: 'Salon assistant', characterId: 'emp_hair_stylist', wagePerDay: 90, optional: true,
        stations: ['basin'], does: 'Washes and treats hair at the basin.' },
      { role: 'salon_receptionist', title: 'Receptionist', characterId: 'emp_hair_stylist', wagePerDay: 90, optional: true,
        stations: ['reception'], does: 'Books clients in and sells products from the shelf.' },
    ],
    customers: {
      cast: 'hair_salon',
      types: [
        { characterId: 'cus_businesswoman', profile: 'adult woman', weight: 3, budget: [100, 400], likes: { wash_blow: 2, relaxer: 2, braids: 1 } },
        { characterId: 'cus_gogo_brown_shawl', profile: 'elder woman', weight: 2, budget: [80, 200], likes: { wash_blow: 2, treatment: 2, cornrows: 1 } },
      ],
    },
    upgrades: [
      { id: 'second_station', title: 'Second styling station', cost: 5000, text: 'Two clients at a time (needs a second stylist).', effects: { serviceSlots: 1 } },
      { id: 'product_shelf', title: 'Retail product shelf', cost: 2000, text: 'Sell hair products to clients.', effects: { retailCorner: true } },
    ],
    assets: {
      building: { sprite: null, status: 'blocked', note: 'The salon day image shows a branded satellite dish; the other states need a manual check.' },
      icon: ICONS + 'happy_customer.png',
      interior: { status: 'missing', note: 'No salon chair, basin or dryer props; seated customer art is blocked.' },
    },
    // Growth stages (configuration only until the salon is playable): more
    // styling stations, stylists and services in the same building.
    premises: [
      { level: 1, stage: 'hair_salon', title: 'Hair salon', access: 'walk_in', layout: null, cost: 0,
        text: 'One styling station, a wash basin and a hood dryer.', effects: {} },
      { level: 2, stage: 'salon_more_stations', title: 'Salon with more stations', access: 'walk_in', layout: null, cost: 12000,
        requires: { businessRevenue: 10000, customersServed: 80, daysTrading: 14, profitableDays: 7, staff: 2, fittings: ['second_station'] },
        text: 'A third styling station and room for more clients waiting.',
        effects: { trafficMult: 1.7, upkeepPerDay: 20 } },
      { level: 3, stage: 'beauty_salon', title: 'Beauty salon', access: 'walk_in', layout: null, cost: 30000,
        requires: { businessRevenue: 40000, customersServed: 300, daysTrading: 35, profitableDays: 20, staff: 4, fittings: ['product_shelf'], recentProfit: 5 },
        text: 'Five stations, a reception and premium treatments.',
        effects: { trafficMult: 2.5, budgetMult: 1.25, upkeepPerDay: 45 } },
    ],
    missingSystems: ['service_queue', 'salon_building_art', 'seated_animation'],
  },
];

// What each missing system means, for the opportunity view and the docs.
export const MISSING_SYSTEM_TEXT = {
  recipes: 'Cooking orders from ingredient stock',
  perishables: 'Stock that spoils',
  service_queue: 'Services sold by time in a chair or bay',
  vehicles: 'Cars and taxis arriving and parking',
  multi_business: 'Running more than one business at once',
  seated_animation: 'Seated customer and staff animation',
  kota_interior_art: 'Kota kitchen and counter art',
  barber_interior_art: 'Barber chair and mirror art',
  car_wash_building_art: 'Clean car wash building art',
  salon_building_art: 'Clean salon building art',
};

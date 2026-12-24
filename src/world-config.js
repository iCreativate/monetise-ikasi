// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Township world layout
//  Roads, plots, buildings and street props around the player's
//  spaza. Tile coordinates on the existing MAP_W x MAP_H grid.
//  Images and measurements live in assets/world/township/township.json
//  (tools/asset-audit/p6-township-export.py); ground tiles are
//  assets/world/ground/tile_*.png. See docs/TOWNSHIP_WORLD.md.
// ═══════════════════════════════════════════════════════════════

export const TOWNSHIP_WORLD = {
  // Off = the original random office floor plans and company picker.
  enabled: true,
  // The office game's founder ("You") walking the map. Off: it has no job
  // in the township, so it is not drawn, listed or moved (isHiddenAgent).
  ownerOnMap: false,

  baseUrl: 'assets/world/township/',
  groundUrl: 'assets/world/ground/',

  // Ground is drawn this many tiles beyond the map so the township does not
  // end at a hard edge. Nothing out there is walkable or selectable.
  margin: 3,
  // Resolution of the cached top-down ground image. One draw call per frame.
  groundPxPerTile: 48,
  groundBase: 'tile_25',   // red dirt; its centre is a track crossing, so only
  // these plain corner patches (source px boxes) are used, one per world tile.
  groundBaseCrops: [[2, 2, 52, 52], [101, 2, 52, 52], [2, 101, 52, 52], [101, 101, 52, 52]],
  pathTile: 'tile_23',     // paving; the centre third is used for yard paths
  blockSize: 3,            // tiles covered by one road tile image

  // Roads run the full width or height of the map (and the margin). They are
  // corridor tiles, so staff and customers walk on them. axis 'x' runs along
  // the map x axis; 'at' is the first of its three lanes.
  roads: [
    { id: 'main_road',    name: 'Main Road',     axis: 'x', at: 33, tiles: ['tile_01', 'tile_02', 'tile_01', 'tile_03'] },
    { id: 'cross_road',   name: 'Taxi Route',    axis: 'y', at: 21, tiles: ['tile_02', 'tile_01', 'tile_03', 'tile_01'] },
    { id: 'north_street', name: 'School Street', axis: 'x', at: 12, tiles: ['tile_13', 'tile_14'] },
  ],
  // Where roads cross (top-left tile of the 3 x 3 block).
  crossings: [
    { x: 21, y: 33, tile: 'tile_22' },
    { x: 21, y: 12, tile: 'tile_11' },
  ],
  // Other ground pieces (3 x 3 blocks, not walkable). rot = quarter turns clockwise.
  groundPatches: [
    { x: 24, y: 36, tile: 'tile_18', rot: 2 },   // taxi bays, open to Main Road
    { x: 27, y: 36, tile: 'tile_20', rot: 2 },
    { x: 24, y: 39, tile: 'tile_23', rot: 0 },   // paved waiting area
    { x: 27, y: 39, tile: 'tile_21', rot: 0 },
  ],

  // The player's land. Replaces the office floor plan when the world is on.
  plan: {
    name: 'Township',
    lot: { x: 24, y: 22, w: 15, h: 11 },
    // The existing land-purchase system; corridors listed here are laid
    // instead of the default strip through the middle.
    expansions: [
      { id: 'spaza_backyard', name: 'Back yard', x: 24, y: 15, w: 15, h: 7, cost: 2000,
        corridors: [[32, 15, 32, 21]] },
    ],
    // Yard path from Main Road to the back of the lot.
    corridors: [[32, 22, 32, 32]],
    lobbyPos: { x: 33, y: 30 },
    // Office rooms kept for their tiles (the lobby is where shop staff and
    // the owner arrive, and the spawn fallback) but not drawn: they are not
    // part of the township.
    hiddenRooms: ['lobby'],
    // Where spaza customers appear and disappear: road tiles leading to the
    // shop. weight = share of arrivals; exits are picked the same way.
    customerEntries: [
      { id: 'taxi_rank',        x: 26, y: 35, weight: 3 },   // off a taxi at the rank
      { id: 'main_road_west',   x: 19, y: 34, weight: 2 },
      { id: 'main_road_east',   x: 38, y: 34, weight: 2 },
      { id: 'taxi_route_north', x: 22, y: 28, weight: 1.5 },
    ],
    // Placed when the map is built and charged at its normal build cost when
    // the game starts, as if the player had built it first. premisesOf: the
    // room is that business's premises; its footprint and theme follow the
    // premises level (catalogue `premises[].layout`).
    prebuiltRooms: [
      { type: 'shopfront', premisesOf: 'spaza_shop' },
    ],
    // Footprints of the spaza premises on the lot. The kiosk's window faces
    // Main Road (customers queue on the pavement row y 33); the larger shops
    // open onto the road, the yard path (x 32) and the taxi route.
    premisesLayouts: {
      kiosk:  { theme: 'spaza_kiosk',  x: 28, y: 31, w: 3, h: 2 },
      shop:   { theme: 'spaza',        x: 25, y: 28, w: 7, h: 5 },
      market: { theme: 'spaza_market', x: 24, y: 26, w: 8, h: 7 },
      // Kota shop stages, on the kota site. type: the room placed when a
      // business without a prebuilt room is bought (world.js ensurePremises).
      // customerEntries: street tiles its customers come from and go to,
      // in place of the spaza's (plan.customerEntries).
      kota_1: { type: 'kota_kitchen', theme: 'kota_1', x: 25, y: 6, w: 7, h: 6,
        customerEntries: [
          { id: 'school_street_west', x: 16, y: 13, weight: 2 },
          { id: 'school_street_east', x: 40, y: 13, weight: 2 },
          { id: 'taxi_route_kota',    x: 22, y: 19, weight: 1.5 },
        ] },
      // The food joint fills the plot (its pavement is the plot's front
      // row) and its kitchen reaches one row behind it (y 2-3) and one
      // column past it (x 33), both empty land.
      kota_2: { type: 'kota_kitchen', theme: 'kota_2', x: 25, y: 2, w: 9, h: 10,
        customerEntries: [
          { id: 'school_street_west', x: 16, y: 13, weight: 2 },
          { id: 'school_street_east', x: 40, y: 13, weight: 2 },
          { id: 'taxi_route_kota',    x: 22, y: 19, weight: 1.5 },
        ] },
      // Mini restaurant (stage 3): 10 x 10 room, x 24..33 clear of Taxi
      // Route (x 21..23) and the barber plot (x 34).
      kota_3: { type: 'kota_kitchen', theme: 'kota_3', x: 24, y: 2, w: 10, h: 10,
        customerEntries: [
          { id: 'school_street_west', x: 16, y: 13, weight: 2 },
          { id: 'school_street_east', x: 40, y: 13, weight: 2 },
          { id: 'taxi_route_kota',    x: 22, y: 19, weight: 1.5 },
        ] },
      // Full restaurant (stage 4): 10 x 10 room on the same footprint.
      kota_4: { type: 'kota_kitchen', theme: 'kota_4', x: 24, y: 2, w: 10, h: 10,
        customerEntries: [
          { id: 'school_street_west', x: 16, y: 13, weight: 2 },
          { id: 'school_street_east', x: 40, y: 13, weight: 2 },
          { id: 'taxi_route_kota',    x: 22, y: 19, weight: 1.5 },
        ] },
      // Barber shop stages on the barber plot (x 34..41, y 4..11). Each
      // keeps its door on School Street and grows back into the plot.
      barber_1: { type: 'barber_room', theme: 'barber_1', x: 35, y: 6, w: 6, h: 6,
        customerEntries: [
          { id: 'school_street_west', x: 26, y: 13, weight: 2 },
          { id: 'school_street_east', x: 47, y: 13, weight: 2 },
          { id: 'taxi_route_barber',  x: 22, y: 16, weight: 1 },
        ] },
      barber_2: { type: 'barber_room', theme: 'barber_2', x: 34, y: 5, w: 8, h: 7,
        customerEntries: [
          { id: 'school_street_west', x: 26, y: 13, weight: 2 },
          { id: 'school_street_east', x: 47, y: 13, weight: 2 },
          { id: 'taxi_route_barber',  x: 22, y: 16, weight: 1 },
        ] },
      barber_3: { type: 'barber_room', theme: 'barber_3', x: 34, y: 4, w: 8, h: 8,
        customerEntries: [
          { id: 'school_street_west', x: 26, y: 13, weight: 2 },
          { id: 'school_street_east', x: 47, y: 13, weight: 2 },
          { id: 'taxi_route_barber',  x: 22, y: 16, weight: 1 },
        ] },
    },
    startCamera: { x: 31, y: 29, zoom: 1.1, mobileZoom: 0.85 },
  },

  // Company types offered at the start, with the card copy shown for them.
  // The type keys and their balance are unchanged.
  startCompanies: {
    fashion_retail: { name: 'Spaza Shop', icon: '🏪', art: 'assets/brand/businesses/spaza_shop.jpg', tagline: 'Run the corner spaza: stock, customers and the till' },
  },

  // Land with an ownership state. status: owned | available | locked.
  // A locked plot becomes available when its unlock condition is met.
  // price: what buying the land costs (empire.js buyPlot). A plot can only
  // be bought once the business planned for it (business-catalog.js) can
  // be opened, so no plot is for sale yet.
  plots: [
    { id: 'lot_spaza', kind: 'spaza', status: 'available', x: 24, y: 22, w: 15, h: 11, price: 1200 },
    { id: 'plot_corner', kind: 'vacant', status: 'available', x: 15, y: 27, w: 6, h: 6, price: 3000 },
    { id: 'plot_east', kind: 'vacant', status: 'available', x: 40, y: 25, w: 9, h: 8, price: 5000 },
    { id: 'plot_kota', kind: 'future_kota', status: 'locked', x: 25, y: 4, w: 8, h: 8, price: 6000,
      unlock: { totalRevenue: 25000 } },
    { id: 'plot_barber', kind: 'future_barber', status: 'locked', x: 34, y: 4, w: 8, h: 8, price: 6000,
      unlock: { totalRevenue: 75000 } },
  ],

  // Landmarks: selectable areas without ownership.
  landmarks: [
    { id: 'taxi_stop', kind: 'taxi_stop', x: 24, y: 36, w: 6, h: 6 },
  ],

  // Buildings. Footprint tiles are solid (never walkable). flip mirrors the
  // art so the door faces +x instead of +y. A building on a plot that is not
  // owned is drawn as a pale preview of that future business.
  buildings: [
    { id: 'house_1',  sprite: 'house_brick',  x: 1,  y: 7,  w: 4, h: 4 },
    { id: 'house_2',  sprite: 'house_walled', x: 6,  y: 6,  w: 5, h: 5 },
    { id: 'house_3',  sprite: 'house_shack',  x: 12, y: 8,  w: 3, h: 3 },
    { id: 'house_4',  sprite: 'house_brick',  x: 16, y: 7,  w: 4, h: 4, flip: true },
    { id: 'house_5',  sprite: 'house_shack',  x: 2,  y: 1,  w: 3, h: 3 },
    { id: 'house_6',  sprite: 'house_shack',  x: 12, y: 2,  w: 3, h: 3, flip: true },
    { id: 'house_7',  sprite: 'house_walled', x: 1,  y: 28, w: 5, h: 5 },
    { id: 'house_8',  sprite: 'house_brick',  x: 7,  y: 29, w: 4, h: 4 },
    { id: 'house_9',  sprite: 'house_shack',  x: 12, y: 30, w: 3, h: 3 },
    { id: 'house_10', sprite: 'house_walled', x: 15, y: 21, w: 5, h: 5, flip: true },
    // premisesOf: hidden once that business's premises room is on the map.
    { id: 'kota_site',   sprite: 'kota_shop',   x: 25, y: 6, w: 7, h: 6, plot: 'plot_kota', premisesOf: 'kota_takeaway' },
    { id: 'barber_site', sprite: 'barber_shop', x: 35, y: 6, w: 6, h: 6, plot: 'plot_barber', premisesOf: 'barber_shop' },
    { id: 'repairs_kiosk', sprite: 'repairs_kiosk', x: 43, y: 8, w: 4, h: 4 },
  ],

  // Street props: [sprite, x, y] or [sprite, x, y, { flip }]. One tile each.
  props: [
    // Street lighting and power
    ['streetlight', 20, 11], ['streetlight', 24, 11], ['streetlight', 20, 36],
    ['streetlight', 39, 32], ['streetlight', 47, 36], ['streetlight', 30, 39],
    ['power_pole', 4, 15], ['power_pole', 12, 15], ['power_pole', 40, 15],
    ['power_pole', 6, 36], ['power_pole', 16, 36], ['power_pole', 44, 36],
    // Trees
    ['acacia_tree', 8, 2], ['acacia_tree', 18, 1], ['acacia_tree', 3, 20], ['acacia_tree', 30, 1],
    ['acacia_tree', 41, 21], ['acacia_tree', 5, 38], ['acacia_tree', 46, 1], ['acacia_tree', 13, 40],
    ['jacaranda_tree', 8, 18], ['jacaranda_tree', 44, 18], ['jacaranda_tree_b', 36, 1],
    ['jacaranda_tree_b', 41, 40], ['jacaranda_tree', 19, 42],
    // Homes: tanks, fences, bins, yards
    ['water_tank', 5, 8], ['water_tank', 11, 7], ['water_tank', 6, 26],
    ['fence_corrugated', 15, 8], ['fence_corrugated', 15, 9],
    ['fence_mesh', 11, 30], ['wall_precast', 6, 30],
    ['wheelie_bins', 5, 11], ['wheelie_bin', 11, 32], ['wheelie_bin', 20, 26],
    ['tyre_planter_pink', 6, 32], ['tyre_planter_blue', 15, 10], ['aloe_pots', 11, 11],
    ['oil_drums', 6, 2], ['tyres', 10, 3], ['gas_cylinders', 15, 3], ['pallet', 16, 4],
    // Signs
    ['stop_sign', 20, 15], ['street_sign', 20, 37],
    // Taxi stop and street vendors
    ['transport_stop_sign', 30, 37], ['bench_backrest', 25, 40], ['bench_slab', 27, 40],
    ['trash_can', 29, 40],
    ['aframe_drinks', 31, 36], ['fruit_stall', 32, 37], ['sweets_stall', 34, 37],
    ['drink_crates', 33, 39], ['cooler_boxes', 35, 39],
    // Braai spot
    ['braai', 8, 39], ['bench_slab', 10, 39], ['bench_backrest', 6, 40], ['cooler_boxes', 9, 41],
    ['aframe_food', 11, 37],
    // Open land and vacant plots
    ['barrier', 40, 24], ['barrier', 46, 24], ['tyres', 45, 22], ['pallet', 42, 23],
  ],

  // Height of each prop as a multiple of a standing character
  // (CHARACTER_HEIGHT_PX). shadow: draw a contact shadow (off when the art
  // has one baked in).
  propTypes: {
    streetlight:         { height: 2.7 },
    power_pole:          { height: 3.0 },
    acacia_tree:         { height: 3.0 },
    jacaranda_tree:      { height: 2.8 },
    jacaranda_tree_b:    { height: 2.8 },
    water_tank:          { height: 1.5, shadow: true },
    fence_corrugated:    { height: 1.1 },
    fence_mesh:          { height: 1.1 },
    wall_precast:        { height: 1.1 },
    wheelie_bins:        { height: 0.75, shadow: true },
    wheelie_bin:         { height: 0.7, shadow: true },
    tyre_planter_pink:   { height: 0.45 },
    tyre_planter_blue:   { height: 0.4 },
    aloe_pots:           { height: 0.6 },
    oil_drums:           { height: 0.8 },
    tyres:               { height: 0.4 },
    gas_cylinders:       { height: 0.55 },
    pallet:              { height: 0.22 },
    stop_sign:           { height: 1.6 },
    street_sign:         { height: 1.7 },
    transport_stop_sign: { height: 1.6 },
    bench_backrest:      { height: 0.55 },
    bench_slab:          { height: 0.45 },
    trash_can:           { height: 0.55 },
    aframe_drinks:       { height: 0.6 },
    aframe_food:         { height: 0.6 },
    fruit_stall:         { height: 1.05 },
    sweets_stall:        { height: 1.5 },
    drink_crates:        { height: 0.9, shadow: true },
    cooler_boxes:        { height: 0.55, shadow: true },
    braai:               { height: 0.75 },
    barrier:             { height: 0.45 },
  },

  // Building sprite scale tweaks (1 = fit the measured ground slab to the footprint).
  buildingFit: {},

  // Player-facing copy. {req} is replaced with the unlock progress.
  strings: {
    status: { owned: 'Owned', available: 'Available', locked: 'Locked' },
    plotKinds: {
      spaza:         { title: 'Spaza shop premises', text: 'A corner shop with a storeroom. Buy it from the Businesses marketplace, set it up and open for trade; buy the back yard to grow it.' },
      vacant:        { title: 'Vacant plot', text: 'Space for a future business. Plots go on sale when the business planned for them can be opened; that is not in the game yet.' },
      future_kota:   { title: 'Kota shop site', text: 'A kota takeaway site. Unlocks when total revenue reaches {req}; buy the Kota Takeaway from the Businesses marketplace.' },
      future_barber: { title: 'Barber shop site', text: 'A barber shop site. Unlocks when total revenue reaches {req}; buy the Barber Shop from the Businesses marketplace.' },
    },
    buildings: {
      house_brick:   { title: 'Brick house', text: 'A neighbour\'s home.' },
      house_walled:  { title: 'Family home', text: 'A neighbour\'s home behind a low brick wall.' },
      house_shack:   { title: 'Corrugated-iron home', text: 'A neighbour\'s home built from corrugated iron.' },
      repairs_kiosk: { title: 'Repairs kiosk', text: 'A neighbour\'s business. Not for sale.' },
    },
    landmarks: {
      taxi_stop: { title: 'Taxi stop', text: 'Where the local minibus taxis stop. Taxis and arrivals are not simulated yet.' },
    },
    plotUnlocked: 'New plot available: {name}',
  },
};

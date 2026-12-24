// Unit tests for stock spoilage by batch (src/spoilage.js) and save v10.
// Run: node tools/spoilage-test.mjs

import assert from 'node:assert/strict';
import {
  addBatch, consumeBatches, ageBatches, syncBatches, expiringSoon,
  spoilLedger, spoilFoodLedger,
} from '../src/spoilage.js';
import { BUSINESSES } from '../src/business-config.js';
import {
  createLedger, purchaseStock, restockShelf, sellBasket, inventoryValueCents, closeDay, emptyCosts,
} from '../src/inventory.js';
import {
  createFoodLedger, buyIngredients, startCooking, ingredientValueCents, closeFoodDay,
} from '../src/kitchen.js';
import { SAVE_VERSION, migrate, normaliseBusiness, normaliseFoodLedger } from '../src/save-format.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const spazaDef = BUSINESSES.spaza_shop;
const kotaDef = BUSINESSES.kota_takeaway;

test('addBatch merges identical fresh deliveries and keeps distinct ages separate', () => {
  const b = [];
  addBatch(b, 5, 4, 1550);
  addBatch(b, 3, 4, 1550);
  assert.deepEqual(b, [{ qty: 8, daysLeft: 4, costCents: 1550 }]);
  ageBatches(b, 1);
  addBatch(b, 4, 4, 1550);
  assert.deepEqual(b, [
    { qty: 8, daysLeft: 3, costCents: 1550 },
    { qty: 4, daysLeft: 4, costCents: 1550 },
  ]);
});

test('consumeBatches removes oldest stock first (FIFO)', () => {
  const b = [
    { qty: 3, daysLeft: 1, costCents: 1500 },
    { qty: 5, daysLeft: 4, costCents: 1600 },
  ];
  const r = consumeBatches(b, 4, 1550);
  assert.equal(r.taken, 4);
  assert.equal(r.costCents, 3 * 1500 + 1 * 1600);
  assert.deepEqual(b, [{ qty: 4, daysLeft: 4, costCents: 1600 }]);
});

test('ageBatches expires batches reaching 0 daysLeft and keeps fresher ones', () => {
  const b = [
    { qty: 2, daysLeft: 1, costCents: 1550 },
    { qty: 6, daysLeft: 3, costCents: 1550 },
  ];
  assert.equal(expiringSoon(b, 1), 2);
  const r = ageBatches(b, 1);
  assert.equal(r.expiredQty, 2);
  assert.equal(r.expiredCostCents, 3100);
  assert.deepEqual(b, [{ qty: 6, daysLeft: 2, costCents: 1550 }]);
});

test('spaza: FIFO sales prevent spoilage; unsold bread spoils after 4 days and reconciles stock', () => {
  const L = createLedger(spazaDef);
  const w = { cents: 100000 };
  purchaseStock(spazaDef, L, w, 'bread', 10); // 10 @ R15.50 = R155.00, shelfLife 4
  restockShelf(spazaDef, L, 'bread', 10);
  // Sell 4 on day 1
  sellBasket(spazaDef, L, w, 'tx-1', [{ id: 'bread', qty: 4 }]);
  assert.equal(L.products.bread.batches[0].qty, 6);

  // Days 1, 2, 3: no spoilage yet (daysLeft: 4 -> 3 -> 2 -> 1)
  for (let d = 1; d <= 3; d++) {
    const sp = spoilLedger(spazaDef, L);
    assert.equal(sp.units, 0);
    closeDay(L, emptyCosts(), { day: d, keep: 30 });
  }
  // Day 4: remaining 6 loaves spoil
  const sp = spoilLedger(spazaDef, L);
  assert.equal(sp.units, 6);
  assert.equal(sp.costCents, 6 * 1550);
  assert.equal(L.products.bread.shelf + L.products.bread.store, 0);
  assert.equal(L.today.wasteCents, 6 * 1550);
  assert.equal(L.today.cogsCents, 6 * 1550);

  // Stock reconciliation: held = bought - lifetime cogs
  assert.equal(inventoryValueCents(spazaDef, L), L.lifetime.purchasesCents - L.lifetime.cogsCents);
});

test('spaza: non-perishables do not spoil', () => {
  const L = createLedger(spazaDef);
  const w = { cents: 100000 };
  purchaseStock(spazaDef, L, w, 'sugar', 5);
  assert.deepEqual(L.products.sugar.batches, []);
  for (let d = 1; d <= 20; d++) {
    assert.equal(spoilLedger(spazaDef, L).units, 0);
  }
  assert.equal(L.products.sugar.store, 5);
});

test('kota: perishable ingredients spoil after shelfLifeDays and reconcile stock', () => {
  const L = createFoodLedger(kotaDef, 'kota_takeaway');
  const w = { cents: 100000 };
  buyIngredients(kotaDef, L, w, 'bread_quarter', 10); // shelfLife 4, R4.00 each
  buyIngredients(kotaDef, L, w, 'chips_portion', 10); // non-perishable
  // Cook 1 order using 1 bread_quarter and 1 chips_portion
  const order = { state: 'queued', items: [{ id: 'kota_quarter', qty: 1 }] };
  buyIngredients(kotaDef, L, w, 'polony_slice', 10);
  buyIngredients(kotaDef, L, w, 'atchar', 10);
  startCooking(kotaDef, L, order);
  assert.equal(L.ingredients.bread_quarter.batches[0].qty, 9);

  for (let d = 1; d <= 3; d++) {
    assert.equal(spoilFoodLedger(kotaDef, L).units, 0);
    closeFoodDay(L, emptyCosts(), { day: d, keep: 30 });
  }
  const sp = spoilFoodLedger(kotaDef, L);
  assert.equal(sp.units, 9);
  assert.equal(sp.costCents, 9 * 400);
  assert.equal(L.ingredients.bread_quarter.store, 0);
  assert.equal(L.ingredients.chips_portion.store, 9);
  // Stock reconciliation: held + cooking order cogs = bought - lifetime cogs
  assert.equal(ingredientValueCents(kotaDef, L) + order.cogsCents, L.lifetime.purchasesCents - L.lifetime.cogsCents);
});

test('save v9 migrates to v10 and syncBatches seeds fresh batches for held perishable stock', () => {
  assert.equal(SAVE_VERSION, 11);
  const v9 = { version: 9, business: null, ledgers: {} };
  assert.ok(migrate(v9, 9));

  const L = createLedger(spazaDef);
  L.products.bread.shelf = 4;
  L.products.bread.store = 2;
  L.products.bread.batches = []; // simulates v9 save without batches
  const norm = normaliseBusiness(spazaDef, JSON.parse(JSON.stringify(L)));
  assert.deepEqual(norm.products.bread.batches, [{ qty: 6, daysLeft: 4, costCents: 1550 }]);
  assert.deepEqual(norm.products.sugar.batches, []);

  const K = createFoodLedger(kotaDef, 'kota_takeaway');
  K.ingredients.bread_quarter.store = 12;
  K.ingredients.bread_quarter.batches = [];
  const kNorm = normaliseFoodLedger(kotaDef, 'kota_takeaway', JSON.parse(JSON.stringify(K)));
  assert.deepEqual(kNorm.ingredients.bread_quarter.batches, [{ qty: 12, daysLeft: 4, costCents: 400 }]);
  assert.deepEqual(kNorm.ingredients.chips_portion.batches, []);
});

test('syncBatches clamps invalid daysLeft and trims excess batch qty', () => {
  const out = syncBatches([{ qty: 10, daysLeft: 99, costCents: 1550 }], 6, 4, 1550);
  assert.deepEqual(out, [{ qty: 6, daysLeft: 4, costCents: 1550 }]);
});

console.log(`\n${passed} spoilage tests passed.`);

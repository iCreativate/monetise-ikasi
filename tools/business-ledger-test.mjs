// Transaction tests for src/inventory.js against the spaza catalogue.
// Run: node tools/business-ledger-test.mjs

import assert from 'node:assert/strict';
import { SPAZA_BUSINESS as DEF } from '../src/business-config.js';
import { NEW_GAME } from '../src/new-game-config.js';
import { getCatalogEntry, startupCost } from '../src/business-registry.js';
import { TOWNSHIP_WORLD } from '../src/world-config.js';
import {
  toCents, createLedger, quotePurchase, purchaseStock, affordableQty, restockShelf,
  restockAll, neediestShelf, sellBasket, newTxId, closeDay, inventoryValueCents,
  stockStatus, lowStockProducts, recordLostSale,
} from '../src/inventory.js';

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

const snapshot = (ledger, wallet) => JSON.stringify({ ledger, wallet });
const price = id => toCents(DEF.products.find(p => p.id === id).price);
const cost = id => toCents(DEF.products.find(p => p.id === id).wholesale);
const fresh = (cash = 5000) => ({ ledger: createLedger(DEF), wallet: { cents: toCents(cash) } });

test('catalogue: every product has valid numbers and a positive margin', () => {
  for (const p of DEF.products) {
    for (const k of ['wholesale', 'price', 'shelfCap', 'storeCap', 'reorderQty', 'demand', 'maxPerBasket', 'openingQty']) {
      assert.ok(Number.isFinite(p[k]) && p[k] > 0, `${p.id}.${k}`);
    }
    assert.ok(p.price > p.wholesale, `${p.id} sells above cost`);
    assert.ok(p.openingQty <= p.storeCap && p.reorderQty <= p.storeCap, `${p.id} fits storeroom`);
  }
});

test('a bought spaza starts empty; a first order meets the opening-stock minimum within new-game cash', () => {
  const entry = getCatalogEntry(DEF.id);
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === entry.location.plotId);
  const { ledger } = fresh();
  assert.equal(inventoryValueCents(DEF, ledger), 0, 'no stock on a new ledger');
  // Cash left after buying the premises and equipment.
  const left = NEW_GAME.startCash - startupCost(entry, plot, 'available') + entry.setup.minStockValue;
  const wallet = { cents: toCents(left) };
  let spent = 0;
  for (const p of DEF.products) {
    const r = purchaseStock(DEF, ledger, wallet, p.id, p.openingQty);
    assert.ok(r.ok, p.id);
    spent += r.costCents;
  }
  assert.ok(spent >= toCents(entry.setup.minStockValue), `first order ${spent / 100} meets the minimum`);
  assert.equal(wallet.cents, toCents(left) - spent, 'cash fell by exactly the stock cost');
  assert.ok(wallet.cents >= 0);
  assert.equal(inventoryValueCents(DEF, ledger), spent, 'stock value equals what was paid');
});

test('purchase: adds to storeroom and deducts exact cost', () => {
  const { ledger, wallet } = fresh(1000);
  const r = purchaseStock(DEF, ledger, wallet, 'bread', 10);
  assert.ok(r.ok);
  assert.equal(r.costCents, 15500);
  assert.equal(wallet.cents, 100000 - 15500);
  assert.equal(ledger.products.bread.store, 10);
  assert.equal(ledger.products.bread.shelf, 0);
  assert.equal(ledger.today.purchasesCents, 15500);
});

test('purchase: insufficient funds changes nothing', () => {
  const { ledger, wallet } = fresh(100);
  const before = snapshot(ledger, wallet);
  const r = purchaseStock(DEF, ledger, wallet, 'cooking_oil', 4); // R112 > R100
  assert.deepEqual(r, { ok: false, reason: 'insufficient_funds' });
  assert.equal(snapshot(ledger, wallet), before);
});

test('purchase: exactly affordable succeeds and leaves R0.00', () => {
  const { ledger, wallet } = fresh(112);
  assert.ok(purchaseStock(DEF, ledger, wallet, 'cooking_oil', 4).ok);
  assert.equal(wallet.cents, 0);
});

test('purchase: storeroom limit enforced, nothing changes on overflow', () => {
  const { ledger, wallet } = fresh(5000);
  const cap = DEF.products.find(p => p.id === 'eggs').storeCap;
  assert.ok(purchaseStock(DEF, ledger, wallet, 'eggs', cap).ok);
  const before = snapshot(ledger, wallet);
  assert.equal(purchaseStock(DEF, ledger, wallet, 'eggs', 1).reason, 'storeroom_full');
  assert.equal(snapshot(ledger, wallet), before);
});

test('purchase: invalid quantities and unknown products rejected', () => {
  const { ledger, wallet } = fresh();
  const before = snapshot(ledger, wallet);
  for (const q of [0, -3, 1.5, NaN, Infinity, '2', null]) {
    assert.equal(purchaseStock(DEF, ledger, wallet, 'bread', q).reason, 'invalid_quantity', String(q));
  }
  assert.equal(purchaseStock(DEF, ledger, wallet, 'caviar', 1).reason, 'unknown_product');
  assert.equal(snapshot(ledger, wallet), before);
});

test('purchase: non-integer wallet is refused rather than trusted', () => {
  const { ledger } = fresh();
  assert.equal(purchaseStock(DEF, ledger, { cents: NaN }, 'bread', 1).reason, 'insufficient_funds');
});

test('affordableQty trims to cash and storeroom space', () => {
  const { ledger } = fresh();
  assert.equal(affordableQty(DEF, ledger, { cents: 5000 }, 'bread', 10), 3);    // R50 / R15.50
  assert.equal(affordableQty(DEF, ledger, { cents: 10_000_00 }, 'eggs', 99), 18); // storeCap
  assert.equal(affordableQty(DEF, ledger, { cents: 0 }, 'bread', 10), 0);
});

test('restock: moves storeroom to shelf up to shelf capacity', () => {
  const { ledger, wallet } = fresh();
  purchaseStock(DEF, ledger, wallet, 'soft_drink', 30);
  assert.equal(restockShelf(DEF, ledger, 'soft_drink'), 24);
  assert.equal(ledger.products.soft_drink.shelf, 24);
  assert.equal(ledger.products.soft_drink.store, 6);
  assert.equal(restockShelf(DEF, ledger, 'soft_drink'), 0, 'shelf full');
  assert.equal(restockShelf(DEF, ledger, 'water'), 0, 'storeroom empty');
});

test('restock: unit limit per action and neediest shelf first', () => {
  const { ledger, wallet } = fresh();
  purchaseStock(DEF, ledger, wallet, 'chips', 20);
  purchaseStock(DEF, ledger, wallet, 'bread', 10);
  restockShelf(DEF, ledger, 'chips');
  assert.equal(neediestShelf(DEF, ledger), 'bread');
  assert.equal(restockShelf(DEF, ledger, 'bread', 6), 6);
  assert.equal(ledger.products.bread.store, 4);
});

function stocked() {
  const f = fresh(NEW_GAME.startCash);
  for (const p of DEF.products) purchaseStock(DEF, f.ledger, f.wallet, p.id, p.openingQty);
  restockAll(DEF, f.ledger);
  return f;
}

test('sale: stock down, cash up by selling price, revenue and COGS recorded', () => {
  const { ledger, wallet } = stocked();
  const cash0 = wallet.cents;
  const r = sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'bread', qty: 2 }, { id: 'milk', qty: 1 }]);
  assert.ok(r.ok);
  assert.equal(r.revenueCents, 2 * price('bread') + price('milk'));
  assert.equal(r.cogsCents, 2 * cost('bread') + cost('milk'));
  assert.equal(wallet.cents - cash0, r.revenueCents);
  assert.equal(ledger.products.bread.shelf, 8);
  assert.equal(ledger.products.milk.shelf, 7);
  assert.equal(ledger.today.revenueCents, r.revenueCents);
  assert.equal(ledger.today.cogsCents, r.cogsCents);
  assert.equal(ledger.today.sales, 1);
  assert.equal(ledger.today.unitsSold, 3);
});

test('sale: more than the shelf holds fails and changes nothing', () => {
  const { ledger, wallet } = stocked();
  const before = JSON.stringify(ledger.products) + wallet.cents;
  const r = sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'bread', qty: 2 }, { id: 'eggs', qty: 7 }]);
  assert.equal(r.reason, 'out_of_stock');
  assert.equal(JSON.stringify(ledger.products) + wallet.cents, before, 'bread not sold either');
  assert.equal(ledger.today.failedSales, 1);
  assert.equal(ledger.today.revenueCents, 0);
});

test('sale: storeroom stock is not sellable until restocked', () => {
  const { ledger, wallet } = fresh();
  purchaseStock(DEF, ledger, wallet, 'sugar', 5);
  assert.equal(sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'sugar', qty: 1 }]).reason, 'out_of_stock');
  restockAll(DEF, ledger);
  assert.ok(sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'sugar', qty: 1 }]).ok);
});

test('sale: repeated lines for one product are combined before the stock check', () => {
  const { ledger, wallet } = stocked(); // 6 eggs on shelf
  const r = sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'eggs', qty: 4 }, { id: 'eggs', qty: 4 }]);
  assert.equal(r.reason, 'out_of_stock');
  assert.equal(ledger.products.eggs.shelf, 6);
});

test('sale: duplicate transaction id is ignored', () => {
  const { ledger, wallet } = stocked();
  const tx = newTxId(ledger);
  assert.ok(sellBasket(DEF, ledger, wallet, tx, [{ id: 'chips', qty: 1 }]).ok);
  const before = JSON.stringify(ledger) + wallet.cents;
  assert.equal(sellBasket(DEF, ledger, wallet, tx, [{ id: 'chips', qty: 1 }]).reason, 'duplicate_transaction');
  assert.equal(JSON.stringify(ledger) + wallet.cents, before);
});

test('sale: invalid baskets rejected without side effects on stock or cash', () => {
  const { ledger, wallet } = stocked();
  const before = JSON.stringify(ledger.products) + wallet.cents;
  const bad = [[], null, [{ id: 'bread', qty: 0 }], [{ id: 'bread', qty: -1 }], [{ id: 'bread', qty: 1.5 }], [{ id: 'nope', qty: 1 }], [null]];
  for (const items of bad) {
    assert.equal(sellBasket(DEF, ledger, wallet, newTxId(ledger), items).ok, false, JSON.stringify(items));
  }
  assert.equal(sellBasket(DEF, ledger, wallet, '', [{ id: 'bread', qty: 1 }]).ok, false, 'missing tx id');
  assert.equal(JSON.stringify(ledger.products) + wallet.cents, before);
});

test('sale: invalid selling price in config is refused', () => {
  const broken = { ...DEF, products: DEF.products.map(p => p.id === 'water' ? { ...p, price: NaN } : p) };
  const ledger = createLedger(broken);
  const wallet = { cents: 100000 };
  purchaseStock(broken, ledger, wallet, 'water', 2);
  restockAll(broken, ledger);
  const cash = wallet.cents;
  assert.equal(sellBasket(broken, ledger, wallet, newTxId(ledger), [{ id: 'water', qty: 1 }]).reason, 'invalid_price');
  assert.equal(wallet.cents, cash);
  assert.equal(ledger.products.water.shelf, 2);
});

test('stock never goes negative under a long random trading run', () => {
  const { ledger, wallet } = stocked();
  for (let i = 0; i < 5000; i++) {
    const p = DEF.products[i % DEF.products.length];
    if (i % 7 === 0) purchaseStock(DEF, ledger, wallet, p.id, p.reorderQty);
    if (i % 3 === 0) restockShelf(DEF, ledger, p.id, 6);
    sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: p.id, qty: 1 + (i % 3) }]);
    for (const q of DEF.products) {
      const s = ledger.products[q.id];
      assert.ok(s.shelf >= 0 && s.store >= 0 && s.shelf <= q.shelfCap && s.store <= q.storeCap, q.id);
    }
    assert.ok(Number.isInteger(wallet.cents) && wallet.cents >= 0);
  }
});

test('money is conserved: cash + stock at cost changes only by gross profit', () => {
  const { ledger, wallet } = stocked();
  const worth0 = wallet.cents + inventoryValueCents(DEF, ledger);
  purchaseStock(DEF, ledger, wallet, 'rice', 5);
  sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'rice', qty: 2 }, { id: 'soft_drink', qty: 3 }]);
  sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'eggs', qty: 99 }]); // fails
  const t = ledger.today;
  const worth1 = wallet.cents + inventoryValueCents(DEF, ledger);
  assert.equal(worth1 - worth0, t.revenueCents - t.cogsCents);
});

test('weighted average cost keeps COGS correct after a price change', () => {
  const def = { ...DEF, products: DEF.products.map(p => ({ ...p })) };
  const ledger = createLedger(def);
  const wallet = { cents: 100000 };
  purchaseStock(def, ledger, wallet, 'bread', 10);         // 10 @ R15.50
  def.products.find(p => p.id === 'bread').wholesale = 17.50;
  purchaseStock(def, ledger, wallet, 'bread', 10);         // 10 @ R17.50
  assert.equal(ledger.products.bread.avgCostCents, 1650);
  restockAll(def, ledger);
  const r = sellBasket(def, ledger, wallet, newTxId(ledger), [{ id: 'bread', qty: 2 }]);
  assert.equal(r.cogsCents, 3300);
});

test('day close: net profit = revenue - COGS - expenses; purchases are not expenses', () => {
  const { ledger, wallet } = stocked();
  ledger.today = { ...ledger.today, purchasesCents: 0 };
  purchaseStock(DEF, ledger, wallet, 'chips', 20);
  sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'chips', qty: 4 }]);
  recordLostSale(ledger);
  const y = closeDay(ledger, 14000);
  const gross = 4 * (price('chips') - cost('chips'));
  assert.equal(y.grossCents, gross);
  assert.equal(y.netCents, gross - 14000);
  assert.equal(y.purchasesCents, 13000);
  assert.equal(y.lostSales, 1);
  assert.equal(ledger.today.revenueCents, 0, 'new day starts empty');
  assert.equal(ledger.lifetime.revenueCents, 4 * price('chips'));
});

test('stock status: low and out warnings', () => {
  const { ledger, wallet } = fresh();
  assert.equal(stockStatus(DEF, ledger, 'bread'), 'out');
  purchaseStock(DEF, ledger, wallet, 'bread', 3);
  assert.equal(stockStatus(DEF, ledger, 'bread'), 'shelf_empty');
  restockAll(DEF, ledger);
  assert.equal(stockStatus(DEF, ledger, 'bread'), 'low');   // 3 <= ceil(12 * 0.25)
  purchaseStock(DEF, ledger, wallet, 'bread', 5);
  restockAll(DEF, ledger);
  assert.equal(stockStatus(DEF, ledger, 'bread'), 'ok');
  assert.ok(lowStockProducts(DEF, ledger).some(p => p.id === 'milk'));
  assert.ok(!lowStockProducts(DEF, ledger).some(p => p.id === 'bread'));
});

test('ledger is plain serialisable data', () => {
  const { ledger, wallet } = stocked();
  sellBasket(DEF, ledger, wallet, newTxId(ledger), [{ id: 'bread', qty: 1 }]);
  closeDay(ledger, 1000);
  assert.deepEqual(JSON.parse(JSON.stringify(ledger)), ledger);
});

test('quotePurchase never mutates', () => {
  const { ledger, wallet } = fresh();
  const before = snapshot(ledger, wallet);
  quotePurchase(DEF, ledger, 'bread', 5);
  assert.equal(snapshot(ledger, wallet), before);
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);

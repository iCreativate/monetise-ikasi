// Unit tests for selling stock and equipment back (src/resale-rules.js).
// Run: node tools/resale-test.mjs

import assert from 'node:assert/strict';
import {
  stockResaleCents, equipmentResaleCents, heldUnits, sellBackStock, recordCapitalReturn,
} from '../src/resale-rules.js';
import { DISTRESS, SPAZA_BUSINESS as SPAZA } from '../src/business-config.js';
import { createLedger, inventoryValueCents } from '../src/inventory.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const day = () => ({ purchasesCents: 0, cogsCents: 0, capitalCents: 0 });

test('stock goes back at the configured share of what it cost', () => {
  assert.equal(DISTRESS.resale.stockShare, 0.6);
  assert.equal(stockResaleCents(1000, 5), 3000);
  assert.equal(stockResaleCents(1550, 3), Math.floor(1550 * 3 * 0.6));
  assert.equal(stockResaleCents(1000, 0), 0);
  assert.equal(stockResaleCents(-5, 3), 0);
});

test('equipment goes back at the configured share of its price, scaled by condition', () => {
  assert.equal(DISTRESS.resale.equipmentShare, 0.4);
  assert.equal(equipmentResaleCents(1000, 100), 40000);
  assert.equal(equipmentResaleCents(1000, 50), 20000);
  assert.equal(equipmentResaleCents(1000, 0), 0);
  assert.equal(equipmentResaleCents(1000, 150), 40000, 'condition is capped at 100');
  assert.equal(equipmentResaleCents(1000, undefined), 40000, 'unknown condition counts as good');
});

test('selling back takes the storeroom first, then the shelf, never more than held', () => {
  const ledger = { today: day(), lifetime: day() };
  const s = { shelf: 3, store: 4, avgCostCents: 1000 };
  assert.equal(heldUnits(s), 7);
  const r = sellBackStock(ledger, s, 5);
  assert.equal(r.units, 5);
  assert.deepEqual([s.store, s.shelf], [0, 2]);
  const all = sellBackStock(ledger, s, 99);
  assert.equal(all.units, 2);
  assert.equal(heldUnits(s), 0);
  assert.equal(sellBackStock(ledger, s, 1).ok, false);
});

test('a purchase return: refund off stock bought, the loss in cost of goods', () => {
  const ledger = { today: day(), lifetime: day() };
  const s = { shelf: 0, store: 10, avgCostCents: 1000 };
  const r = sellBackStock(ledger, s, 10);
  assert.equal(r.costCents, 10000);
  assert.equal(r.proceedsCents, 6000);
  assert.equal(r.lossCents, 4000);
  for (const d of [ledger.today, ledger.lifetime]) {
    assert.equal(d.purchasesCents, -6000);
    assert.equal(d.cogsCents, 4000);
  }
});

test('stock held = bought − cost of goods still holds after selling back', () => {
  const def = SPAZA;
  const ledger = createLedger(def);
  const id = def.products.find(p => !p.shelfLifeDays).id;
  const s = ledger.products[id];
  s.store = 12; s.avgCostCents = 1234;
  ledger.lifetime.purchasesCents = 12 * 1234;
  const heldBefore = inventoryValueCents(def, ledger);
  sellBackStock(ledger, s, 7);
  const held = inventoryValueCents(def, ledger);
  assert.equal(heldBefore - held, 7 * 1234);
  assert.equal(held, ledger.lifetime.purchasesCents - ledger.lifetime.cogsCents);
});

test('equipment sold back is a capital return, never profit', () => {
  const ledger = { today: day(), lifetime: day() };
  ledger.today.capitalCents = 50000;
  recordCapitalReturn(ledger, 12000);
  assert.equal(ledger.today.capitalCents, 38000);
  assert.equal(ledger.lifetime.capitalCents, -12000);
  assert.equal(ledger.today.cogsCents, 0);
});

console.log(`\n${passed} tests passed`);

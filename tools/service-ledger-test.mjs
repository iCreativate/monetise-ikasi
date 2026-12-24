// Unit tests for service business ledger (barber, car wash, hair salon).
// Run: node tools/service-ledger-test.mjs

import assert from 'node:assert/strict';
import { BUSINESS_CATALOG } from '../src/business-catalog.js';
import {
  createServiceLedger, buyConsumables, consumableValueCents, canPerformService,
  serviceCapacityPerDay, performService, newServiceTxId, closeServiceDay,
} from '../src/service-ledger.js';
import { setPrice } from '../src/pricing.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

const byId = (id) => BUSINESS_CATALOG.find(b => b.id === id);
const barber = byId('barber_shop');
const carWash = byId('car_wash');
const salon = byId('hair_salon');

test('createServiceLedger initialises consumables, services and empty books', () => {
  for (const entry of [barber, carWash, salon]) {
    const L = createServiceLedger(entry);
    assert.equal(L.kind, 'service');
    assert.equal(Object.keys(L.consumables).length, entry.consumables.length);
    assert.equal(Object.keys(L.services).length, entry.services.length);
    assert.equal(consumableValueCents(entry, L), 0);
  }
});

test('buyConsumables and performService reconcile cash, COGS and held consumables', () => {
  const L = createServiceLedger(barber);
  const w = { cents: 100000 };
  assert.equal(canPerformService(barber, L, 'fade'), false);
  assert.equal(buyConsumables(barber, L, w, 'blade', 20).ok, true);
  assert.equal(buyConsumables(barber, L, w, 'neck_strip', 20).ok, true);
  assert.equal(buyConsumables(barber, L, w, 'clipper_spray', 10).ok, true);

  const tx1 = newServiceTxId(L);
  const r = performService(barber, L, w, tx1, 'fade'); // R70, consumables R2 + R0.50 + R1.50 = R4
  assert.equal(r.ok, true);
  assert.equal(r.revenueCents, 7000);
  assert.equal(r.cogsCents, 400);
  assert.equal(L.services.fade.soldTotal, 1);

  // Duplicate tx rejected
  assert.equal(performService(barber, L, w, tx1, 'fade').reason, 'duplicate_tx');

  // Stock reconciliation: held = bought - cogs
  assert.equal(consumableValueCents(barber, L), L.lifetime.purchasesCents - L.lifetime.cogsCents);
});

test('performService uses player-set prices from pricing.js', () => {
  const L = createServiceLedger(carWash);
  const w = { cents: 100000 };
  buyConsumables(carWash, L, w, 'water_load', 10);
  buyConsumables(carWash, L, w, 'soap', 10);
  const svc = carWash.services.find(s => s.id === 'basic_wash'); // list R60
  setPrice(L, svc, 6600); // R66 (+10%)
  const r = performService(carWash, L, w, newServiceTxId(L), 'basic_wash');
  assert.equal(r.ok, true);
  assert.equal(r.revenueCents, 6600);
});

test('serviceCapacityPerDay scales with staff count and slowMult', () => {
  // Haircut = 25 min -> 480 / 25 = 19 per barber
  assert.equal(serviceCapacityPerDay(barber, 1, 'haircut', 1), 19);
  assert.equal(serviceCapacityPerDay(barber, 2, 'haircut', 1), 38);
  assert.equal(serviceCapacityPerDay(barber, 1, 'haircut', 1.6), 12);
  assert.equal(serviceCapacityPerDay(barber, 0, 'haircut', 1), 0);
});

test('closeServiceDay books cost lines, maintenance and history across all 3 service businesses', () => {
  for (const entry of [barber, carWash, salon]) {
    const L = createServiceLedger(entry);
    const w = { cents: 500000 };
    for (const c of entry.consumables) buyConsumables(entry, L, w, c.id, 10);
    const svc = entry.services[0];
    performService(entry, L, w, newServiceTxId(L), svc.id);
    performService(entry, L, w, newServiceTxId(L), svc.id);
    L.today.maintenanceCents = 5000;
    const charged = {
      wagesCents: entry.employees[0].wagePerDay * 100,
      rentCents: entry.operating.rentPerDay * 100,
      utilitiesCents: entry.operating.utilitiesPerDay * 100,
      upkeepCents: 0,
    };
    const y = closeServiceDay(L, charged, { day: 1, keep: 30 });
    assert.equal(y.costs.maintenanceCents, 5000);
    assert.equal(y.expensesCents, charged.wagesCents + charged.rentCents + charged.utilitiesCents + 5000);
    assert.equal(y.netCents, y.revenueCents - y.cogsCents - y.expensesCents);
    assert.equal(L.history.length, 1);
    assert.equal(L.stats.daysClosed, 1);
    assert.equal(consumableValueCents(entry, L), L.lifetime.purchasesCents - L.lifetime.cogsCents);
  }
});

console.log(`\n${passed} service ledger tests passed.`);

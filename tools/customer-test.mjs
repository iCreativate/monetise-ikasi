// Shopping-decision tests for src/customer.js against the spaza catalogue,
// the customer roster and the character data.
// Run: node tools/customer-test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPAZA_BUSINESS as DEF } from '../src/business-config.js';
import { INTERIOR_THEMES } from '../src/interior-config.js';
import { BUSINESS_CAST } from '../src/character-config.js';
import { toCents, createLedger, purchaseStock, restockAll, sellBasket, newTxId } from '../src/inventory.js';
import {
  pickCustomerProfile, rollBudgetCents, chooseWants, fillBasket, decideAtShelf, trimToShelf, basketTotalCents,
} from '../src/customer.js';

const CHARS = JSON.parse(readFileSync(new URL('../assets/characters/characters.json', import.meta.url))).characters;
const C = DEF.customers;
const ROSTER = C.roster;
const APPROVED = ['cus_gogo_brown_shawl', 'cus_mother_child', 'cus_schoolgirl', 'cus_bucket_hat_rainbow'];

let passed = 0;
const results = [];
function test(name, fn) {
  try { fn(); passed++; results.push(`  ok   ${name}`); }
  catch (e) { results.push(`  FAIL ${name}\n       ${e.message}`); }
}

// Deterministic generator so failures reproduce.
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const always = v => () => v;

function stockedLedger(units = null) {
  const ledger = createLedger(DEF);
  const wallet = { cents: toCents(100000) };
  for (const p of DEF.products) purchaseStock(DEF, ledger, wallet, p.id, p.storeCap);
  restockAll(DEF, ledger);
  if (units !== null) for (const p of DEF.products) ledger.products[p.id].shelf = units;
  return ledger;
}
const profile = id => ROSTER.find(r => r.characterId === id);

test('roster: the four approved customers are present with their exact IDs', () => {
  for (const id of APPROVED) assert.ok(profile(id), id);
  for (const id of APPROVED) assert.ok(id in BUSINESS_CAST.spaza_shop.customers, `${id} in spaza cast`);
});

test('roster: one entry per character, every one exists and has its own 4-direction walk', () => {
  const ids = ROSTER.map(r => r.characterId);
  assert.equal(new Set(ids).size, ids.length, 'no duplicate identities');
  for (const id of ids) {
    const c = CHARS[id];
    assert.ok(c, `${id} exists in characters.json`);
    assert.ok(c.states.walk, `${id} has a walk cycle`);
    assert.deepEqual(Object.keys(c.states.walk.dirs).sort(), ['E', 'N', 'S', 'W'], `${id} walks in 4 directions`);
    assert.ok(!id.startsWith('cus_static_'), `${id} is not a static pose`);
  }
});

test('roster: budgets, item counts, patience and likes are sane', () => {
  const ids = new Set(DEF.products.map(p => p.id));
  const cheapest = Math.min(...DEF.products.map(p => p.price));
  for (const r of ROSTER) {
    const [lo, hi] = r.budget;
    assert.ok(lo >= cheapest && lo <= hi, `${r.characterId} budget`);
    assert.ok(r.items[0] >= 1 && r.items[0] <= r.items[1], `${r.characterId} items`);
    assert.ok(r.patience > 0 && r.speed > 0 && r.weight > 0, `${r.characterId} patience/speed/weight`);
    for (const k of Object.keys(r.likes)) assert.ok(ids.has(k), `${r.characterId} likes unknown ${k}`);
  }
});

test('catalogue: every product is shown on a display that exists in the spaza layout', () => {
  const props = new Set(INTERIOR_THEMES.spaza.furniture.map(f => f.type));
  for (const p of DEF.products) {
    assert.ok(props.has(p.display), `${p.id} → ${p.display}`);
    assert.ok(typeof p.spoken === 'string' && p.spoken.length > 0, `${p.id} spoken name`);
  }
  for (const k of ['nothing', 'too_dear', 'just_looking', 'walk_out']) assert.ok(DEF.strings.shelfLeave[k]?.length, k);
});

test('pick: characters not on the map come first; repeats only when all are out, up to the cap', () => {
  const rng = seeded(1);
  const counts = new Map(APPROVED.map(id => [id, 1]));
  for (let i = 0; i < 500; i++) {
    const p = pickCustomerProfile(ROSTER, counts, rng, undefined, C.maxSameCharacter);
    assert.ok(p && !counts.has(p.characterId), 'a free character is preferred');
  }
  const allOut = new Map(ROSTER.map(r => [r.characterId, 1]));
  assert.equal(pickCustomerProfile(ROSTER, allOut, rng, undefined, 1), null, 'maxSame 1 never repeats');
  const second = pickCustomerProfile(ROSTER, allOut, rng, undefined, 2);
  assert.ok(second, 'maxSame 2 allows a second copy');
  const full = new Map(ROSTER.map(r => [r.characterId, 2]));
  assert.equal(pickCustomerProfile(ROSTER, full, rng, undefined, 2), null, 'never a third copy');
  assert.equal(pickCustomerProfile(ROSTER, new Map(), rng, () => false), null, 'unusable art is skipped');
});

test('budget: whole rands inside the profile range', () => {
  const rng = seeded(2);
  for (const r of ROSTER) {
    for (let i = 0; i < 200; i++) {
      const b = rollBudgetCents(r, rng);
      assert.ok(b % 100 === 0 && b >= toCents(r.budget[0]) && b <= toCents(r.budget[1]), `${r.characterId} ${b}`);
    }
  }
});

test('wants: count in range, distinct products, quantities within maxPerBasket', () => {
  const rng = seeded(3);
  for (const r of ROSTER) {
    for (let i = 0; i < 300; i++) {
      const wants = chooseWants(DEF, r, rng);
      assert.ok(wants.length >= r.items[0] && wants.length <= r.items[1], `${r.characterId} count`);
      assert.equal(new Set(wants.map(w => w.id)).size, wants.length, 'distinct');
      for (const w of wants) {
        const p = DEF.products.find(x => x.id === w.id);
        assert.ok(w.qty >= 1 && w.qty <= p.maxPerBasket, `${w.id} qty ${w.qty}`);
      }
    }
  }
});

test('wants: preferences shape the list (schoolgirl snacks, gogo groceries)', () => {
  const rng = seeded(4);
  const share = (id, set) => {
    let hit = 0, n = 0;
    for (let i = 0; i < 2000; i++) {
      const first = chooseWants(DEF, profile(id), rng)[0].id;
      n++; if (set.includes(first)) hit++;
    }
    return hit / n;
  };
  assert.ok(share('cus_schoolgirl', ['chips', 'sweets', 'chocolate', 'soft_drink', 'water']) > 0.85);
  assert.ok(share('cus_gogo_brown_shawl', ['bread', 'milk', 'sugar', 'rice', 'cooking_oil', 'eggs', 'household']) > 0.75);
});

test('basket: never over budget, never more than the shelf holds', () => {
  const rng = seeded(5);
  for (let i = 0; i < 4000; i++) {
    const r = ROSTER[i % ROSTER.length];
    const ledger = stockedLedger(Math.floor(rng() * 4));   // 0..3 units per product
    const wants = chooseWants(DEF, r, rng);
    const budget = rollBudgetCents(r, rng);
    const f = fillBasket(DEF, ledger, wants, budget);
    assert.ok(f.totalCents <= budget, `over budget ${f.totalCents} > ${budget}`);
    assert.equal(f.totalCents, basketTotalCents(DEF, f.basket));
    for (const it of f.basket) {
      assert.ok(it.qty >= 1 && it.qty <= ledger.products[it.id].shelf, `${it.id} ${it.qty}`);
      assert.ok(it.qty <= wants.find(w => w.id === it.id).qty, 'no more than wanted');
    }
  }
});

test('basket: out-of-stock and unaffordable items are left out and reported', () => {
  const ledger = stockedLedger();
  ledger.products.bread.shelf = 0;
  const f = fillBasket(DEF, ledger, [{ id: 'bread', qty: 1 }, { id: 'cooking_oil', qty: 1 }, { id: 'sweets', qty: 2 }], toCents(20));
  assert.deepEqual(f.outOfStock, ['bread']);
  assert.deepEqual(f.unaffordable, ['cooking_oil']);
  assert.deepEqual(f.basket, [{ id: 'sweets', qty: 2 }]);
});

test('basket: quantity is cut down to fit the money left', () => {
  const ledger = stockedLedger();
  const drink = DEF.products.find(p => p.id === 'soft_drink').price;
  const f = fillBasket(DEF, ledger, [{ id: 'soft_drink', qty: 3 }], toCents(drink * 2.5));
  assert.deepEqual(f.basket, [{ id: 'soft_drink', qty: 2 }]);
});

test('shelf decision: nothing in stock → leaves (nothing)', () => {
  const d = decideAtShelf(DEF, stockedLedger(0), [{ id: 'bread', qty: 1 }], toCents(100), always(0.99));
  assert.equal(d.buy, false); assert.equal(d.reason, 'nothing');
});

test('shelf decision: in stock but no money → leaves (too_dear)', () => {
  const d = decideAtShelf(DEF, stockedLedger(), [{ id: 'cooking_oil', qty: 1 }], toCents(10), always(0.99));
  assert.equal(d.buy, false); assert.equal(d.reason, 'too_dear');
});

test('shelf decision: just looking and walk-out follow their chances', () => {
  const ledger = stockedLedger();
  const look = decideAtShelf(DEF, ledger, [{ id: 'bread', qty: 1 }], toCents(100), always(C.justLookingChance / 2));
  assert.equal(look.reason, 'just_looking');
  ledger.products.milk.shelf = 0;
  const wants = [{ id: 'bread', qty: 1 }, { id: 'milk', qty: 1 }];
  // First roll beats justLooking, second falls under the walk-out chance.
  let n = 0;
  const rolls = () => (n++ === 0 ? 0.99 : C.missingWalkOutChance / 2);
  assert.equal(decideAtShelf(DEF, ledger, wants, toCents(100), rolls).reason, 'walk_out');
  const buy = decideAtShelf(DEF, ledger, wants, toCents(100), always(0.99));
  assert.equal(buy.buy, true);
  assert.deepEqual(buy.basket, [{ id: 'bread', qty: 1 }]);
});

test('counter: trimToShelf never adds and drops what is gone', () => {
  const ledger = stockedLedger();
  ledger.products.bread.shelf = 1;
  ledger.products.milk.shelf = 0;
  assert.deepEqual(trimToShelf(ledger, [{ id: 'bread', qty: 2 }, { id: 'milk', qty: 1 }, { id: 'chips', qty: 1 }]),
    [{ id: 'bread', qty: 1 }, { id: 'chips', qty: 1 }]);
});

test('payment: a chosen basket sells through the ledger for exactly its total', () => {
  const rng = seeded(6);
  for (let i = 0; i < 300; i++) {
    const ledger = stockedLedger();
    const wallet = { cents: 0 };
    const r = ROSTER[i % ROSTER.length];
    const d = decideAtShelf(DEF, ledger, chooseWants(DEF, r, rng), rollBudgetCents(r, rng), always(0.99));
    if (!d.buy) continue;
    const sale = sellBasket(DEF, ledger, wallet, newTxId(ledger), d.basket);
    assert.ok(sale.ok, sale.reason);
    assert.equal(wallet.cents, d.totalCents);
  }
});

console.log(results.join('\n'));
console.log(`\n${passed}/${results.length} passed`);
if (passed !== results.length) process.exit(1);

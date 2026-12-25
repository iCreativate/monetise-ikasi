// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Save file format, checksum and migrations
// ═══════════════════════════════════════════════════════════════
// Pure module (no G, no DOM, no storage) so it can be tested in Node.
// A save is a JSON envelope around plain game data:
//   { format, version, savedAt, lastActiveAt, sessionId, checksum, data }
// The checksum covers the data JSON, so a truncated or hand-edited save
// is detected and the backup is used instead. Field list: docs/SAVE_SYSTEM.md.

import { BUSINESS_CATALOG } from './business-catalog.js';
import { FINANCE, AUTOMATION, DISTRESS } from './business-config.js';
import { ARREARS_LINES, emptyArrears, newLoan, loanOwedCents } from './distress-rules.js';
import { cleanPrices } from './pricing.js';
import { syncBatches } from './spoilage.js';
import { emptyAutomation } from './automation-rules.js';
import { normaliseProcurement } from './procurement-rules.js';
import { normaliseMilestones } from './milestone-rules.js';
import { PRODUCT_BOOK_FIELDS } from './inventory.js';

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isStrArray = (x) => Array.isArray(x) && x.every(s => typeof s === 'string');

export const SAVE_FORMAT = 'monetise-ikasi-save';
export const SAVE_VERSION = 15;

// FNV-1a 32-bit. Detects damage, not tampering.
export function checksum(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function encodeSave(data, { savedAt, lastActiveAt, sessionId }) {
  const body = JSON.stringify(data);
  return JSON.stringify({
    format: SAVE_FORMAT,
    version: SAVE_VERSION,
    savedAt,
    lastActiveAt,
    sessionId,
    checksum: checksum(body),
    data: JSON.parse(body),
  });
}

// Each step takes data of version N and returns version N + 1.
export const MIGRATIONS = {
  // v1 had no achievements, day stats or live demand counters.
  1(d) {
    const progress = { ...d.progress, achievements: {} };
    const business = d.business
      ? {
        ...d.business,
        stats: { daysClosed: Math.max(0, (d.day || 1) - 1), profitableDays: 0 },
        demand: { ticks: 0, arrivals: 0 },
      }
      : null;
    return { ...d, progress, business };
  },
  // v2 had no ownership record: the running business was the only one,
  // owned on its catalogue plot with no upgrades.
  2(d) {
    const businesses = {};
    if (d.business) {
      const entry = BUSINESS_CATALOG.find(b => b.id === d.business.businessId);
      businesses[d.business.businessId] = { plotId: entry?.location.plotId || null, upgrades: [], openedDay: 1 };
    }
    return { ...d, empire: { businesses } };
  },
  // v3 had no business lifecycle: every owned business was trading from
  // the start, fully equipped and paid for by the game. It stays open with
  // all its equipment; new games buy and set up their business instead.
  3(d) {
    const businesses = {};
    for (const [id, r] of Object.entries(d.empire?.businesses || {})) {
      const entry = BUSINESS_CATALOG.find(b => b.id === id);
      businesses[id] = {
        ...r,
        status: 'operational',
        purchasedDay: isNum(r.openedDay) ? r.openedDay : 1,
        equipment: (entry?.equipment || []).map(e => e.id),
        costs: { purchaseCents: 0, setupCents: 0, upgradesCents: 0 },
      };
    }
    const plots = { ...(d.world?.plots || {}) };
    for (const r of Object.values(businesses)) if (r.plotId) plots[r.plotId] = 'owned';
    return { ...d, world: { ...d.world, plots }, empire: { businesses, log: [] } };
  },
  // v4 had no premises levels: every business was the level it was bought at.
  4(d) {
    const businesses = {};
    for (const [id, r] of Object.entries(d.empire?.businesses || {})) {
      businesses[id] = { ...r, level: 1, costs: { ...(r.costs || {}), premisesCents: 0 } };
    }
    return { ...d, empire: { ...d.empire, businesses } };
  },
  // v5 had one business ledger and no staff employer: every hire worked
  // for that business.
  5(d) {
    const employer = d.business?.businessId || null;
    const staff = (Array.isArray(d.staff) ? d.staff : []).map(s => (isObj(s) ? { ...s, businessId: s.businessId || employer } : s));
    return { ...d, staff, ledgers: {} };
  },
  // v6 booked each day's running costs as one amount and kept no history.
  // Days already closed stay as they were; the record starts now.
  6(d) {
    const withHistory = (L) => (isObj(L) ? { ...L, history: [] } : L);
    const ledgers = {};
    for (const [id, L] of Object.entries(isObj(d.ledgers) ? d.ledgers : {})) ledgers[id] = withHistory(L);
    return { ...d, business: withHistory(d.business), ledgers };
  },
  // v7 sold everything at the catalogue price.
  7(d) {
    const withPrices = (L) => (isObj(L) ? { ...L, prices: {} } : L);
    const ledgers = {};
    for (const [id, L] of Object.entries(isObj(d.ledgers) ? d.ledgers : {})) ledgers[id] = withPrices(L);
    return { ...d, business: withPrices(d.business), ledgers };
  },
  // v8 had no equipment wear: everything owned is in good order.
  8(d) {
    const businesses = {};
    for (const [id, r] of Object.entries(isObj(d.empire?.businesses) ? d.empire.businesses : {})) {
      businesses[id] = isObj(r) ? { ...r, condition: {} } : r;
    }
    return isObj(d.empire) ? { ...d, empire: { ...d.empire, businesses } } : d;
  },
  // v9 had no stock spoilage batches: normalisers seed fresh batches for held stock.
  9(d) {
    return d;
  },
  // v10 had no unpaidDays on staff: defaults to 0 on load.
  10(d) {
    return d;
  },
  // v11 kept no hire day; staff hired before keep working with an unknown
  // start day. Roles are unchanged: the spaza's shop assistant is still a
  // shop assistant under the workforce roles.
  11(d) {
    const staff = Array.isArray(d.staff) ? d.staff.map(s => (isObj(s) ? { ...s, hiredDay: null } : s)) : d.staff;
    return { ...d, staff };
  },
  // v12 had no automation: no tier bought, default limits.
  12(d) {
    const empire = isObj(d.empire) ? { ...d.empire, automation: emptyAutomation() } : d.empire;
    return { ...d, empire };
  },
  // v13 had no arrears or township loan: nothing owed. Debt from the office
  // loan dialog becomes a township loan for the same amount with no fee,
  // repaid over the usual instalments.
  13(d) {
    if (!isObj(d.empire)) return d;
    const debtCents = isNum(d.debt) && d.debt > 0 ? Math.round(d.debt * 100) : 0;
    const loan = debtCents > 0 ? { ...newLoan(debtCents, isNum(d.day) ? d.day : 1), feeCents: 0 } : null;
    if (loan) loan.instalmentCents = Math.ceil(debtCents / DISTRESS.loan.instalments);
    return { ...d, debt: debtCents > 0 ? 0 : d.debt, empire: { ...d.empire, loan, distress: { bankruptDays: 0 } } };
  },
  // v14 auto-ordered stock only with Smart Operations automation, at the
  // businesses it covered. Daily Auto-Stock is switched on per business:
  // those businesses keep auto-ordering, every other one starts with it off.
  14(d) {
    if (!isObj(d.empire)) return d;
    const auto = isObj(d.empire.automation) ? d.empire.automation : null;
    const owned = Object.keys(isObj(d.empire.businesses) ? d.empire.businesses : {});
    const enabled = {};
    if (auto && auto.on !== false && (auto.tier || 0) >= 2) {
      const ids = (auto.tier || 0) >= 4 ? owned
        : typeof auto.branch === 'string' && owned.includes(auto.branch) ? [auto.branch] : owned.slice(0, 1);
      for (const id of ids) enabled[id] = true;
    }
    if (!Object.keys(enabled).length) return d;
    const proc = isObj(d.empire.procurement) ? d.empire.procurement : {};
    return { ...d, empire: { ...d.empire, procurement: { ...proc, enabled: { ...enabled, ...(isObj(proc.enabled) ? proc.enabled : {}) } } } };
  },
};

export function migrate(data, fromVersion) {
  let d = data;
  for (let v = fromVersion; v < SAVE_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`no migration from v${v}`);
    d = step(d);
  }
  return d;
}


// Shape check for the current version; returns a list of problems.
export function validateData(d) {
  const errors = [];
  const need = (ok, what) => { if (!ok) errors.push(what); };
  need(isObj(d), 'data');
  if (!isObj(d)) return errors;
  need(typeof d.companyType === 'string' && d.companyType.length > 0, 'companyType');
  for (const k of ['money', 'totalRevenue', 'reputation', 'day', 'dayTicks', 'debt']) need(isNum(d[k]), k);
  need(d.day >= 1, 'day');

  const b = d.business;
  if (b !== null) {
    need(isObj(b) && isObj(b.products), 'business.products');
    if (isObj(b) && isObj(b.products)) {
      for (const [id, p] of Object.entries(b.products)) {
        need(isObj(p) && [p.shelf, p.store, p.avgCostCents].every(n => Number.isInteger(n) && n >= 0), `business.products.${id}`);
      }
      for (const k of ['today', 'lifetime']) need(isObj(b[k]) && isNum(b[k].revenueCents) && isNum(b[k].sales), `business.${k}`);
      need(Number.isInteger(b.nextTxId) && b.nextTxId >= 1, 'business.nextTxId');
      need(isObj(b.stats) && isObj(b.demand), 'business.stats');
    }
  }

  need(isObj(d.ledgers), 'ledgers');
  for (const [id, L] of Object.entries(isObj(d.ledgers) ? d.ledgers : {})) {
    need(isObj(L) && L.kind === 'food' && isObj(L.ingredients), `ledgers.${id}`);
    if (!isObj(L) || !isObj(L.ingredients)) continue;
    for (const [gid, g] of Object.entries(L.ingredients)) {
      need(isObj(g) && Number.isInteger(g.store) && g.store >= 0 && isNum(g.avgCostCents) && g.avgCostCents >= 0, `ledgers.${id}.ingredients.${gid}`);
    }
    for (const k of ['today', 'lifetime']) need(isObj(L[k]) && isNum(L[k].revenueCents) && isNum(L[k].sales), `ledgers.${id}.${k}`);
    need(Number.isInteger(L.nextTxId) && L.nextTxId >= 1, `ledgers.${id}.nextTxId`);
  }

  const p = d.progress;
  need(isObj(p) && isNum(p.bonusXp) && isStrArray(p.completed) && isStrArray(p.claimed) && isObj(p.achievements), 'progress');
  need(Array.isArray(d.staff), 'staff');
  need(isObj(d.world) && isObj(d.world.plots) && isStrArray(d.world.expansions), 'world');
  const e = d.empire;
  need(isObj(e) && isObj(e.businesses) && Array.isArray(e.log)
    && Object.values(e.businesses).every(r => isObj(r) && isStrArray(r.upgrades) && isStrArray(r.equipment)
      && BUSINESS_STATUSES.includes(r.status)), 'empire');
  return errors;
}

const BUSINESS_STATUSES = ['setup', 'operational', 'closed'];
const LOG_MAX = 100;
const DAY_FIELDS = ['revenueCents', 'cogsCents', 'purchasesCents', 'capitalCents', 'maintenanceCents', 'wasteCents', 'sales', 'unitsSold', 'failedSales', 'lostSales'];
const LOST_REASONS = ['nothing', 'too_dear', 'just_looking', 'walk_out', 'impatient'];
const count = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const cents = (x) => (Number.isFinite(x) ? Math.round(x) : 0);

// Lost sales by reason (today.lostBy); only known reasons, counts only.
function cleanLostBy(raw, reasons) {
  if (!isObj(raw)) return null;
  const out = {};
  for (const k of reasons) if (count(raw[k]) > 0) out[k] = count(raw[k]);
  return out;
}

// Open time an item had stock (inStock); dropped when it cannot be right,
// and counting starts again.
function cleanInStock(raw, used) {
  if (!isObj(raw) || !Number.isFinite(raw.ticks) || raw.ticks < 0) return null;
  if (!Number.isInteger(raw.from) || raw.from < 0 || raw.from > used) return null;
  return { ticks: Math.round(raw.ticks * 10) / 10, from: raw.from };
}

// Staff time while open by role (today.work); busy never above staff time.
function cleanWork(raw) {
  if (!isObj(raw)) return null;
  const out = {};
  const ticks = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x * 10) / 10 : 0);
  for (const [role, w] of Object.entries(raw)) {
    if (!/^[a-z0-9_]{1,40}$/.test(role) || !isObj(w)) continue;
    const staffTicks = ticks(w.staffTicks);
    if (staffTicks > 0) out[role] = { staffTicks, busyTicks: Math.min(staffTicks, ticks(w.busyTicks)) };
  }
  return out;
}

function cleanDay(d) {
  const out = {};
  for (const k of DAY_FIELDS) out[k] = k.endsWith('Cents') ? cents(d?.[k]) : count(d?.[k]);
  const lostBy = cleanLostBy(d?.lostBy, LOST_REASONS);
  if (lostBy) out.lostBy = lostBy;
  const work = cleanWork(d?.work);
  if (work) out.work = work;
  return out;
}

// What a business could not pay at its day close (distress.js noteUnpaid).
function cleanUnpaid(u) {
  if (!isObj(u)) return null;
  return { billsCents: Math.max(0, cents(u.billsCents)), owedCents: Math.max(0, cents(u.owedCents)), wagesUnpaid: u.wagesUnpaid === true };
}

// Operating cost lines (inventory.js COST_LINES); null when the day was
// closed before costs were itemised.
const COST_LINES = ['wagesCents', 'rentCents', 'utilitiesCents', 'upkeepCents', 'maintenanceCents'];
function cleanCosts(c) {
  if (!isObj(c)) return null;
  const out = {};
  for (const k of COST_LINES) out[k] = Math.max(0, cents(c[k]));
  return out;
}

const HISTORY_CENTS = ['revenueCents', 'cogsCents', 'grossCents', ...COST_LINES, 'expensesCents', 'netCents',
  'purchasesCents', 'capitalCents', 'wasteCents'];
function cleanHistory(h) {
  return (Array.isArray(h) ? h : []).filter(isObj).slice(-FINANCE.historyDays).map(x => {
    const out = { day: isNum(x.day) ? x.day : null };
    for (const k of HISTORY_CENTS) out[k] = cents(x[k]);
    out.sales = count(x.sales);
    out.lostSales = count(x.lostSales);
    return out;
  });
}

function cleanClosedDay(y, clean) {
  if (!isObj(y)) return null;
  const out = {
    ...clean(y), costs: cleanCosts(y.costs),
    expensesCents: cents(y.expensesCents), grossCents: cents(y.grossCents), netCents: cents(y.netCents),
  };
  const unpaid = cleanUnpaid(y.unpaid);
  if (unpaid) out.unpaid = unpaid;
  return out;
}

// Condition (0-100) of owned equipment only; missing means 100.
function cleanCondition(equipment, raw) {
  const out = {};
  for (const id of equipment) {
    const v = raw?.[id];
    if (isNum(v)) out[id] = Math.max(0, Math.min(100, v));
  }
  return out;
}

// Fits a saved ownership record to the current catalogue: unknown
// businesses and upgrades are dropped, and an upgrade whose prerequisite
// is missing is dropped with it.
export function normaliseEmpire(e) {
  const businesses = {};
  for (const [id, r] of Object.entries(e?.businesses || {})) {
    const entry = BUSINESS_CATALOG.find(b => b.id === id);
    if (!entry) continue;
    const upgrades = [];
    for (const u of entry.upgrades || []) {
      if (r.upgrades.includes(u.id) && (!u.requires || upgrades.includes(u.requires))) upgrades.push(u.id);
    }
    const equipment = (entry.equipment || []).map(x => x.id).filter(x => r.equipment?.includes(x));
    const levels = (entry.premises || []).map(p => p.level);
    const c = r.costs || {};
    businesses[id] = {
      plotId: typeof r.plotId === 'string' ? r.plotId : entry.location.plotId,
      status: BUSINESS_STATUSES.includes(r.status) ? r.status : 'setup',
      purchasedDay: isNum(r.purchasedDay) ? r.purchasedDay : 1,
      openedDay: isNum(r.openedDay) ? r.openedDay : null,
      level: levels.includes(r.level) ? r.level : 1,
      upgrades,
      equipment,
      condition: cleanCondition(equipment, r.condition),
      costs: {
        purchaseCents: cents(c.purchaseCents), setupCents: cents(c.setupCents),
        upgradesCents: cents(c.upgradesCents), premisesCents: cents(c.premisesCents),
      },
      arrears: cleanArrears(r.arrears),
      arrearsDays: count(r.arrearsDays),
      closedFor: r.closedFor === 'arrears' && r.status === 'closed' ? 'arrears' : null,
      arrearsPaidToday: cleanArrears(r.arrearsPaidToday),
    };
    // Builders still working on the premises when the game was saved.
    if (count(r.buildTicksLeft) > 0) businesses[id].buildTicksLeft = count(r.buildTicksLeft);
  }
  const log = (Array.isArray(e?.log) ? e.log : [])
    .filter(t => isObj(t) && isNum(t.day) && typeof t.kind === 'string')
    .slice(-LOG_MAX)
    .map(t => ({
      day: t.day,
      businessId: typeof t.businessId === 'string' ? t.businessId : null,
      kind: t.kind,
      amountCents: cents(t.amountCents),
      label: typeof t.label === 'string' ? t.label : '',
    }));
  return {
    businesses, log, automation: normaliseAutomation(e?.automation, businesses),
    loan: cleanLoan(e?.loan),
    distress: { bankruptDays: count(e?.distress?.bankruptDays) },
    procurement: normaliseProcurement(e?.procurement, businesses),
    milestones: normaliseMilestones(e?.milestones, businesses,
      id => (BUSINESS_CATALOG.find(b => b.id === id)?.premises || []).map(p => p.level)),
  };
}

function cleanArrears(a) {
  const out = emptyArrears();
  for (const k of ARREARS_LINES) out[k] = Math.max(0, cents(a?.[k]));
  return out;
}

// A loan with nothing left to pay is dropped.
function cleanLoan(l) {
  if (!isObj(l) || !isNum(l.principalCents) || l.principalCents <= 0) return null;
  const pos = (x) => Math.max(0, cents(x));
  const loan = {
    principalCents: pos(l.principalCents), feeCents: pos(l.feeCents), lateFeesCents: pos(l.lateFeesCents),
    paidCents: pos(l.paidCents), instalmentCents: Math.max(1, pos(l.instalmentCents)), dueCents: pos(l.dueCents),
    nextDueDay: isNum(l.nextDueDay) ? l.nextDueDay : 1, takenDay: isNum(l.takenDay) ? l.takenDay : 1, missed: count(l.missed),
  };
  return loanOwedCents(loan) > 0 ? loan : null;
}

// Tier within the catalogue, limits not negative, the branch an owned
// business, and vacancies only for owned businesses.
export function normaliseAutomation(a, businesses = {}) {
  const base = emptyAutomation();
  if (!isObj(a)) return base;
  const tier = Number.isInteger(a.tier) ? Math.max(0, Math.min(AUTOMATION.tiers.length, a.tier)) : 0;
  const last = isObj(a.last) && isNum(a.last.day) ? {
    day: a.last.day,
    businesses: isStrArray(a.last.businesses) ? a.last.businesses : [],
    actions: isStrArray(a.last.actions) ? a.last.actions.slice(0, 50) : [],
    spentCents: cents(a.last.spentCents),
    wagesCents: cents(a.last.wagesCents),
    heldBack: a.last.heldBack === 'budget' || a.last.heldBack === 'reserve' ? a.last.heldBack : null,
  } : null;
  return {
    tier,
    on: typeof a.on === 'boolean' ? a.on : true,
    budgetCents: isNum(a.budgetCents) && a.budgetCents >= 0 ? Math.round(a.budgetCents) : base.budgetCents,
    reserveCents: isNum(a.reserveCents) && a.reserveCents >= 0 ? Math.round(a.reserveCents) : base.reserveCents,
    branch: typeof a.branch === 'string' && businesses[a.branch] ? a.branch : null,
    vacancies: (Array.isArray(a.vacancies) ? a.vacancies : [])
      .filter(v => isObj(v) && businesses[v.businessId] && typeof v.roleKey === 'string' && isNum(v.day))
      .slice(-AUTOMATION.maxVacancies)
      .map(v => ({ businessId: v.businessId, roleKey: v.roleKey, day: v.day, name: typeof v.name === 'string' ? v.name : null })),
    last,
  };
}

// Fits a saved ledger to the current catalogue (`def` from business-config):
// new products start empty, removed products are dropped, a shelf over its
// capacity spills into the storeroom, and missing counters start at zero.
export function normaliseBusiness(def, b) {
  const products = {};
  for (const p of def.allProducts || def.products) {
    const s = b.products?.[p.id];
    const shelf = count(s?.shelf);
    const onShelf = Math.min(shelf, p.shelfCap);
    const store = count(s?.store) + (shelf - onShelf);
    const avgCostCents = s?.avgCostCents > 0 ? Math.round(s.avgCostCents) : Math.round(p.wholesale * 100);
    products[p.id] = {
      shelf: onShelf,
      store,
      avgCostCents,
      soldTotal: count(s?.soldTotal),
      warned: typeof s?.warned === 'string' ? s.warned : '',
      batches: syncBatches(s?.batches, onShelf + store, p.shelfLifeDays, avgCostCents),
    };
    for (const k of PRODUCT_BOOK_FIELDS) products[p.id][k] = count(s?.[k]);
    const inStock = cleanInStock(s?.inStock, products[p.id].soldTotal);
    if (inStock) products[p.id].inStock = inStock;
  }
  const yesterday = cleanClosedDay(b.yesterday, cleanDay);
  const lost = {};
  for (const k of LOST_REASONS) lost[k] = count(b.customerStats?.lost?.[k]);
  return {
    businessId: def.id,
    products,
    today: cleanDay(b.today),
    yesterday,
    lifetime: cleanDay(b.lifetime),
    history: cleanHistory(b.history),
    prices: cleanPrices(def, b.prices),
    autoRestock: !!b.autoRestock,
    recentTx: Array.isArray(b.recentTx) ? b.recentTx.filter(t => typeof t === 'string').slice(-200) : [],
    nextTxId: Math.max(1, count(b.nextTxId)),
    openingStockCents: cents(b.openingStockCents),
    customerStats: { arrived: count(b.customerStats?.arrived), paid: count(b.customerStats?.paid), lost },
    stats: {
      daysClosed: count(b.stats?.daysClosed),
      profitableDays: count(b.stats?.profitableDays),
      expensesCents: cents(b.stats?.expensesCents),
      costs: cleanCosts(b.stats?.costs),
    },
    demand: { ticks: Math.max(0, Number(b.demand?.ticks) || 0), arrivals: count(b.demand?.arrivals) },
  };
}

const FOOD_DAY_FIELDS = ['revenueCents', 'cogsCents', 'purchasesCents', 'capitalCents', 'maintenanceCents', 'wasteCents', 'sales', 'unitsSold',
  'ordersCooked', 'failedSales', 'lostSales'];
const FOOD_LOST_REASONS = ['out_of_stock', 'budget', 'not_on_menu', 'impatient', 'closed'];

function cleanFoodDay(d) {
  const out = {};
  for (const k of FOOD_DAY_FIELDS) out[k] = k.endsWith('Cents') ? cents(d?.[k]) : count(d?.[k]);
  const lostBy = cleanLostBy(d?.lostBy, FOOD_LOST_REASONS);
  if (lostBy) out.lostBy = lostBy;
  const work = cleanWork(d?.work);
  if (work) out.work = work;
  return out;
}

// Fits a saved food ledger (kitchen.js) to the current definition: new
// ingredients and menu items start empty, removed ones are dropped, and
// missing counters start at zero.
export function normaliseFoodLedger(def, id, L) {
  const ingredients = {};
  for (const g of def.allIngredients || def.ingredients) {
    const s = L.ingredients?.[g.id];
    const store = count(s?.store);
    const avgCostCents = s?.avgCostCents > 0 ? Math.round(s.avgCostCents) : Math.round(g.unitCost * 100);
    ingredients[g.id] = {
      store,
      avgCostCents,
      usedTotal: count(s?.usedTotal),
      warned: typeof s?.warned === 'string' ? s.warned : '',
      batches: syncBatches(s?.batches, store, g.shelfLifeDays, avgCostCents),
    };
    const inStock = cleanInStock(s?.inStock, ingredients[g.id].usedTotal);
    if (inStock) ingredients[g.id].inStock = inStock;
  }
  const menu = {};
  for (const m of def.allMenu || def.menu) menu[m.id] = { soldTotal: count(L.menu?.[m.id]?.soldTotal) };
  const y = L.yesterday;
  const lost = {};
  for (const k of FOOD_LOST_REASONS) lost[k] = count(L.customerStats?.lost?.[k]);
  return {
    businessId: id,
    kind: 'food',
    ingredients,
    menu,
    today: cleanFoodDay(L.today),
    yesterday: cleanClosedDay(y, cleanFoodDay),
    lifetime: cleanFoodDay(L.lifetime),
    history: cleanHistory(L.history),
    prices: cleanPrices(def, L.prices),
    recentTx: Array.isArray(L.recentTx) ? L.recentTx.filter(t => typeof t === 'string').slice(-200) : [],
    nextTxId: Math.max(1, count(L.nextTxId)),
    customerStats: { arrived: count(L.customerStats?.arrived), served: count(L.customerStats?.served), lost },
    stats: {
      daysClosed: count(L.stats?.daysClosed),
      profitableDays: count(L.stats?.profitableDays),
      expensesCents: cents(L.stats?.expensesCents),
      costs: cleanCosts(L.stats?.costs),
    },
    demand: { ticks: Math.max(0, Number(L.demand?.ticks) || 0), arrivals: count(L.demand?.arrivals) },
  };
}

// Returns { ok: true, save, migratedFrom } or { ok: false, reason } where
// reason is 'missing', 'corrupt', 'too_new' or 'invalid'.
export function decodeSave(text) {
  if (typeof text !== 'string' || text.length === 0) return { ok: false, reason: 'missing' };
  let env;
  try { env = JSON.parse(text); } catch { return { ok: false, reason: 'corrupt' }; }
  if (!isObj(env) || env.format !== SAVE_FORMAT || !isObj(env.data)) return { ok: false, reason: 'corrupt' };
  if (env.checksum !== checksum(JSON.stringify(env.data))) return { ok: false, reason: 'corrupt' };
  if (!Number.isInteger(env.version) || env.version < 1) return { ok: false, reason: 'corrupt' };
  if (env.version > SAVE_VERSION) return { ok: false, reason: 'too_new' };

  let data;
  try { data = migrate(env.data, env.version); } catch { return { ok: false, reason: 'invalid' }; }
  if (validateData(data).length > 0) return { ok: false, reason: 'invalid' };
  return {
    ok: true,
    migratedFrom: env.version < SAVE_VERSION ? env.version : null,
    save: {
      version: SAVE_VERSION,
      savedAt: isNum(env.savedAt) ? env.savedAt : 0,
      lastActiveAt: isNum(env.lastActiveAt) ? env.lastActiveAt : (isNum(env.savedAt) ? env.savedAt : 0),
      sessionId: typeof env.sessionId === 'string' ? env.sessionId : '',
      data,
    },
  };
}

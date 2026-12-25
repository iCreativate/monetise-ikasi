// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — One owned business
// ═══════════════════════════════════════════════════════════════
// Before opening: the setup checklist (equipment, opening stock, staff)
// and the Open button. Once open: today's and yesterday's trading, stock
// alerts and temporary closing. Always: what the business cost and earned.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { getDashboard, formatCents } from '../../business.js';
import { isFoodBusiness, getFoodDashboard } from '../../food.js';
import { getCatalogEntry, premisesLevels } from '../../business-registry.js';
import { getPortfolio, checkPremisesUpgrade } from '../../empire.js';
import { businessHistory, COST_LINES } from '../../finance.js';
import { FINANCE } from '../../business-config.js';
import {
  buyEquipment, checkEquipmentPurchase, checkHire, openBusiness, closeBusiness, checkOpen,
} from '../../ownership.js';
import { equipmentList, checkService, serviceEquipment } from '../../equipment.js';
import { lowCashWarning } from '../../payroll.js';
import { calculateDailyCosts } from '../../economy.js';
import { toCents } from '../../inventory.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import {
  el, button, card, chip, section, statGrid, keyValueList, progressBar, setText, fill, confirmDialog,
} from '../ui-kit.js';
import { businessArt, STATUS_TONE } from './opportunity.js';
import { openPanel } from '../sheet.js';
import { focusTiles } from './focus.js';
import { arrearsLine, confirmPayArrears, payLabel } from './distress-ui.js';
import { confirmSellEquipment, openSellStockDialog } from './resale-ui.js';
import { confirmHire, confirmPurchase, wearLine } from './decision-ui.js';
import { wearEstimate } from '../../decisions.js';
import { checkSellEquipment } from '../../resale.js';
import { confirmPremisesUpgrade, requirementText } from './growth.js';
import { upgradeReady } from '../../milestones.js';

const S = GAME_UI.strings.business;
const B = GAME_UI.strings.businesses;
const E = GAME_UI.strings.equipment;
const A = GAME_UI.art;

let r = null;

function signedMoney(node, cents) {
  setText(node, formatCents(cents));
  node.classList.toggle('neg', cents < 0);
  node.classList.toggle('pos', cents > 0);
}

function row() {
  return getPortfolio().find(x => x.id === r?.id) || null;
}

function reportShortfall(check) {
  if (check.reason === 'cant_afford') showToast(fill(S.cantAfford, { short: formatMoney(check.shortfall) }), { kind: 'warning' });
}

async function buyEquipmentConfirmed(equipmentId) {
  const check = checkEquipmentPurchase(r.id, equipmentId);
  if (!check.ok) { reportShortfall(check); return; }
  const eq = check.equipment;
  const D = GAME_UI.strings.decide;
  const ok = await confirmPurchase({
    title: fill(D.equipTitle, { item: eq.name.toLowerCase() }),
    intro: fill(D.equipBody, { amount: formatMoney(eq.cost) }),
    costRands: eq.cost,
    confirmLabel: fill(S.buy, { amount: formatMoney(eq.cost) }),
    art: A.upgrade,
  });
  if (!ok) return;
  const res = buyEquipment(r.id, equipmentId);
  if (res.ok) showToast(fill(S.equipmentBought, { name: res.equipment.name, amount: formatMoney(res.equipment.cost) }));
  else reportShortfall(res);
}

// Food businesses keep their stock in the kitchen; shops in the inventory.
function openStock() {
  if (r.food) openPanel('kitchen', r.id, { push: true });
  else openPanel('inventory');
}

function build(view, entry) {
  view.replaceChildren();
  r.steps = {};
  r.food = isFoodBusiness(entry.id);
  r.service = entry.model === 'service';

  const hero = card({ art: businessArt(entry), title: entry.name, sub: entry.tagline, cls: 'mi-hero' });
  r.chip = chip('', 'neutral');
  hero.tail.append(r.chip);
  view.append(hero.root);

  r.arrearsRow = el('div', 'mi-alert-row warn');
  r.arrearsText = el('span', 'mi-alert-text');
  r.arrearsPay = button('', { variant: 'orange', small: true, onClick: () => confirmPayArrears(r.id) });
  r.arrearsRow.append(r.arrearsText, r.arrearsPay);
  r.arrearsRow.hidden = true;
  view.append(r.arrearsRow);

  // ── Setup ──
  r.setupRoot = el('div');
  r.setupRoot.append(section(S.setup), el('div', 'mi-note', S.setupIntro));
  const first = row();
  for (const step of first.setup.steps) {
    if (step.type === 'equipment') {
      const c = card({ art: A.upgrade, title: step.name, sub: formatMoney(step.cost), cls: 'mi-site' });
      const btn = button(fill(S.buy, { amount: formatMoney(step.cost) }), {
        variant: 'green', small: true,
        onClick: () => buyEquipmentConfirmed(step.id),
      });
      c.tail.append(btn);
      r.setupRoot.append(c.root);
      r.steps[`equipment:${step.id}`] = { c, btn };
    } else if (step.type === 'stock') {
      const c = card({ art: A.chest, title: fill(r.service ? S.supplyStep : r.food ? S.ingredientStep : S.stockStep, { need: formatMoney(step.need) }), cls: 'mi-site' });
      const btn = button(r.service ? S.supplyButton : r.food ? S.ingredientButton : S.stockButton, { variant: 'orange', small: true, onClick: openStock });
      c.tail.append(btn);
      r.setupRoot.append(c.root);
      r.steps.stock = { c, btn };
    } else if (step.type === 'staff') {
      const c = card({
        art: A.staff, title: fill(S.staffStep, { title: step.title.toLowerCase() }),
        sub: fill(S.staffWage, { amount: formatMoney(step.wagePerDay) }), cls: 'mi-site',
      });
      const btn = button(S.hire, {
        variant: 'green', small: true,
        onClick: async () => {
          const res = await confirmHire(r.id, step.role);
          if (res?.ok) showToast(fill(S.staffHired, { name: res.agent.name, title: step.title.toLowerCase() }));
        },
      });
      c.tail.append(btn);
      r.setupRoot.append(c.root);
      r.steps[`staff:${step.role}`] = { c, btn };
    }
  }
  view.append(r.setupRoot);

  r.openBtn = button(S.openButton, {
    variant: 'green',
    onClick: () => {
      const res = openBusiness(r.id);
      if (res.ok) showToast(fill(res.first ? S.opened : S.reopened, { name: entry.name }), { kind: 'success' });
    },
  });
  r.openReason = el('div', 'mi-note');
  view.append(r.openBtn, r.openReason);

  // ── Trading ──
  r.tradeRoot = el('div');
  r.closedNote = el('div', 'mi-alert-row warn');
  r.closedNote.append(el('span', 'mi-alert-text', S.closedNote));
  r.tradeRoot.append(r.closedNote);

  r.lowCashNote = el('div', 'mi-alert-row warn');
  r.lowCashText = el('span', 'mi-alert-text');
  r.lowCashNote.append(r.lowCashText);
  r.lowCashNote.hidden = true;
  r.tradeRoot.append(r.lowCashNote);

  const stats = statGrid([
    ['cash', B.cash, A.cashStack],
    ['stock', B.stockValue, A.chest],
    ['rep', B.reputation, A.medal],
    ['staff', B.staff, A.staff],
  ]);
  r.stats = stats.refs;
  r.tradeRoot.append(stats.root);

  const alertRow = el('div', 'mi-alert-row');
  r.lowText = el('span', 'mi-alert-text');
  const plot = TOWNSHIP_WORLD.plots.find(p => p.id === entry.location.plotId);
  alertRow.append(
    r.lowText,
    button(r.service ? S.servicesButton : r.food ? S.kitchenButton : B.manageStock, { variant: 'orange', small: true, onClick: openStock }),
    button(B.viewShop, { variant: 'cream', small: true, onClick: () => focusTiles(plot) }),
    button(GAME_UI.strings.resale.stockButton, { variant: 'cream', small: true, onClick: () => openSellStockDialog(r.id) }),
  );
  r.alertRow = alertRow;
  r.tradeRoot.append(alertRow);

  // Money in and out today, then the day's profit and loss.
  r.tradeRoot.append(section(S.moneyToday), el('div', 'mi-note', S.moneyIntro));
  const money = keyValueList([
    ['earned', S.earned], ['stock', S.stockSpent], ['capital', S.capitalSpent], ['flow', S.cashFlowToday],
    ['due', S.dueAtClose], ['cash', S.cashShared],
  ]);
  r.money = money.refs;
  r.tradeRoot.append(money.root, el('div', 'mi-note', S.cashVsProfit));

  r.tradeRoot.append(section(S.profitToday));
  const today = keyValueList([
    ['revenue', B.revenue], ['cogs', B.cogs], ['gross', S.grossProfit],
    ['wages', S.wages], ['rent', S.rent], ['utilities', S.utilities], ['upkeep', S.upkeep],
    ['maintenance', S.maintenance],
    ['net', S.netToday], ['sales', B.sales], ['lost', B.walkouts],
    ['wasted', S.wasted],
  ]);
  r.today = today.refs;
  r.tradeRoot.append(today.root, el('div', 'mi-note', S.profitNote));

  r.tradeRoot.append(section(B.yesterday));
  r.noYesterday = el('div', 'mi-note', B.noYesterday);
  const y = keyValueList([
    ['revenue', B.revenue], ['cogs', S.yesterdayCogs], ['costs', S.yesterdayCosts], ['net', B.net], ['sales', B.sales],
  ]);
  r.y = y.refs;
  r.yList = y.root;
  r.tradeRoot.append(r.noYesterday, y.root);

  // ── Products (shops) ──
  r.products = null;
  if (!r.food && !r.service) {
    r.tradeRoot.append(section(S.productsHeading), el('div', 'mi-note', S.productsNote));
    r.products = { top: el('div', 'mi-products'), thin: el('div', 'mi-products'), key: '' };
    r.tradeRoot.append(r.products.top, el('div', 'mi-row-label', S.thinHeading), r.products.thin);
  }

  // ── History ──
  r.histTitle = section(null);
  r.histLabel = el('span');
  r.trend = chip('', 'neutral');
  r.histTitle.append(r.histLabel, ' ', r.trend);
  r.histEmpty = el('div', 'mi-note', S.historyEmpty);
  r.bars = el('div', 'mi-bars');
  r.barsKey = '';
  r.trendNote = el('div', 'mi-note', fill(S.trendNote, { n: FINANCE.trendDays }));
  const hist = keyValueList([
    ['recent', fill(S.recentNet, { n: FINANCE.trendDays })], ['profitable', S.profitableDays],
    ['best', S.bestDay], ['worst', S.worstDay], ['revenue', S.periodRevenue], ['costs', S.periodCosts],
    ['stock', S.periodStock], ['capital', S.periodCapital],
  ]);
  r.hist = hist.refs;
  r.histList = hist.root;
  r.tradeRoot.append(r.histTitle, r.histEmpty, r.bars, r.trendNote, hist.root);

  // ── Equipment & maintenance ──
  r.equipRoot = el('div');
  r.equipRows = {};
  if ((entry.equipment || []).length > 0) {
    r.equipRoot.append(section(E.heading), el('div', 'mi-note', E.intro));
    for (const eq of entry.equipment) {
      const c = card({ art: A.upgrade, title: eq.name, cls: 'mi-site' });
      const bar = progressBar('green');
      const est = el('div', 'mi-note');
      c.body.append(bar.root, est);
      const tag = chip('', 'good');
      const btn = button('', {
        variant: 'orange', small: true,
        onClick: async () => {
          // A sold item is bought again from the same button.
          if (!getPortfolio().find(x => x.id === r.id)?.record.equipment.includes(eq.id)) {
            buyEquipmentConfirmed(eq.id);
            return;
          }
          const check = checkService(r.id, eq.id);
          if (!check.ok) { reportShortfall(check); return; }
          const amount = formatCents(check.costCents);
          const ok = await confirmDialog({
            title: fill(E.confirmTitle, { item: eq.name }),
            body: fill(E.confirmBody, { item: eq.name, amount }),
            confirmLabel: fill(E.service, { amount }),
            tone: 'orange',
          });
          if (!ok) return;
          const res = serviceEquipment(r.id, eq.id);
          if (res.ok) showToast(fill(E.serviced, { item: res.name, amount: res.amount }), { kind: 'success' });
          else reportShortfall(res);
        },
      });
      const sell = button('', { variant: 'cream', small: true, onClick: () => confirmSellEquipment(r.id, eq.id) });
      c.tail.append(tag, btn, sell);
      r.equipRoot.append(c.root);
      r.equipRows[eq.id] = { c, bar, est, tag, btn, sell };
    }
  }
  r.tradeRoot.append(r.equipRoot);

  r.closeBtn = button(S.closeButton, {
    variant: 'cream',
    onClick: async () => {
      const ok = await confirmDialog({
        title: fill(S.closeTitle, { name: entry.name }), body: S.closeBody,
        confirmLabel: S.closeButton, tone: 'orange',
      });
      if (ok && closeBusiness(r.id).ok) showToast(fill(S.closed, { name: entry.name }), { kind: 'warning' });
    },
  });
  r.tradeRoot.append(r.closeBtn);
  view.append(r.tradeRoot);

  // ── Premises ──
  r.premisesRoot = el('div');
  // Nothing to choose with a single premises level.
  if (premisesLevels(entry).length > 1) {
    r.premisesRoot.append(section(S.premises));
    r.premisesNow = card({ art: A.upgrade, title: '', sub: '', cls: 'mi-site' });
    r.premisesAccess = el('div', 'mi-note');
    r.premisesNext = card({ art: A.upgrade, title: '', sub: '', cls: 'mi-site' });
    r.premisesBtn = button('', {
      variant: 'green', small: true,
      onClick: () => confirmPremisesUpgrade(r.id),
    });
    r.premisesNext.tail.append(r.premisesBtn);
    r.premisesWhy = el('div', 'mi-note');
    r.premisesRoot.append(r.premisesNow.root, r.premisesAccess, r.premisesNext.root, r.premisesWhy);
  }
  r.premisesRoot.append(button(GAME_UI.strings.growth.open, {
    variant: 'blue', small: true, iconSrc: A.upgrade, onClick: () => openPanel('growth', r.id, { push: true }),
  }));
  view.append(r.premisesRoot);

  // ── Figures ──
  view.append(section(S.capitalHeading));
  const cap = keyValueList([
    ['purchase', S.capitalPurchase], ['setup', S.capitalSetup], ['upgrades', S.capitalUpgrades],
    ['premises', S.capitalPremises], ['invested', S.invested], ['value', S.value],
  ]);
  r.cap = cap.refs;
  view.append(cap.root);

  view.append(section(S.lifetimeHeading));
  const fig = keyValueList([
    ['revenue', S.revenue], ['cogs', S.lifetimeCogs], ['gross', S.lifetimeGross],
    ['wages', S.wages], ['rent', S.rent], ['utilities', S.utilities], ['upkeep', S.upkeep],
    ['maintenance', S.maintenance],
    ['earlier', S.earlierCosts], ['costs', S.lifetimeCosts], ['net', S.net],
    ['stock', S.lifetimeStock], ['employees', S.employees], ['upgrades', S.upgrades],
  ]);
  r.fig = fig.refs;
  r.earlierRow = fig.refs.earlier.parentNode;
  view.append(fig.root);
}

// A bar per closed day: profit above the line, loss below.
function drawBars(rows) {
  const last = rows[rows.length - 1];
  const key = last ? `${r.id}:${rows.length}:${last.day}:${last.netCents}` : '';
  if (key === r.barsKey) return;
  r.barsKey = key;
  const peak = Math.max(1, ...rows.map(x => Math.abs(x.netCents)));
  r.bars.replaceChildren(...rows.map(x => {
    const col = el('div', 'mi-day-col');
    const bar = el('div', `mi-day-bar ${x.netCents < 0 ? 'neg' : 'pos'}`);
    bar.style.height = `${Math.max(2, Math.round(Math.abs(x.netCents) / peak * 50))}%`;
    col.title = fill(S.barTitle, { day: x.day ?? '?', net: formatCents(x.netCents) });
    col.append(bar);
    return col;
  }));
}

function refreshHistory() {
  const h = businessHistory(r.id);
  setText(r.histLabel, fill(S.history, { n: FINANCE.historyDays }));
  r.histEmpty.hidden = h.days > 0;
  r.bars.hidden = h.days === 0;
  r.histList.hidden = h.days === 0;
  r.trendNote.hidden = !h.trend;
  r.trend.hidden = !h.trend;
  if (h.trend) {
    setText(r.trend, S.trend[h.trend]);
    r.trend.setTone(h.trend === 'up' ? 'good' : h.trend === 'down' ? 'warn' : 'neutral');
  }
  if (!h.days) return;
  drawBars(h.rows);
  signedMoney(r.hist.recent, h.recentNetCents);
  setText(r.hist.profitable, fill(S.profitableValue, { n: h.profitableDays, total: h.days }));
  signedMoney(r.hist.best, h.bestNetCents);
  signedMoney(r.hist.worst, h.worstNetCents);
  setText(r.hist.revenue, formatCents(h.totals.revenueCents));
  setText(r.hist.costs, formatCents(h.totals.expensesCents));
  setText(r.hist.stock, formatCents(h.totals.purchasesCents));
  setText(r.hist.capital, formatCents(h.totals.capitalCents));
}

// Best earners by lifetime gross profit, and items whose price leaves
// little or nothing over what the stock cost.
function refreshProducts(products) {
  const rows = products.map(x => ({ name: x.def.name, ...x.books }));
  const top = rows.filter(x => x.soldUnits > 0).sort((a, b) => b.grossCents - a.grossCents).slice(0, PRODUCT_TOP);
  const thin = rows.filter(x => x.marginPct < THIN_MARGIN_PCT).sort((a, b) => a.marginPct - b.marginPct);
  const key = top.map(x => `${x.name}:${x.grossCents}`).join('|') + '/' + thin.map(x => `${x.name}:${Math.round(x.marginPct)}`).join('|');
  if (key === r.products.key) return;
  r.products.key = key;
  r.products.top.replaceChildren(...(top.length ? top.map(x => el('div', 'mi-note', fill(S.productLine, {
    name: x.name, sold: x.soldUnits, revenue: formatCents(x.revenueCents), gross: formatCents(x.grossCents), margin: x.marginPct.toFixed(0),
  }))) : [el('div', 'mi-note', S.noProductSales)]));
  r.products.thin.replaceChildren(...(thin.length ? thin.map(x => el('div', 'mi-note mi-note-warn', fill(x.lossPerSale ? S.lossLine : S.thinLine, {
    name: x.name, price: formatCents(x.priceCents), cost: formatCents(x.unitCostCents), margin: x.marginPct.toFixed(0),
  }))) : [el('div', 'mi-note', S.noThin)]));
}

const PRODUCT_TOP = 3;
const THIN_MARGIN_PCT = 20;

function mount(view) {
  r = { view, id: null };
}

function show(id) {
  const entry = getCatalogEntry(id);
  if (!r || !entry || !getPortfolio().some(x => x.id === id)) return;
  r.id = id;
  build(r.view, entry);
}

function refreshSetup(p) {
  for (const step of p.setup.steps) {
    if (step.type === 'equipment') {
      const s = r.steps[`equipment:${step.id}`];
      const check = checkEquipmentPurchase(r.id, step.id);
      s.btn.disabled = step.done || !check.ok;
      s.btn.setLabel(step.done ? `✓ ${S.bought}` : fill(S.buy, { amount: formatMoney(step.cost) }));
      setText(s.c.sub, !step.done && check.reason === 'cant_afford'
        ? fill(S.cantAfford, { short: formatMoney(check.shortfall) }) : formatMoney(step.cost));
    } else if (step.type === 'stock') {
      const s = r.steps.stock;
      setText(s.c.sub, fill(S.stockHave, { have: formatMoney(step.have, { cents: true }), need: formatMoney(step.need) }));
      s.c.root.classList.toggle('mi-done', step.done);
    } else if (step.type === 'staff') {
      const s = r.steps[`staff:${step.role}`];
      s.btn.disabled = step.done || !checkHire(r.id, step.role).ok;
      s.btn.setLabel(step.done ? `✓ ${S.hired}` : S.hire);
    }
  }
}

function refreshTrading(p) {
  const d = r.food ? getFoodDashboard(r.id) : getDashboard();
  if (!d) return;
  setText(r.stats.cash, formatMoney(G.money));
  setText(r.stats.stock, formatCents(r.food ? d.stockCents : d.inventoryCents));
  setText(r.stats.rep, Math.round(G.reputation));
  setText(r.stats.staff, p.employees);
  const low = (r.food ? d.low : d.lowStock).length;
  setText(r.lowText, low ? fill(B.lowStock, { n: low }) : B.allStocked);
  r.alertRow.classList.toggle('warn', low > 0);

  const t = d.today;
  setText(r.money.earned, formatCents(t.revenueCents));
  setText(r.money.stock, formatCents(t.purchasesCents));
  setText(r.money.capital, formatCents(t.capitalCents || 0));
  signedMoney(r.money.flow, t.revenueCents - t.purchasesCents - (t.capitalCents || 0) - (t.costs.maintenanceCents || 0));
  if (r.products && d.products) refreshProducts(d.products);
  setText(r.money.due, formatCents(t.dueCents));
  signedMoney(r.money.cash, d.cashCents);

  setText(r.today.revenue, formatCents(t.revenueCents));
  setText(r.today.cogs, formatCents(t.cogsCents));
  signedMoney(r.today.gross, t.grossCents);
  setText(r.today.wages, formatCents(t.costs.wagesCents));
  setText(r.today.rent, formatCents(t.costs.rentCents));
  setText(r.today.utilities, formatCents(t.costs.utilitiesCents));
  setText(r.today.upkeep, formatCents(t.costs.upkeepCents));
  setText(r.today.maintenance, formatCents(t.costs.maintenanceCents || 0));
  signedMoney(r.today.net, t.netCents);
  setText(r.today.sales, t.sales);
  setText(r.today.lost, t.lostSales);
  if (r.today.wasted) setText(r.today.wasted, formatCents(t.wasteCents));

  const yd = d.yesterday;
  r.noYesterday.hidden = !!yd;
  r.yList.hidden = !yd;
  if (yd) {
    setText(r.y.revenue, formatCents(yd.revenueCents));
    setText(r.y.cogs, formatCents(yd.cogsCents));
    setText(r.y.costs, formatCents(yd.expensesCents));
    signedMoney(r.y.net, yd.netCents);
    setText(r.y.sales, yd.sales);
  }
  refreshHistory();
  refreshEquipment();
  const daily = calculateDailyCosts();
  const warn = lowCashWarning(toCents(G.money), toCents(daily));
  r.lowCashNote.hidden = !warn.low;
  if (warn.low) {
    setText(r.lowCashText, fill(GAME_UI.strings.payroll.lowCashBanner, {
      cash: formatMoney(G.money), daily: formatMoney(daily),
    }));
  }
}

const EQUIP_TONE = { good: 'good', worn: 'warn', broken: 'bad' };
const BAR_TONE = { good: 'green', worn: 'orange', broken: 'red' };

function refreshEquipment() {
  const list = equipmentList(r.id);
  const byId = new Map(list.map(x => [x.id, x]));
  const R = GAME_UI.strings.resale;
  for (const [id, row] of Object.entries(r.equipRows)) {
    const item = byId.get(id);
    row.bar.root.hidden = !item;
    row.sell.hidden = !item;
    const est = item ? wearEstimate(r.id, id) : null;
    const line = wearLine(est);
    row.est.hidden = !line;
    setText(row.est, line);
    row.est.classList.toggle('mi-note-warn', !!est && est.daysToBroken <= 3);
    if (!item) {
      // Sold back: the card stays so it can be bought again.
      const eq = getCatalogEntry(r.id)?.equipment?.find(e => e.id === id);
      row.tag.setTone('bad');
      setText(row.tag, R.missingTag);
      row.btn.disabled = G.money < (eq?.cost || 0);
      row.btn.setLabel(fill(R.buyButton, { amount: formatMoney(eq?.cost || 0) }));
      continue;
    }
    const sale = checkSellEquipment(r.id, id);
    row.sell.setLabel(fill(R.sellButton, { amount: formatCents(sale.valueCents || 0) }));
    const pct = Math.round(item.condition);
    row.bar.tone(BAR_TONE[item.status]);
    row.bar.set(item.condition / 100, fill(E.condition, { pct }));
    row.tag.setTone(EQUIP_TONE[item.status]);
    setText(row.tag, E.status[item.status]);
    const check = checkService(r.id, id);
    row.btn.disabled = !check.ok;
    row.btn.setLabel(item.serviceCents > 0 ? fill(E.service, { amount: formatCents(item.serviceCents) }) : E.goodButton);
  }
}

function refreshPremises(p) {
  if (!r.premisesNow || !p.premises) return;
  const now = p.premises;
  setText(r.premisesNow.title, now.title);
  setText(r.premisesNow.sub, fill(S.premisesLevel, { level: now.level, max: premisesLevels(p.entry).length }));
  setText(r.premisesAccess, S.access[now.access] || '');
  const check = checkPremisesUpgrade(r.id);
  const next = check.next;
  r.premisesNext.root.hidden = !next;
  if (next) {
    setText(r.premisesNext.title, fill(S.premisesNext, { title: next.title }));
    const upkeep = next.effects?.upkeepPerDay ? ` ${fill(S.premisesUpkeep, { amount: formatMoney(next.effects.upkeepPerDay) })}` : '';
    setText(r.premisesNext.sub, `${next.text}${upkeep}`);
    r.premisesBtn.setLabel(fill(S.premisesUpgrade, { amount: formatMoney(next.cost) }));
    r.premisesBtn.disabled = !check.ok;
  }
  let why = '';
  if (check.reason === 'max_level') why = S.premisesMax;
  else if (check.reason === 'not_opened') why = S.premisesNotOpened;
  else if (check.reason === 'locked') {
    const unmet = check.requirements.items.filter(i => !i.met).map(i => requirementText(i, p.entry));
    if (unmet.length) why = fill(S.premisesNeedsAll, { list: unmet.join(' · ') });
  } else if (check.reason === 'cant_afford') why = fill(S.cantAfford, { short: formatMoney(check.shortfall) });
  const ready = !!upgradeReady(r.id);
  r.premisesNext.root.classList.toggle('mi-upgrade-ready', ready);
  if (ready) why = why ? `${GAME_UI.strings.growth.available} ${why}` : GAME_UI.strings.growth.available;
  r.premisesWhy.hidden = !why;
  setText(r.premisesWhy, why);
}

function refresh() {
  const p = row();
  if (!r?.id || !p) return;
  refreshPremises(p);
  r.chip.setTone(STATUS_TONE[p.status]);
  const byLandlord = p.record.closedFor === 'arrears';
  setText(r.chip, B.status[byLandlord ? 'closed_arrears' : p.status]);
  const owedLine = arrearsLine(r.id, p.record);
  r.arrearsRow.hidden = !owedLine;
  if (owedLine) {
    r.arrearsRow.classList.toggle('bad', byLandlord);
    setText(r.arrearsText, owedLine);
    r.arrearsPay.setLabel(payLabel(r.id));
    r.arrearsPay.disabled = G.money <= 0;
  }

  const opened = p.record.openedDay != null;
  r.setupRoot.hidden = opened;
  if (!opened) refreshSetup(p);
  r.tradeRoot.hidden = !opened;
  if (opened) refreshTrading(p);
  r.closedNote.hidden = p.status !== 'closed' || byLandlord;
  r.closeBtn.hidden = p.status !== 'operational';

  const open = checkOpen(r.id);
  const canOpen = open.ok;
  r.openBtn.hidden = p.status === 'operational';
  r.openBtn.disabled = !canOpen;
  r.openBtn.setLabel(p.status === 'closed' ? S.reopenButton : S.openButton);
  r.openReason.hidden = canOpen || p.status === 'operational';
  setText(r.openReason, byLandlord ? GAME_UI.strings.distress.reopenAfterPaying
    : open.reason === 'needs_equipment' ? fill(GAME_UI.strings.resale.needsEquipment, { items: open.missing.map(s => s.name.toLowerCase()).join(', ') })
    : S.notReady);

  setText(r.cap.purchase, formatCents(p.capital.purchaseCents));
  setText(r.cap.setup, formatCents(p.capital.setupCents));
  setText(r.cap.upgrades, formatCents(p.capital.upgradesCents));
  setText(r.cap.premises, formatCents(p.capital.premisesCents));
  setText(r.cap.invested, formatCents(p.investedCents));
  setText(r.cap.value, formatCents(p.valueCents));

  const lines = p.costs || {};
  let itemised = 0;
  for (const k of COST_LINES) itemised += lines[k] || 0;
  // Saves from before costs were itemised carry one lump for those days.
  const earlier = Math.max(0, p.opexCents - itemised);
  setText(r.fig.revenue, formatCents(p.revenueCents));
  setText(r.fig.cogs, formatCents(p.cogsCents));
  signedMoney(r.fig.gross, p.revenueCents - p.cogsCents);
  setText(r.fig.wages, formatCents(lines.wagesCents || 0));
  setText(r.fig.rent, formatCents(lines.rentCents || 0));
  setText(r.fig.utilities, formatCents(lines.utilitiesCents || 0));
  setText(r.fig.upkeep, formatCents(lines.upkeepCents || 0));
  setText(r.fig.maintenance, formatCents(lines.maintenanceCents || 0));
  r.earlierRow.hidden = earlier === 0;
  setText(r.fig.earlier, formatCents(earlier));
  setText(r.fig.costs, formatCents(p.opexCents));
  signedMoney(r.fig.net, p.netCents);
  setText(r.fig.stock, formatCents(p.stockBoughtCents));
  setText(r.fig.employees, p.employees);
  setText(r.fig.upgrades, fill(S.upgradesValue, { n: p.upgrades, total: p.upgradesTotal }));
}

export const businessPanel = {
  id: 'business',
  nav: 'businesses',
  title: S.title,
  subtitle: () => getCatalogEntry(r?.id)?.name || '',
  icon: () => GAME_UI.nav.find(n => n.id === 'businesses').icon,
  mount,
  show,
  refresh,
};

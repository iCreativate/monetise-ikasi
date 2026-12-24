// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Idle income: trading while the player is away
// ═══════════════════════════════════════════════════════════════
// Pure module (no G, no DOM) so it can be tested in Node.
//
// Nothing here pays a flat amount. Time away becomes game time, game time
// becomes customers (at each business's own measured arrival rate), and
// every customer goes through the same decision and the same all-or-nothing
// sale as a live customer: no stock, no sale. Wages and rent are charged
// for every day that closes. Each open business is a trader on one shared
// clock. A trader shuts when its stock is gone or after a whole day without
// a single sale (what is left is not what customers want); the clock stops
// when every trader has shut or the cash runs out, and nothing more happens
// until the player is back. Rules and worked numbers: docs/SAVE_SYSTEM.md.

import { restockAll, newTxId, sellBasket, recordLostSale, closeDay, countInStock } from './inventory.js';
import { trafficFactor } from './pricing.js';
import { pickCustomerProfile, rollBudgetCents, chooseWants, decideAtShelf } from './customer.js';
import {
  chooseFoodOrder, startCooking, sellOrder, portionsLeft,
  newTxId as newFoodTxId, recordLostSale as recordFoodLostSale,
} from './kitchen.js';

const HOUR_MS = 3600 * 1000;

// Customers per game day while away, from what the shop really attracted
// in live play. Capped at the arrival rate the shop's reputation and
// prices allow.
export function awayCustomersPerDay(def, business, reputation, cfg, dayTicks) {
  const c = def.customers;
  const ceiling = c.perDay * Math.max(0.2, reputation / c.reputationRef) * trafficFactor(def, business);
  const liveDays = (business.demand?.ticks || 0) / dayTicks;
  const measured = liveDays >= cfg.minLiveDays ? business.demand.arrivals / liveDays : cfg.fallbackPerDay;
  return Math.max(0, Math.min(measured, ceiling)) * cfg.awayEfficiency;
}

// How much time away counts: never negative (clock moved back), at most maxHours.
export function awayWindow(lastActiveAt, now, cfg) {
  const raw = Number.isFinite(lastActiveAt) && Number.isFinite(now) ? now - lastActiveAt : 0;
  const elapsedMs = Math.max(0, raw);
  const countedMs = Math.min(elapsedMs, cfg.maxHours * HOUR_MS);
  return { elapsedMs, countedMs, capped: elapsedMs > countedMs, tooShort: elapsedMs < cfg.minMinutes * 60 * 1000 };
}

function hasStock(ledger) {
  for (const id in ledger.products) {
    const s = ledger.products[id];
    if (s.shelf > 0 || s.store > 0) return true;
  }
  return false;
}

function emptyTradeStats() {
  return { customers: 0, served: 0, lost: 0, unitsSold: 0, revenueCents: 0, cogsCents: 0, profitableDays: 0 };
}

// ─── Traders ───────────────────────────────────────────────
// A trader: { id, perTick, stats, canTrade(), serve(wallet) -> sold?,
// closeDay?(end) }. `wallet` is { cents } and shared by every trader.

// The spaza: the assistant keeps the shelves filled from the storeroom.
export function shopTrader({ def, ledger, customersPerDay, dayTicks, rng = Math.random }) {
  const stats = emptyTradeStats();
  const live = ledger.customerStats;
  return {
    id: ledger.businessId,
    perTick: customersPerDay / dayTicks,
    stats,
    canTrade: () => hasStock(ledger),
    tick(step) {
      for (const p of def.products) {
        const s = ledger.products[p.id];
        if (s && s.shelf + s.store > 0) countInStock(s, s.soldTotal, step);
      }
    },
    serve(wallet) {
      restockAll(def, ledger);
      const profile = pickCustomerProfile(def.customers.roster, new Map(), rng);
      const wants = chooseWants(def, profile, rng);
      const decision = decideAtShelf(def, ledger, wants, rollBudgetCents(profile, rng), rng);
      stats.customers++;
      if (live) live.arrived++;
      const sale = decision.buy ? sellBasket(def, ledger, wallet, newTxId(ledger), decision.basket) : null;
      if (sale?.ok) {
        stats.served++;
        stats.unitsSold += sale.units;
        stats.revenueCents += sale.revenueCents;
        stats.cogsCents += sale.cogsCents;
        if (live) live.paid++;
        return true;
      }
      stats.lost++;
      recordLostSale(ledger);
      const reason = decision.reason || 'nothing';
      if (live && reason in live.lost) live.lost[reason]++;
      return false;
    },
    // end: the day's costs in cents, or { chargeCents, ledgerCosts, day, keep }
    // when part of them belongs to other businesses' ledgers (ledgerCosts:
    // this shop's lines, or ledgerCents as one amount; day, keep: its history).
    closeDay(end) {
      const own = typeof end === 'number' ? end : end.ledgerCosts ?? end.ledgerCents ?? 0;
      const closed = closeDay(ledger, own, typeof end === 'number' ? undefined : { day: end.day, keep: end.keep });
      if (ledger.stats) {
        ledger.stats.daysClosed++;
        if (closed.netCents > 0) ledger.stats.profitableDays++;
      }
      if (closed.netCents > 0) stats.profitableDays++;
    },
  };
}

// Orders a kitchen can cook in a day: every cook works slotsPerCook orders
// at a time, an order of one item from the menu on sale on average.
export function kitchenOrdersPerDay(def, cooks, onMenu, dayTicks) {
  const items = def.menu.filter(m => onMenu.includes(m.id));
  if (!cooks || !items.length) return 0;
  const prep = items.reduce((t, m) => t + m.prepTicks, 0) / items.length;
  const speed = def.kitchen?.cookSpeed || 1;
  return cooks * (def.kitchen?.slotsPerCook || 1) * dayTicks * speed / Math.max(1, prep);
}

// A food business: each customer orders from the menu on sale (onMenu: item
// ids whose equipment is owned), the kitchen cooks it from the storeroom and
// the customer pays on collection, as in live play. Tips and reputation are
// not earned while away. The day closes with the business's own costs in
// the caller's endDay.
export function foodTrader({ def, ledger, customersPerDay, dayTicks, onMenu, level = 1, rng = Math.random }) {
  const stats = emptyTradeStats();
  const live = ledger.customerStats;
  const c = def.customers;
  const roster = [...c.roster, ...(c.staticRoster || []).filter(p => (p.minLevel || 1) <= level)];
  const randInt = (min, max) => min + Math.floor(rng() * (max - min + 1));
  return {
    id: ledger.businessId,
    perTick: customersPerDay / dayTicks,
    stats,
    canTrade: () => onMenu.some(id => portionsLeft(def, ledger, id) > 0),
    tick(step) {
      for (const g of def.ingredients) {
        const s = ledger.ingredients[g.id];
        if (s?.store > 0) countInStock(s, s.usedTotal, step);
      }
    },
    serve(wallet) {
      const profile = pickCustomerProfile(roster, new Map(), rng);
      stats.customers++;
      if (live) live.arrived++;
      const choice = chooseFoodOrder(def, ledger, {
        likes: profile.likes || {},
        budgetCents: rollBudgetCents(profile, rng, def.customers.budgetMult || 1),
        count: randInt(...(profile.items || [1, 1])),
        available: onMenu,
        rng,
      });
      const order = { items: choice.items, state: 'queued' };
      const cooked = choice.items.length && startCooking(def, ledger, order).ok;
      if (cooked) {
        order.state = 'ready';
        const sale = sellOrder(def, ledger, wallet, newFoodTxId(ledger), order);
        if (sale.ok) {
          stats.served++;
          stats.unitsSold += sale.units;
          stats.revenueCents += sale.revenueCents;
          stats.cogsCents += sale.cogsCents;
          if (live) live.served++;
          return true;
        }
      }
      stats.lost++;
      recordFoodLostSale(ledger);
      if (live?.lost && choice.reason in live.lost) live.lost[choice.reason]++;
      return false;
    },
  };
}

// ─── Clock ─────────────────────────────────────────────────

// Runs every trader for the counted time away on one clock. Mutates the
// ledgers; returns the new wallet and a summary. When a day ends, `endDay()`
// advances the caller's calendar (in the same order as the live day cycle)
// and returns that day's operating costs in cents, or { chargeCents,
// ledgerCents } (see shopTrader.closeDay).
//
// opts: { traders, walletCents, countedMs, startDayTicks, dayTicks, endDay, cfg }
export function runAway(opts) {
  const { traders, cfg, dayTicks } = opts;
  const totalTicks = (opts.countedMs / HOUR_MS) * cfg.gameDaysPerHour * dayTicks;
  const wallet = { cents: opts.walletCents };
  let ticks = opts.startDayTicks;
  let left = totalTicks;
  let stopped = null;       // 'sold_out' | 'no_sales' | 'no_cash'
  let fullDay = opts.startDayTicks <= 0;   // the current day lies wholly inside the absence
  let expensesCents = 0, daysClosed = 0, tradedTicks = 0;
  for (const t of traders) { t.carry = 0; t.daySales = 0; t.stopped = null; }
  const allStopped = () => traders.every(t => t.stopped);

  while (left > 1e-9 && !stopped) {
    for (const t of traders) if (!t.stopped && !t.canTrade()) t.stopped = 'sold_out';
    if (allStopped()) { stopped = traders[0]?.stopped || 'sold_out'; break; }
    let step = Math.min(left, dayTicks - ticks);
    for (const t of traders) {
      // One customer per step keeps day boundaries exact.
      if (!t.stopped && t.perTick > 0) step = Math.min(step, (1 - t.carry) / t.perTick);
    }
    ticks += step;
    left -= step;
    tradedTicks += step;
    for (const t of traders) {
      if (t.stopped) continue;
      t.tick?.(step);
      t.carry += step * t.perTick;
      if (t.carry >= 1 - 1e-9) {
        t.carry = 0;
        if (t.serve(wallet)) t.daySales++;
      }
    }

    if (ticks >= dayTicks - 1e-9) {
      const end = opts.endDay(wallet.cents);
      const expenses = Math.max(0, Math.round(typeof end === 'number' ? end : end.chargeCents));
      wallet.cents -= expenses;
      expensesCents += expenses;
      for (const t of traders) t.closeDay?.(end);
      daysClosed++;
      ticks = 0;
      if (wallet.cents <= 0) stopped = 'no_cash';
      else {
        for (const t of traders) if (!t.stopped && fullDay && t.daySales === 0) t.stopped = 'no_sales';
        if (allStopped()) stopped = traders[0]?.stopped || 'no_sales';
      }
      fullDay = true;
      for (const t of traders) t.daySales = 0;
    }
  }

  return {
    walletCents: wallet.cents,
    endDayTicks: ticks,
    stopped,
    expensesCents,
    daysClosed,
    tradedTicks,
    tradedHours: tradedTicks / dayTicks / cfg.gameDaysPerHour,
  };
}

// The spaza alone (kept for callers and tests that trade one shop).
//
// opts: { def, ledger, walletCents, countedMs, customersPerDay, startDayTicks,
//         dayTicks, endDay, cfg, rng }
export function tradeWhileAway(opts) {
  const shop = shopTrader(opts);
  const r = runAway({ ...opts, traders: [shop] });
  return {
    walletCents: r.walletCents,
    endDayTicks: r.endDayTicks,
    stopped: r.stopped,
    summary: {
      ...shop.stats,
      expensesCents: r.expensesCents,
      daysClosed: r.daysClosed,
      tradedTicks: r.tradedTicks,
      tradedHours: r.tradedHours,
      netCashCents: r.walletCents - opts.walletCents,
      stopped: r.stopped,
    },
  };
}

// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Idle income: trading while the player is away
// ═══════════════════════════════════════════════════════════════
// Pure module (no G, no DOM) so it can be tested in Node.
//
// Nothing here pays a flat amount. Time away becomes game time, game time
// becomes customers (at the shop's own measured arrival rate), and every
// customer goes through the same shelf decision and the same all-or-nothing
// sale as a live customer: no stock, no sale. Wages and rent are charged
// for every day that closes. The shop shuts when the shelves and storeroom
// are empty, after a whole day without a single sale (what is left is not
// what customers want), or when the cash runs out; nothing more happens
// until the player is back. Rules and worked numbers: docs/SAVE_SYSTEM.md.

import { restockAll, newTxId, sellBasket, recordLostSale, closeDay } from './inventory.js';
import { pickCustomerProfile, rollBudgetCents, chooseWants, decideAtShelf } from './customer.js';

const HOUR_MS = 3600 * 1000;

// Customers per game day while away, from what the shop really attracted
// in live play. Capped at the arrival rate the shop's reputation allows.
export function awayCustomersPerDay(def, business, reputation, cfg, dayTicks) {
  const c = def.customers;
  const ceiling = c.perDay * Math.max(0.2, reputation / c.reputationRef);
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

// Runs the shop for the counted time away. Mutates `ledger`; returns the new
// wallet and a summary. When a day ends, `endDay()` advances the caller's
// calendar (in the same order as the live day cycle) and returns that day's
// operating costs (wages, rent) in cents.
//
// opts: { def, ledger, walletCents, countedMs, customersPerDay, startDayTicks,
//         dayTicks, endDay, cfg, rng }
export function tradeWhileAway(opts) {
  const { def, ledger, cfg, dayTicks } = opts;
  const rng = opts.rng || Math.random;
  const stats = ledger.customerStats;
  const totalTicks = (opts.countedMs / HOUR_MS) * cfg.gameDaysPerHour * dayTicks;

  let wallet = opts.walletCents;
  let ticks = opts.startDayTicks;
  let left = totalTicks;
  let carry = 0;            // fractional customers carried between steps
  let stopped = null;       // 'sold_out' | 'no_sales' | 'no_cash'
  let fullDay = opts.startDayTicks <= 0;   // the current day lies wholly inside the absence
  let daySales = 0;
  const s = {
    customers: 0, served: 0, lost: 0, unitsSold: 0,
    revenueCents: 0, cogsCents: 0, expensesCents: 0,
    daysClosed: 0, profitableDays: 0, tradedTicks: 0,
  };

  // One customer per step keeps day boundaries exact.
  const perTick = opts.customersPerDay / dayTicks;
  while (left > 1e-9 && !stopped) {
    if (!hasStock(ledger)) { stopped = 'sold_out'; break; }
    const toDayEnd = dayTicks - ticks;
    const toNext = perTick > 0 ? (1 - carry) / perTick : Infinity;
    const step = Math.min(left, toDayEnd, toNext);
    ticks += step;
    left -= step;
    s.tradedTicks += step;
    carry += step * perTick;

    if (carry >= 1 - 1e-9) {
      carry = 0;
      restockAll(def, ledger);   // the assistant keeps the shelves filled
      const profile = pickCustomerProfile(def.customers.roster, new Map(), rng);
      const wants = chooseWants(def, profile, rng);
      const decision = decideAtShelf(def, ledger, wants, rollBudgetCents(profile, rng), rng);
      s.customers++;
      if (stats) stats.arrived++;
      let sale = null;
      if (decision.buy) {
        const w = { cents: wallet };
        sale = sellBasket(def, ledger, w, newTxId(ledger), decision.basket);
        if (sale.ok) wallet = w.cents;
      }
      if (sale?.ok) {
        daySales++;
        s.served++;
        s.unitsSold += sale.units;
        s.revenueCents += sale.revenueCents;
        s.cogsCents += sale.cogsCents;
        if (stats) stats.paid++;
      } else {
        s.lost++;
        recordLostSale(ledger);
        const reason = decision.reason || 'nothing';
        if (stats && reason in stats.lost) stats.lost[reason]++;
      }
    }

    if (ticks >= dayTicks - 1e-9) {
      // endDay returns the day's costs in cents, or { chargeCents, ledgerCents }
      // when part of them belongs to other businesses' ledgers.
      const end = opts.endDay();
      const expenses = Math.max(0, Math.round(typeof end === 'number' ? end : end.chargeCents));
      const booked = typeof end === 'number' ? expenses : Math.max(0, Math.round(end.ledgerCents));
      wallet -= expenses;
      s.expensesCents += expenses;
      const closed = closeDay(ledger, booked);
      if (ledger.stats) {
        ledger.stats.expensesCents = (ledger.stats.expensesCents || 0) + booked;
        ledger.stats.daysClosed++;
        if (closed.netCents > 0) ledger.stats.profitableDays++;
      }
      if (closed.netCents > 0) s.profitableDays++;
      s.daysClosed++;
      ticks = 0;
      if (wallet <= 0) stopped = 'no_cash';
      else if (fullDay && daySales === 0) stopped = 'no_sales';
      fullDay = true;
      daySales = 0;
    }
  }

  return {
    walletCents: wallet,
    endDayTicks: ticks,
    stopped,
    summary: {
      ...s,
      tradedHours: s.tradedTicks / dayTicks / cfg.gameDaysPerHour,
      netCashCents: wallet - opts.walletCents,
      stopped,
    },
  };
}

// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Saving, loading and settling time away
// ═══════════════════════════════════════════════════════════════
// Connects G to localStorage (format: save-format.js) and to idle
// income (offline.js). Only lasting game data is saved; customers on the
// map, particles, camera, selection and open panels are not.
//
// Duplicate idle income is prevented by one rule: time away is always
// measured from lastActiveAt, and lastActiveAt only moves forward. It is
// stamped on every save while the page is visible (a hidden tab's game loop
// does not run, so its autosaves must not stamp) and set to "now" in the same
// save that records a settlement, so each moment can be paid for once.

import { G } from './game.js';
import { ECONOMY, COMPANY_TYPES } from './config.js';
import { SAVE_CONFIG, OFFLINE } from './save-config.js';
import { encodeSave, decodeSave, normaliseBusiness, normaliseEmpire, normaliseFoodLedger } from './save-format.js';
import { awayWindow, awayCustomersPerDay, runAway, shopTrader, foodTrader, kitchenOrdersPerDay } from './offline.js';
import { onSaveRequest } from './save-events.js';
import { BUSINESSES, FINANCE } from './business-config.js';
import { closeTownshipDay } from './distress.js';
import { staffSnapshot, tradingDef } from './business.js';
import { workingFittings, wearAllEquipment } from './equipment.js';
import { spoilLedger } from './spoilage.js';
import { resolveBusinessDef, isOperational, premisesLevelOf } from './empire.js';
import { getPurchasedExpansionIds } from './floorplan.js';
import { premisesBuildsLeft } from './world.js';
import { restoreExpansions } from './expansion.js';
import { isFoodBusiness, closeFoodDays, foodBusinessIds, foodDef, foodLedger, foodStaff, menuAvailability } from './food.js';
import { getCatalogEntry } from './business-registry.js';
import { toCents, fromCents, closeDay, emptyCosts } from './inventory.js';
import { earnedXp } from './progress.js';
import { processDeliveries } from './procurement.js';
import { GAME_UI } from './ui-config.js';
import { showToast } from './ui/toast.js';

const S = GAME_UI.strings.save;
const sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const state = {
  active: false,        // a saveable run is in progress
  readOnly: false,      // another tab took over, or the save is from a newer version
  lastActiveAt: 0,
  lastSavedAt: 0,
  lastError: null,
  pending: null,
  onAway: null,
};

function storage() {
  try { return window.localStorage; } catch { return null; }
}

// ─── Snapshot ──────────────────────────────────────────────

// The empire record, plus the build time left on any premises the
// builders are still working on (restored by restorePremisesBuilds).
function empireSnapshot() {
  const e = JSON.parse(JSON.stringify(G.empire));
  for (const [id, left] of Object.entries(premisesBuildsLeft())) {
    if (e.businesses?.[id]) e.businesses[id].buildTicksLeft = left;
  }
  return e;
}

export function buildSaveData() {
  return {
    companyType: G.companyType,
    money: G.money,
    totalRevenue: G.totalRevenue,
    reputation: G.reputation,
    day: G.day,
    dayTicks: G.dayTicks,
    week: G.week,
    debt: G.debt,
    loanCount: G.loanCount,
    gameWon: G.gameWon,
    business: G.business ? JSON.parse(JSON.stringify(G.business)) : null,
    ledgers: JSON.parse(JSON.stringify(G.ledgers || {})),
    staff: staffSnapshot(),
    world: { plots: { ...G.world.plots }, expansions: getPurchasedExpansionIds() },
    progress: JSON.parse(JSON.stringify(G.progress)),
    empire: empireSnapshot(),
    notices: JSON.parse(JSON.stringify(G.notices)),
    firedEventIds: [...G.firedEventIds],
  };
}

// ─── Write ─────────────────────────────────────────────────

export function saveNow(reason = 'manual') {
  clearTimeout(state.pending);
  state.pending = null;
  if (!state.active || state.readOnly) return false;
  // A bankrupt run is over; the next start is a new game.
  if (G.gameOver && !G.gameWon) { deleteSave(); return false; }
  const ls = storage();
  if (!ls) { state.lastError = 'unavailable'; return false; }

  const now = Date.now();
  if (!pageHidden()) state.lastActiveAt = Math.max(state.lastActiveAt, now);
  try {
    const text = encodeSave(buildSaveData(), { savedAt: now, lastActiveAt: state.lastActiveAt, sessionId });
    const prev = ls.getItem(SAVE_CONFIG.storageKey);
    if (prev && decodeSave(prev).ok) ls.setItem(SAVE_CONFIG.backupKey, prev);
    ls.setItem(SAVE_CONFIG.storageKey, text);
    state.lastSavedAt = now;
    state.lastError = null;
    G.uiDirty = true;
    return true;
  } catch (e) {
    // Usually a full storage quota. The game keeps running; the next save retries.
    state.lastError = 'write_failed';
    console.warn(`Save failed (${reason}):`, e);
    return false;
  }
}

function pageHidden() {
  return typeof document !== 'undefined' && document.hidden;
}

function saveSoon(reason) {
  if (!state.active || state.pending) return;
  state.pending = setTimeout(() => saveNow(reason), SAVE_CONFIG.transactionDelayMs);
}

// Ends saving for this page and removes the save (restart). Without the
// first step, the pagehide save during the reload would write it back.
export function discardSave() {
  clearTimeout(state.pending);
  state.pending = null;
  state.active = false;
  deleteSave();
}

function deleteSave() {
  const ls = storage();
  if (!ls) return;
  ls.removeItem(SAVE_CONFIG.storageKey);
  ls.removeItem(SAVE_CONFIG.backupKey);
  state.lastSavedAt = 0;
}

export function getSaveStatus() {
  return {
    active: state.active,
    readOnly: state.readOnly,
    lastSavedAt: state.lastSavedAt,
    error: state.lastError,
    available: !!storage(),
  };
}

// ─── Read ──────────────────────────────────────────────────

// status: 'none' | 'loaded' | 'recovered' (main save damaged, backup used)
//         | 'reset' (nothing usable) | 'too_new' | 'unavailable'
export function readSavedGame() {
  const ls = storage();
  if (!ls) return { status: 'unavailable' };
  const raw = ls.getItem(SAVE_CONFIG.storageKey);
  const main = decodeSave(raw);
  if (main.ok && usable(main.save.data)) return { status: 'loaded', save: main.save, migratedFrom: main.migratedFrom };
  if (main.reason === 'missing') return { status: 'none' };
  if (main.reason === 'too_new') {
    // Never overwrite a save this version cannot read.
    state.readOnly = true;
    return { status: 'too_new' };
  }
  try { ls.setItem(SAVE_CONFIG.corruptKey, raw); } catch { /* keeping the copy is best effort */ }
  const backup = decodeSave(ls.getItem(SAVE_CONFIG.backupKey));
  if (backup.ok && usable(backup.save.data)) return { status: 'recovered', save: backup.save, migratedFrom: backup.migratedFrom };
  return { status: 'reset' };
}

function usable(data) {
  if (!COMPANY_TYPES[data.companyType]) return false;
  return !data.business || !!BUSINESSES[data.business.businessId];
}

// Puts saved data back into G and the map. Returns what the run start
// needs to rebuild the business and staff.
export function applySavedState(save) {
  const d = save.data;
  G.money = d.money;
  G.totalRevenue = d.totalRevenue;
  G.reputation = Math.max(0, Math.min(100, d.reputation));
  G.day = Math.max(1, Math.floor(d.day));
  G.dayTicks = Math.max(0, Math.min(ECONOMY.day_ticks - 1, d.dayTicks));
  G.week = Number.isFinite(d.week) ? d.week : Math.floor((G.day - 1) / ECONOMY.week_days) + 1;
  G.debt = Math.max(0, d.debt);
  G.loanCount = Number.isFinite(d.loanCount) ? d.loanCount : 0;
  G.gameWon = !!d.gameWon;
  G.world.plots = { ...d.world.plots };
  G.progress = {
    level: Math.max(1, d.progress.level || 1),
    bonusXp: Math.max(0, d.progress.bonusXp),
    completed: [...new Set(d.progress.completed)],
    claimed: [...new Set(d.progress.claimed)],
    achievements: { ...d.progress.achievements },
  };
  const n = d.notices;
  G.notices = n && Array.isArray(n.items)
    ? { items: n.items.slice(-GAME_UI.notificationsMax), nextId: n.nextId || 1, seen: n.seen || 0 }
    : { items: [], nextId: 1, seen: 0 };
  G.firedEventIds = new Set(Array.isArray(d.firedEventIds) ? d.firedEventIds : []);
  // Before the ledger: upgrades set the shelf and storeroom capacities.
  G.empire = normaliseEmpire(d.empire);
  restoreExpansions(d.world.expansions);
  state.lastActiveAt = save.lastActiveAt;

  // Food ledgers of owned food businesses; the orders in progress are not saved.
  G.ledgers = {};
  G.orders = [];
  for (const [id, L] of Object.entries(d.ledgers || {})) {
    if (!G.empire.businesses[id] || !isFoodBusiness(id)) continue;
    G.ledgers[id] = normaliseFoodLedger(resolveBusinessDef(getCatalogEntry(id).playableDef), id, L);
  }

  const def = d.business ? resolveBusinessDef(d.business.businessId) : null;
  return {
    companyType: d.companyType,
    business: def ? normaliseBusiness(def, d.business) : null,
    staff: Array.isArray(d.staff)
      ? d.staff.filter(s => s && typeof s.roleKey === 'string' && (!s.businessId || G.empire.businesses[s.businessId]))
      : [],
  };
}

// ─── Time away ─────────────────────────────────────────────

// One trader per open business (offline.js). A food business trades only
// with a cook whose equipment is owned, and no faster than its kitchen cooks.
function awayTraders() {
  const dayTicks = ECONOMY.day_ticks;
  const traders = [];
  if (G.business && isOperational(G.business.businessId)) {
    // Products whose equipment is broken stay off sale for the whole time away.
    const def = tradingDef();
    traders.push(shopTrader({
      def, ledger: G.business, dayTicks,
      customersPerDay: awayCustomersPerDay(def, G.business, G.reputation, OFFLINE, dayTicks),
    }));
  }
  for (const id of foodBusinessIds()) {
    if (!isOperational(id)) continue;
    const def = foodDef(id);
    const L = foodLedger(id);
    const owned = workingFittings(id);
    const roles = getCatalogEntry(id)?.employees || [];
    const cooks = foodStaff(id).filter(a => def.staff[a.roleKey]?.cooks
      && (roles.find(e => e.role === a.roleKey)?.needs || []).every(e => owned.includes(e))).length;
    const onMenu = menuAvailability(id).filter(m => m.onMenu).map(m => m.item.id);
    const perDay = Math.min(
      awayCustomersPerDay(def, L, G.reputation, OFFLINE, dayTicks),
      kitchenOrdersPerDay(def, cooks, onMenu, dayTicks),
    );
    if (perDay > 0) traders.push(foodTrader({ def, ledger: L, customersPerDay: perDay, dayTicks, onMenu, level: premisesLevelOf(id) }));
  }
  return traders;
}

// Trades every open business for the time since lastActiveAt (capped),
// applies the result to G, saves at once and returns a summary, or null when
// there is nothing to settle.
export function settleTimeAway(now = Date.now()) {
  const win = awayWindow(state.lastActiveAt, now, OFFLINE);
  // Only open businesses trade while the player is away; with none open, no time passes.
  const traders = state.active && !state.readOnly && !win.tooShort && !G.gameOver ? awayTraders() : [];
  if (!traders.length) {
    state.lastActiveAt = Math.max(state.lastActiveAt, now);
    return null;
  }

  const xpBefore = earnedXp();
  const moneyBefore = G.money;
  const dayBefore = G.day;
  const shopTrading = traders.some(t => t.id === G.business?.businessId);
  let interest = 0;
  const awayNotices = [];
  let loanPaidCents = 0;
  const result = runAway({
    traders,
    walletCents: toCents(G.money),
    countedMs: win.countedMs,
    startDayTicks: G.dayTicks,
    dayTicks: ECONOMY.day_ticks,
    endDay(walletCents) {
      // Same order as the live day cycle: new day, its costs, then the week.
      // Every business settles and books its own cost lines (distress.js).
      G.day++;
      const close = closeTownshipDay(walletCents, G.day);
      const lines = close.bookedLines;
      awayNotices.push(...close.notices);
      loanPaidCents += close.loanPaidCents;
      if (close.bankrupt) G.townshipBankrupt = true;
      wearAllEquipment();
      if (G.business) {
        const def = resolveBusinessDef(G.business.businessId);
        if (def) spoilLedger(def, G.business);
      }
      closeFoodDays(lines, G.day - 1);
      if (G.day % ECONOMY.week_days === 0) {
        G.week++;
        interest += G.applyWeeklyInterest();
      }
      const ledgerCosts = (G.business && lines[G.business.businessId]) || emptyCosts();
      const book = { day: G.day - 1, keep: FINANCE.historyDays };
      // A shop that is not trading (closed or still being set up) still closes its day, as in live play.
      if (G.business && !shopTrading) closeDay(G.business, ledgerCosts, book);
      return { chargeCents: close.chargeCents, ledgerCosts, ...book };
    },
    cfg: OFFLINE,
  });

  const sum = { customers: 0, served: 0, lost: 0, unitsSold: 0, revenueCents: 0, cogsCents: 0, profitableDays: 0 };
  for (const t of traders) for (const k in sum) sum[k] += t.stats[k];
  G.money = fromCents(result.walletCents);
  G.dayTicks = result.endDayTicks;
  G.totalRevenue += fromCents(sum.revenueCents);
  let todayCents = G.business?.today.revenueCents || 0;
  for (const id of foodBusinessIds()) todayCents += foodLedger(id).today.revenueCents;
  G.dayRevenueAcc = fromCents(todayCents);
  // Deliveries due while away arrive now; their stock was not traded away.
  processDeliveries();
  G.uiDirty = true;
  state.lastActiveAt = Math.max(state.lastActiveAt, now);
  saveNow('time_away');

  return {
    ...sum,
    expensesCents: result.expensesCents - loanPaidCents,
    loanPaidCents,
    notices: [...new Set(awayNotices.map(n => n.text))].slice(-6),
    daysClosed: result.daysClosed,
    tradedTicks: result.tradedTicks,
    tradedHours: result.tradedHours,
    netCashCents: result.walletCents - toCents(moneyBefore),
    stopped: result.stopped,
    businesses: traders.map(t => ({ id: t.id, ...t.stats, stopped: t.stopped })),
    awayMs: win.elapsedMs,
    countedMs: win.countedMs,
    capped: win.capped,
    cashChange: G.money - moneyBefore,
    daysPassed: G.day - dayBefore,
    xpGained: earnedXp() - xpBefore,
    interest,
  };
}

// ─── Lifecycle ─────────────────────────────────────────────

// Called once the run has started (new or loaded). Settles any time away
// since the save and returns its summary (or null); `onAway(summary)` is
// called when the player later returns to a tab that was hidden.
export function startSaving({ onAway } = {}) {
  if (state.active) return null;
  state.active = true;
  state.onAway = onAway || null;
  if (!state.lastActiveAt) state.lastActiveAt = Date.now();
  onSaveRequest(saveSoon);

  setInterval(() => saveNow('autosave'), SAVE_CONFIG.autosaveSeconds * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // The absence starts now; later saves while hidden keep this stamp.
      state.lastActiveAt = Math.max(state.lastActiveAt, Date.now());
      saveNow('hidden');
    } else {
      // A hidden tab does not run the game loop, so the time it was hidden
      // is settled like any other absence.
      const summary = settleTimeAway(Date.now());
      if (summary && state.onAway) state.onAway(summary);
    }
  });
  window.addEventListener('pagehide', () => saveNow('pagehide'));
  window.addEventListener('storage', (e) => {
    if (e.key !== SAVE_CONFIG.storageKey || state.readOnly) return;
    if (e.newValue === null) return;
    const other = decodeSave(e.newValue);
    if (other.ok && other.save.sessionId !== sessionId) {
      state.readOnly = true;
      showToast(S.otherTab, { kind: 'warning' });
      G.uiDirty = true;
    }
  });
  const summary = settleTimeAway(Date.now());
  if (!summary) saveNow('start');
  return summary;
}

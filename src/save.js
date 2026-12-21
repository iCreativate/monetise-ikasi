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
import { awayWindow, awayCustomersPerDay, tradeWhileAway } from './offline.js';
import { onSaveRequest } from './save-events.js';
import { BUSINESSES } from './business-config.js';
import { staffSnapshot } from './business.js';
import { resolveBusinessDef, isOperational } from './empire.js';
import { getPurchasedExpansionIds } from './floorplan.js';
import { restoreExpansions } from './expansion.js';
import { calculateDailyCosts } from './economy.js';
import { isFoodBusiness, closeFoodDays } from './food.js';
import { getCatalogEntry } from './business-registry.js';
import { toCents, fromCents } from './inventory.js';
import { earnedXp } from './progress.js';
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
    empire: JSON.parse(JSON.stringify(G.empire)),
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

// Trades the shop for the time since lastActiveAt (capped), applies the
// result to G, saves at once and returns a summary, or null when there is
// nothing to settle.
export function settleTimeAway(now = Date.now()) {
  const win = awayWindow(state.lastActiveAt, now, OFFLINE);
  // Only an open business trades while the player is away.
  const def = G.business && isOperational(G.business.businessId) ? resolveBusinessDef(G.business.businessId) : null;
  if (!state.active || state.readOnly || win.tooShort || !def || G.gameOver) {
    state.lastActiveAt = Math.max(state.lastActiveAt, now);
    return null;
  }

  const xpBefore = earnedXp();
  const moneyBefore = G.money;
  const dayBefore = G.day;
  let interest = 0;
  const result = tradeWhileAway({
    def,
    ledger: G.business,
    walletCents: toCents(G.money),
    countedMs: win.countedMs,
    customersPerDay: awayCustomersPerDay(def, G.business, G.reputation, OFFLINE, ECONOMY.day_ticks),
    startDayTicks: G.dayTicks,
    dayTicks: ECONOMY.day_ticks,
    endDay() {
      // Same order as the live day cycle: new day, its costs, then the week.
      // Food businesses do not trade while away (docs/KOTA_BUSINESS.md); their
      // days close with their own costs and the shop's ledger books the rest.
      G.day++;
      const costs = calculateDailyCosts();
      const food = closeFoodDays();
      if (G.day % ECONOMY.week_days === 0) {
        G.week++;
        interest += G.applyWeeklyInterest();
      }
      return { chargeCents: toCents(costs), ledgerCents: toCents(Math.max(0, costs - food.expenses)) };
    },
    cfg: OFFLINE,
  });

  G.money = fromCents(result.walletCents);
  G.dayTicks = result.endDayTicks;
  G.totalRevenue += fromCents(result.summary.revenueCents);
  G.dayRevenueAcc = fromCents(G.business.today.revenueCents);
  G.uiDirty = true;
  state.lastActiveAt = Math.max(state.lastActiveAt, now);
  saveNow('time_away');

  return {
    ...result.summary,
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

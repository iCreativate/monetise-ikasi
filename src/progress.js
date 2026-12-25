// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Player XP, levels, ranks, missions, achievements
// ═══════════════════════════════════════════════════════════════
// Trading XP is derived from the business ledgers (the spaza's and every
// food business's) every time it is read, so it can never drift from real
// sales (live or while away). Only
// mission/achievement state and reward XP are stored (G.progress, plain
// data). Every reward is keyed by id and paid at most once.

import { G } from './game.js';
import { PLAYER_XP, RANKS, MISSIONS, ACHIEVEMENTS } from './progress-config.js';
import { GAME_UI } from './ui-config.js';
import { BUSINESSES } from './business-config.js';
import { inventoryValueCents } from './inventory.js';
import { isExpansionPurchased } from './floorplan.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';
import { sfxUnlock } from './sfx.js';
import { requestSave } from './save-events.js';

const S = GAME_UI.strings.missions;
const MONEY_GOALS = new Set(['revenue', 'dayRevenue', 'totalRevenue', 'stockValue']);

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

// Every trading ledger the player owns: the shop's and each food business's.
function tradingLedgers() {
  const list = Object.values(G.ledgers || {});
  return G.business ? [G.business, ...list] : list;
}

function lifetimeTotals() {
  let sales = 0, revenueCents = 0;
  for (const L of tradingLedgers()) {
    sales += L.lifetime?.sales || 0;
    revenueCents += L.lifetime?.revenueCents || 0;
  }
  return { sales, revenueCents };
}

// Day counts are not added across businesses (two shops open on one day is
// still one day): the best business counts.
function bestStat(key) {
  return Math.max(0, ...tradingLedgers().map(L => L.stats?.[key] || 0));
}

export function earnedXp() {
  const { sales, revenueCents } = lifetimeTotals();
  const tradeXp = sales * PLAYER_XP.perSale + Math.floor(revenueCents / 100 / PLAYER_XP.randsPerXp);
  return tradeXp + G.progress.bonusXp;
}

export function levelForXp(xp) {
  let level = 1;
  PLAYER_XP.levels.forEach((need, i) => { if (xp >= need) level = i + 1; });
  return level;
}

export function rankForLevel(level) {
  let rank = RANKS[0];
  for (const r of RANKS) if (level >= r.minLevel) rank = r;
  return rank;
}

export function getLevelInfo() {
  const xp = earnedXp();
  const level = levelForXp(xp);
  const floor = PLAYER_XP.levels[level - 1];
  const next = PLAYER_XP.levels[level] ?? null;
  const rank = rankForLevel(level);
  const nextRank = RANKS.find(r => r.minLevel > level) || null;
  return {
    xp, level, floor, next, rank, nextRank,
    title: rank.title,
    fraction: next ? (xp - floor) / (next - floor) : 1,
  };
}

function goalValue(goal) {
  const b = G.business;
  const L = b?.lifetime;
  switch (goal.type) {
    case 'sales': return lifetimeTotals().sales;
    case 'revenue': return lifetimeTotals().revenueCents / 100;
    case 'dayRevenue': {
      let today = 0, yesterday = 0;
      for (const x of tradingLedgers()) {
        today += x.today?.revenueCents || 0;
        yesterday += x.yesterday?.revenueCents || 0;
      }
      return Math.max(today, yesterday) / 100;
    }
    case 'stockOrder': return L && L.purchasesCents > (b.openingStockCents || 0) ? 1 : 0;
    case 'profitableDays': return bestStat('profitableDays');
    case 'daysOpen': return bestStat('daysClosed');
    case 'stockValue': {
      const def = b ? BUSINESSES[b.businessId] : null;
      return def ? inventoryValueCents(def, b) / 100 : 0;
    }
    case 'expansion': return isExpansionPurchased(goal.id) ? 1 : 0;
    case 'totalRevenue': return G.totalRevenue;
    case 'businessesOwned': return Object.keys(G.empire?.businesses || {}).length;
    case 'businessesOpened': return Object.values(G.empire?.businesses || {}).filter(x => x.openedDay != null).length;
    default: return 0;
  }
}

function formatGoal(goal, n) {
  return MONEY_GOALS.has(goal.type) ? formatMoney(n) : String(Math.floor(n));
}

export function missionText(m) {
  return fill(m.text, { target: formatGoal(m.goal, m.goal.target) });
}

function progressLabel(goal, have) {
  const need = goal.target;
  return need > 1 ? fill(S.progress, { have: formatGoal(goal, have), need: formatGoal(goal, need) }) : '';
}

export function getMissions() {
  const P = G.progress;
  return MISSIONS.map(def => {
    const claimed = P.claimed.includes(def.id);
    const done = claimed || P.completed.includes(def.id);
    const need = def.goal.target;
    const have = done ? need : Math.min(goalValue(def.goal), need);
    return {
      def,
      text: missionText(def),
      state: claimed ? 'claimed' : done ? 'ready' : 'active',
      fraction: need > 0 ? have / need : 1,
      progressLabel: progressLabel(def.goal, have),
    };
  });
}

export function getAchievements() {
  const got = G.progress.achievements;
  return ACHIEVEMENTS.map(def => {
    const earnedDay = got[def.id] ?? null;
    const need = def.goal.target;
    const have = earnedDay !== null ? need : Math.min(goalValue(def.goal), need);
    return {
      def,
      text: missionText(def),
      earned: earnedDay !== null,
      earnedDay,
      fraction: need > 0 ? have / need : 1,
      progressLabel: progressLabel(def.goal, have),
    };
  });
}

export function achievementCount() {
  return Object.keys(G.progress.achievements).length;
}

export function readyMissionCount() {
  const P = G.progress;
  return P.completed.filter(id => !P.claimed.includes(id)).length;
}

export function claimMission(id) {
  const P = G.progress;
  const def = MISSIONS.find(m => m.id === id);
  if (!def || !P.completed.includes(id) || P.claimed.includes(id)) return false;
  P.claimed.push(id);
  P.bonusXp += def.xp;
  showToast(fill(S.claimedToast, { title: def.title, xp: def.xp }), { kind: 'success' });
  G.uiDirty = true;
  requestSave('mission');
  return true;
}

// Pure check used by updateProgress and the offline summary: which goals
// are met now but not yet recorded. Never pays anything itself.
export function pendingRewards() {
  const P = G.progress;
  return {
    missions: MISSIONS.filter(d => !P.completed.includes(d.id) && goalValue(d.goal) >= d.goal.target),
    achievements: ACHIEVEMENTS.filter(d => !(d.id in P.achievements) && goalValue(d.goal) >= d.goal.target),
  };
}

// Throttled from the UI loop. Completion latches, so a goal that is only
// true for a moment (one good day, a full storeroom) stays done.
export function updateProgress() {
  if (!tradingLedgers().length) return;
  const P = G.progress;
  const pending = pendingRewards();
  for (const def of pending.missions) {
    P.completed.push(def.id);
    showToast(fill(S.completeNotice, { title: def.title }), { kind: 'success' });
  }
  for (const def of pending.achievements) {
    P.achievements[def.id] = G.day;
    P.bonusXp += def.xp;
    showToast(fill(GAME_UI.strings.achievements.earned, { title: def.title, xp: def.xp }), { kind: 'success' });
  }
  const info = getLevelInfo();
  const levelled = info.level > P.level;
  if (levelled) {
    const oldRank = rankForLevel(P.level);
    P.level = info.level;
    sfxUnlock();
    const key = info.rank.id !== oldRank.id ? 'rankUp' : 'levelUp';
    showToast(fill(S[key], { level: info.level, title: info.title }), { kind: 'success' });
  }
  if (pending.missions.length || pending.achievements.length || levelled) requestSave('progress');
}

// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Player XP, levels and missions
// ═══════════════════════════════════════════════════════════════
// Trading XP is derived from the business ledger every time it is read,
// so it can never drift from real sales. Only mission state and claimed
// mission XP are stored (G.progress, plain data).

import { G } from './game.js';
import { PLAYER_XP, MISSIONS } from './progress-config.js';
import { GAME_UI } from './ui-config.js';
import { isExpansionPurchased } from './floorplan.js';
import { formatMoney } from './format.js';
import { showToast } from './ui/toast.js';
import { sfxUnlock } from './sfx.js';

const S = GAME_UI.strings.missions;
const MONEY_GOALS = new Set(['revenue', 'dayRevenue', 'totalRevenue']);

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

export function earnedXp() {
  const L = G.business?.lifetime;
  const tradeXp = L
    ? L.sales * PLAYER_XP.perSale + Math.floor(L.revenueCents / 100 / PLAYER_XP.randsPerXp)
    : 0;
  return tradeXp + G.progress.bonusXp;
}

export function levelForXp(xp) {
  let level = 1;
  PLAYER_XP.levels.forEach((need, i) => { if (xp >= need) level = i + 1; });
  return level;
}

export function getLevelInfo() {
  const xp = earnedXp();
  const level = levelForXp(xp);
  const floor = PLAYER_XP.levels[level - 1];
  const next = PLAYER_XP.levels[level] ?? null;
  return {
    xp, level, floor, next,
    title: PLAYER_XP.titles[level - 1] || '',
    fraction: next ? (xp - floor) / (next - floor) : 1,
  };
}

function goalValue(goal) {
  const b = G.business;
  const L = b?.lifetime;
  switch (goal.type) {
    case 'sales': return L?.sales || 0;
    case 'revenue': return L ? L.revenueCents / 100 : 0;
    case 'dayRevenue':
      return Math.max(b?.today.revenueCents || 0, b?.yesterday?.revenueCents || 0) / 100;
    case 'stockOrder': return L && L.purchasesCents > (b.openingStockCents || 0) ? 1 : 0;
    case 'profitDay': return (b?.yesterday?.netCents || 0) > 0 ? 1 : 0;
    case 'expansion': return isExpansionPurchased(goal.id) ? 1 : 0;
    case 'totalRevenue': return G.totalRevenue;
    default: return 0;
  }
}

function formatGoal(goal, n) {
  return MONEY_GOALS.has(goal.type) ? formatMoney(n) : String(Math.floor(n));
}

export function missionText(m) {
  return fill(m.text, { target: formatGoal(m.goal, m.goal.target) });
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
      progressLabel: need > 1 ? fill(S.progress, { have: formatGoal(def.goal, have), need: formatGoal(def.goal, need) }) : '',
    };
  });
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
  return true;
}

// Throttled from the UI loop. Completion latches, so a goal that is only
// true for a moment (one good day) stays done.
export function updateProgress() {
  if (!G.business) return;
  const P = G.progress;
  for (const def of MISSIONS) {
    if (P.completed.includes(def.id)) continue;
    if (goalValue(def.goal) >= def.goal.target) {
      P.completed.push(def.id);
      showToast(fill(S.completeNotice, { title: def.title }), { kind: 'success' });
    }
  }
  const info = getLevelInfo();
  if (info.level > P.level) {
    P.level = info.level;
    sfxUnlock();
    showToast(fill(S.levelUp, { level: info.level, title: info.title }), { kind: 'success' });
  }
}

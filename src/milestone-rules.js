// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Upgrade milestone rules
// ═══════════════════════════════════════════════════════════════
// Pure rules for premises upgrade milestones (docs/GROWTH.md). A milestone
// is reached the first time every requirement of a business's next
// premises level is met; it is recorded once, the player is told once,
// and the level stays available from then on. The requirements live in
// each catalogue entry's premises[].requires (business-catalog.js) and
// are checked by checkRequirements (business-registry.js). No game state
// is read here; milestones.js applies the rules.
//
// State (G.empire.milestones):
//   { reached: [{ businessId, level, day, notified }] }
//   level     the premises level the milestone makes available
//   day       game day it was reached
//   notified  the player has been shown it (never shown again)

const MAX_REACHED = 100;

export function emptyMilestones() {
  return { reached: [] };
}

export function findMilestone(state, businessId, level) {
  return (state?.reached || []).find(m => m.businessId === businessId && m.level === level) || null;
}

export function hasReached(state, businessId, level) {
  return !!findMilestone(state, businessId, level);
}

// Records a milestone once; returns the record, or null when it was
// already recorded.
export function addMilestone(state, businessId, level, day) {
  if (hasReached(state, businessId, level)) return null;
  const m = { businessId, level, day, notified: false };
  state.reached.push(m);
  if (state.reached.length > MAX_REACHED) state.reached.splice(0, state.reached.length - MAX_REACHED);
  return m;
}

// The milestone waiting to be bought for a business: its next level was
// reached and not yet bought. null when there is none.
export function readyMilestone(state, businessId, currentLevel) {
  return findMilestone(state, businessId, (currentLevel || 1) + 1);
}

// Fits saved milestones to the owned businesses and their premises
// levels: unknown businesses or levels are dropped, duplicates merged.
// levelsOf(businessId) -> array of premises level numbers.
export function normaliseMilestones(raw, businesses, levelsOf) {
  const out = emptyMilestones();
  const list = Array.isArray(raw?.reached) ? raw.reached : [];
  for (const m of list) {
    if (!m || typeof m.businessId !== 'string' || !businesses[m.businessId]) continue;
    if (!Number.isInteger(m.level) || m.level < 2 || !levelsOf(m.businessId).includes(m.level)) continue;
    if (hasReached(out, m.businessId, m.level)) continue;
    out.reached.push({
      businessId: m.businessId,
      level: m.level,
      day: Number.isFinite(m.day) && m.day >= 1 ? Math.floor(m.day) : 1,
      notified: m.notified === true,
    });
  }
  out.reached = out.reached.slice(-MAX_REACHED);
  return out;
}

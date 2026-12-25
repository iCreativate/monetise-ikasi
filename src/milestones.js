// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Upgrade milestones (runtime)
// ═══════════════════════════════════════════════════════════════
// Watches every open business: the first time all the requirements of its
// next premises level are met (cash aside), the milestone is recorded in
// G.empire.milestones, the player is told once, and the level stays
// available until it is bought. Buying is always the player's choice
// (ownership.js upgradePremises). Rules: milestone-rules.js; requirements:
// business-catalog.js premises[].requires; docs/GROWTH.md.

import { G } from './game.js';
import { ownedBusinessIds, getBusinessRecord, checkPremisesUpgrade, premisesLevelOf } from './empire.js';
import { addMilestone, emptyMilestones, readyMilestone } from './milestone-rules.js';
import { requestSave } from './save-events.js';

// Checked every few frames, so a milestone reached by a sale, a hire or a
// fitting bought while paused shows within a moment.
const CHECK_EVERY = 30;
let calls = 0;
const listeners = [];

function state() {
  if (!G.empire.milestones) G.empire.milestones = emptyMilestones();
  return G.empire.milestones;
}

// fn(milestone) -> true when it was shown to the player.
export function onMilestone(fn) {
  listeners.push(fn);
}

export function tickMilestones() {
  if (!G.businessRun || !G.empire) return;
  if (calls++ % CHECK_EVERY) return;
  checkMilestones();
}

// Records every newly reached milestone and tells the player about any
// not yet shown. Returns the milestones recorded now.
export function checkMilestones() {
  if (!G.empire) return [];
  const found = [];
  for (const id of ownedBusinessIds()) {
    const rec = getBusinessRecord(id);
    if (!rec || rec.openedDay == null) continue;
    const check = checkPremisesUpgrade(id);
    if (!check.next || !(check.ok || check.reason === 'cant_afford') || check.requirements?.reached) continue;
    const m = recordMilestone(id, check.next.level);
    if (m) found.push(m);
  }
  announcePending();
  return found;
}

// Records a milestone once (also used by the test tools to stand in for
// weeks of trading). quiet: recorded as already shown.
export function recordMilestone(businessId, level, { quiet = false } = {}) {
  const m = addMilestone(state(), businessId, level, G.day);
  if (!m) return null;
  if (quiet) m.notified = true;
  G.uiDirty = true;
  requestSave('milestone');
  return m;
}

// Shows each reached milestone the player has not seen. One for a level
// already bought needs no notice.
function announcePending() {
  for (const m of state().reached) {
    if (m.notified) continue;
    if (!getBusinessRecord(m.businessId) || premisesLevelOf(m.businessId) >= m.level) { m.notified = true; continue; }
    if (listeners.some(fn => fn(m) === true)) {
      m.notified = true;
      requestSave('milestone_seen');
    }
  }
}

// The reached milestone waiting to be bought for a business, or null.
export function upgradeReady(businessId) {
  if (!getBusinessRecord(businessId)) return null;
  return readyMilestone(G.empire?.milestones, businessId, premisesLevelOf(businessId));
}

// Plots of businesses with an upgrade waiting (map badges).
export function upgradeReadyPlots() {
  const out = new Set();
  for (const id of ownedBusinessIds()) {
    if (upgradeReady(id)) out.add(getBusinessRecord(id).plotId);
  }
  return out;
}

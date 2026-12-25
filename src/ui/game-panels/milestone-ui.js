// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — "Building upgrade available" notice
// ═══════════════════════════════════════════════════════════════
// Shown once per milestone (milestones.js) as a card under the HUD that
// does not pause or block the game: the business, its stage now and next,
// what was achieved, what the upgrade brings, its cost and any cash still
// needed, and a button to the business's growth plan. Several milestones
// at once wait their turn. The text also goes to the notification log.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { getGrowth } from '../../empire.js';
import { onMilestone } from '../../milestones.js';
import { pushNotice } from '../../notices.js';
import { formatMoney } from '../../format.js';
import { el, icon, button, fill } from '../ui-kit.js';
import { openPanel } from '../sheet.js';
import { achievedText, changeLines } from './growth.js';
import { sfxUnlock } from '../../sfx.js';

const S = GAME_UI.strings.milestone;
const A = GAME_UI.art;
const MAX_BENEFITS = 4;

const queue = [];
let current = null;

export function initMilestoneNotices() {
  onMilestone(m => {
    const card = buildCard(m);
    if (!card) return false;
    pushNotice(fill(S.notice, { business: card.business, next: card.next }), 'success');
    queue.push(card);
    if (!current) showNext();
    return true;
  });
}

function buildCard(m) {
  const d = getGrowth(m.businessId);
  const next = d?.levels.find(l => l.level === m.level);
  if (!d || !next) return null;
  const now = d.premises;
  const met = (next.check?.requirements?.items || []).filter(i => i.met);

  const root = el('div', 'mi-root mi-milestone');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  const head = el('div', 'mi-milestone-head');
  head.append(icon(A.upgrade, 'mi-milestone-art'), el('div', 'mi-milestone-title', S.title));
  root.append(head);
  root.append(el('div', 'mi-milestone-lead', fill(S.congrats, { business: d.entry.name, next: next.title })));
  root.append(el('div', 'mi-milestone-stage', fill(S.stage, { now: now?.title || '', next: next.title })));
  if (met.length) root.append(el('div', 'mi-note', fill(S.achieved, { list: met.map(i => achievedText(i, d.entry)).join(', ') })));
  const benefits = changeLines(next).slice(0, MAX_BENEFITS);
  if (benefits.length) {
    root.append(el('div', 'mi-note', S.benefits));
    const ul = el('ul', 'mi-milestone-list');
    for (const t of benefits) ul.append(el('li', '', t));
    root.append(ul);
  }
  root.append(el('div', 'mi-milestone-cost', fill(S.cost, { amount: formatMoney(next.cost) })));
  const short = next.cost - G.money;
  root.append(el('div', short > 0 ? 'mi-note mi-note-warn' : 'mi-note mi-note-good',
    short > 0 ? fill(S.short, { amount: formatMoney(short) }) : S.afford));

  const actions = el('div', 'mi-milestone-actions');
  actions.append(
    button(S.later, { variant: 'cream', small: true, onClick: () => close() }),
    button(S.view, {
      variant: 'green', small: true, iconSrc: A.upgrade,
      onClick: () => { close(); openPanel('growth', m.businessId); },
    }),
  );
  root.append(actions);
  return { root, business: d.entry.name, next: next.title };
}

function showNext() {
  current = queue.shift() || null;
  if (!current) return;
  document.body.append(current.root);
  sfxUnlock();
}

function close() {
  current?.root.remove();
  current = null;
  showNext();
}

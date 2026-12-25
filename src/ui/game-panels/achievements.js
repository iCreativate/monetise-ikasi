// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Achievements panel
// ═══════════════════════════════════════════════════════════════

import { GAME_UI } from '../../ui-config.js';
import { getAchievements } from '../../progress.js';
import { el, icon, chip, progressBar, setText, setClass, fill } from '../ui-kit.js';

const S = GAME_UI.strings.achievements;
const ART = GAME_UI.achievementArt;
const TIER_TONE = { bronze: 'warn', silver: 'neutral', gold: 'good' };

let r = null;

function mount(view) {
  r = { rows: {} };
  r.count = el('div', 'mi-section');
  view.append(r.count, el('div', 'mi-note', S.how));
  const list = el('div', 'mi-missions');
  for (const a of getAchievements()) {
    const row = el('div', 'mi-mission mi-achievement');
    const art = el('div', 'mi-card-art');
    art.append(icon(ART[a.def.art]));
    const body = el('div', 'mi-card-body');
    const head = el('div', 'mi-card-title', a.def.title);
    const text = el('div', 'mi-card-sub', a.text);
    const bar = progressBar('blue', 'mi-bar-sm');
    const earned = el('div', 'mi-card-sub mi-earned');
    body.append(head, text, bar.root, earned);
    const tail = el('div', 'mi-card-tail');
    tail.append(chip(S.tiers[a.def.tier], TIER_TONE[a.def.tier]), el('span', 'mi-reward', fill(S.reward, { xp: a.def.xp })));
    row.append(art, body, tail);
    list.append(row);
    r.rows[a.def.id] = { row, bar, earned };
  }
  view.append(list);
}

function refresh() {
  if (!r) return;
  const all = getAchievements();
  let n = 0;
  for (const a of all) {
    const ref = r.rows[a.def.id];
    if (!ref) continue;
    if (a.earned) n++;
    setClass(ref.row, 'is-earned', a.earned);
    ref.row.style.order = a.earned ? 1 : 0;
    ref.bar.root.hidden = a.earned;
    if (!a.earned) ref.bar.set(a.fraction, a.progressLabel);
    ref.earned.hidden = !a.earned;
    if (a.earned) setText(ref.earned, fill(S.earnedOn, { day: a.earnedDay }));
  }
  setText(r.count, fill(S.count, { n, total: all.length }));
}

export const achievementsPanel = {
  id: 'achievements',
  nav: 'more',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.achievementArt.gold,
  mount,
  refresh,
};

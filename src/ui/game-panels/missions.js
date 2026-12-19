// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Missions and level panel
// ═══════════════════════════════════════════════════════════════

import { GAME_UI } from '../../ui-config.js';
import { PLAYER_XP } from '../../progress-config.js';
import { getLevelInfo, getMissions, claimMission } from '../../progress.js';
import { formatMoney } from '../../format.js';
import { sfxUnlock } from '../../sfx.js';
import { el, icon, button, chip, progressBar, setText, setClass, fill } from '../ui-kit.js';

const S = GAME_UI.strings.missions;
const A = GAME_UI.art;
const ORDER = { ready: 0, active: 1, claimed: 2 };
const STATE_ART = { ready: A.trophy, active: A.clipboard, claimed: A.tick };

let r = null;

function mount(view) {
  r = { rows: {} };
  const lvl = el('div', 'mi-level-card');
  lvl.append(icon(A.rankBadge, 'mi-level-art'));
  const body = el('div', 'mi-level-info');
  r.levelTitle = el('div', 'mi-level-title');
  r.levelName = el('div', 'mi-level-name');
  r.xpBar = progressBar('gold');
  r.nextRank = el('div', 'mi-level-name mi-level-next');
  body.append(r.levelTitle, r.levelName, r.xpBar.root, r.nextRank);
  lvl.append(body);
  view.append(lvl);
  view.append(el('div', 'mi-note', fill(S.xpHow, { perSale: PLAYER_XP.perSale, randsPerXp: formatMoney(PLAYER_XP.randsPerXp) })));

  r.readyLine = el('div', 'mi-section');
  view.append(r.readyLine);
  const list = el('div', 'mi-missions');
  for (const m of getMissions()) {
    const row = el('div', 'mi-mission');
    const art = el('div', 'mi-card-art');
    const artImg = icon(STATE_ART.active);
    art.append(artImg);
    const b = el('div', 'mi-card-body');
    const title = el('div', 'mi-card-title', m.def.title);
    const text = el('div', 'mi-card-sub', m.text);
    const bar = progressBar('blue', 'mi-bar-sm');
    b.append(title, text, bar.root);
    const tail = el('div', 'mi-card-tail');
    const reward = el('span', 'mi-reward');
    reward.append(icon(A.xp, 'mi-reward-ico'), el('span', null, fill(S.reward, { xp: m.def.xp })));
    const claim = button(S.claim, {
      variant: 'gold', small: true,
      onClick: () => { if (claimMission(m.def.id)) { sfxUnlock(); refresh(); } },
    });
    const done = chip(S.claimed, 'good');
    tail.append(reward, claim, done);
    row.append(art, b, tail);
    list.append(row);
    r.rows[m.def.id] = { row, artImg, text, bar, claim, done, state: null };
  }
  r.allDone = el('div', 'mi-note', S.allDone);
  view.append(list, r.allDone);
}

function refresh() {
  if (!r) return;
  const info = getLevelInfo();
  setText(r.levelTitle, fill(S.levelTitle, { level: info.level }));
  setText(r.levelName, fill(S.rankLine, { title: info.title }));
  setText(r.nextRank, info.nextRank ? fill(S.nextRank, { title: info.nextRank.title, level: info.nextRank.minLevel }) : S.topRank);
  r.xpBar.set(info.fraction, info.next ? fill(GAME_UI.strings.xpLine, { xp: info.xp, next: info.next }) : GAME_UI.strings.xpMax);

  let ready = 0, open = 0;
  for (const m of getMissions()) {
    const ref = r.rows[m.def.id];
    if (!ref) continue;
    if (m.state === 'ready') ready++;
    if (m.state !== 'claimed') open++;
    if (ref.state !== m.state) {
      ref.state = m.state;
      ref.row.style.order = ORDER[m.state];
      ref.artImg.src = STATE_ART[m.state];
      setClass(ref.row, 'is-ready', m.state === 'ready');
      setClass(ref.row, 'is-claimed', m.state === 'claimed');
      ref.claim.hidden = m.state !== 'ready';
      ref.done.hidden = m.state !== 'claimed';
    }
    ref.bar.root.hidden = m.state !== 'active' || m.def.goal.target <= 1;
    if (m.state === 'active') ref.bar.set(m.fraction, m.progressLabel);
  }
  setText(r.readyLine, ready ? fill(S.readyCount, { n: ready }) : '');
  r.readyLine.hidden = !ready;
  r.allDone.hidden = open > 0;
}

export const missionsPanel = {
  id: 'missions',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'missions').icon,
  mount,
  refresh,
};

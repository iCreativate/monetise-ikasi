// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Main game UI: top HUD, bottom navigation, panels
// ═══════════════════════════════════════════════════════════════
// Township runs only. The office HUD and side panel stay in the DOM
// but are hidden by the `mi-ui` body class (see styles/game-ui.css).
// Every HUD value is read from G / the business ledger on each tick.

import { G } from '../game.js';
import { GAME_UI } from '../ui-config.js';
import { ECONOMY } from '../config.js';
import { formatMoney } from '../format.js';
import { getLevelInfo, updateProgress, readyMissionCount } from '../progress.js';
import { initNotices, unreadCount } from '../notices.js';
import { getDashboard } from '../business.js';
import { setSpeed } from './speed.js';
import { sfxClick } from '../sfx.js';
import { el, icon, iconButton, progressBar, setText, setClass, fill, isDialogOpen, closeDialog } from './ui-kit.js';
import {
  initSheet, registerPanel, openPanel, togglePanel, closeSheet, goBack, refreshSheet,
  onSheetChange, currentNavId, isSheetOpen,
} from './sheet.js';
import { applyUiSettings } from './ui-settings.js';
import { businessesPanel } from './game-panels/businesses.js';
import { businessPanel } from './game-panels/business.js';
import { opportunityPanel } from './game-panels/opportunity.js';
import { inventoryPanel, orderPanel } from './game-panels/inventory.js';
import { kitchenPanel } from './game-panels/kitchen.js';
import { deliveriesPanel } from './game-panels/deliveries.js';
import { autoStockPanel } from './game-panels/auto-stock-ui.js';
import { gameClockText } from '../procurement.js';
import { buildPanel } from './game-panels/build.js';
import { missionsPanel } from './game-panels/missions.js';
import { employeesPanel } from './game-panels/employees.js';
import { growthPanel } from './game-panels/growth.js';
import { initMilestoneNotices } from './game-panels/milestone-ui.js';
import { morePanel, settingsPanel, notificationsPanel, helpPanel, aboutPanel } from './game-panels/more.js';
import { savePanel } from './game-panels/save.js';
import { achievementsPanel } from './game-panels/achievements.js';

const S = GAME_UI.strings;
const A = GAME_UI.art;

let active = false;
let started = false;
let hud = null;
let nav = null;
let lastSpeed = 1;

export function isGameUiActive() {
  return active;
}

// Called at boot in township mode: hides the office UI straight away.
export function enableGameUi() {
  active = true;
  document.body.classList.add('mi-ui');
  applyUiSettings();
  initNotices();
}

function buildHud() {
  const root = el('header', 'mi-root mi-hud');
  root.id = 'mi-hud';

  const brand = el('div', 'mi-brand');
  brand.append(icon(GAME_UI.logo, 'mi-brand-logo', S.brand), el('span', 'mi-brand-name', S.brand));

  const cash = el('button', 'mi-chip mi-chip-cash');
  cash.type = 'button';
  cash.setAttribute('aria-label', S.businesses.cash);
  const cashVal = el('span', 'mi-chip-val');
  cash.append(icon(A.cash, 'mi-chip-ico'), cashVal);
  cash.addEventListener('click', () => { sfxClick(); togglePanel('businesses'); });

  const level = el('button', 'mi-chip mi-chip-level');
  level.type = 'button';
  const levelBadge = el('span', 'mi-badge mi-badge-level');
  levelBadge.style.backgroundImage = `url("${A.levelBadge}")`;
  const levelBody = el('span', 'mi-chip-stack');
  const levelVal = el('span', 'mi-chip-val');
  const xpBar = progressBar('gold', 'mi-bar-xs');
  levelBody.append(levelVal, xpBar.root);
  const levelDot = el('span', 'mi-count mi-count-gold');
  levelDot.hidden = true;
  level.append(levelBadge, levelBody, levelDot);
  level.addEventListener('click', () => { sfxClick(); togglePanel('missions'); });

  const day = el('div', 'mi-chip mi-chip-day');
  const dayBadge = el('span', 'mi-badge mi-badge-day');
  dayBadge.style.backgroundImage = `url("${A.dayBadge}")`;
  const dayBody = el('span', 'mi-chip-stack');
  const dayVal = el('span', 'mi-chip-val');
  const dayBar = progressBar('orange', 'mi-bar-xs');
  dayBody.append(dayVal, dayBar.root);
  const pause = el('button', 'mi-speed-btn mi-speed-play');
  pause.type = 'button';
  pause.addEventListener('click', () => {
    sfxClick();
    setSpeed(G.gameSpeed === 0 ? lastSpeed : 0);
    updateHud();
  });
  const speed = el('button', 'mi-speed-btn mi-speed-rate');
  speed.type = 'button';
  speed.addEventListener('click', () => {
    sfxClick();
    const steps = GAME_UI.speeds.filter(s => s > 0);
    const from = G.gameSpeed || lastSpeed;
    const next = steps[(steps.indexOf(from) + 1) % steps.length];
    setSpeed(next);
    updateHud();
  });
  day.append(dayBadge, dayBody, pause, speed);

  const spacer = el('div', 'mi-hud-spacer');
  const bell = iconButton(A.bell, S.notifications.title, () => togglePanel('notifications'), 'mi-hud-btn');
  const bellCount = el('span', 'mi-count');
  bellCount.hidden = true;
  bell.append(bellCount);
  const gear = iconButton(A.settings, S.settings.title, () => togglePanel('settings'), 'mi-hud-btn mi-hud-gear');

  root.append(brand, cash, level, day, spacer, bell, gear);
  document.body.append(root);
  hud = { root, cashVal, levelVal, xpBar, levelDot, level, dayVal, dayBar, pause, speed, bellCount, bell, gear };
}

function buildNav() {
  const root = el('nav', 'mi-root mi-nav');
  root.id = 'mi-nav';
  const items = {};
  for (const n of GAME_UI.nav) {
    const b = el('button', 'mi-nav-btn');
    b.type = 'button';
    b.dataset.id = n.id;
    const count = el('span', 'mi-count');
    count.hidden = true;
    b.append(icon(n.icon, 'mi-nav-ico'), el('span', 'mi-nav-label', n.label), count);
    b.addEventListener('click', () => { sfxClick(); togglePanel(n.id); });
    root.append(b);
    items[n.id] = { b, count };
  }
  document.body.append(root);
  nav = { root, items };
  onSheetChange(() => {
    const navId = currentNavId();
    for (const [id, item] of Object.entries(nav.items)) {
      setClass(item.b, 'active', id === navId);
      item.b.setAttribute('aria-pressed', id === navId ? 'true' : 'false');
    }
    setClass(hud.bell, 'active', currentPanelIs('notifications'));
    setClass(hud.gear, 'active', currentPanelIs('settings'));
  });
}

function currentPanelIs(id) {
  return document.querySelector(`#mi-sheet .mi-view[data-panel="${id}"]:not([hidden])`) !== null;
}

function setCount(node, n, cap = 9) {
  node.hidden = !n;
  setText(node, n > cap ? `${cap}+` : n);
}

function updateHud() {
  if (!hud) return;
  setText(hud.cashVal, formatMoney(G.money));
  setClass(hud.cashVal, 'neg', G.money < 0);

  const info = getLevelInfo();
  setText(hud.levelVal, `${S.levelShort} ${info.level}`);
  hud.xpBar.set(info.fraction);
  hud.level.title = `${info.title} · ${info.next ? fill(S.xpLine, { xp: info.xp, next: info.next }) : S.xpMax}`;
  setCount(hud.levelDot, readyMissionCount());

  setText(hud.dayVal, fill(S.dayLabel, { day: G.day, time: gameClockText() }));
  hud.dayBar.set(G.dayTicks / ECONOMY.day_ticks);
  if (G.gameSpeed > 0) lastSpeed = G.gameSpeed;
  const paused = G.gameSpeed === 0;
  setText(hud.pause, paused ? '▶' : '❚❚');
  hud.pause.setAttribute('aria-label', paused ? S.speedLabels[lastSpeed] : S.speedLabels[0]);
  setClass(hud.pause, 'is-paused', paused);
  setText(hud.speed, `${lastSpeed}×`);
  hud.speed.setAttribute('aria-label', S.settings.speed);

  setCount(hud.bellCount, unreadCount());
}

function updateNavBadges() {
  if (!nav) return;
  setCount(nav.items.missions.count, readyMissionCount());
  const d = getDashboard();
  const low = d ? d.lowStock.length : 0;
  setCount(nav.items.inventory.count, low);
  setClass(nav.items.inventory.count, 'mi-count-warn', low > 0);
}

// Called once the player has picked the business and play begins.
export function startGameUi() {
  if (!active || started) return;
  started = true;
  buildHud();
  initSheet();
  for (const p of [businessesPanel, businessPanel, opportunityPanel, inventoryPanel, orderPanel, kitchenPanel, deliveriesPanel, autoStockPanel, growthPanel, buildPanel, missionsPanel, employeesPanel,
    morePanel, settingsPanel, notificationsPanel, helpPanel, aboutPanel, savePanel, achievementsPanel]) {
    registerPanel(p);
  }
  buildNav();
  initMilestoneNotices();
  document.body.classList.add('mi-started');

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isDialogOpen()) { closeDialog(false); return; }
    if (isSheetOpen()) goBack();
  });
  updateGameUi();
}

// Throttled from the game loop.
export function updateGameUi() {
  if (!started) return;
  updateProgress();
  updateHud();
  updateNavBadges();
  refreshSheet();
}

export function openGameSection(id, arg = null) {
  if (!started) return;
  openPanel(id, arg);
}

export function closeGameSheet() {
  closeSheet();
}

export function toggleGameSection(id) {
  if (!started) return;
  togglePanel(id);
}

// Tapping a character in the world opens their card instead of the office agent panel.
export function showAgentInUi(agent) {
  if (!started) return;
  G.selectedAgent = agent;
  openPanel('employees', agent.id);
}

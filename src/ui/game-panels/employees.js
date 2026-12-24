// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Employees panel
// ═══════════════════════════════════════════════════════════════
// Live cards for everyone in G.agents. Characters with sprite art get
// a portrait cut from their idle frame; others use the staff icon.
// Below the team: each owned business's workstations, headcount by role
// and the roles that can be hired (docs/WORKFORCE.md). Last: automation
// status, its limits and the tiers to buy (docs/AUTOMATION.md).

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { AUTOMATION } from '../../business-config.js';
import { formatMoney } from '../../format.js';
import { characterLibrary, CharacterAnimator } from '../../character-anim.js';
import {
  el, icon, button, chip, progressBar, setText, setClass, fill, card, section, confirmDialog, closeDialog,
  toggleRow, segmented,
} from '../ui-kit.js';
import { getHiringStatus, getWorkstations, ownedBusinessIds, staffOf, ledgerFor } from '../../empire.js';
import { workload } from '../../day-report-rules.js';
import { getCatalogEntry, getRole } from '../../business-registry.js';
import { dismissStaff, checkReassign, reassignStaff } from '../../ownership.js';
import { confirmHire } from './decision-ui.js';
import { getAutomationStatus, buyAutomationTier, setAutomation } from '../../automation.js';
import { showToast } from '../toast.js';
import { focusPoint } from './focus.js';
import { isHiddenAgent } from '../../world.js';

const S = GAME_UI.strings.employees;
const DR = GAME_UI.strings.dayReport;
const SA = GAME_UI.strings.automation;
const A = GAME_UI.art;
const PORTRAIT_PX = 96;

let r = null;
let highlightId = null;

function drawPortrait(canvas, characterId) {
  if (!characterId || !characterLibrary.ready || !characterLibrary.has(characterId)) return false;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const anim = new CharacterAnimator(characterId);
  const height = PORTRAIT_PX * 1.75;
  // Feet below the canvas so the frame shows head and shoulders.
  return anim.draw(ctx, PORTRAIT_PX / 2, PORTRAIT_PX + height * 0.42, 1, { heightPx: height, shadow: false });
}

function agentStatus(a) {
  if (a._servingVisitor) return ['serving', 'good'];
  if (a.state === 'walking') return ['walking', 'info'];
  if (a.state === 'working') return ['working', 'good'];
  if (a.state === 'thinking') return ['thinking', 'info'];
  if (a.state === 'break') return ['break', 'warn'];
  return [a.stationRoom ? 'counter' : 'idle', 'neutral'];
}

function employerOf(a) {
  return a.businessId || G.business?.businessId || null;
}

function businessName(id) {
  return getCatalogEntry(id)?.name || id || '';
}

// The catalogue title for their job at their business, else the agent role's.
function roleTitle(a) {
  if (a.roleKey === 'ceo') return S.owner;
  return getRole(getCatalogEntry(employerOf(a)), a.roleKey)?.title || a.role?.title || a.roleKey;
}

async function confirmDismiss(a) {
  const vars = { name: a.name, title: roleTitle(a).toLowerCase(), amount: formatMoney(a.salary || 0) };
  const ok = await confirmDialog({
    title: fill(S.dismissTitle, vars), body: fill(S.dismissBody, vars),
    confirmLabel: S.dismiss, tone: 'red', art: A.staff,
  });
  if (ok !== true) return;
  const res = dismissStaff(a.id);
  if (res.ok) showToast(fill(S.dismissed, { name: a.name }));
}

// Every job at an owned business this person could move to now.
function moveOptions(a) {
  const options = [];
  for (const id of ownedBusinessIds()) {
    for (const role of getCatalogEntry(id)?.employees || []) {
      if (checkReassign(a.id, id, role.role).ok) options.push({ businessId: id, role });
    }
  }
  return options;
}

async function chooseMove(a) {
  const options = moveOptions(a);
  const body = el('div', 'mi-move-list');
  body.append(el('div', 'mi-note', options.length ? S.moveBody : S.noMoves));
  for (const o of options) {
    body.append(button(fill(S.moveOption, {
      title: o.role.title, business: businessName(o.businessId), wage: formatMoney(o.role.wagePerDay),
    }), { variant: 'cream', small: true, onClick: () => closeDialog(o) }));
  }
  const pick = await confirmDialog({
    title: fill(S.moveTitle, { name: a.name }), body, confirmLabel: S.moveCancel, cancelLabel: null, tone: 'cream', art: A.staff,
  });
  if (!pick || pick === true) return;
  const res = reassignStaff(a.id, pick.businessId, pick.role.role);
  if (res.ok) {
    showToast(fill(S.moved, { name: a.name, title: pick.role.title.toLowerCase(), business: businessName(pick.businessId) }));
  } else {
    showToast(`❌ ${fill(S.hireReasons[res.reason] || res.reason, { station: res.blockedBy || '', level: '', items: '' })}`);
  }
}

function buildCard(a) {
  const root = el('div', 'mi-card mi-employee');
  const art = el('div', 'mi-card-art mi-portrait');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PORTRAIT_PX;
  const fallback = icon(A.staff);
  art.append(canvas, fallback);
  const body = el('div', 'mi-card-body');
  const top = el('div', 'mi-product-top');
  top.append(el('span', 'mi-card-title', a.name));
  const status = chip('', 'neutral');
  top.append(status);
  const sub = el('div', 'mi-card-sub');
  const meta = el('div', 'mi-card-sub');
  const work = el('div', 'mi-card-sub');
  const bars = el('div', 'mi-emp-bars');
  const energy = progressBar('green', 'mi-bar-sm');
  const mood = progressBar('gold', 'mi-bar-sm');
  bars.append(energy.root, mood.root);
  body.append(top, sub, meta, work, bars);
  const tail = el('div', 'mi-card-tail');
  tail.append(button(S.find, { variant: 'cream', small: true, onClick: () => focusPoint(a.x, a.y) }));
  if (a.roleKey !== 'ceo') {
    tail.append(
      button(S.move, { variant: 'blue', small: true, onClick: () => chooseMove(a) }),
      button(S.dismiss, { variant: 'red', small: true, onClick: () => confirmDismiss(a) }),
    );
  }
  root.append(art, body, tail);
  return { a, root, canvas, fallback, status, sub, meta, work, energy, mood, portrait: false };
}

function mount(view) {
  r = { cards: [], sig: null };
  r.summary = el('div', 'mi-alert-row');
  r.summaryText = el('span', 'mi-alert-text');
  r.summary.append(icon(A.cashStack, 'mi-stat-ico'), r.summaryText);
  r.list = el('div', 'mi-employees');
  view.append(r.summary, section(S.team), r.list, section(S.hireTitle));
  r.hire = el('div');
  r.noBusiness = el('div', 'mi-note', S.noBusiness);
  view.append(r.hire, r.noBusiness, el('div', 'mi-note', S.hireNote));
  r.hireSig = '';
  r.auto = el('div', 'mi-automation');
  view.append(section(SA.title), r.auto, el('div', 'mi-note', SA.note));
  r.autoSig = '';
}

function fittingNames(businessId, ids = []) {
  const entry = getCatalogEntry(businessId);
  const all = [...(entry?.equipment || []).map(e => [e.id, e.name]), ...(entry?.upgrades || []).map(u => [u.id, u.title])];
  const names = new Map(all);
  return ids.map(id => names.get(id) || id).join(', ');
}

// One block per owned business: its workstations (used of capacity), the
// headcount by role, and a card per role with a Hire button or the reason
// no one can be hired.
function businessBlock(id) {
  const entry = getCatalogEntry(id);
  const block = el('div', 'mi-workforce');
  block.append(el('div', 'mi-card-title', entry?.name || id));
  const stations = getWorkstations(id);
  const names = new Map(stations.map(st => [st.key, st.name.toLowerCase()]));
  if (stations.length) {
    const row = el('div', 'mi-chip-row');
    row.append(el('span', 'mi-card-sub', `${S.workstations}: `));
    for (const st of stations) {
      if (st.capacity === 0 && st.used === 0) continue;
      row.append(chip(fill(S.workstation, st), st.used >= st.capacity ? 'warn' : 'good'));
    }
    block.append(row);
  }
  const staff = staffOf(id);
  const counts = new Map();
  for (const a of staff) counts.set(roleTitle(a), (counts.get(roleTitle(a)) || 0) + 1);
  block.append(el('div', 'mi-card-sub', staff.length
    ? [...counts].map(([title, n]) => fill(S.byRole, { title, n })).join(' · ')
    : S.noStaff));
  for (const x of getHiringStatus(id)) {
    if (x.reason === 'not_playable') continue;
    const sub = x.canHire
      ? fill(S.hireOpen, { free: x.free, wage: formatMoney(x.role.wagePerDay), name: x.next?.name || '' })
      : fill(S.hireReasons[x.reason] || x.reason, {
        level: x.role.minLevel || 1, items: fittingNames(id, x.missing), station: names.get(x.blockedBy) || x.blockedBy || '',
      });
    const c = card({ art: A.staff, title: fill(S.hireRole, { title: x.role.title, filled: x.filled }), sub });
    if (x.role.does) c.body.append(el('div', 'mi-card-sub', x.role.does));
    if (x.canHire) {
      c.tail.append(button(S.hire, {
        variant: 'green', small: true,
        onClick: async () => {
          const res = await confirmHire(id, x.role.role);
          if (res?.ok) showToast(fill(S.hired, { name: res.agent.name, title: x.role.title.toLowerCase() }));
        },
      }));
    }
    block.append(c.root);
  }
  return block;
}

function refreshHiring() {
  const owned = ownedBusinessIds();
  const slots = owned.map(id => [id, getHiringStatus(id), getWorkstations(id)]);
  const sig = JSON.stringify(slots.map(([id, s, w]) => [id, s.map(x => [x.role.role, x.filled, x.reason, x.free]), w.map(st => [st.used, st.capacity])]))
    + G.agents.map(a => `${a.id}:${a.roleKey}:${a.businessId}`).join(',');
  if (sig === r.hireSig) return;
  r.hireSig = sig;
  r.hire.replaceChildren(...owned.map(businessBlock));
  r.noBusiness.hidden = owned.length > 0;
}

// ─── Automation ────────────────────────────────────────────

const rands = cents => formatMoney(cents / 100);

function automationStatusText(st) {
  const lines = [st.current
    ? fill(SA.level, { n: st.tier, total: st.tiers.length, title: st.current.title })
    : SA.none];
  if (st.current) {
    lines.push(!st.on ? SA.paused
      : st.covered.length ? fill(SA.running, { businesses: st.covered.map(businessName).join(', ') })
        : SA.notRunning);
  }
  const L = st.last;
  if (L) {
    lines.push(L.actions.length
      ? fill(SA.lastRun, { day: L.day, n: L.actions.length, amount: rands(L.spentCents), wages: rands(L.wagesCents) })
      : fill(SA.lastNone, { day: L.day }));
    lines.push(...L.actions);
    if (L.heldBack) lines.push(SA.heldBack[L.heldBack]);
  }
  if (st.current && st.vacancies) lines.push(fill(SA.vacancies, { n: st.vacancies }));
  return lines;
}

async function confirmBuyTier(tier, costCents) {
  const vars = { title: tier.title, text: tier.text, amount: rands(costCents) };
  const ok = await confirmDialog({
    title: fill(SA.buyTitle, vars), body: fill(SA.buyBody, vars), confirmLabel: SA.buy, tone: 'green', art: A.gears,
  });
  if (ok !== true) return;
  const res = buyAutomationTier();
  if (res.ok) showToast(fill(SA.bought, { title: res.tier.title }));
  else showToast(`❌ ${fill(SA.reasons[res.reason] || res.reason, { need: res.need ?? '', amount: rands(res.shortfallCents || 0) })}`);
}

function tierCard(st, tier, i) {
  const n = i + 1;
  const c = card({ art: A.gears, title: tier.title, sub: tier.text });
  if (n <= st.tier) {
    c.tail.append(chip(SA.tierOwned, 'good'));
  } else if (n === st.tier + 1) {
    const next = st.next;
    const amount = rands(Math.round(tier.cost * 100));
    if (next.ok) {
      c.tail.append(button(fill(SA.tierNext, { amount }), {
        variant: 'green', small: true, onClick: () => confirmBuyTier(tier, next.costCents),
      }));
    } else {
      c.tail.append(chip(amount, 'neutral'));
      c.body.append(el('div', 'mi-card-sub', fill(SA.reasons[next.reason] || next.reason, {
        need: next.need ?? '', amount: rands(next.shortfallCents || 0),
      })));
    }
  } else {
    c.tail.append(chip(SA.tierLocked, 'neutral'));
  }
  return c.root;
}

function buildAutomation(st) {
  const nodes = [];
  const status = el('div', 'mi-workforce');
  status.append(el('div', 'mi-card-title', SA.status));
  for (const line of automationStatusText(st)) status.append(el('div', 'mi-card-sub', line));
  nodes.push(status);
  if (st.tier > 0) {
    nodes.push(toggleRow(SA.onLabel, { get: () => getAutomationStatus().on, set: v => setAutomation({ on: v }) }).root);
    nodes.push(el('div', 'mi-card-sub', SA.budget), segmented(
      AUTOMATION.budgetChoices.map(v => [v * 100, formatMoney(v)]),
      { get: () => getAutomationStatus().budgetCents, set: v => setAutomation({ budgetCents: v }) },
    ).root);
    nodes.push(el('div', 'mi-card-sub', SA.reserve), segmented(
      AUTOMATION.reserveChoices.map(v => [v * 100, formatMoney(v)]),
      { get: () => getAutomationStatus().reserveCents, set: v => setAutomation({ reserveCents: v }) },
    ).root);
    if (!st.multiBranch && st.owned.length > 1) {
      nodes.push(el('div', 'mi-card-sub', SA.branch), segmented(
        st.owned.map(id => [id, businessName(id)]),
        { get: () => getAutomationStatus().branch || getAutomationStatus().covered[0] || null, set: v => setAutomation({ branch: v }) },
      ).root, el('div', 'mi-note', SA.branchNote));
    }
  }
  st.tiers.forEach((t, i) => nodes.push(tierCard(st, t, i)));
  return nodes;
}

function refreshAutomation() {
  const st = getAutomationStatus();
  const sig = JSON.stringify([st.tier, st.on, st.budgetCents, st.reserveCents, st.branch, st.covered, st.owned,
    st.vacancies, st.last, st.next.ok, st.next.reason, Math.round((st.next.shortfallCents || 0) / 10000)]);
  if (sig === r.autoSig) return;
  r.autoSig = sig;
  r.auto.replaceChildren(...buildAutomation(st));
}

function rebuildIfNeeded() {
  const people = G.agents.filter(a => !isHiddenAgent(a));
  const sig = people.map(a => a.id).join(',');
  if (sig === r.sig) return;
  r.sig = sig;
  r.cards = people.map(buildCard);
  r.list.replaceChildren(...(r.cards.length ? r.cards.map(c => c.root) : [el('div', 'mi-note', S.noStaff)]));
}

function refresh() {
  if (!r) return;
  rebuildIfNeeded();
  refreshHiring();
  refreshAutomation();
  let wages = 0;
  let count = 0;
  for (const c of r.cards) {
    const a = c.a;
    if (!c.portrait || c.portraitId !== a.characterId) {
      c.portrait = drawPortrait(c.canvas, a.characterId);
      c.portraitId = a.characterId;
      c.canvas.hidden = !c.portrait;
      c.fallback.hidden = c.portrait;
    }
    const [key, tone] = agentStatus(a);
    c.status.setTone(tone);
    setText(c.status, S.states[key]);
    const wage = a.roleKey === 'ceo' ? 0 : (a.salary || 0);
    if (a.roleKey !== 'ceo') count++;
    wages += wage;
    const where = a.roleKey === 'ceo' ? '' : ` · ${businessName(employerOf(a))}`;
    setText(c.sub, wage ? `${roleTitle(a)}${where} · ${fill(S.wage, { amount: formatMoney(wage) })}` : `${roleTitle(a)}${where}`);
    const since = Number.isInteger(a.hiredDay) ? fill(S.employedSince, { day: a.hiredDay }) : S.employed;
    setText(c.meta, a.roleKey === 'ceo' ? '' : (a.unpaidDays > 0 ? `${since} · ${fill(S.unpaid, { days: a.unpaidDays })}` : since));
    const w = a.roleKey === 'ceo' ? null : workload(ledgerFor(employerOf(a))?.today?.work).find(x => x.roleKey === a.roleKey);
    c.work.hidden = !w;
    if (w) setText(c.work, fill(DR.busyToday, { pct: Math.round(w.share * 100), level: DR.levels[w.level] }));
    setClass(c.work, 'mi-note-warn', !!w && w.level !== 'steady');
    c.energy.set(a.energy, `${S.energy} ${Math.round(a.energy * 100)}%`);
    c.energy.tone(a.energy < 0.3 ? 'red' : a.energy < 0.55 ? 'orange' : 'green');
    c.mood.set(a.mood, `${S.mood} ${Math.round(a.mood * 100)}%`);
    setClass(c.root, 'is-highlight', a.id === highlightId);
  }
  setText(r.summaryText, fill(S.summary, { count, amount: formatMoney(wages) }));
}

function show(agentId) {
  highlightId = agentId ?? null;
  if (!r) return;
  refresh();
  const target = r.cards.find(c => c.a.id === highlightId);
  if (target) requestAnimationFrame(() => target.root.scrollIntoView({ block: 'nearest' }));
}

export const employeesPanel = {
  id: 'employees',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'employees').icon,
  mount,
  show,
  refresh,
  hide() { highlightId = null; G.selectedAgent = null; },
};

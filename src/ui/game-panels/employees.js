// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Employees panel
// ═══════════════════════════════════════════════════════════════
// Live cards for everyone in G.agents. Characters with sprite art get
// a portrait cut from their idle frame; others use the staff icon.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { formatMoney } from '../../format.js';
import { characterLibrary, CharacterAnimator } from '../../character-anim.js';
import { el, icon, button, chip, progressBar, setText, setClass, fill, card, section } from '../ui-kit.js';
import { getHiringStatus, ownedBusinessIds } from '../../empire.js';
import { isFoodBusiness } from '../../food.js';
import { getCatalogEntry } from '../../business-registry.js';
import { hireStaff } from '../../ownership.js';
import { showToast } from '../toast.js';
import { focusPoint } from './focus.js';

const S = GAME_UI.strings.employees;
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

function roleTitle(a) {
  if (a.roleKey === 'ceo') return S.owner;
  return a.role?.title || a.roleKey;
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
  const bars = el('div', 'mi-emp-bars');
  const energy = progressBar('green', 'mi-bar-sm');
  const mood = progressBar('gold', 'mi-bar-sm');
  bars.append(energy.root, mood.root);
  body.append(top, sub, bars);
  const tail = el('div', 'mi-card-tail');
  tail.append(button(S.find, { variant: 'cream', small: true, onClick: () => focusPoint(a.x, a.y) }));
  root.append(art, body, tail);
  return { a, root, canvas, fallback, status, sub, energy, mood, portrait: false };
}

function mount(view) {
  r = { cards: [], sig: '' };
  r.summary = el('div', 'mi-alert-row');
  r.summaryText = el('span', 'mi-alert-text');
  r.summary.append(icon(A.cashStack, 'mi-stat-ico'), r.summaryText);
  r.list = el('div', 'mi-employees');
  view.append(r.summary, r.list, section(S.hireTitle));
  r.hire = el('div');
  r.noBusiness = el('div', 'mi-note', S.noBusiness);
  view.append(r.hire, r.noBusiness, el('div', 'mi-note', S.hireNote));
  r.hireSig = '';
}

function fittingNames(businessId, ids = []) {
  const entry = getCatalogEntry(businessId);
  const all = [...(entry?.equipment || []).map(e => [e.id, e.name]), ...(entry?.upgrades || []).map(u => [u.id, u.title])];
  const names = new Map(all);
  return ids.map(id => names.get(id) || id).join(', ');
}

// One card per staff role of every owned business, with a Hire button for
// an open position or the reason no one can be hired.
function refreshHiring() {
  const owned = ownedBusinessIds();
  const slots = owned.flatMap(id => getHiringStatus(id).map(x => ({ ...x, businessId: id })));
  const sig = slots.map(x => `${x.businessId}:${x.role.role}:${x.filled}:${x.reason}`).join('|');
  if (sig === r.hireSig) return;
  r.hireSig = sig;
  r.hire.replaceChildren(...slots.map(x => {
    const c = card({
      art: A.staff,
      title: fill(S.hireRole, { title: x.role.title, filled: x.filled, slots: x.slots }),
      sub: fill(S.hireReasons[x.reason] || x.reason, { level: x.role.minLevel || 1, items: fittingNames(x.businessId, x.missing) }),
    });
    if (x.canHire) {
      c.tail.append(button(S.hire, {
        variant: 'green', small: true,
        onClick: () => {
          const res = hireStaff(x.businessId, isFoodBusiness(x.businessId) ? x.role.role : null);
          if (res.ok) showToast(fill(S.hired, { name: res.agent.name, title: x.role.title.toLowerCase() }));
        },
      }));
    }
    return c.root;
  }));
  r.noBusiness.hidden = owned.length > 0;
}

function rebuildIfNeeded() {
  const sig = G.agents.map(a => a.id).join(',');
  if (sig === r.sig) return;
  r.sig = sig;
  r.cards = G.agents.map(buildCard);
  r.list.replaceChildren(...r.cards.map(c => c.root));
}

function refresh() {
  if (!r) return;
  rebuildIfNeeded();
  refreshHiring();
  let wages = 0;
  for (const c of r.cards) {
    const a = c.a;
    if (!c.portrait) {
      c.portrait = drawPortrait(c.canvas, a.characterId);
      c.canvas.hidden = !c.portrait;
      c.fallback.hidden = c.portrait;
    }
    const [key, tone] = agentStatus(a);
    c.status.setTone(tone);
    setText(c.status, S.states[key]);
    const wage = a.roleKey === 'ceo' ? 0 : (a.salary || 0);
    wages += wage;
    setText(c.sub, wage ? `${roleTitle(a)} · ${fill(S.wage, { amount: formatMoney(wage) })}` : roleTitle(a));
    c.energy.set(a.energy, `${S.energy} ${Math.round(a.energy * 100)}%`);
    c.energy.tone(a.energy < 0.3 ? 'red' : a.energy < 0.55 ? 'orange' : 'green');
    c.mood.set(a.mood, `${S.mood} ${Math.round(a.mood * 100)}%`);
    setClass(c.root, 'is-highlight', a.id === highlightId);
  }
  setText(r.summaryText, `${S.wagesToday}: ${formatMoney(wages)}`);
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

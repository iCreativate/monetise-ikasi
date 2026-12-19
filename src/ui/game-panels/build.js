// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Build panel
// ═══════════════════════════════════════════════════════════════
// Land expansion is real (src/expansion.js). Shop upgrades and new
// businesses are shown as labelled "in development" entries.

import { G } from '../../game.js';
import { GAME_UI } from '../../ui-config.js';
import { TOWNSHIP_WORLD } from '../../world-config.js';
import { getAllExpansions, isExpansionPurchased, isExpansionAvailable } from '../../floorplan.js';
import { buyExpansion } from '../../expansion.js';
import { getPlotStatus } from '../../world.js';
import { formatMoney } from '../../format.js';
import { showToast } from '../toast.js';
import { sfxBuild, sfxError } from '../../sfx.js';
import { el, button, card, chip, section, devPlaceholder, setText, fill, confirmDialog } from '../ui-kit.js';
import { focusTiles } from './focus.js';

const S = GAME_UI.strings.build;
const A = GAME_UI.art;

let r = null;

async function buy(exp) {
  const ok = await confirmDialog({
    title: S.confirmTitle,
    body: fill(S.confirmBody, { name: exp.name.toLowerCase(), amount: formatMoney(exp.cost), after: formatMoney(G.money - exp.cost) }),
    confirmLabel: fill(S.buy, { amount: formatMoney(exp.cost) }),
    tone: 'orange',
    art: A.construction,
  });
  if (!ok) return;
  const res = buyExpansion(exp);
  if (res.ok) {
    sfxBuild();
    showToast(fill(S.bought, { name: exp.name.toLowerCase(), amount: formatMoney(exp.cost) }), { kind: 'success' });
  } else {
    sfxError();
  }
  refresh();
}

function mount(view) {
  r = { land: [], sites: [] };
  view.append(section(S.land));
  const expansions = getAllExpansions();
  for (const exp of expansions) {
    const c = card({ art: A.construction, title: exp.name, sub: S.expansionText[exp.id] || fill(S.landSize, { w: exp.w, h: exp.h }) });
    const tag = chip(S.owned, 'good');
    const buyBtn = button('', { variant: 'orange', small: true, onClick: () => buy(exp) });
    const look = button(S.viewOnMap, { variant: 'cream', small: true, onClick: () => focusTiles(exp, false) });
    c.tail.append(tag, buyBtn, look);
    view.append(c.root);
    r.land.push({ exp, tag, buyBtn });
  }
  if (!expansions.length) view.append(el('div', 'mi-note', S.noLand));

  view.append(section(S.upgrades));
  for (const u of S.upgradeItems) view.append(devPlaceholder(u.title, `${u.text} ${S.upgradeNote}`, A.upgrade));

  view.append(section(S.newBusinesses));
  for (const plot of TOWNSHIP_WORLD.plots) {
    if (plot.kind === 'spaza') continue;
    const c = card({ art: GAME_UI.plotArt[plot.kind], title: S.plotKinds[plot.kind] || plot.id, cls: 'mi-site' });
    const tag = chip('', 'locked');
    const look = button(S.viewOnMap, { variant: 'cream', small: true, onClick: () => focusTiles(plot) });
    c.tail.append(tag, look);
    view.append(c.root);
    r.sites.push({ plot, c, tag });
  }
  view.append(devPlaceholder(S.openBusinessTitle, S.openBusinessText, A.shopfront));
}

function refresh() {
  if (!r) return;
  for (const l of r.land) {
    const owned = isExpansionPurchased(l.exp.id);
    const available = isExpansionAvailable(l.exp);
    const afford = G.money >= l.exp.cost;
    l.tag.hidden = !owned;
    l.buyBtn.hidden = owned;
    if (!owned) {
      l.buyBtn.disabled = !available || !afford;
      const needs = l.exp.requires ? getAllExpansions().find(e => e.id === l.exp.requires) : null;
      l.buyBtn.setLabel(!available && needs
        ? fill(S.requires, { name: needs.name })
        : afford ? fill(S.buy, { amount: formatMoney(l.exp.cost) }) : fill(S.cantAfford, { amount: formatMoney(l.exp.cost) }));
    }
  }
  for (const s of r.sites) {
    const status = getPlotStatus(s.plot.id);
    const B = GAME_UI.strings.businesses;
    if (status === 'locked') {
      s.tag.setTone('locked');
      setText(s.tag, B.locked);
      setText(s.c.sub, fill(B.unlockAt, { need: formatMoney(s.plot.unlock?.totalRevenue || 0) }));
    } else {
      s.tag.setTone('good');
      setText(s.tag, B.available);
      setText(s.c.sub, s.plot.kind === 'vacant' ? B.vacantNote : B.unlockedNote);
    }
  }
}

export const buildPanel = {
  id: 'build',
  title: S.title,
  subtitle: S.subtitle,
  icon: GAME_UI.nav.find(n => n.id === 'build').icon,
  mount,
  refresh,
};

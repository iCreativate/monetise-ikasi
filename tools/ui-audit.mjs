// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — button audit (dev tool, Node, no deps)
//  Opens every panel of the game UI in headless Chrome, in two states (a
//  new run with cash only, and an established run with all three
//  businesses open), and clicks every enabled button on it. A button
//  passes when the click does something the player can see: the game
//  state, the panel, a dialog, a toast or a notice changes. A dialog is
//  then cancelled and, separately, confirmed. Panels reached by a click
//  are audited in turn.
//  Also flags a panel that scrolls sideways (content wider than the sheet).
//    node tools/ui-audit.mjs [--state new|established] [--width 915 --height 412] [--verbose]
//  Exits 1 when a button does nothing, a panel overflows or the page logs an
//  error.
// ═══════════════════════════════════════════════════════════════

import { startBrowser } from './cdp.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const VERBOSE = process.argv.includes('--verbose');
const ONLY = arg('state', null);
const LIB = '/tools/scenario-lib.js';

// Never clicked: they end the run being audited. Each must still ask first,
// which is checked by opening it and cancelling.
const ENDS_RUN = /^(start a )?(new game|start over|reset|restart)/i;

const WIDTH = Number(arg('width', 1280));
const HEIGHT = Number(arg('height', 720));
const b = await startBrowser({ name: 'ui-audit', width: WIDTH, height: HEIGHT });
const { run, check } = b;
await b.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 1000 });

// Runs in the page: everything needed to click one button and see whether
// anything changed.
const PAGE = async () => {
  if (window.__audit) return;
  const { G } = await import('/src/game.js');
  const sheet = await import('/src/ui/sheet.js');
  const kit = await import('/src/ui/ui-kit.js');
  const gui = await import('/src/ui/game-ui.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; };
  const shown = (e) => e.offsetParent !== null && e.getClientRects().length > 0;
  const enabled = (e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const label = (e) => (e.getAttribute('aria-label') || e.title || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const sig = () => hash([
    Math.round(G.money * 100), JSON.stringify(G.empire), JSON.stringify(G.business?.prices || null),
    JSON.stringify(Object.fromEntries(Object.entries(G.ledgers || {}).map(([k, l]) => [k, l.prices]))),
    G.notices?.nextId, G.gameSpeed, JSON.stringify(localStorage),
    sheet.currentPanelId(), JSON.stringify(sheet.currentPanelArg() ?? null),
    document.getElementById('mi-sheet')?.innerHTML || '', document.getElementById('mi-dialog')?.innerHTML || '',
    document.querySelectorAll('.toast').length, document.body.className,
    document.getElementById('mi-hud')?.innerText || '',
  ].join('|'));
  const viewButtons = () => {
    const view = document.querySelector('#mi-sheet .mi-view:not([hidden])');
    return view ? [...view.querySelectorAll('button, [role="button"], a[href]')].filter(shown) : [];
  };
  const open = async (id, arg) => {
    kit.closeDialog(false);
    for (const t of document.querySelectorAll('.toast')) t.remove();
    sheet.closeSheet();
    if (id) gui.openGameSection(id, arg);
    await wait(80);
  };
  window.__audit = { G, sheet, kit, gui, wait, sig, viewButtons, open, label, enabled, shown };
};

async function audit(state) {
  console.log(`\n${state} run`);
  await run(PAGE);
  const navIds = await run(async () => (await import('/src/ui-config.js')).GAME_UI.nav.map(n => n.id));
  const queue = navIds.map(id => ({ id, arg: null }));
  const seen = new Set(queue.map(p => `${p.id}|null`));
  const rows = [];
  const overflowing = [];
  while (queue.length) {
    const p = queue.shift();
    const { count, overflow } = await run(async (id, a) => {
      await window.__audit.open(id, a);
      const body = document.querySelector('#mi-sheet .mi-sheet-body');
      return { count: window.__audit.viewButtons().length, overflow: body ? body.scrollWidth - body.clientWidth : 0 };
    }, p.id, p.arg);
    if (overflow > 1) overflowing.push(`${p.id}${p.arg != null ? `(${p.arg})` : ''} +${overflow}px`);
    const title = await run(() => document.querySelector('#mi-sheet .mi-sheet-title')?.innerText || '');
    if (VERBOSE) console.log(`  panel ${p.id}${p.arg != null ? ` (${JSON.stringify(p.arg)})` : ''} "${title}": ${count} buttons`);
    for (let i = 0; i < count; i++) {
      const r = await run(async (id, a, i, endsRun) => {
        const A = window.__audit;
        await A.open(id, a);
        const btn = A.viewButtons()[i];
        if (!btn) return null;
        const out = { label: A.label(btn), enabled: A.enabled(btn) };
        if (!out.enabled) return out;
        const before = A.sig();
        await A.wait(30);
        if (A.sig() !== before) { out.drift = true; return out; }
        const ends = new RegExp(endsRun, 'i').test(out.label);
        if (btn.classList.contains('active')) { out.current = true; return out; }
        btn.click();
        await A.wait(250);
        // A reset ("Usual order") does nothing while its value is already set:
        // move off it with a neighbouring button, then try again.
        if (A.sig() === before && !A.kit.isDialogOpen()) {
          const other = [...btn.parentElement.querySelectorAll('button')].find(x => x !== btn && A.enabled(x));
          if (other) {
            other.click();
            await A.wait(150);
            const moved = A.sig();
            btn.click();
            await A.wait(250);
            if (A.sig() !== moved) { out.changed = true; out.reset = true; return out; }
          }
        }
        out.dialog = A.kit.isDialogOpen();
        out.changed = A.sig() !== before;
        out.panel = A.sheet.currentPanelId();
        out.arg = A.sheet.currentPanelArg() ?? null;
        if (out.dialog) {
          out.dialogTitle = document.querySelector('#mi-dialog .mi-dialog-title')?.innerText || '';
          const acts = [...document.querySelectorAll('#mi-dialog .mi-dialog-actions button')];
          out.dialogButtons = acts.map(A.label);
          if (ends) { A.kit.closeDialog(false); out.skippedConfirm = true; return out; }
          // A choice dialog has only Cancel below; its choices are in the body.
          const choices = [...document.querySelectorAll('#mi-dialog .mi-dialog-body button')].filter(A.enabled);
          if (choices.length) out.dialogButtons.unshift(...choices.map(A.label));
          const ok = choices[0] || acts[acts.length - 1];
          const mid = A.sig();
          ok?.click();
          await A.wait(250);
          out.confirmChanged = A.sig() !== mid;
          A.kit.closeDialog(false);
        } else if (ends) {
          out.endedWithoutAsking = true;
        }
        return out;
      }, p.id, p.arg, i, ENDS_RUN.source);
      if (!r) continue;
      const where = `${p.id}${p.arg != null ? `(${typeof p.arg === 'object' ? JSON.stringify(p.arg) : p.arg})` : ''}`;
      rows.push({ where, ...r });
      if (r.endedWithoutAsking) {
        check(false, `${where} "${r.label}" ends the run without asking`);
        return rows;
      }
      if (r.panel && (r.panel !== p.id || JSON.stringify(r.arg) !== JSON.stringify(p.arg))) {
        const key = `${r.panel}|${JSON.stringify(r.arg)}`;
        if (!seen.has(key)) { seen.add(key); queue.push({ id: r.panel, arg: r.arg }); }
      }
      if (VERBOSE) console.log(`    ${r.enabled ? (r.current ? 'set ' : r.changed ? 'ok  ' : r.drift ? 'drift' : 'NONE') : 'off '} ${r.label}${r.dialog ? ` → dialog "${r.dialogTitle}" [${r.dialogButtons.join(' / ')}]${r.skippedConfirm ? ' (not confirmed: ends the run)' : r.confirmChanged ? '' : ' CONFIRM DID NOTHING'}` : ''}`);
    }
  }
  const dead = rows.filter(r => r.enabled && !r.changed && !r.drift && !r.current);
  const deadConfirm = rows.filter(r => r.dialog && !r.skippedConfirm && !r.confirmChanged);
  check(dead.length === 0, `every enabled button does something (${rows.filter(r => r.enabled).length} clicked, ${new Set(rows.map(r => r.where)).size} panels)`,
    dead.map(r => `${r.where} "${r.label}"`).join('; '));
  check(deadConfirm.length === 0, 'every dialog\'s confirm button does something', deadConfirm.map(r => `${r.where} "${r.label}" → "${r.dialogTitle}"`).join('; '));
  check(overflowing.length === 0, 'no panel scrolls sideways', overflowing.join('; '));
  const off = rows.filter(r => !r.enabled);
  if (off.length) console.log(`  disabled buttons (should say why nearby): ${off.map(r => `${r.where} "${r.label}"`).join('; ')}`);
  return rows;
}

if (!ONLY || ONLY === 'new') {
  await b.fresh();
  await audit('new');
}
if (!ONLY || ONLY === 'established') {
  await b.fresh();
  await run(async (lib) => {
    const L = await import(lib);
    const { G } = await import('/src/game.js');
    L.openSpaza({ assistants: 2, cash: 200000 });
    L.buyOrderBusiness('kota_takeaway');
    L.buyOrderBusiness('barber_shop');
    L.tradeDays(2, { seedWith: 5, eachDay: L.restockSpaza });
    G.gameSpeed = 0;
  }, LIB);
  await audit('established');
}

check(b.errors.length === 0, 'no console errors', [...new Set(b.errors)].slice(0, 5).join(' | '));
check(b.failed.length === 0, 'no failed requests (missing assets)', [...new Set(b.failed)].slice(0, 8).join(' | '));
console.log(b.failures ? `\n${b.failures} check(s) failed` : '\nall checks passed');
await b.shutdown();

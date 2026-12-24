// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — headless Chrome harness (dev tool, Node, no deps)
//  Serves the repo on a free local port, starts headless Chrome and talks
//  to the page over the DevTools protocol. Used by tools/ui-audit.mjs and
//  tools/e2e-check.mjs. Needs Google Chrome (set CHROME to use another
//  binary) and python3.
// ═══════════════════════════════════════════════════════════════

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function startBrowser({ name = 'cdp', width = 1280, height = 720 } = {}) {
  const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const httpPort = 8790 + Math.floor(Math.random() * 100);
  const cdpPort = 9390 + Math.floor(Math.random() * 100);
  const profile = mkdtempSync(join(tmpdir(), `mi-${name}-`));
  const server = spawn('python3', ['-m', 'http.server', String(httpPort), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-gpu', `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });

  let failures = 0;
  const errors = [];
  const failed = [];

  async function shutdown(code = failures ? 1 : 0) {
    server.kill();
    const exited = new Promise(r => chrome.once('exit', r));
    chrome.kill();
    await Promise.race([exited, sleep(3000)]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    process.exit(code);
  }
  process.on('uncaughtException', async (e) => { console.error(e); await shutdown(1); });

  let targets;
  for (let i = 0; i < 150 && !targets; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json(); } catch { await sleep(200); }
  }
  if (!targets) { console.error('Chrome did not start (set CHROME to its path).'); await shutdown(1); }

  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let nextId = 0;
  const pending = new Map();
  const urls = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push((d.exception?.description || d.text).split('\n')[0]);
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map(a => a.value ?? a.description).join(' ').split('\n')[0]);
    }
    if (m.method === 'Network.requestWillBeSent') urls.set(m.params.requestId, m.params.request.url);
    if (m.method === 'Network.loadingFailed' && !m.params.canceled) failed.push(urls.get(m.params.requestId) || m.params.requestId);
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) failed.push(`${m.params.response.status} ${m.params.response.url}`);
  });
  const send = (method, params = {}) => new Promise(r => {
    const id = ++nextId;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');

  async function run(fn, ...args) {
    const r = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
    });
    const ex = r.result?.exceptionDetails;
    if (ex) throw new Error(ex.exception?.description || ex.text);
    return r.result.result.value;
  }

  function check(ok, label, detail = '') {
    if (!ok) failures++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`);
    return ok;
  }

  async function load() {
    await send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` });
    for (let i = 0; i < 100; i++) {
      await sleep(200);
      const ready = await run(() => document.readyState === 'complete' && !!document.getElementById('mi-play-btn')).catch(() => false);
      if (ready) return;
    }
  }

  // The start screen's Play, then the mission card when a new run begins.
  async function play() {
    await run(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const btn = document.getElementById('mi-play-btn');
      for (let i = 0; i < 300 && btn && btn.disabled; i++) await wait(100);
      btn?.click();
      await wait(900);
      if (document.getElementById('mission-modal')?.style.display !== 'none') document.getElementById('mission-start-btn')?.click();
      await wait(600);
    });
  }

  // A new run with no save: fresh modules, game loop paused.
  async function fresh() {
    await load();
    await run(() => localStorage.clear());
    await load();
    await play();
    await run(async () => { (await import('/src/game.js')).G.gameSpeed = 0; });
  }

  async function screenshot(path) {
    const { writeFileSync } = await import('node:fs');
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(shot.result.data, 'base64'));
  }

  return {
    send, run, check, load, play, fresh, screenshot, shutdown, errors, failed,
    get failures() { return failures; },
  };
}

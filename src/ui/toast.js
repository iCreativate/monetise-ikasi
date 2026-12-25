// ═══════════════════════════════════════════════════════════════
//  BUSINESS TYCOON — Toast Notifications
// ═══════════════════════════════════════════════════════════════

const listeners = [];

// Called with (text, kind) for every toast, e.g. to keep a notification log.
export function onToast(fn) {
  listeners.push(fn);
}

// The leading emoji of the existing toast copy decides its tone.
const KIND_BY_PREFIX = [
  [/^(❌|💀|🚫)/u, 'danger'],
  [/^(⚠️|📉|👋|🏦)/u, 'warning'],
  [/^(✅|🎉|⭐|🔓|🏗️|🎊|💰|🚀)/u, 'success'],
];

export function toastKind(text) {
  for (const [re, kind] of KIND_BY_PREFIX) if (re.test(text)) return kind;
  return 'info';
}

export function showToast(msg, { html = false, kind } = {}) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  if (html) el.innerHTML = msg;
  else el.textContent = msg;
  const text = (el.textContent || '').trim();
  const tone = kind || toastKind(text);
  el.dataset.kind = tone;
  for (const fn of listeners) fn(text, tone);
  if (!container) return;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

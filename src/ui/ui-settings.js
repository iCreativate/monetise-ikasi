// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Device UI preferences
// ═══════════════════════════════════════════════════════════════
// Display preferences belong to the device, not the saved game, so they
// live in localStorage rather than G.

import { GAME_UI } from '../ui-config.js';

const DEFAULTS = { scale: 'normal', minimap: false };
let settings = null;

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(GAME_UI.settingsStorageKey) || '{}');
    return { ...DEFAULTS, ...raw };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getUiSettings() {
  if (!settings) settings = load();
  return settings;
}

export function applyUiSettings() {
  const s = getUiSettings();
  const scale = GAME_UI.uiScales[s.scale] ?? 1;
  document.documentElement.style.setProperty('--mi-scale', String(scale));
  document.body.classList.toggle('mi-show-minimap', !!s.minimap);
}

export function setUiSetting(key, value) {
  getUiSettings()[key] = value;
  try {
    localStorage.setItem(GAME_UI.settingsStorageKey, JSON.stringify(settings));
  } catch { /* private mode: keep the setting for this session */ }
  applyUiSettings();
}

// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Save and offline (idle) income settings
// ═══════════════════════════════════════════════════════════════
// Used by src/save.js (storage, autosave) and src/offline.js (what the
// shop earns while the player is away). See docs/SAVE_SYSTEM.md.

export const SAVE_CONFIG = {
  storageKey: 'monetise-ikasi.save',
  backupKey: 'monetise-ikasi.save.backup',   // previous good save
  corruptKey: 'monetise-ikasi.save.corrupt', // last unreadable save, kept for support
  autosaveSeconds: 30,
  // Purchases, claims and day closes save shortly after they happen, so a
  // burst of orders writes once.
  transactionDelayMs: 1500,
};

export const OFFLINE = {
  maxHours: 8,              // longer absences earn nothing extra
  minMinutes: 2,            // shorter absences are not settled
  gameDaysPerHour: 1,       // the shop trades one game day per real hour away
  // Customers per day away = the shop's measured live arrival rate x this.
  // Below 1 so active play always earns more than leaving the game.
  awayEfficiency: 0.75,
  // Measured rate needs this many live game days; until then fallbackPerDay is used.
  minLiveDays: 1,
  fallbackPerDay: 6,
};

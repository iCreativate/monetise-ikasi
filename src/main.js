// ═══════════════════════════════════════════════════════════════
//  BUSINESS TYCOON v4.0 — AI Office Business Simulator
//  Entry point: imports, init, game loop
// ═══════════════════════════════════════════════════════════════

import { ECONOMY, COMPANY_TYPES, OFFICE_TYPES, COMMON_ROOMS } from './config.js';
import { initEngine, setClickHandler, setBuildDragCallbacks, smoothZoom, toScreen, toTile, getZoom, centerOn } from './engine.js';
import { placeRoom, addCorridor, refreshDoors, getRoomInstances } from './map.js';
import {
  initFloorPlan, pickRandomPlan, getActivePlan,
  getAllExpansions, isExpansionAvailable, isExpansionPurchased,
} from './floorplan.js';
import { G, trackEvent } from './game.js';
import { Agent } from './agent.js';
import { simulationTick } from './simulation.js';
import { render, updateHover } from './renderer/index.js';
import { initMinimap, drawMinimap } from './renderer/minimap.js';
import { initPanels, selectAgent, deselectAgent, updateUI } from './ui/panels.js';
import { initSpeedControls, initKeyboard, setSpeed } from './ui/speed.js';
import { initBuildPanel, toggleBuildPanel, renderBuildPanel, setBuildPanelMode } from './ui/build-panel.js';
import { showEquipmentPanel, hideEquipmentPanel } from './ui/equipment-panel.js';
import { initCashflowGraph, updateCashflowGraph } from './ui/cashflow-graph.js';
import { initFloatingChartPanel } from './ui/floating-chart.js';
import { initStrategyPanel, updateStrategyPanel } from './ui/strategy-panel.js';
import { initIntro, showLevelIntro, hideIntro } from './ui/intro.js';
import { handleBuildClick, handleBuildMouseDown, handleBuildMouseMove, handleBuildMouseUp, setSelectedRoomType, setCorridorMode, isCorridorMode, cycleRotation, resetRotation } from './build-mode.js';
import { initAudio, toggleMusic } from './audio.js';
import { resumeAudioCtx, sfxClick } from './sfx.js';
import { showToast } from './ui/toast.js';
import { initHudPopovers } from './ui/hud-popover.js';
import { aiCeoTick, toggleAiCeo, enableAiCeo } from './ai-ceo.js';
import { TOWNSHIP_WORLD } from './world-config.js';
import { isTownshipEnabled, getTownshipPlan, buildTownshipMap, startTownship, updateWorld, selectWorld, getStartCamera, syncAllPremisesLayouts, restorePremisesBuilds, staffArrivalPoint, isHiddenAgent } from './world.js';
import { SPAZA_BUSINESS, restoreBusiness } from './business.js';
import { KOTA_BUSINESS, BARBER_BUSINESS } from './business-config.js';
import { foodDef } from './food.js';
import { NEW_GAME } from './new-game-config.js';
import { readSavedGame, applySavedState, startSaving, discardSave } from './save.js';
import { showAwaySummary, showLoadNotice } from './ui/game-panels/save.js';
import { loadCharacterLibrary, characterLibrary } from './character-anim.js';
import { showBusinessButton, refreshBusinessPanel, showBusinessBriefing } from './ui/business-panel.js';
import { worldHitTest } from './renderer/world.js';
import { showWorldPanel, hideWorldPanel, refreshWorldPanel } from './ui/world-panel.js';
import { formatMoney } from './format.js';
import { buyExpansion } from './expansion.js';
import { initBoot, markBootReady, brandStartScreens } from './ui/boot.js';
import {
  enableGameUi, startGameUi, updateGameUi, isGameUiActive, toggleGameSection, showAgentInUi,
} from './ui/game-ui.js';
import { openPanel } from './ui/sheet.js';
import { GAME_UI } from './ui-config.js';

// roundRect polyfill
const ctx = document.getElementById('game').getContext('2d');
if (!ctx.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    if (typeof r === 'number') r = [r,r,r,r];
    this.moveTo(x + r[0], y);
    this.lineTo(x + w - r[1], y);
    this.quadraticCurveTo(x + w, y, x + w, y + r[1]);
    this.lineTo(x + w, y + h - r[2]);
    this.quadraticCurveTo(x + w, y + h, x + w - r[2], y + h);
    this.lineTo(x + r[3], y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r[3]);
    this.lineTo(x, y + r[0]);
    this.quadraticCurveTo(x, y, x + r[0], y);
    this.closePath();
  };
}

// ─── Initialize ────────────────────────────────────────────
initEngine();
initMinimap();
initPanels();
initSpeedControls();
initBuildPanel();
initCashflowGraph();
initFloatingChartPanel();
initStrategyPanel();
initIntro();
initAudio();
initHudPopovers();

// ─── Corridor drag painting callbacks ───────────────────────
setBuildDragCallbacks({
  shouldCapture: () => G.buildMode && isCorridorMode(),
  onDown: (sx, sy) => handleBuildMouseDown(sx, sy),
  onMove: (sx, sy) => handleBuildMouseMove(sx, sy),
  onUp: () => handleBuildMouseUp(),
});

// ─── Floor Plan + Starting Layout ────────────────────────────
const township = isTownshipEnabled();
const plan = township
  ? initFloorPlan('township', getTownshipPlan())
  : initFloorPlan(pickRandomPlan());
console.log(`Floor plan: ${plan.name}`);

// Place lobby at plan-specified position
const lp = plan.lobbyPos;
placeRoom('lobby', lp.x, lp.y, 5, 3);

if (township) {
  G.businessRun = true;
  enableGameUi();
  // Roads, yard path and the plots (the spaza premises are for sale)
  buildTownshipMap();
  brandStartScreens();
  showBusinessBriefing(GAME_UI.strings.onboarding.briefing, { cash: formatMoney(NEW_GAME.startCash) });
  const cam = getStartCamera();
  centerOn(cam.x, cam.y, cam.zoom);
} else {
  // Main horizontal corridor
  for (let x = plan.corridorX[0]; x < plan.corridorX[1]; x++) {
    addCorridor(x, plan.corridorY);
    addCorridor(x, plan.corridorY - 1);
  }

  // Entrance corridor connecting lobby to main corridor
  const lobbyMidX = lp.x + 2;
  const minY = Math.min(plan.corridorY - 1, lp.y);
  const maxY = Math.max(plan.corridorY, lp.y + 3);
  for (let y = minY; y <= maxY; y++) {
    addCorridor(lobbyMidX, y);
    addCorridor(lobbyMidX + 1, y);
  }

  // Extra corridors for plans that need them (e.g. U-shape)
  if (plan.extraCorridors) {
    for (const seg of plan.extraCorridors) {
      for (let x = seg.x1; x <= seg.x2; x++) {
        addCorridor(x, seg.y);
        addCorridor(x, seg.y - 1);
      }
    }
  }
}

// ─── Company Picker Modal ─────────────────────────────────
G.gameSpeed = 0; // Pause until company + mission dismissed
let selectedCompanyType = null;
const pickerModal = document.getElementById('company-picker-modal');
const pickerGrid = document.getElementById('company-picker-grid');
const pickerBtn = document.getElementById('company-start-btn');

// Build company picker cards
if (pickerGrid) {
  const allRooms = { ...OFFICE_TYPES, ...COMMON_ROOMS };
  // The township starts with the spaza only; card copy comes from the world config.
  const startTypes = township
    ? Object.keys(TOWNSHIP_WORLD.startCompanies).filter(k => COMPANY_TYPES[k])
    : Object.keys(COMPANY_TYPES);
  for (const typeKey of startTypes) {
    const typeDef = { ...COMPANY_TYPES[typeKey], ...(township ? TOWNSHIP_WORLD.startCompanies[typeKey] : null) };
    const officeIcons = typeDef.available.map(k => allRooms[k]?.icon || '').filter(Boolean).join('');
    const card = document.createElement('div');
    card.className = 'company-card';
    card.dataset.type = typeKey;
    card.innerHTML = `
      ${typeDef.art ? `<img class="company-art" src="${typeDef.art}" alt="" decoding="async">` : ''}
      <div class="company-icon">${typeDef.icon}</div>
      <div class="company-name">${typeDef.name}</div>
      <div class="company-tagline">${typeDef.tagline}</div>
      <div class="company-offices">${typeDef.available.map(k => `<span title="${allRooms[k]?.name || k}">${allRooms[k]?.icon || ''}</span>`).join('')}</div>
    `;
    card.addEventListener('click', () => {
      sfxClick();
      pickerGrid.querySelectorAll('.company-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      selectedCompanyType = typeKey;
      pickerBtn.disabled = false;
      pickerBtn.style.opacity = '1';
      pickerBtn.textContent = `Start as ${typeDef.name} →`;
    });
    pickerGrid.appendChild(card);
  }
}

// ─── Mission Modal (shown first as welcome) ──────────────────────────────────
const missionModal = document.getElementById('mission-modal');
const missionBtn = document.getElementById('mission-start-btn');
if (missionBtn) {
  missionBtn.addEventListener('click', () => {
    resumeAudioCtx();
    sfxClick();
    // The township has no company picker: the player starts with cash and
    // chooses a business in the marketplace.
    if (township) {
      beginRun(Object.keys(TOWNSHIP_WORLD.startCompanies)[0]);
      return;
    }
    // Hide welcome, show company picker
    missionModal.style.display = 'none';
    pickerModal.style.display = 'flex';
  });
}

// ─── Run start (new game or saved game) ───────────────────
// `restored` comes from applySavedState(): the business, if one was bought,
// continues from the save. A new township game starts with cash only.
function beginRun(companyType, restored = null) {
  G.companyType = companyType;
  const companyDef = COMPANY_TYPES[companyType];
  G.unlockedRooms = new Set(companyDef.startUnlocked);
  if (township) startTownship({ chargePrebuilt: false });
  if (township && !restored) G.money = NEW_GAME.startCash;

  missionModal.style.display = 'none';
  pickerModal.style.display = 'none';
  G.gameSpeed = 1;
  G.missionDismissed = true;
  if (!restored) trackEvent('game-start', { company: G.companyType });

  // Spawn CEO
  const ceoLp = getActivePlan()?.lobbyPos || { x: 10, y: 18 };
  const ceo = new Agent('ceo', ceoLp.x + 2, ceoLp.y + 1);
  ceo.name = startWithAiCeo ? 'AI CEO' : 'You';
  ceo.mood = 0.9;
  ceo.skill = 0.5;
  ceo.alignment = 1.0; // CEO always knows the vision
  G.agents.push(ceo);
  G.ceo = ceo;
  const staffSpawn = { x: ceoLp.x + 3, y: ceoLp.y + 1 };
  if (township && restored && (restored.business || Object.keys(G.ledgers).length || restored.staff.length)) {
    // Staff of another business (a Kota cook) start outside their own premises and walk in.
    restoreBusiness(restored.business, restored.staff, s => {
      const arrival = s.businessId && s.businessId !== restored.business?.businessId
        && staffArrivalPoint(s.businessId, foodDef(s.businessId)?.staffArrivalSteps || 0);
      return arrival || staffSpawn;
    }, s => foodDef(s.businessId)?.staff?.[s.roleKey]?.station || null);
    showBusinessButton();
  }
  startGameUi();

  if (township) {
    const away = startSaving({ onAway: showTimeAway });
    if (away) showTimeAway(away);
    // New games begin in the marketplace.
    if (!restored) openPanel('businesses');
  }
}

// Pauses while the summary is open so nothing happens behind it.
async function showTimeAway(summary) {
  const speed = G.gameSpeed || 1;
  G.gameSpeed = 0;
  await showAwaySummary(summary);
  G.gameSpeed = speed;
}

// ─── Company Picker (shown after welcome) ─────────────────────────────────
if (pickerBtn) {
  pickerBtn.addEventListener('click', () => {
    if (!selectedCompanyType) return;
    resumeAudioCtx();
    sfxClick();
    beginRun(selectedCompanyType);

    if (startWithAiCeo) {
      G.gameSpeed = 2;
      enableAiCeo();
      if (aiCeoBtn) {
        aiCeoBtn.style.background = 'linear-gradient(135deg, rgba(60,120,200,0.3), rgba(40,80,160,0.4))';
        aiCeoBtn.style.color = '#80c0ff';
        aiCeoBtn.style.borderColor = 'rgba(100,180,255,0.4)';
      }
    }

    // Update speed button states
    const activeSpeed = startWithAiCeo ? '2' : '1';
    document.querySelectorAll('.speed-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.speed === activeSpeed);
    });
  });
}

// ─── Expansion purchase popup ────────────────────────────────
function showExpansionPopup(exp, sx, sy) {
  // Remove any existing popup
  const old = document.getElementById('expansion-popup');
  if (old) old.remove();

  const canAfford = G.money >= exp.cost;
  const popup = document.createElement('div');
  popup.id = 'expansion-popup';
  popup.style.cssText = `
    position: fixed; left: ${sx}px; top: ${sy - 10}px; transform: translate(-50%, -100%);
    background: rgba(20,17,22,0.97); border: 1px solid rgba(240,160,80,0.4);
    border-radius: 12px; padding: 16px 20px; z-index: 40; text-align: center;
    min-width: 200px; box-shadow: 0 8px 24px rgba(0,0,0,0.6);
    font-family: system-ui; color: #f0d0a0;
  `;
  popup.innerHTML = `
    <div style="font-size: 13px; font-weight: 700; margin-bottom: 4px;">🗺️ ${exp.name}</div>
    <div style="font-size: 11px; color: #a08870; margin-bottom: 10px;">${exp.w}×${exp.h} tiles of new land</div>
    <div style="font-size: 18px; font-weight: 800; margin-bottom: 12px; color: ${canAfford ? '#50c878' : '#e05050'}">
      ${formatMoney(exp.cost)}
    </div>
    <div style="display: flex; gap: 8px; justify-content: center;">
      <button id="exp-buy-btn" ${canAfford ? '' : 'disabled'} style="
        padding: 8px 20px; border-radius: 8px; border: none; cursor: ${canAfford ? 'pointer' : 'not-allowed'};
        background: ${canAfford ? 'linear-gradient(135deg, #e07030, #c05020)' : '#333'};
        color: ${canAfford ? 'white' : '#666'}; font-size: 13px; font-weight: 700;
      ">Buy Land</button>
      <button id="exp-cancel-btn" style="
        padding: 8px 16px; border-radius: 8px; border: 1px solid rgba(240,160,80,0.2);
        background: transparent; color: #a08870; font-size: 13px; cursor: pointer;
      ">Cancel</button>
    </div>
    ${!canAfford ? '<div style="font-size: 10px; color: #e05050; margin-top: 8px;">Not enough funds</div>' : ''}
  `;
  document.body.appendChild(popup);

  const buyBtn = document.getElementById('exp-buy-btn');
  const cancelBtn = document.getElementById('exp-cancel-btn');

  if (buyBtn && canAfford) {
    buyBtn.addEventListener('click', () => {
      sfxClick();
      if (buyExpansion(exp).ok) showToast(`Expanded: ${exp.name}! -${formatMoney(exp.cost)}`);
      popup.remove();
    });
  }

  cancelBtn.addEventListener('click', () => {
    sfxClick();
    popup.remove();
  });

  // Close on click outside
  setTimeout(() => {
    const closer = (e) => {
      if (!popup.contains(e.target)) {
        popup.remove();
        document.removeEventListener('mousedown', closer);
      }
    };
    document.addEventListener('mousedown', closer);
  }, 100);
}

function hitTestExpansion(sx, sy) {
  const { tx, ty } = toTile(sx, sy);
  for (const exp of getAllExpansions()) {
    if (isExpansionPurchased(exp.id)) continue;
    if (!isExpansionAvailable(exp)) continue;
    if (tx >= exp.x && tx < exp.x + exp.w && ty >= exp.y && ty < exp.y + exp.h) {
      return exp;
    }
  }
  return null;
}

// ─── Click handler ─────────────────────────────────────────
setClickHandler((sx, sy) => {
  // A tap has no hover beforehand; refresh hover state at the tap point first.
  updateHover();

  // Close any open expansion popup
  const existingPopup = document.getElementById('expansion-popup');
  if (existingPopup) { existingPopup.remove(); return; }

  // Build mode takes priority
  if (G.buildMode && handleBuildClick(sx, sy)) {
    renderBuildPanel();
    return;
  }

  // Check expansion zone clicks
  const hitExp = hitTestExpansion(sx, sy);
  if (hitExp) {
    showExpansionPopup(hitExp, sx, sy);
    return;
  }

  // Check interactive furniture clicks
  if (G._hoveredFurniture) {
    const { furniture, room } = G._hoveredFurniture;
    showEquipmentPanel(furniture, room);
    return;
  }

  // Check agent clicks
  const zoom = getZoom();
  for (const agent of G.agents) {
    if (isHiddenAgent(agent)) continue;
    const s = toScreen(agent.x, agent.y);
    const dx = sx - s.x, dy = sy - (s.y - 10 * zoom);
    if (Math.abs(dx) < 14 * zoom && Math.abs(dy) < 20 * zoom) {
      selectWorld(null);
      hideWorldPanel();
      if (isGameUiActive()) showAgentInUi(agent);
      else selectAgent(agent);
      return;
    }
  }

  // Township buildings, plots and landmarks
  const hitWorld = worldHitTest(sx, sy);
  if (hitWorld) {
    sfxClick();
    selectWorld(hitWorld);
    showWorldPanel(hitWorld);
    return;
  }

  // Clicked empty space
  deselectAgent();
  hideEquipmentPanel();
  selectWorld(null);
  hideWorldPanel();
});

// ─── Keyboard ──────────────────────────────────────────────
initKeyboard({
  onDeselect: deselectAgent,
  onBuildModeToggle: () => {
    if (isGameUiActive()) { G.buildMode = false; toggleGameSection('build'); return; }
    setBuildPanelMode('build');
    toggleBuildPanel(G.buildMode);
    if (!G.buildMode) { setSelectedRoomType(null); setCorridorMode(false); resetRotation(); }
    const hireBtn = document.getElementById('hire-btn');
    if (hireBtn) hireBtn.classList.remove('active');
    const buildButton = document.getElementById('build-btn');
    if (buildButton) buildButton.classList.toggle('active', G.buildMode);
    renderBuildPanel();
  },
  onBuildModeExit: () => {
    toggleBuildPanel(false);
    setSelectedRoomType(null);
    setCorridorMode(false);
    resetRotation();
    setBuildPanelMode('build');
    const buildButton = document.getElementById('build-btn');
    if (buildButton) buildButton.classList.remove('active');
    const hireBtn = document.getElementById('hire-btn');
    if (hireBtn) hireBtn.classList.remove('active');
  },
  onRotate: () => {
    cycleRotation();
  },
  onHireModeToggle: () => {
    if (isGameUiActive()) { toggleGameSection('employees'); return; }
    const panel = document.getElementById('build-panel');
    const hireButton = document.getElementById('hire-btn');
    const buildButton = document.getElementById('build-btn');
    const alreadyOpenForHire = panel?.classList.contains('visible') && hireButton?.classList.contains('active');
    const willShow = !alreadyOpenForHire;

    setBuildPanelMode('hire');
    G.buildMode = false;
    setSelectedRoomType(null);
    toggleBuildPanel(willShow);

    if (hireButton) hireButton.classList.toggle('active', willShow);
    if (buildButton) buildButton.classList.remove('active');
    renderBuildPanel();
  },
});

// ─── Build button ──────────────────────────────────────────
const buildBtn = document.getElementById('build-btn');
if (buildBtn) {
  buildBtn.addEventListener('click', () => {
    sfxClick();
    setBuildPanelMode('build');
    G.buildMode = !G.buildMode;
    toggleBuildPanel(G.buildMode);
    if (!G.buildMode) { setSelectedRoomType(null); setCorridorMode(false); }
    buildBtn.classList.toggle('active', G.buildMode);
    const hireBtn = document.getElementById('hire-btn');
    if (hireBtn) hireBtn.classList.remove('active');
    renderBuildPanel();
  });
}

const hireBtn = document.getElementById('hire-btn');
if (hireBtn) {
  hireBtn.addEventListener('click', () => {
    sfxClick();
    const panel = document.getElementById('build-panel');
    const alreadyOpenForHire = panel?.classList.contains('visible') && hireBtn.classList.contains('active');
    const willShow = !alreadyOpenForHire;

    setBuildPanelMode('hire');
    G.buildMode = false;
    setSelectedRoomType(null);
    toggleBuildPanel(willShow);

    hireBtn.classList.toggle('active', willShow);
    if (buildBtn) buildBtn.classList.remove('active');
    renderBuildPanel();
  });
}

// Agent panel close
const closeBtn = document.querySelector('#agent-panel .btn-close');
if (closeBtn) closeBtn.addEventListener('click', deselectAgent);

// Music toggle
const musicBtn = document.getElementById('music-btn');
if (musicBtn) {
  musicBtn.addEventListener('click', () => {
    resumeAudioCtx();
    const playing = toggleMusic();
    musicBtn.textContent = playing ? '🎵' : '🔇';
  });
}

const levelIntro = document.getElementById('level-intro');
if (levelIntro) levelIntro.addEventListener('click', hideIntro);

// ─── AI CEO button (in-game toggle) ────────────────────
const aiCeoBtn = document.getElementById('ai-ceo-btn');
if (aiCeoBtn) {
  aiCeoBtn.addEventListener('click', () => {
    sfxClick();
    const enabled = toggleAiCeo();
    aiCeoBtn.style.background = enabled ? 'linear-gradient(135deg, rgba(60,120,200,0.3), rgba(40,80,160,0.4))' : 'transparent';
    aiCeoBtn.style.color = enabled ? '#80c0ff' : 'var(--text-dim)';
    aiCeoBtn.style.borderColor = enabled ? 'rgba(100,180,255,0.4)' : 'var(--border)';
  });
}

// ─── AI CEO button in mission modal ────────────────────
let startWithAiCeo = false;
const missionAiBtn = document.getElementById('mission-ai-btn');
if (missionAiBtn) {
  missionAiBtn.addEventListener('click', () => {
    // The AI CEO plays the office game (rooms, projects, loans); it has no township strategy.
    if (township) return;
    resumeAudioCtx();
    sfxClick();
    startWithAiCeo = true;
    // Hide welcome, show company picker
    missionModal.style.display = 'none';
    pickerModal.style.display = 'flex';
  });
}

// ─── Restart Handler ──────────────────────────────────────
window.addEventListener('studio-tycoon-restart', () => {
  discardSave();
  // Reset game state
  G.reset();

  // Re-init map (need to reimport these)
  // For now, just reload the page for a clean restart
  window.location.reload();
});

// ─── Game Loop ─────────────────────────────────────────────
let lastTime = 0;
let uiCounter = 0;

function gameLoop(time) {
  const rawDt = Math.min((time - lastTime) / 16.67, 4);
  lastTime = time;
  const dt = rawDt * G.gameSpeed;
  G.gameTick += dt;
  G.frameCount++;

  // Smooth zoom
  smoothZoom();

  // Simulation
  simulationTick(dt);

  // AI CEO autonomous play (pass rawDt so it works even when paused for events)
  aiCeoTick(dt || rawDt);

  // Hover detection
  updateHover();

  // Render
  render();

  // UI updates (throttled)
  uiCounter++;
  if (uiCounter % 20 === 0) {
    updateUI();
    updateStrategyPanel();
    updateCashflowGraph();
    if (township) { updateWorld(); refreshWorldPanel(); updateGameUi(); }
    refreshBusinessPanel();
    // Refresh build panel affordability
    if (uiCounter % 60 === 0) {
      const panel = document.getElementById('build-panel');
      if (panel?.classList.contains('visible')) renderBuildPanel();
    }
  }
  if (uiCounter % 30 === 0) drawMinimap();

  requestAnimationFrame(gameLoop);
}

// ─── Start ─────────────────────────────────────────────────
// Optional: without it, characters keep their procedural drawing.
loadCharacterLibrary().then(ok => {
  if (!ok) return;
  const kotaStaff = Object.values(KOTA_BUSINESS.staff);
  const barberStaff = Object.values(BARBER_BUSINESS.staff);
  characterLibrary.preload([SPAZA_BUSINESS.assistant.characterId, ...[...kotaStaff, ...barberStaff].map(s => s.characterId).filter(Boolean)]);
  // Cast members with a walk cycle walk in from the pavement before taking their post.
  characterLibrary.preload(kotaStaff.flatMap(s => (s.cast || []).map(c => c.characterId)), ['static', 'walk']);
  // Customers only ever walk or stand on their own neutral walk frame.
  characterLibrary.preload([...SPAZA_BUSINESS.customers.roster, ...KOTA_BUSINESS.customers.roster, ...BARBER_BUSINESS.customers.roster].map(r => r.characterId), ['walk']);
  characterLibrary.preload(KOTA_BUSINESS.customers.staticRoster.map(r => r.characterId), ['static']);
});
// A saved township game skips the welcome and picker: the save is applied
// now so the world behind the splash is the player's, and the run (and the
// clock, including time away) starts when they tap Continue.
const saved = township ? readSavedGame() : null;
const restored = saved?.save ? applySavedState(saved.save) : null;
// The shop stands on the footprint of its saved premises level.
if (restored) { syncAllPremisesLayouts(); restorePremisesBuilds(); }
initBoot({
  hasSave: !!restored,
  onStart: () => {
    resumeAudioCtx();
    sfxClick();
    if (restored) beginRun(restored.companyType, restored);
    if (saved) showLoadNotice(saved.status);
  },
});
updateUI();
updateStrategyPanel();
requestAnimationFrame(gameLoop);
markBootReady();

console.log('Monetise iKasi loaded — built on Business Tycoon by TeamDay.ai (MIT)');
console.log('B = Build mode | C = Corridor tool | R = Rotate | Drag = Pan | Scroll = Zoom');

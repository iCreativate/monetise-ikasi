const CACHE_VERSION = 'v0.57';

const PRECACHE_URLS = [
  './',
  './index.html',
  './og-image.jpg',
  './src/main.js',
  './src/loading.js',
  './src/ui/boot.js',
  './src/game.js',
  './src/engine.js',
  './src/config.js',
  './src/simulation.js',
  './src/economy.js',
  './src/progression.js',
  './src/events.js',
  './src/agent.js',
  './src/visitor.js',
  './src/project.js',
  './src/recruitment.js',
  './src/map.js',
  './src/floorplan.js',
  './src/build-mode.js',
  './src/rotation.js',
  './src/pathfinding.js',
  './src/audio.js',
  './src/sfx.js',
  './src/ai-ceo.js',
  './src/interior-config.js',
  './src/scene-config.js',
  './src/kitchen.js',
  './src/food.js',
  './src/finance.js',
  './src/pricing.js',
  './src/maintenance.js',
  './src/equipment.js',
  './src/spoilage.js',
  './src/payroll.js',
  './src/distress-rules.js',
  './src/distress.js',
  './src/resale-rules.js',
  './src/resale.js',
  './src/forecast.js',
  './src/day-report-rules.js',
  './src/day-report.js',
  './src/decisions.js',
  './src/service-ledger.js',
  './src/automation-rules.js',
  './src/automation.js',
  './src/procurement-config.js',
  './src/procurement-rules.js',
  './src/procurement.js',
  './src/truck-rules.js',
  './src/milestone-rules.js',
  './src/milestones.js',
  './src/food-customer.js',
  './src/character-config.js',
  './src/world-config.js',
  './src/world.js',
  './src/format.js',
  './src/character-anim.js',
  './src/business-config.js',
  './src/inventory.js',
  './src/customer.js',
  './src/business.js',
  './src/ui-config.js',
  './src/progress-config.js',
  './src/progress.js',
  './src/notices.js',
  './src/save-config.js',
  './src/save-format.js',
  './src/save-events.js',
  './src/business-catalog.js',
  './src/business-registry.js',
  './src/empire.js',
  './src/ownership.js',
  './src/new-game-config.js',
  './src/save.js',
  './src/offline.js',
  './src/expansion.js',
  './src/renderer/index.js',
  './src/renderer/props.js',
  './src/renderer/world.js',
  './src/renderer/scene.js',
  './src/renderer/trucks.js',
  './src/renderer/floor.js',
  './src/renderer/walls.js',
  './src/renderer/furniture.js',
  './src/renderer/agents.js',
  './src/renderer/effects.js',
  './src/renderer/minimap.js',
  './src/renderer/primitives.js',
  './src/ui/panels.js',
  './src/ui/build-panel.js',
  './src/ui/equipment-panel.js',
  './src/ui/hud-popover.js',
  './src/ui/speed.js',
  './src/ui/toast.js',
  './src/ui/intro.js',
  './src/ui/cashflow-graph.js',
  './src/ui/floating-chart.js',
  './src/ui/analytics-panel.js',
  './src/ui/strategy-panel.js',
  './src/ui/loan.js',
  './src/ui/world-panel.js',
  './src/ui/business-panel.js',
  './src/ui/ui-kit.js',
  './src/ui/sheet.js',
  './src/ui/ui-settings.js',
  './src/ui/game-ui.js',
  './src/ui/game-panels/focus.js',
  './src/ui/game-panels/businesses.js',
  './src/ui/game-panels/business.js',
  './src/ui/game-panels/distress-ui.js',
  './src/ui/game-panels/resale-ui.js',
  './src/ui/game-panels/decision-ui.js',
  './src/ui/game-panels/day-report-ui.js',
  './src/ui/game-panels/inventory.js',
  './src/ui/game-panels/kitchen.js',
  './src/ui/game-panels/deliveries.js',
  './src/ui/game-panels/auto-stock-ui.js',
  './src/ui/game-panels/price-control.js',
  './src/ui/game-panels/build.js',
  './src/ui/game-panels/missions.js',
  './src/ui/game-panels/employees.js',
  './src/ui/game-panels/growth.js',
  './src/ui/game-panels/milestone-ui.js',
  './src/ui/game-panels/more.js',
  './src/ui/game-panels/save.js',
  './src/ui/game-panels/achievements.js',
  './src/ui/game-panels/opportunity.js',
  './styles/brand.css',
  './styles/game-ui.css',
  './manifest.json',
  './assets/brand/logo-badge-560.webp',
  './assets/brand/township-1280.jpg',
  './assets/brand/splash-1280.jpg',
  './assets/brand/splash-1920.jpg',
  './assets/brand/businesses/spaza_shop.jpg',
  './assets/icons/app/icon-32.png',
  './assets/icons/app/icon-48.png',
  './assets/icons/app/icon-144.png',
  './assets/icons/app/icon-192.png',
  './assets/icons/app/icon-512.png',
  './assets/icons/app/icon-maskable-192.png',
  './assets/icons/app/icon-maskable-512.png',
  './assets/icons/app/apple-touch-icon-180.png',
  './assets/office-bgm.mp3',
  './assets/jazz-bgm.mp3',
  './assets/chill-lobby-bgm.mp3',
  './assets/transport-bgm.mp3',
];

const isLocalhost = self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1';

self.addEventListener('install', (event) => {
  if (isLocalhost) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
      .then(() => {
        // Tell all open tabs to reload with the new version
        self.clients.matchAll({ type: 'window' }).then((clients) => {
          clients.forEach((client) => client.postMessage({ type: 'SW_UPDATED' }));
        });
      })
  );
});

self.addEventListener('fetch', (event) => {
  // No caching on localhost
  if (isLocalhost) return;

  const url = new URL(event.request.url);

  // Network-first for external API calls (AI CEO advisor)
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
    return;
  }

  // Cache-first for same-origin static assets
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});

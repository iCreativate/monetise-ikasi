# Main game UI

The township HUD, bottom navigation and panels. Active in township runs only; the office game keeps its original UI.

## Layout

| Area | Where | Contents |
|------|-------|----------|
| Top HUD | Full width, transparent strip | Logo (name hidden below 900 px wide), cash, player level with XP bar, day with day-progress bar, pause / play, speed (1×, 2×, 4×), notifications bell, settings |
| Bottom navigation | Floating bar, centred in the visible world | Businesses, Inventory, Build, Missions, Employees, More |
| Side sheet | Docked right, up to 52% of the width | The open panel. The world stays visible and playable on the left |
| Dialog | Centred, dimmed backdrop | Confirmation before purchases above the confirmation limits, land purchases, clearing notifications and restarting |

The empty parts of the HUD strip let touches through to the world. Every other UI element sits on top of the canvas. The engine listens for pointer input on the canvas only, so taps on the UI never reach the world.

Sizes are in `em` from one root size:
- 14 px by default;
- 12.5 px at heights of 520 px or less;
- 11.5 px at 380 px or less;
- 15 px on large desktop screens.

The text-size setting multiplies that root size by 0.9, 1 or 1.12. Tested at 844×390, 740×360, 667×375 and 1024×600 (landscape).

## Data sources (all live)

| UI value | Source |
|----------|--------|
| Cash | `G.money` |
| Level, XP bar | `src/progress.js` `getLevelInfo()`. XP is derived from the business ledger every time it is read: +5 per customer served, +1 per R10 of takings, plus mission and achievement XP (`G.progress.bonusXp`). The tooltip shows the rank. Rules: `docs/SAVE_SYSTEM.md`. |
| Day, day bar | `G.day`, `G.dayTicks / ECONOMY.day_ticks` |
| Speed | `G.gameSpeed` through `setSpeed()` |
| Bell count | `G.notices` unread items |
| Inventory badge | Low, empty-shelf and sold-out products from `getDashboard()` |
| Missions badge | Completed missions not yet claimed |

## Panels

| Panel | Status | What works |
|-------|--------|-----------|
| Businesses | Functional | Shop card, cash, stock value, reputation, staff, low-stock alert, today's and yesterday's profit and loss, loan debt and weekly interest while in debt, "View shop" camera jump. "Grow your empire" lists the five businesses in the approved order with Owned / Coming soon and the requirements still to meet |
| Business opportunity | Functional (read-only) | Opened by Details: building art or icon, Coming soon with what is still to come, plot with "View site", live unlock progress, cost to open, running costs, menu or services, stock it uses, staff, customers, upgrade path, artwork status (`docs/BUSINESS_FRAMEWORK.md`) |
| Inventory | Functional | Every product with item art, shelf bar, storeroom level and status. Restock shelves. Order all low stock (with confirmation). |
| Buy stock | Functional | Quantity stepper, usual and max quick picks, total and cash after, buy through `orderProduct()`. Disabled with a reason when the storeroom is full or cash is short; large orders ask for confirmation. |
| Build | Functional | Buy the back yard (confirmation, same code as tapping the land). Shop upgrades: storeroom racks and second drinks fridge, bought with confirmation, with the reason shown when not possible. Plots for new businesses: price, planned business, status; the buy button stays disabled ("Not for sale yet") while the planned business is configuration only. |
| Missions | Functional | Level card with rank and next rank, XP explanation, 11 missions with live progress, claim for XP |
| Employees | Functional | Everyone in `G.agents`: portrait (sprite characters), role, wage, live status, energy, mood, "Find on map". Tapping a character in the world opens their card. Hire staff shows each role, how many are filled and why no one can be hired (one person per character). |
| More | Functional | Settings, Notifications, Achievements, Save game, How to play, About & credits |
| Achievements | Functional | 14 badges with tier, progress and the day earned; awarded automatically |
| Save game | Functional | Last saved, Save now, warnings (storage blocked, write failed, other tab), idle-income rules, start a new game (deletes the save) |
| Welcome back | Functional | Dialog after time away: time away, trading, customers, takings, costs, cash, profit, XP; pauses the game |
| Settings | Functional | Music, sound effects, minimap, game speed, text size, graphics, restart (with confirmation; deletes the save). Text size, minimap and graphics are stored on the device (`localStorage`). Graphics: *Fast* draws buildings, props, characters and the ground with `imageSmoothingQuality = 'low'`, *Smooth* with `'high'` (`'medium'` for the ground), *Auto* (default) picks Fast on touch screens. On a 4× throttled CPU, Fast doubled the frame rate (median 33 ms → 17 ms); `'medium'` was as slow as `'high'`. |
| Notifications | Functional | Every toast with its day and tone; unread marker; mark all read; clear (with confirmation) |

Shortcuts: `B` opens Build, `H` opens Employees, `Esc` closes the dialog, then goes back or closes the sheet.

## State

All new game state is plain data in `G` and reset by `G.reset()`:
- `G.progress = { level, bonusXp, completed[], claimed[], achievements{} }`. Mission completion latches, so a one-day goal stays done; `achievements` maps id to the day earned.
- Everything listed in `docs/SAVE_SYSTEM.md` is saved to the device.
- `G.notices = { items[{ id, text, kind, day }], nextId, seen }`, capped at 60 items.

## Files

| File | Role |
|------|------|
| `src/ui-config.js` | Art paths, navigation, product-to-art map, confirmation limits, every UI string |
| `src/progress-config.js` | XP rates, level thresholds, ranks, missions, achievements |
| `src/progress.js` | XP, levels, ranks, mission and achievement evaluation and rewards |
| `src/notices.js` | Notification log fed by `onToast()` |
| `src/expansion.js` | `buyExpansion()`, shared by the land popup and the Build panel |
| `src/ui/ui-kit.js` | DOM helpers: buttons, bars, chips, stepper, switches, placeholders, confirmation and information dialogs |
| `src/ui/sheet.js` | Side sheet: panel registry, open, push and back, refresh |
| `src/ui/game-ui.js` | HUD, navigation, start-up, throttled update |
| `src/ui/ui-settings.js` | Device preferences (text size, minimap) |
| `src/ui/game-panels/*.js` | One module per section, plus `focus.js` for camera jumps |
| `src/ui/boot.js` | Loading screen and splash (`#mi-boot` in `index.html`), brand header and copy on the welcome briefing and picker |
| `src/loading.js` | Counts real file loads for the loading bar (`trackLoad`, `trackImage`) |
| `styles/brand.css` | Brand tokens (colours, fonts, shadows, spacing), loading and splash styles, briefing and picker restyle |
| `styles/game-ui.css` | All styling; hides the office HUD, side panel, hints, agent panel, shop panel and minimap in township runs |

Panels build their DOM once and update text in place; rebuilding buttons on each refresh would swallow taps (same rule as `business-panel.js`).

## Hidden, not removed

In township runs (body class `mi-ui`), these are hidden with CSS:
- the office HUD (`#hud`);
- the side panel (`#panel`);
- keyboard hints;
- the agent panel;
- the old shop dashboard;
- the build/hire panel;
- the HUD popovers;
- the minimap (which can be turned back on in Settings).

The spaza business sets `officeTutorial: false`. This turns off the office tutorial tips ("Build a Data Lab…") and the office "company level" intro card, which referred to rooms the spaza does not have and clashed with the player level.

It also sets `officeEvents: false`, which turns off the office random events (investor offers, grants, disasters). The "Tech Tree: … unlocked!" toasts for office rooms are silent in spaza runs. The loan dialog and the bankruptcy screen still come from the office game but show rands, and the bankruptcy screen shows shop figures in a spaza run.

## Start-up

Every run opens with the loading screen, then the splash, then (on a new game) the welcome briefing and picker. The briefing and picker are the upstream modals restyled for township runs. With a save, Continue starts the saved run directly. See `docs/BRAND_ASSETS.md` for the art.

## Art

Only owner-supplied files under `assets/` are used:
- **HUD and badges:**
  - `rewards/springbok_coin` for cash;
  - `hud/level` and `hud/date`, cropped to their badge;
  - `controls/bell`;
  - `nav/settings`.
- **Navigation:** `nav/*`.
- **Products:** `items/*`.
- **Panel icons:** `icons/*`, `rewards/*` and `controls/*`.

Buttons, bars and panel frames are drawn in CSS in the same palette. The art's button and frame images have no 9-slice margins yet, so they would distort when stretched. Missing art hides itself instead of showing a broken image.

## Not done yet

- **Hiring a new person:** needs a second staff character; the hiring status is real.
- **Opening a second business:** configuration only (`docs/BUSINESS_FRAMEWORK.md`).
- **Buying plots:** the purchase works in code but no plot is for sale until its business can be opened.
- **Upgrade visuals:** upgrades do not change the building picture (spaza level 2–4 art is blocked).

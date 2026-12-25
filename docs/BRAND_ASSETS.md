# Brand assets — Monetise iKasi visual identity

**Game name:** Monetise iKasi  
**Tagline:** From Local Hustle to Global Empire.

The brand artwork was generated with Google Flow and supplied by the owner in `new assets/`. That folder holds the originals: it is **not committed** and is never modified. `tools/asset-audit/export-brand.py` reads it and writes the runtime copies listed below. The script only resizes (keeping the aspect ratio) or crops; nothing is stretched or redrawn. Re-run it after replacing an original:

```bash
python3 tools/asset-audit/export-brand.py   # needs Pillow
```

It also writes `assets/brand/brand-export.json`, which lists every source and output file with its size.

## 1. Source artwork audit (`new assets/`)

The "…" in the long names is a literal ellipsis character in the filename.

| Filename | Intended use | Dimensions | Format | Transparency | Suitable? |
|---|---|---|---|---|---|
| `Township_transforming_into_busin…_db1c957d.jpg` | Main splash screen background | 1376 × 768 (16:9) | JPEG, RGB | No | **Yes.** Bright township-to-city street scene with the illustrated "MONETISE iKasi" title and "FROM LOCAL HUSTLE TO GLOBAL EMPIRE." banner baked into the top. |
| `Splash.jpg` | Alternate township street background (unused) | 2720 × 1530 (16:9) | JPEG, RGB | No | Kept in `new assets/` as an alternate; replaced by `Township_transforming_into_busin…_db1c957d.jpg` for the splash. |
| `Illustrated_township_environment…_1add7e3c.jpg` | Township environment illustration | 2720 × 1530 (16:9) | JPEG, RGB | No | **Yes**, as a full-screen background (loading screen). It is a flat illustration, not tiles, so it cannot replace the in-game world. |
| `Colourful_township_business_buil…_682c0cf1.jpg` | Business building: spaza shop | 2720 × 1530 | JPEG, RGB | No (cream background) | **Yes**, for cards and panels (briefing header, picker card). **Not** for in-world sprites: there is no transparency and the view doesn't match the world. |
| `Illustrated_township_takeaway_bu…_24fa76ac.jpg` | Business building: kota takeaway | 2720 × 1530 | JPEG, RGB | No | Yes, for cards and panels (exported, not yet shown). |
| `Illustrated_township_barber_shop…_0d376752.jpg` | Business building: barber | 2720 × 1530 | JPEG, RGB | No | Yes, for cards and panels (exported, not yet shown). |
| `Illustrated_township_car_wash_bu…_7224d9d8.jpg` | Business building: car wash | 2720 × 1530 | JPEG, RGB | No | Yes, for cards and panels (exported, not yet shown). |
| `Illustrated_township_hair_salon_…_15d11973.jpg` | Business building: hair salon | 2720 × 1530 | JPEG, RGB | No | Yes, for cards and panels (exported, not yet shown). |
| `Entrepreneur_business_journey_il…_173242ce.jpg` | Business success and progression | 2720 × 1530 | JPEG, RGB | No | Yes, for a progression or milestone screen (exported, not yet shown; no such screen exists yet). |
| `game icon 2.png` | **Game icon** (app, PWA, Android, favicon, HUD) | 2048 × 2048 | PNG, RGBA | Yes (rounded corners only, ~3 %) | **Yes.** Square, with the title, spaza, tower and R coins. |
| `game icon 1.png` | Logo badge (loading screen) | 1642 × 1805 | PNG, RGBA | Yes (rounded corners, ~9.5 %) | **Yes, as a logo badge only.** It isn't square, so it isn't used as an app icon (that would need stretching or padding). |

Three things for the owner to check at full resolution:
- The minibus and car in `Splash.jpg` have small, stylised grille badges. They have no lettering, but they are shaped like a vehicle maker's emblem.
- `game icon 2.png` has a "Cold drink" poster with a generic red bottle.
- No product or brand logos were found in any file.

**Missing:** nothing required. All five requested kinds of artwork are present. Optional for later:
- a transparent title/wordmark PNG, so the splash title is art rather than styled text;
- transparent in-world versions of the business buildings, which need the township sprite brief.

## 2. Runtime files and where they are used

| Runtime file | From | Size | Used by |
|---|---|---|---|
| `assets/brand/splash-1920.jpg` / `splash-1280.jpg` | `Township_transforming_into_busin…_db1c957d.jpg` | 1376 × 768 / 1280 × 714 | Splash screen (`index.html` `#mi-boot`, `<picture>`: 1280 at ≤ 1100 px wide) |
| `assets/brand/township-1280.jpg` | township environment | 1280 × 720 | Loading screen background |
| `assets/brand/logo-badge-560.webp` | `game icon 1.png` | 509 × 560 | Loading screen logo (preloaded) |
| `assets/brand/businesses/spaza_shop.jpg` | spaza building | 960 × 540 | Welcome briefing header, business picker card (`GAME_UI.boot.briefingArt`, `TOWNSHIP_WORLD.startCompanies.*.art`) |
| `assets/brand/businesses/{kota_shop,barber_shop,car_wash,hair_salon}.jpg` | other buildings | 960 × 540 | Exported for business cards; not referenced yet |
| `assets/brand/journey-1280.jpg` | journey illustration | 1280 × 720 | Exported; not referenced yet |
| `assets/brand/og-image-1200x630.jpg` | `Township_transforming_into_busin…_db1c957d.jpg` (cover crop) | 1200 × 630 | Link previews (`og:image`, `twitter:image`) |
| `assets/brand/game-icon-256.png` | `game icon 2.png` | 256 × 256 | Spare in-game icon |
| `assets/icons/app/icon-{16,32,48,96,144,192,256,512}.png` | `game icon 2.png` | square | Favicons (32, 48, 192), HUD logo (144, `GAME_UI.logo`), manifest `any` (192, 512) |
| `assets/icons/app/icon-maskable-{192,512}.png` | `game icon 2.png` at 80 % on a blurred fill of itself | square | Manifest `maskable` (title stays inside the safe circle) |
| `assets/icons/app/apple-touch-icon-180.png` | `game icon 2.png`, opaque | 180 × 180 | iOS home screen |

## 3. Android launcher outputs

There is no Android project in the repository yet. The files below are ready for when it is added (Capacitor/TWA `android/app/src/main/res/`):

| File | Size | Android use |
|---|---|---|
| `assets/icons/android/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png` | 48 / 72 / 96 / 144 / 192 | Legacy launcher icon |
| `…/ic_launcher_foreground.png` | 108 dp (108 → 432 px) | Adaptive icon foreground (art inside the 66 dp safe zone) |
| `…/ic_launcher_background.png` | 108 dp | Adaptive icon background (blurred fill of the icon) |
| `assets/icons/android/play-store-icon-512.png` | 512 × 512, opaque | Google Play listing icon |
| `assets/icons/android/play-feature-graphic-1024x500.jpg` | 1024 × 500 | Google Play feature graphic |
| `assets/icons/android/splash-icon-1152.png` | 1152 × 1152 | Android 12+ splash icon (`windowSplashScreenAnimatedIcon`; art inside the 768 px circle) |

Still to make when the Android project exists:
- `ic_launcher_round.png` (copy `ic_launcher.png`, or let the adaptive icon cover it);
- the adaptive icon XML (`mipmap-anydpi-v26/ic_launcher.xml`);
- a monochrome themed icon layer, which needs a single-colour silhouette from the owner.

## 4. Brand tokens

`styles/brand.css` holds the palette, fonts, radii, shadows and spacing. `styles/game-ui.css` uses the same tokens.

| Token | Value | Role |
|---|---|---|
| `--mi-orange` | `#f08a24` | Primary (main buttons, theme colour) |
| `--mi-gold` | `#ffc53d` | Golden yellow (title, rewards) |
| `--mi-green` | `#2f8f3e` | Rich green (money, success) |
| `--mi-teal` / `--mi-turquoise` | `#1f9e9a` / `#3cc8bd` | Teal (progress, focus ring, secondary buttons, "iKasi") |
| `--mi-cream` | `#fff6e2` | Warm cream (panels, loading background) |
| `--mi-ink` | `#2e1d10` | Dark text |

Buttons: `.mi-btn` plus `mi-btn-orange` (primary), `-gold`, `-teal`, `-green`, `-blue`, `-red` and `-cream`. Keyboard focus shows a teal ring.

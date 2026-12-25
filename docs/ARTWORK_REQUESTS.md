# Monetise iKasi — Artwork Requests and Licence Checklist

Things only the artwork owner/artist can supply. Per `AGENTS.md`, no placeholder or substitute art is created in the repo. Items below are held back (not exported to `assets/`) until resolved. Related: `ASSET_ISSUES.md`, `ASSET_MAPPING.md`.

---

## 1. Unbranded re-generation (recommended path)

Re-generate these with **no real-world logos, badges or trade dress**. Keep the same canvas, camera angle, ground-slab position and scale so the replacement is drop-in.

| File | Remove / replace | Keep |
|------|------------------|------|
| `Spaza Shop 2.png`, `3.png`, `4.png` | Heart-style ice-cream logo on freezer → generic "ICE CREAM" with invented logo | Layout, anchor (ground point 1355,1383 on the 2720×1530 canvas), solar panels, gas cylinders, ATM |
| `Spaza Shop 3.png`, `4.png` | Coca-Cola fridge, bottle and script logo; (L4) two Coca-Cola sign banners → fictional cola (e.g. "Jozi Fizz", already used in the product icons) | Sign shape and text layout |
| `Hair_salon_storefront.png` | DStv logo on dish → blank dish | Mural, chairs, signage |
| `Car Wash.png` | JoJo name on both water tanks → unbranded tanks (as in the props sheet) | Entire lot layout |
| `Township_vehicle_sprite.png` | Toyota badge (minibus), Hyundai badge (truck), Volkswagen badge (hatchback) → blank grille, no badges; consider altering silhouettes enough not to read as a specific model | Four vehicles, shadow style |

Also advisable: a full-resolution pass over the two reference scenes for any third-party marks (only overview-checked).

Ask for each replacement to keep the file name pattern `Spaza Shop N.png` etc., so the existing manifest ids stay valid. After delivery, run `tools/asset-audit/build-asset-manifest.py`, then mark the entries `ready` and export.

## 2. Licence route (alternative, per brand)

Only if you want to keep the real brands. Needs written permission, not an assumption of fair use.

| Brand | Rights holder to approach | Where it appears |
|-------|---------------------------|------------------|
| Coca-Cola | The Coca-Cola Company / Coca-Cola Beverages Africa | Spaza 3, 4 |
| Ice-cream heart logo | Unilever (Heart / Wall's) | Spaza 2, 3, 4 |
| DStv | MultiChoice | Salon |
| JoJo | JoJo Tanks (Kingsley Holdings) | Car wash |
| Toyota, Hyundai, Volkswagen | Respective manufacturers | Vehicles |

Android store review and ad networks commonly reject unlicensed brands. Licences are also required for any commercial release outside the app stores.

## 3. Hold-back (current state)

All 7 blocked files stay in `monetise-ikasi-artwork/` as masters, are marked `blocked-ip` in the manifest, and are **not** in `assets/`. Nothing references them.

## 4. Isometric ground tiles (commission request)

The square top-down road tiles are exported and usable with a draw-time transform (see `ASSET_MAPPING.md` §3.3), but an artist-made isometric set will look better and avoid resampling blur. Request:

- 2:1 isometric diamonds, e.g. 256×128 px (or 512×256), transparent corners
- Same 28 pieces, plus: edge-matching straight tiles that tile seamlessly, 4 junction orientations, pavement corners, stoep/yard tile for the spaza plot
- Edge colours that match across neighbouring tiles (current sheet has visible seam differences)
- One shared anchor: centre of the diamond

## 5. Extra building views (commission request)

Current buildings show one view (front = south-west, side = south-east). The engine supports four rotations (`src/rotation.js`). Until extra views exist, buildings are locked to this single facing (`rotation_policy: locked` in the manifest). Mirroring is not enabled because it would reverse the sign text. If wanted, request for each building:

- the 3 other views (NE-back, NW, SE) on the same canvas/anchor, **or**
- a mirrored version drawn with correct (non-reversed) lettering

## 6. Other missing art (see `ASSET_ISSUES.md` §12)

Spaza interior props (counter, till, shelves, fridge), idle/walk cycles for customers and employees at a matching scale, panels/buttons/HUD frames, backgrounds, effects, store-sized app icons (192/512/maskable).

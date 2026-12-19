// ═══════════════════════════════════════════════════════════════
//  MONETISE iKASI — Business scenes (cut-away building art)
//  A scene room is drawn from one building illustration instead of
//  procedural floor, walls and props. Images and the export crop live in
//  assets/world/scenes/scenes.json (tools/asset-audit/p7-scenes-export.py);
//  the calibration below is in SOURCE pixels of the master art, so a
//  re-export at another size needs no changes here. docs/SPAZA_PREMISES.md
// ═══════════════════════════════════════════════════════════════

export const SCENE_BASE_URL = 'assets/world/scenes/';

// Per scene:
//   tiles       the room footprint the building's floor covers (rotation 0)
//   floor       where the walls meet the ground: back corner, +x end
//               (right), +y end (left) and the front corner. The front corner
//               is drawn on the room's front tile corner; the scale makes the
//               floor as wide as the footprint.
//   foreground  outlines of the walls and fittings in front of the room's
//               floor, redrawn over the people inside. holes are cut out
//               (a window people are seen through).
//   stockedShelfShare  the stocked picture is used once every piece of
//               equipment is bought and the shelves hold at least this share
//               of their capacity; below that the empty picture is shown.
//   fit 'slab'  instead of `floor`: placed like the township building art
//               (renderer/world.js), from the silhouette's ground corners
//               in scenes.json, so the building does not move when bought.
//   stateImages picture per state, when one picture serves several.
// States: exterior (closed building: not owned yet, or closed for trading),
// empty, stocked (shops); exterior, open (food businesses).
export const SCENES = {
  spaza_small: {
    tiles: { w: 3, h: 2 },
    floor: { back: [1317, 742], right: [2042, 1040], left: [842, 977], front: [1567, 1275] },
    foreground: [
      // Shop front with the sign; the barred window is open.
      {
        outer: [[834, 360], [1462, 634], [1462, 982], [1570, 1046], [1570, 1282], [838, 982]],
        holes: [[[1210, 742], [1450, 840], [1450, 1036], [1210, 940]]],
      },
      // The low remains of the side wall, right of the front corner.
      { outer: [[1570, 1046], [1725, 975], [1762, 905], [1762, 1182], [1570, 1282]] },
    ],
    stockedShelfShare: 0.2,
  },
  // Kota stage 1 (docs/KOTA_BUSINESS.md): one closed building; the cook is
  // seen through the barred hatch.
  kota_1: {
    tiles: { w: 7, h: 6 },
    fit: 'slab',
    stateImages: { exterior: 'building', open: 'building' },
    foreground: [
      {
        outer: [[442, 165], [2720, 165], [2720, 1526], [442, 1526]],
        holes: [[[825, 755], [1185, 790], [1185, 950], [825, 915]]],
      },
    ],
  },
};

// Screen px per source px at zoom 1: the floor's x and y edges fitted to
// the footprint's width (TILE_W / 2 per tile along each axis), averaged.
export function sceneScale(scene, tileW) {
  const f = scene.floor;
  const sx = (scene.tiles.w * tileW / 2) / (f.right[0] - f.back[0]);
  const sy = (scene.tiles.h * tileW / 2) / (f.back[0] - f.left[0]);
  return (sx + sy) / 2;
}

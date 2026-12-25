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
//               (a window people are seen through). depth (room tiles,
//               x + y from the room's corner): the piece covers only the
//               people standing behind it; without it, everyone inside.
//   stockedShelfShare  the stocked picture is used once every piece of
//               equipment is bought and the shelves hold at least this share
//               of their capacity; below that the empty picture is shown.
//   fit 'slab'  instead of `floor`: placed like the township building art
//               (renderer/world.js), from the silhouette's ground corners
//               in scenes.json, so the building does not move when bought.
//   slabTiles   with fit 'slab': the box the silhouette spans, in room
//               tiles, when it is not the room itself (the room may reach
//               past it, e.g. a kitchen drawn behind the plot line).
//   stateImages picture per state, when one picture serves several.
//   byLevel     another scene drawn in the same room at a premises level
//               (same footprint, so no rebuild); this scene is drawn until
//               that one's pictures have loaded.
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
    byLevel: { 2: 'spaza_improved' },
  },
  // Spaza level 2, the improved spaza: the level 1 registration and floor;
  // the front wall now reaches the corner and the side wall is broken low.
  spaza_improved: {
    tiles: { w: 3, h: 2 },
    floor: { back: [1317, 742], right: [2042, 1040], left: [842, 977], front: [1567, 1275] },
    foreground: [
      // Security cage and shop front with the sign; the serving window is open.
      {
        outer: [[695, 615], [823, 340], [1570, 608], [1570, 1290], [695, 1290]],
        holes: [[[1203, 698], [1440, 781], [1440, 990], [1203, 906]]],
      },
      // The broken side wall right of the front corner, up to its far end.
      { outer: [[1570, 640], [1600, 640], [1600, 870], [1640, 950], [1700, 995], [1760, 980], [1830, 955], [1900, 925],
        [1935, 895], [1950, 830], [1965, 780], [1980, 700], [1990, 600], [1985, 520], [1995, 455], [2055, 455],
        [2055, 1030], [1570, 1290]] },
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
  // Kota stage 2, the food joint: the art spans the 9 x 9 box from the
  // room's second row (its pavement meets School Street); the kitchen
  // behind the counter is the room's first rows. People are about 0.85 of
  // the art's door height at this fit.
  kota_2: {
    tiles: { w: 9, h: 10 },
    fit: 'slab',
    slabTiles: { x: 0, y: 1, w: 9, h: 9 },
    stateImages: { exterior: 'building', open: 'open' },
    foreground: [
      // Order counter, till and hot display: the kitchen crew stand behind it.
      { depth: 4.8, outer: [[1272, 595], [1320, 584], [1329, 547], [1356, 544], [1376, 575], [1470, 604], [1486, 603],
        [1567, 627], [1581, 636], [1581, 770], [1315, 693], [1281, 681]] },
      // Takeaway window front with its awning; the window is open.
      { depth: 8.9, outer: [[600, 520], [1080, 520], [1080, 800], [990, 800], [990, 1200], [600, 1200]],
        holes: [[[757, 708], [935, 772], [958, 778], [958, 830], [757, 850]]] },
    ],
  },
  // Kota stage 3, the mini restaurant (images 5 and 6): 10 x 10 slab fit.
  kota_3: {
    tiles: { w: 10, h: 10 },
    fit: 'slab',
    stateImages: { exterior: 'building', open: 'open' },
    foreground: [
      // Order counter and tills: counter cashiers stand behind it, customers in front.
      { depth: 7.7, outer: [[1295, 680], [1340, 660], [1565, 755], [1565, 845], [1295, 750]] },
      // Front entrance wall and awning: inside diners are behind it, walkers at the door in front.
      { depth: 11.8, outer: [[740, 580], [1060, 580], [1060, 1060], [740, 1060]],
        holes: [[[860, 770], [990, 825], [990, 1020], [860, 975]]] },
    ],
  },
  // Kota stage 4, the full restaurant (images 7 and 8): 10 x 10 slab fit.
  kota_4: {
    tiles: { w: 10, h: 10 },
    fit: 'slab',
    stateImages: { exterior: 'building', open: 'open' },
    foreground: [
      // Order counter and three tills: counter cashiers stand behind it, diners in front.
      { depth: 8.3, outer: [[1340, 725], [1390, 705], [1615, 795], [1615, 885], [1340, 795]] },
      // Front entrance gable: inside diners are behind it, walkers at the door in front.
      { depth: 12.2, outer: [[720, 620], [1030, 620], [1030, 1090], [720, 1090]],
        holes: [[[820, 820], [960, 875], [960, 1060], [820, 1010]]] },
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

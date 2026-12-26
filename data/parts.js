/* StoreSense — the prototype as data.
   This file is the single source of truth for the 3D model. The viewer draws it, the exporter
   (js/export-model.mjs) writes the .glb, .obj and .mtl from it, and the still image used when
   WebGL is missing is rendered from the same numbers. Change a dimension here and every output
   moves with it.

   Units are centimetres. The origin is the middle of the tub floor: +x to the right, +y up,
   +z towards the viewer. Each part is one named object; a part is built from pieces, and the
   pieces that share a material are merged, so one part can be black plastic, brass and steel
   at once. Every dimension below is taken from the build photographs in media/. */
(function () {
  'use strict';

  /* ---------- materials ----------
     Physically sensible values: matte plastics sit near 0.6 roughness, gloss mouldings and
     clearcoat near 0.15, brass and steel are metals, the tub is a thin translucent shell. */
  const M = {
    /* the tub and the lid are clear polypropylene: nearly colourless face-on, with the
       shader adding a fresnel sheen so the walls and the rim read at grazing angles */
    tub:       { color: '#e8f6f9', roughness: .055, metalness: 0, opacity: .10, clearcoat: 1, clearcoatRoughness: .03, ior: 1.5, env: 2.9, fresnel: 1.42, fresnelPow: 1.9, shellOpacity: .40 },
    lid:       { color: '#e6f2f5', roughness: .09, metalness: 0, opacity: .13, clearcoat: 1, clearcoatRoughness: .05, ior: 1.5, env: 2.6, fresnel: 1.08, fresnelPow: 2.15, shellOpacity: .44 },
    clip:      { color: '#5c3f9c', roughness: .32, metalness: 0, clearcoat: .7, clearcoatRoughness: .25 },
    /* four walnut panels, each with its own grain scale and a slightly different tone,
       so the box does not carry the same patch of grain twice */
    wood:      { color: '#ffffff', roughness: .47, metalness: 0, map: 'wood', uv: 2.2, clearcoat: .22, clearcoatRoughness: .45 },
    woodB:     { color: '#f1e7dd', roughness: .49, metalness: 0, map: 'wood', uv: 1.7, clearcoat: .22, clearcoatRoughness: .45 },
    woodC:     { color: '#f8f1e9', roughness: .46, metalness: 0, map: 'wood', uv: 2.8, clearcoat: .22, clearcoatRoughness: .45 },
    woodEdge:  { color: '#c9b8ac', roughness: .70, metalness: 0, map: 'wood', uv: 5.5 },
    bread:     { color: '#eceae1', roughness: .55, metalness: 0 },
    breadDark: { color: '#31383a', roughness: .85, metalness: 0 },
    railRed:   { color: '#b8433a', roughness: .55, metalness: 0 },
    railBlue:  { color: '#2c5c9b', roughness: .55, metalness: 0 },
    pcbBlack:  { color: '#0e1216', roughness: .38, metalness: .15 },
    pcbBlue:   { color: '#1a5ba6', roughness: .45, metalness: .1 },
    hcBlue:    { color: '#1c4f8f', roughness: .42, metalness: .06 },
    brass:     { color: '#b8893c', roughness: .32, metalness: 1 },
    steel:     { color: '#c4c8ca', roughness: .26, metalness: 1 },
    chrome:    { color: '#d9dcde', roughness: .13, metalness: 1 },
    blackPl:   { color: '#14181a', roughness: .52, metalness: .06 },
    glossBlk:  { color: '#0d0f11', roughness: .30, metalness: .04, clearcoat: .8, clearcoatRoughness: .3 },
    whitePl:   { color: '#f1efe7', roughness: .52, metalness: 0 },
    labelInk:  { color: '#4e555b', roughness: .55, metalness: 0 },
    sensorW:   { color: '#e7e4d8', roughness: .62, metalness: 0 },
    sensorB:   { color: '#3c86c8', roughness: .48, metalness: .02 },
    relayBlue: { color: '#1c60ad', roughness: .40, metalness: .06 },
    cellGreen: { color: '#79ad3c', roughness: .38, metalness: .18, clearcoat: .6 },
    cellPurple:{ color: '#8b5cae', roughness: .38, metalness: .18, clearcoat: .6 },
    cellCap:   { color: '#cfd3d5', roughness: .24, metalness: 1 },
    buzzerW:   { color: '#efece1', roughness: .48, metalness: 0 },
    redGloss:  { color: '#b8331f', roughness: .30, metalness: .04, clearcoat: .7 },
    ledGreen:  { color: '#4fd486', roughness: .16, metalness: 0, opacity: .82, emissive: '#1c7a45', emissiveIntensity: .45, clearcoat: 1 },
    ledYellow: { color: '#e9c53c', roughness: .16, metalness: 0, opacity: .82, emissive: '#8a6a10', emissiveIntensity: .40, clearcoat: 1 },
    ledRed:    { color: '#d4442c', roughness: .16, metalness: 0, opacity: .82, emissive: '#7a1a0e', emissiveIntensity: .45, clearcoat: 1 },
    wireRed:   { color: '#c23a2b', roughness: .55, metalness: .05 },
    wireOrange:{ color: '#dd7526', roughness: .55, metalness: .05 },
    wireYellow:{ color: '#e3c23c', roughness: .55, metalness: .05 },
    wireGreen: { color: '#3f9457', roughness: .55, metalness: .05 },
    wireBlue:  { color: '#2c5fa8', roughness: .55, metalness: .05 },
    wirePurple:{ color: '#74509e', roughness: .55, metalness: .05 },
    wireWhite: { color: '#e6e6e0', roughness: .55, metalness: .05 },
    wireGrey:  { color: '#98a1a3', roughness: .55, metalness: .05 },
    wireBrown: { color: '#6a4a33', roughness: .55, metalness: .05 },
    wireBlack: { color: '#22262a', roughness: .55, metalness: .05 }
  };

  /* Tub, lid and box, shared by the parts that have to line up with them. */
  const TUB = { l: 40, h: 22, d: 26, wall: 0.7 };
  const WALL_H = 20.6;                        /* the wall, floor to rim */
  const WALL_TOP = TUB.wall + WALL_H;         /* where the rim band starts */
  const RIM_H = 1.1;
  const LID = { l: 41.4, h: 1.0, d: 27.4, y: WALL_TOP + RIM_H + 0.5 };
  const BOX = { x: -6.5, y: 0.5, z: -1, inner: [20, 15, 14], wall: 0.6 };
  const FLOOR = BOX.y + BOX.wall;                 /* the top of the wooden box floor */

  const PARTS = [
    {
      id: 'tub',
      name: 'Clear storage tub',
      mat: M.tub,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [0, -0.35, -1], dist: 32,
      pieces: [
        /* the floor and four walls, 7 mm of clear polypropylene, stacked so no two faces
           share a plane — shared planes on thin transparent shells read as a dotted seam */
        { shape: 'rbox', size: [TUB.l, TUB.wall, TUB.d], r: 0.7, seg: 4, at: [0, TUB.wall / 2, 0], mat: M.tub },
        { shape: 'rbox', size: [TUB.wall, WALL_H, TUB.d - 1.4], r: 0.3, seg: 8, at: [-TUB.l / 2 + TUB.wall / 2, TUB.wall + WALL_H / 2, 0], mat: M.tub },
        { shape: 'rbox', size: [TUB.wall, WALL_H, TUB.d - 1.4], r: 0.3, seg: 8, at: [TUB.l / 2 - TUB.wall / 2, TUB.wall + WALL_H / 2, 0], mat: M.tub },
        { shape: 'rbox', size: [TUB.l - 1.4, WALL_H, TUB.wall], r: 0.3, seg: 8, at: [0, TUB.wall + WALL_H / 2, -TUB.d / 2 + TUB.wall / 2], mat: M.tub },
        /* the front wall, bored for the fan */
        { shape: 'plate', size: [TUB.l - 1.4, WALL_H], thick: TUB.wall, r: 0.3, seg: 128,
          hole: { r: 3.6, cx: 11, cy: 8.5 - (TUB.wall + WALL_H / 2) },
          at: [0, TUB.wall + WALL_H / 2, TUB.d / 2 - TUB.wall / 2], mat: M.tub },
        /* the moulded rim the lid clips onto: one broad band the walls butt into, so the
           opening of the tub reads as a rolled plastic edge rather than a drawn line */
        { shape: 'rbox', size: [TUB.l + 0.9, RIM_H, 0.8], r: 0.35, seg: 10, at: [0, WALL_TOP + RIM_H / 2, TUB.d / 2 - TUB.wall / 2], mat: M.tub },
        { shape: 'rbox', size: [TUB.l + 0.9, RIM_H, 0.8], r: 0.35, seg: 10, at: [0, WALL_TOP + RIM_H / 2, -TUB.d / 2 + TUB.wall / 2], mat: M.tub },
        { shape: 'rbox', size: [0.8, RIM_H, TUB.d + 0.9], r: 0.35, seg: 10, at: [-TUB.l / 2 + TUB.wall / 2, WALL_TOP + RIM_H / 2, 0], mat: M.tub },
        { shape: 'rbox', size: [0.8, RIM_H, TUB.d + 0.9], r: 0.35, seg: 10, at: [TUB.l / 2 - TUB.wall / 2, WALL_TOP + RIM_H / 2, 0], mat: M.tub },
        /* the moulded posts down the four corners: the verticals give the walls something
           to catch the light on, which is what makes a clear tub read at all */
        ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sz]) => (
          { shape: 'rbox', size: [1.6, WALL_H - 0.5, 1.6], r: 0.45, seg: 8, at: [sx * (TUB.l / 2 - 0.5), TUB.wall + (WALL_H - 0.5) / 2, sz * (TUB.d / 2 - 0.5)], mat: M.tub })),
        /* a foot band round the base, and two ribs down each long side */
        { shape: 'rbox', size: [TUB.l + 0.5, 0.55, 0.4], r: 0.14, seg: 3, at: [0, 0.45, TUB.d / 2 + 0.05], mat: M.tub },
        { shape: 'rbox', size: [TUB.l + 0.5, 0.55, 0.4], r: 0.14, seg: 3, at: [0, 0.45, -TUB.d / 2 - 0.05], mat: M.tub },
        { shape: 'rbox', size: [0.4, 0.55, TUB.d + 0.5], r: 0.14, seg: 3, at: [TUB.l / 2 + 0.05, 0.45, 0], mat: M.tub },
        { shape: 'rbox', size: [0.4, 0.55, TUB.d + 0.5], r: 0.14, seg: 3, at: [-TUB.l / 2 - 0.05, 0.45, 0], mat: M.tub },
        { shape: 'rbox', size: [0.34, 0.8, TUB.d - 2.6], r: 0.16, seg: 3, at: [-TUB.l / 2 - 0.12, 6.4, 0], mat: M.tub },
        { shape: 'rbox', size: [0.34, 0.8, TUB.d - 2.6], r: 0.16, seg: 3, at: [-TUB.l / 2 - 0.12, 14.6, 0], mat: M.tub },
        { shape: 'rbox', size: [0.34, 0.8, TUB.d - 2.6], r: 0.16, seg: 3, at: [TUB.l / 2 + 0.12, 6.4, 0], mat: M.tub },
        { shape: 'rbox', size: [0.34, 0.8, TUB.d - 2.6], r: 0.16, seg: 3, at: [TUB.l / 2 + 0.12, 14.6, 0], mat: M.tub }
      ]
    },
    {
      id: 'lid',
      name: 'Tub lid',
      mat: M.lid,
      at: [0, LID.y, 0], rot: [0, 0, 0], explode: [0, 1, 0], dist: 26,
      pieces: [
        /* the panel, sitting on the rim band rather than through it */
        { shape: 'rbox', size: [LID.l, LID.h, LID.d], r: 0.7, seg: 10, at: [0, 0, 0], mat: M.lid },
        /* a raised centre panel, the stiffening moulding every tub lid has */
        { shape: 'rbox', size: [LID.l - 4.2, 0.4, LID.d - 4.2], r: 0.6, seg: 10, at: [0, 0.6, 0], mat: M.lid },
        /* the lip that drops inside the tub wall, clear of the rim */
        { shape: 'rbox', size: [LID.l - 4.2, 1.2, 0.4], r: 0.14, seg: 3, at: [0, -1.0, LID.d / 2 - 1.65], mat: M.lid },
        { shape: 'rbox', size: [LID.l - 4.2, 1.2, 0.4], r: 0.14, seg: 3, at: [0, -1.0, -LID.d / 2 + 1.65], mat: M.lid },
        { shape: 'rbox', size: [0.4, 1.2, LID.d - 4.2], r: 0.14, seg: 3, at: [-LID.l / 2 + 1.65, -1.0, 0], mat: M.lid },
        { shape: 'rbox', size: [0.4, 1.2, LID.d - 4.2], r: 0.14, seg: 3, at: [LID.l / 2 - 1.65, -1.0, 0], mat: M.lid },
        /* the two purple clips */
        { shape: 'rbox', size: [3.0, 0.7, 6.4], r: 0.3, seg: 3, at: [-20.0, 0.55, 0], mat: M.clip },
        { shape: 'rbox', size: [3.0, 0.7, 6.4], r: 0.3, seg: 3, at: [20.0, 0.55, 0], mat: M.clip },
        { shape: 'rbox', size: [1.0, 3.6, 6.4], r: 0.35, seg: 3, at: [-21.0, -1.1, 0], mat: M.clip },
        { shape: 'rbox', size: [1.0, 3.6, 6.4], r: 0.35, seg: 3, at: [21.0, -1.1, 0], mat: M.clip },
        { shape: 'rbox', size: [1.8, 0.9, 6.4], r: 0.3, seg: 3, at: [-20.5, -2.7, 0], mat: M.clip },
        { shape: 'rbox', size: [1.8, 0.9, 6.4], r: 0.3, seg: 3, at: [20.5, -2.7, 0], mat: M.clip }
      ]
    },
    {
      id: 'box',
      name: 'Open wooden box',
      mat: M.wood,
      at: [BOX.x, BOX.y, BOX.z], rot: [0, 0, 0], explode: [-1, 0.15, 0], dist: 26,
      pieces: [
        /* floor, back and both sides, walnut ply 6 mm, edges just broken. Each panel takes
           a different tint and grain scale, the way four cut pieces of one board would */
        { shape: 'rbox', size: [21.2, BOX.wall, 16.2], r: 0.06, seg: 2, at: [0, BOX.wall / 2, 0], mat: M.wood },
        { shape: 'rbox', size: [21.2, 14, BOX.wall], r: 0.06, seg: 2, at: [0, BOX.wall + 7, -7.8], mat: M.woodB },
        { shape: 'rbox', size: [BOX.wall, 14, 14.6], r: 0.06, seg: 2, at: [-10.3, BOX.wall + 7, 0], mat: M.woodC },
        { shape: 'rbox', size: [BOX.wall, 14, 14.6], r: 0.06, seg: 2, at: [10.3, BOX.wall + 7, 0], mat: M.wood },
        /* front: a low panel and one upright, leaving the opening the build is worked through */
        { shape: 'rbox', size: [21.2, 3.2, BOX.wall], r: 0.06, seg: 2, at: [0, BOX.wall + 1.6, 7.8], mat: M.woodB },
        { shape: 'rbox', size: [4.4, 8.4, BOX.wall], r: 0.06, seg: 2, at: [-8.4, BOX.wall + 7.4, 7.8], mat: M.woodC },
        /* the finger joints where the laser-cut panels meet, read along the top edges */
        ...[0, 1, 2, 3, 4, 5, 6].flatMap(k => [
          { shape: 'rbox', size: [0.9, 0.45, 0.62], r: 0.05, seg: 1, at: [-9.3 + k * 3.1, BOX.wall + 14.1, -7.8], mat: M.woodEdge },
          { shape: 'rbox', size: [0.62, 0.45, 0.9], r: 0.05, seg: 1, at: [-10.3, BOX.wall + 14.1, -6.9 + k * 2.3], mat: M.woodEdge },
          { shape: 'rbox', size: [0.62, 0.45, 0.9], r: 0.05, seg: 1, at: [10.3, BOX.wall + 14.1, -6.9 + k * 2.3], mat: M.woodEdge }
        ])
      ]
    },
    {
      id: 'breadboard',
      name: 'Breadboard',
      mat: M.bread,
      at: [-10.5, FLOOR + 0.425, -0.5], rot: [0, 0, 0], explode: [-0.35, 1, 0.35], dist: 18,
      pieces: [
        { shape: 'rbox', size: [8.3, 0.85, 5.5], r: 0.12, seg: 3, at: [0, 0, 0], mat: M.bread },
        /* the centre channel the two banks straddle */
        { shape: 'rbox', size: [7.7, 0.12, 0.46], r: 0.03, seg: 1, at: [0, 0.40, 0], mat: M.breadDark },
        /* the power rails, drawn red and blue as on the real board */
        { shape: 'rbox', size: [7.4, 0.03, 0.08], r: 0.01, seg: 1, at: [0, 0.428, 2.56], mat: M.railRed },
        { shape: 'rbox', size: [7.4, 0.03, 0.08], r: 0.01, seg: 1, at: [0, 0.428, 2.06], mat: M.railBlue },
        { shape: 'rbox', size: [7.4, 0.03, 0.08], r: 0.01, seg: 1, at: [0, 0.428, -2.56], mat: M.railRed },
        { shape: 'rbox', size: [7.4, 0.03, 0.08], r: 0.01, seg: 1, at: [0, 0.428, -2.06], mat: M.railBlue },
        /* 30 columns of 5 holes in each bank, plus the rails */
        ...Array.from({ length: 30 }, (_, i) => -3.683 + i * 0.254).flatMap(x => [
          ...[0, 1, 2, 3, 4].flatMap(k => [
            { shape: 'cyl', r: 0.052, h: 0.05, seg: 6, at: [x, 0.412, 0.46 + k * 0.254], mat: M.breadDark },
            { shape: 'cyl', r: 0.052, h: 0.05, seg: 6, at: [x, 0.412, -(0.46 + k * 0.254)], mat: M.breadDark }
          ])
        ]),
        ...Array.from({ length: 25 }, (_, i) => -3.05 + i * 0.254).flatMap(x => [
          { shape: 'cyl', r: 0.052, h: 0.05, seg: 6, at: [x, 0.412, 2.31], mat: M.breadDark },
          { shape: 'cyl', r: 0.052, h: 0.05, seg: 6, at: [x, 0.412, -2.31], mat: M.breadDark }
        ])
      ]
    },
    {
      id: 'stm32',
      name: 'STM32F411 Black Pill',
      mat: M.pcbBlack,
      at: [-10.7, FLOOR + 1.05, -1.2], rot: [0, 0, 0], explode: [0.1, 1, 0.2], dist: 24,
      pieces: [
        /* the board itself, 5.3 x 2.05 cm, corners just eased */
        { shape: 'rbox', size: [5.3, 0.16, 2.05], r: 0.1, seg: 2, at: [0, 0, 0], mat: M.pcbBlack },
        /* two rows of twenty pins on 2.54 mm pitch, through the board and into the breadboard */
        ...Array.from({ length: 20 }, (_, i) => -2.413 + i * 0.254).flatMap(x => [
          { shape: 'rbox', size: [0.066, 0.72, 0.066], r: 0.012, seg: 1, at: [x, -0.12, 0.9], mat: M.brass },
          { shape: 'rbox', size: [0.066, 0.72, 0.066], r: 0.012, seg: 1, at: [x, -0.12, -0.9], mat: M.brass }
        ]),
        { shape: 'rbox', size: [5.08, 0.26, 0.26], r: 0.04, seg: 2, at: [0, 0.16, 0.9], mat: M.blackPl },
        { shape: 'rbox', size: [5.08, 0.26, 0.26], r: 0.04, seg: 2, at: [0, 0.16, -0.9], mat: M.blackPl },
        /* USB-C socket, its shell and the dark slot inside it */
        { shape: 'rbox', size: [0.95, 0.38, 0.8], r: 0.12, seg: 3, at: [2.24, 0.06, 0], mat: M.steel },
        { shape: 'rbox', size: [0.3, 0.24, 0.52], r: 0.08, seg: 2, at: [2.58, 0.06, 0], mat: M.pcbBlack },
        /* the two tactile switches: RESET and BOOT0 */
        ...[[1.45, 0], [0.72, 0]].flatMap(([x, z]) => [
          { shape: 'rbox', size: [0.62, 0.16, 0.62], r: 0.06, seg: 2, at: [x, 0.16, z], mat: M.blackPl },
          { shape: 'cyl', r: 0.2, h: 0.14, seg: 16, bevel: 0.03, at: [x, 0.3, z], mat: M.steel }
        ]),
        /* the F411 package, the crystal and a few passives */
        { shape: 'rbox', size: [0.75, 0.13, 0.75], r: 0.03, seg: 2, at: [-0.5, 0.14, 0], mat: M.pcbBlack },
        { shape: 'cyl', r: 0.05, h: 0.02, seg: 8, at: [-0.78, 0.21, 0.24], mat: M.steel },
        { shape: 'rbox', size: [0.42, 0.13, 0.24], r: 0.03, seg: 2, at: [0.2, 0.15, -0.62], mat: M.steel },
        { shape: 'rbox', size: [0.2, 0.1, 0.1], r: 0.02, seg: 1, at: [-1.6, 0.14, 0.55], mat: M.whitePl },
        { shape: 'rbox', size: [0.2, 0.1, 0.1], r: 0.02, seg: 1, at: [-1.9, 0.14, -0.6], mat: M.whitePl },
        { shape: 'rbox', size: [0.26, 0.1, 0.12], r: 0.02, seg: 1, at: [1.95, 0.14, 0.6], mat: M.whitePl }
      ]
    },
    {
      id: 'relay',
      name: 'Relay module',
      mat: M.pcbBlue,
      at: [-13.4, FLOOR, -6.0], rot: [0, 0, 0], explode: [-1, 0.5, -0.6], dist: 21,
      pieces: [
        { shape: 'rbox', size: [5.3, 0.16, 2.6], r: 0.05, seg: 2, at: [0, 0.08, 0], mat: M.pcbBlue },
        /* the relay can, with its printed label */
        { shape: 'rbox', size: [1.95, 1.5, 1.65], r: 0.09, seg: 3, at: [-1.0, 0.91, 0], mat: M.relayBlue },
        { shape: 'rbox', size: [1.5, 0.52, 0.06], r: 0.02, seg: 1, at: [-1.0, 1.0, 0.83], mat: M.whitePl },
        /* the three-way screw terminal */
        { shape: 'rbox', size: [1.15, 0.95, 1.3], r: 0.06, seg: 2, at: [1.85, 0.63, 0], mat: M.relayBlue },
        ...[-0.4, 0, 0.4].flatMap(z => [
          { shape: 'cyl', r: 0.15, h: 0.12, seg: 12, at: [1.85, 1.14, z], mat: M.brass },
          { shape: 'rbox', size: [0.26, 0.03, 0.03], r: 0.01, seg: 1, at: [1.85, 1.2, z], mat: M.pcbBlack }
        ]),
        /* the four-pin control header */
        { shape: 'rbox', size: [0.26, 0.28, 1.1], r: 0.04, seg: 2, at: [-2.35, 0.3, 0], mat: M.blackPl },
        ...[-0.38, -0.127, 0.127, 0.38].flatMap(z => [
          { shape: 'rbox', size: [0.07, 0.7, 0.07], r: 0.012, seg: 1, at: [-2.35, 0.4, z], mat: M.brass }
        ]),
        /* indicator, driver transistor, diode and resistors */
        { shape: 'cyl', r: 0.11, h: 0.16, seg: 12, at: [-1.95, 0.26, 0.85], mat: M.ledRed },
        { shape: 'rbox', size: [0.3, 0.14, 0.26], r: 0.03, seg: 1, at: [-0.15, 0.23, 0.9], mat: M.blackPl },
        { shape: 'cyl', r: 0.13, h: 0.36, seg: 10, rot: [0, 0, 90], at: [-0.75, 0.3, 1.0], mat: M.blackPl },
        { shape: 'rbox', size: [0.34, 0.12, 0.16], r: 0.03, seg: 1, at: [0.45, 0.22, 1.02], mat: M.whitePl },
        { shape: 'rbox', size: [0.34, 0.12, 0.16], r: 0.03, seg: 1, at: [0.95, 0.22, 1.02], mat: M.whitePl }
      ]
    },
    {
      id: 'battery',
      name: 'Battery holder',
      mat: M.blackPl,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [-0.6, -0.2, 1], dist: 21,
      pieces: (function () {
        const out = [];
        /* two holders: one pair of cells inside the box, one single cell on the tub floor */
        const holders = [
          { x: -12.0, y: FLOOR, z: 3.75, cells: [3.0, 4.5] },
          { x: -11.0, y: 0.5, z: 8.7, cells: [8.7] }
        ];
        holders.forEach(h => {
          const len = h.cells.length > 1 ? 8.6 : 8.4;
          out.push({ shape: 'rbox', size: [len, 0.34, h.cells.length > 1 ? 2.95 : 2.3], r: 0.12, seg: 2, at: [h.x, h.y + 0.17, h.z], mat: M.blackPl });
          h.cells.forEach(cz => {
            /* the cradle: a half shell the cell sits in */
            out.push({ shape: 'lathe', profile: [[0.93, -3.2], [1.04, -3.2], [1.04, 3.2], [0.93, 3.2]], closed: true,
              a0: -52, a1: 52, seg: 20, capEnds: false, rot: [0, 0, -90], at: [h.x, h.y + 0.34 + 0.93, cz], mat: M.blackPl });
            /* the end walls the cell clips between */
            [-1, 1].forEach(s => {
              out.push({ shape: 'tube', ro: 1.06, ri: 0.9, h: 0.34, seg: 20, rot: [0, 0, 90], at: [h.x + s * 3.4, h.y + 0.34 + 0.93, cz], mat: M.blackPl });
            });
            /* brass tabs at the terminals */
            out.push({ shape: 'rbox', size: [0.1, 0.5, 0.9], r: 0.03, seg: 1, at: [h.x - 3.75, h.y + 0.6, cz], mat: M.brass });
            out.push({ shape: 'rbox', size: [0.1, 0.5, 0.9], r: 0.03, seg: 1, at: [h.x + 3.75, h.y + 0.6, cz], mat: M.brass });
            /* the spring at the negative end, a real coil */
            const helix = [];
            for (let i = 0; i <= 40; i++) {
              const t = i / 40;
              const a = t * 5.2 * Math.PI * 2;
              helix.push([h.x - 3.55 + t * 0.62, h.y + 0.34 + 0.93 + 0.6 * Math.cos(a), cz + 0.6 * Math.sin(a)]);
            }
            out.push({ shape: 'sweep', path: helix, r: 0.035, seg: 6, samples: 90, mat: M.steel });
          });
        });
        return out;
      })()
    },
    {
      id: 'cells',
      name: '18650 cells',
      mat: M.cellGreen,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [-0.15, 0.7, 1], dist: 27,
      pieces: (function () {
        const out = [];
        const cell = (x, y, z, wrapper, cap) => {
          out.push({ shape: 'cyl', r: 0.92, h: 6.5, seg: 28, bevel: 0.06, rot: [0, 0, 90], at: [x, y, z], mat: wrapper });
          out.push({ shape: 'cyl', r: 0.88, h: 0.1, seg: 24, rot: [0, 0, 90], at: [x - 3.28, y, z], mat: cap });
          out.push({ shape: 'cyl', r: 0.88, h: 0.1, seg: 24, rot: [0, 0, 90], at: [x + 3.28, y, z], mat: cap });
          out.push({ shape: 'cyl', r: 0.34, h: 0.14, seg: 16, rot: [0, 0, 90], at: [x + 3.34, y, z], mat: cap });
          /* the printed band on the wrapper */
          out.push({ shape: 'cyl', r: 0.925, h: 1.1, seg: 28, rot: [0, 0, 90], at: [x - 0.9, y, z], mat: M.whitePl });
        };
        cell(-12.0, FLOOR + 1.27, 3.0, M.cellGreen, M.cellCap);
        cell(-12.0, FLOOR + 1.27, 4.5, M.cellGreen, M.cellCap);
        cell(-11.0, 0.5 + 1.27, 8.7, M.cellPurple, M.cellCap);
        return out;
      })()
    },
    {
      id: 'fan',
      name: '5V fan',
      mat: M.glossBlk,
      at: [11, 8.5, 14.25], rot: [0, 0, 0], explode: [0.45, 0.3, 1], dist: 29,
      pieces: (function () {
        const out = [];
        /* the square frame, bored through for the airflow */
        out.push({ shape: 'plate', size: [8.6, 8.6], thick: 2.5, hole: { r: 3.55 }, r: 0.72, seg: 128, at: [0, 0, 0], mat: M.glossBlk });
        /* four screw bosses, countersunk, with the screws that hold it to the tub */
        [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sy]) => {
          const x = sx * 3.28, y = sy * 3.28;
          out.push({ shape: 'tube', ro: 0.62, ri: 0.28, h: 2.55, seg: 20, at: [x, y, 0], mat: M.glossBlk });
          out.push({ shape: 'cyl', r: 0.3, h: 0.16, seg: 16, at: [x, y, 1.33], mat: M.steel });
          out.push({ shape: 'cyl', r: 0.14, h: 0.06, seg: 12, at: [x, y, 1.43], mat: M.steel });
          out.push({ shape: 'rbox', size: [0.34, 0.06, 0.05], r: 0.01, seg: 1, at: [x, y, 1.45], mat: M.blackPl });
        });
        /* four struts from the bore to the motor boss */
        [45, 135, 225, 315].forEach(a => {
          const r = a * Math.PI / 180;
          out.push({ shape: 'rbox', size: [1.9, 0.3, 2.1], r: 0.1, seg: 2, rot: [0, 0, a], at: [Math.cos(r) * 2.35, Math.sin(r) * 2.35, -0.35], mat: M.glossBlk });
        });
        /* the hub, and the label printed on it */
        out.push({ shape: 'lathe', profile: [[0, -0.6], [1.5, -0.6], [1.56, -0.5], [1.56, 0.42], [1.5, 0.52], [0, 0.52]], seg: 32, at: [0, 0, 0], mat: M.glossBlk });
        out.push({ shape: 'cyl', r: 1.3, h: 0.04, seg: 32, at: [0, 0, 0.53], mat: M.whitePl });
        out.push({ shape: 'tube', ro: 1.36, ri: 1.3, h: 0.08, seg: 32, at: [0, 0, 0.53], mat: M.blackPl });
        /* the sticker: a block of fine print and a small mark, as on a real 5 V fan */
        out.push({ shape: 'rbox', size: [1.42, 0.05, 0.02], r: 0.008, seg: 1, at: [-0.12, 0.30, 0.552], mat: M.labelInk });
        out.push({ shape: 'rbox', size: [1.12, 0.05, 0.02], r: 0.008, seg: 1, at: [-0.27, 0.14, 0.552], mat: M.labelInk });
        out.push({ shape: 'rbox', size: [0.92, 0.05, 0.02], r: 0.008, seg: 1, at: [-0.37, -0.02, 0.552], mat: M.labelInk });
        out.push({ shape: 'rbox', size: [0.66, 0.05, 0.02], r: 0.008, seg: 1, at: [-0.50, -0.18, 0.552], mat: M.labelInk });
        out.push({ shape: 'cyl', r: 0.17, h: 0.02, seg: 18, at: [0.62, -0.06, 0.552], mat: M.labelInk });
        out.push({ shape: 'rbox', size: [0.36, 0.05, 0.02], r: 0.008, seg: 1, at: [0.62, -0.36, 0.552], mat: M.labelInk });
        /* seven blades with real twist and camber */
        for (let k = 0; k < 7; k++) {
          out.push({ shape: 'blade', r0: 1.42, r1: 3.48, chord0: 0.74, chord1: 1.12, pitch0: 52, pitch1: 20,
            sweep: 27, thick: 0.07, camber: 0.1, rows: 10, rot: [0, 0, k * 360 / 7], at: [0, 0, 0.02], mat: M.glossBlk });
        }
        /* the two leads, out to a connector at the bottom corner */
        out.push({ shape: 'sweep', path: [[0.7, -1.3, 0.4], [1.4, -2.2, 0.7], [2.4, -3.1, 0.9], [3.0, -3.9, 1.0]], r: 0.055, seg: 8, samples: 26, mat: M.wireRed });
        out.push({ shape: 'sweep', path: [[0.4, -1.4, 0.35], [1.2, -2.3, 0.62], [2.2, -3.2, 0.82], [2.85, -4.0, 0.92]], r: 0.055, seg: 8, samples: 26, mat: M.wireBlack });
        out.push({ shape: 'rbox', size: [0.9, 0.35, 0.5], r: 0.08, seg: 2, at: [3.05, -4.15, 0.96], mat: M.blackPl });
        return out;
      })()
    },
    {
      id: 'buzzer',
      name: 'Buzzer',
      mat: M.buzzerW,
      at: [16.5, 6.6, 11.9], rot: [0, 0, 0], explode: [1, 0.55, 0.6], dist: 22,
      pieces: [
        { shape: 'lathe', profile: [[0, -0.6], [0.78, -0.6], [0.82, -0.52], [0.82, 0.52], [0.76, 0.6], [0, 0.6]], seg: 28, at: [0, 0, 0], mat: M.buzzerW },
        /* the sound hole in the face */
        { shape: 'cyl', r: 0.17, h: 0.12, seg: 14, rot: [90, 0, 0], at: [0, 0, 0.56], mat: M.pcbBlack },
        { shape: 'tube', ro: 0.24, ri: 0.17, h: 0.1, seg: 14, rot: [90, 0, 0], at: [0, 0, 0.58], mat: M.buzzerW },
        /* two pins out of the back */
        { shape: 'cyl', r: 0.04, h: 0.6, seg: 6, rot: [90, 0, 0], at: [-0.4, 0, -0.85], mat: M.brass },
        { shape: 'cyl', r: 0.04, h: 0.6, seg: 6, rot: [90, 0, 0], at: [0.4, 0, -0.85], mat: M.brass }
      ]
    },
    {
      id: 'led-green',
      name: 'Green LED',
      mat: M.ledGreen,
      at: [-12.0, 5.2, 13.0], rot: [0, 0, 0], explode: [0.5, -0.7, 1], dist: 18,
      pieces: [
        { shape: 'lathe', seg: 20, rot: [90, 0, 0], mat: M.ledGreen, profile: [
          [0, -0.9], [0.24, -0.9], [0.24, -0.46], [0.3, -0.46], [0.3, -0.3], [0.24, -0.3],
          [0.24, 0.06], [0.21, 0.19], [0.14, 0.28], [0, 0.32]] },
        { shape: 'cyl', r: 0.03, h: 1.4, seg: 6, rot: [90, 0, 0], at: [-0.12, 0, -1.55], mat: M.steel },
        { shape: 'cyl', r: 0.03, h: 1.2, seg: 6, rot: [90, 0, 0], at: [0.12, 0, -1.45], mat: M.steel }
      ]
    },
    {
      id: 'led-yellow',
      name: 'Yellow LED',
      mat: M.ledYellow,
      at: [-12.0, 6.4, 13.0], rot: [0, 0, 0], explode: [0.55, -0.35, 1], dist: 19,
      pieces: [
        { shape: 'lathe', seg: 20, rot: [90, 0, 0], mat: M.ledYellow, profile: [
          [0, -0.9], [0.24, -0.9], [0.24, -0.46], [0.3, -0.46], [0.3, -0.3], [0.24, -0.3],
          [0.24, 0.06], [0.21, 0.19], [0.14, 0.28], [0, 0.32]] },
        { shape: 'cyl', r: 0.03, h: 1.4, seg: 6, rot: [90, 0, 0], at: [-0.12, 0, -1.55], mat: M.steel },
        { shape: 'cyl', r: 0.03, h: 1.2, seg: 6, rot: [90, 0, 0], at: [0.12, 0, -1.45], mat: M.steel }
      ]
    },
    {
      id: 'led-red',
      name: 'Red LED',
      mat: M.ledRed,
      at: [-12.0, 7.6, 13.0], rot: [0, 0, 0], explode: [0.6, 0, 1], dist: 21,
      pieces: [
        { shape: 'lathe', seg: 20, rot: [90, 0, 0], mat: M.ledRed, profile: [
          [0, -0.9], [0.24, -0.9], [0.24, -0.46], [0.3, -0.46], [0.3, -0.3], [0.24, -0.3],
          [0.24, 0.06], [0.21, 0.19], [0.14, 0.28], [0, 0.32]] },
        { shape: 'cyl', r: 0.03, h: 1.4, seg: 6, rot: [90, 0, 0], at: [-0.12, 0, -1.55], mat: M.steel },
        { shape: 'cyl', r: 0.03, h: 1.2, seg: 6, rot: [90, 0, 0], at: [0.12, 0, -1.45], mat: M.steel }
      ]
    },
    {
      id: 'led-holder',
      name: 'LED holder',
      mat: M.blackPl,
      at: [-12.0, 6.4, 13.55], rot: [0, 0, 0], explode: [0.55, -0.35, 1], dist: 19,
      pieces: [
        { shape: 'rbox', size: [1.5, 3.5, 0.34], r: 0.12, seg: 2, at: [0, 0, -0.35], mat: M.blackPl },
        ...[-1.2, 0, 1.2].flatMap(y => [
          { shape: 'tube', ro: 0.42, ri: 0.3, h: 0.9, seg: 18, rot: [90, 0, 0], at: [0, y, 0.1], mat: M.blackPl }
        ])
      ]
    },
    {
      id: 'button',
      name: 'Override button',
      mat: M.redGloss,
      at: [-4.5, 5.0, 12.9], rot: [0, 0, 0], explode: [-0.5, -0.5, 1], dist: 20,
      pieces: [
        /* the black bezel the rocker sits in */
        { shape: 'rbox', size: [2.6, 0.36, 1.1], r: 0.08, seg: 2, at: [0, 1.32, 0], mat: M.blackPl },
        { shape: 'rbox', size: [2.6, 0.36, 1.1], r: 0.08, seg: 2, at: [0, -1.32, 0], mat: M.blackPl },
        { shape: 'rbox', size: [0.36, 3.0, 1.1], r: 0.08, seg: 2, at: [-1.12, 0, 0], mat: M.blackPl },
        { shape: 'rbox', size: [0.36, 3.0, 1.1], r: 0.08, seg: 2, at: [1.12, 0, 0], mat: M.blackPl },
        /* the red rocker, tipped so one side stands proud */
        { shape: 'rbox', size: [1.9, 1.42, 0.62], r: 0.14, seg: 3, rot: [-17, 0, 0], at: [0, 0.6, 0.16], mat: M.redGloss },
        { shape: 'rbox', size: [1.9, 1.42, 0.62], r: 0.14, seg: 3, rot: [17, 0, 0], at: [0, -0.6, 0.16], mat: M.redGloss },
        { shape: 'rbox', size: [2.0, 2.7, 0.9], r: 0.1, seg: 2, at: [0, 0, -0.75], mat: M.blackPl }
      ]
    },
    {
      id: 'dht22',
      name: 'DHT22 sensor',
      mat: M.sensorW,
      at: [3.5, 10.4, 13.5], rot: [0, 0, 0], explode: [-0.8, 0.5, 0.85], dist: 34,
      pieces: [
        /* the collar that seats the housing on the wall, so it sits tight instead of hovering */
        { shape: 'rbox', size: [4.6, 2.95, 0.1], r: 0.2, seg: 3, at: [0, 0, -0.45], mat: M.labelInk },
        /* the white housing: a frame around the vent, so the slots are real openings */
        { shape: 'rbox', size: [4.2, 0.52, 1.0], r: 0.18, seg: 3, at: [0, 1.04, 0], mat: M.sensorW },
        { shape: 'rbox', size: [4.2, 0.62, 1.0], r: 0.18, seg: 3, at: [0, -0.99, 0], mat: M.sensorW },
        { shape: 'rbox', size: [0.5, 2.6, 1.0], r: 0.18, seg: 3, at: [-1.85, 0, 0], mat: M.sensorW },
        { shape: 'rbox', size: [0.5, 2.6, 1.0], r: 0.18, seg: 3, at: [1.85, 0, 0], mat: M.sensorW },
        /* the dark cavity behind the grille */
        { shape: 'rbox', size: [3.3, 2.1, 0.12], r: 0.02, seg: 1, at: [0, 0, 0.1], mat: M.pcbBlack },
        /* six upright bars and five cross bars: the vent pattern */
        ...[-1.35, -0.81, -0.27, 0.27, 0.81, 1.35].map(x => (
          { shape: 'rbox', size: [0.14, 2.15, 0.2], r: 0.04, seg: 1, at: [x, 0, 0.4], mat: M.sensorW })),
        ...[-0.85, -0.43, 0, 0.43, 0.85].map(y => (
          { shape: 'rbox', size: [3.3, 0.14, 0.2], r: 0.04, seg: 1, at: [0, y, 0.4], mat: M.sensorW })),
        /* the mounting hole at the top */
        { shape: 'tube', ro: 0.34, ri: 0.2, h: 0.34, seg: 16, rot: [90, 0, 0], at: [0, 1.32, 0.34], mat: M.sensorW },
        /* the small black PCB it sits on, with its hole and three pins */
        { shape: 'rbox', size: [2.6, 1.9, 0.12], r: 0.06, seg: 2, at: [0, -2.05, -0.16], mat: M.pcbBlack },
        { shape: 'tube', ro: 0.3, ri: 0.19, h: 0.16, seg: 16, rot: [90, 0, 0], at: [0, -1.85, -0.16], mat: M.whitePl },
        ...[-0.5, 0, 0.5].map(x => (
          { shape: 'rbox', size: [0.09, 0.95, 0.09], r: 0.015, seg: 1, at: [x, -3.0, -0.16], mat: M.brass }))
      ]
    },
    {
      id: 'dht11',
      name: 'DHT11 sensor',
      mat: M.sensorB,
      at: [-20.4, 10.0, -3.0], rot: [0, -90, 0], explode: [0.5, 1, 0], dist: 29,
      pieces: [
        /* blue housing with its square vent grid */
        { shape: 'rbox', size: [3.2, 0.3, 1.0], r: 0.12, seg: 2, at: [0, 0.66, 0], mat: M.sensorB },
        { shape: 'rbox', size: [3.2, 0.32, 1.0], r: 0.12, seg: 2, at: [0, -0.64, 0], mat: M.sensorB },
        { shape: 'rbox', size: [0.32, 1.6, 1.0], r: 0.12, seg: 2, at: [-1.44, 0, 0], mat: M.sensorB },
        { shape: 'rbox', size: [0.32, 1.6, 1.0], r: 0.12, seg: 2, at: [1.44, 0, 0], mat: M.sensorB },
        { shape: 'rbox', size: [2.6, 1.1, 0.12], r: 0.02, seg: 1, at: [0, 0, 0.08], mat: M.pcbBlack },
        ...[-0.9, -0.3, 0.3, 0.9].map(x => (
          { shape: 'rbox', size: [0.16, 1.1, 0.22], r: 0.04, seg: 1, at: [x, 0, 0.4], mat: M.sensorB })),
        ...[-0.36, 0.36].map(y => (
          { shape: 'rbox', size: [2.6, 0.16, 0.22], r: 0.04, seg: 1, at: [0, y, 0.4], mat: M.sensorB })),
        /* the black PCB, its white cap and three pins */
        { shape: 'rbox', size: [2.6, 1.5, 0.12], r: 0.05, seg: 2, at: [0, -1.4, -0.14], mat: M.pcbBlack },
        { shape: 'cyl', r: 0.26, h: 0.08, seg: 16, rot: [90, 0, 0], at: [0, -1.35, -0.06], mat: M.whitePl },
        ...[-0.5, 0, 0.5].map(x => (
          { shape: 'rbox', size: [0.09, 0.95, 0.09], r: 0.015, seg: 1, at: [x, -2.55, -0.14], mat: M.brass }))
      ]
    },
    {
      id: 'hc05',
      name: 'HC-05 Bluetooth module',
      mat: M.hcBlue,
      at: [-2.1, FLOOR + 0.08, 5.5], rot: [0, 0, 0], explode: [0.4, 0.2, -1], dist: 19,
      pieces: [
        /* the ZS-040 carrier: blue board, 37 x 16 mm, edges sawn square */
        { shape: 'rbox', size: [3.7, 0.16, 1.6], r: 0.02, seg: 2, at: [0, 0, 0], mat: M.hcBlue },
        /* the six-pin header along the near short edge, on 2.54 mm pitch */
        { shape: 'rbox', size: [0.3, 0.14, 1.42], r: 0.02, seg: 2, at: [-1.58, 0.09, 0], mat: M.blackPl },
        ...[-0.635, -0.381, -0.127, 0.127, 0.381, 0.635].map(z => (
          { shape: 'rbox', size: [0.06, 0.62, 0.06], r: 0.01, seg: 1, at: [-1.58, -0.28, z], mat: M.brass })),
        /* the CSR BC417 module in its silver can, with the seam round its base */
        { shape: 'rbox', size: [1.54, 0.05, 1.16], r: 0.02, seg: 2, at: [-0.15, 0.1, 0], mat: M.pcbBlack },
        { shape: 'rbox', size: [1.5, 0.26, 1.12], r: 0.03, seg: 2, at: [-0.15, 0.22, 0], mat: M.steel },
        { shape: 'rbox', size: [1.42, 0.02, 1.04], r: 0.015, seg: 1, at: [-0.15, 0.35, 0], mat: M.chrome },
        /* the chip, the crystal and the passives on the board beside the can */
        { shape: 'rbox', size: [0.42, 0.1, 0.34], r: 0.015, seg: 2, at: [0.72, 0.13, -0.45], mat: M.pcbBlack },
        { shape: 'cyl', r: 0.09, h: 0.08, seg: 14, at: [0.72, 0.12, 0.05], mat: M.chrome },
        { shape: 'rbox', size: [0.22, 0.08, 0.16], r: 0.01, seg: 1, at: [0.72, 0.12, 0.45], mat: M.whitePl },
        { shape: 'rbox', size: [0.18, 0.08, 0.14], r: 0.01, seg: 1, at: [0.72, 0.12, -0.1], mat: M.whitePl },
        /* the tactile button and the status LED */
        { shape: 'rbox', size: [0.26, 0.1, 0.2], r: 0.02, seg: 2, at: [-1.05, 0.13, 0.5], mat: M.blackPl },
        { shape: 'cyl', r: 0.045, h: 0.05, seg: 12, at: [-1.05, 0.2, 0.5], mat: M.chrome },
        { shape: 'cyl', r: 0.06, h: 0.06, seg: 12, at: [-0.58, 0.11, 0.55], mat: M.ledRed },
        /* the zig-zag trace antenna, printed flat on the board */
        { shape: 'sweep', r: 0.011, seg: 5, samples: 90, mat: M.brass,
          path: [[1.72, 0.088, -0.52], [1.72, 0.088, 0.52], [1.58, 0.088, 0.52], [1.58, 0.088, -0.52],
                 [1.44, 0.088, -0.52], [1.44, 0.088, 0.52], [1.3, 0.088, 0.52], [1.3, 0.088, -0.52],
                 [1.16, 0.088, -0.52], [1.16, 0.088, 0.52], [1.02, 0.088, 0.52], [1.02, 0.088, -0.52]] }
      ]
    },
    {
      id: 'wiring',
      name: 'Jumper wiring',
      mat: M.wireOrange,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [-0.2, 0.9, 0.35], dist: 16,
      pieces: (function () {
        const out = [];
        const w = (mat, path, r) => out.push({ shape: 'sweep', path, r: r || 0.068, seg: 8, samples: 40, mat });
        /* relay: power, ground and signal off the breadboard rails */
        w(M.wireRed, [[-12.1, 1.98, 1.81], [-13.6, 3.4, 0.6], [-15.2, 3.2, -3.6], [-15.7, 1.5, -5.6]]);
        w(M.wireBlack, [[-13.6, 1.98, 1.81], [-14.9, 3.0, 0.2], [-15.9, 2.8, -3.8], [-15.75, 1.5, -6.0]]);
        w(M.wireYellow, [[-11.6, 2.2, -0.3], [-13.0, 3.6, -1.6], [-15.0, 3.0, -4.4], [-15.75, 1.5, -6.4]]);
        /* the fan and the buzzer, out through the open front of the box */
        w(M.wireOrange, [[-9.9, 2.2, -2.1], [-9.2, 4.6, -1.2], [-4.0, 6.0, 3.4], [2.5, 6.4, 9.6], [9.4, 5.4, 13.0], [10.6, 4.6, 14.0]]);
        w(M.wireRed, [[-10.2, 2.2, -2.1], [-9.4, 4.9, -1.4], [-4.2, 6.3, 3.2], [2.4, 6.7, 9.4], [9.3, 5.7, 12.9], [10.4, 4.9, 13.9]]);
        w(M.wireBlue, [[-10.4, 2.2, -0.3], [-9.6, 5.2, 0.6], [-4.4, 7.0, 4.6], [4.0, 7.4, 9.8], [12.0, 6.6, 11.4], [16.0, 6.2, 11.4]]);
        /* the three LEDs */
        w(M.wireGreen, [[-11.2, 2.2, -0.3], [-11.0, 4.4, 1.2], [-11.6, 5.0, 6.0], [-12.0, 5.2, 12.2]]);
        w(M.wireYellow, [[-11.5, 2.2, 0.0], [-11.4, 4.6, 1.6], [-12.0, 5.4, 6.2], [-12.05, 6.4, 12.2]]);
        w(M.wireRed, [[-11.8, 2.2, 0.3], [-11.8, 4.8, 1.9], [-12.4, 5.8, 6.4], [-12.1, 7.6, 12.2]]);
        /* the override button */
        w(M.wirePurple, [[-10.9, 2.2, -0.6], [-9.4, 4.2, 1.4], [-6.0, 4.8, 5.6], [-4.6, 5.0, 12.2]]);
        /* the two sensors */
        w(M.wireWhite, [[-9.6, 2.2, -0.6], [-7.4, 4.4, 0.4], [-1.0, 5.4, 6.4], [2.6, 8.2, 11.6], [3.4, 9.4, 13.3]]);
        w(M.wireGrey, [[-13.2, 2.2, -1.2], [-15.4, 6.0, -2.2], [-17.8, 13.0, -2.8], [-19.6, 11.4, -3.0], [-20.2, 10.2, -3.0]]);
        w(M.wireWhite, [[-13.2, 2.2, -1.4], [-15.6, 6.2, -2.6], [-18.0, 13.4, -3.2], [-19.8, 11.8, -3.4], [-20.2, 10.8, -3.4]]);
        /* the battery and the radio */
        w(M.wireRed, [[-12.0, 2.4, 3.6], [-12.6, 3.4, 3.2], [-13.4, 3.0, 2.2], [-13.6, 2.2, 1.6]]);
        w(M.wireBlack, [[-12.0, 2.4, 5.1], [-12.8, 3.2, 4.6], [-13.6, 2.6, 3.0], [-13.6, 2.1, 2.1]]);
        w(M.wireBrown, [[-11.0, 1.9, 8.7], [-11.4, 2.8, 7.6], [-12.4, 3.0, 6.2], [-13.2, 2.2, 4.6]]);
        w(M.wireGreen, [[-3.6, 1.6, 5.5], [-4.6, 2.6, 4.0], [-6.6, 3.2, 1.6], [-8.6, 2.4, 0.4]]);
        w(M.wireOrange, [[-3.6, 1.6, 5.2], [-4.8, 2.8, 3.6], [-7.0, 3.4, 1.2], [-9.0, 2.4, 0.0]]);
        w(M.wireBlue, [[-3.6, 1.6, 5.8], [-4.4, 2.4, 4.4], [-6.2, 3.0, 2.0], [-8.2, 2.4, 0.8]]);
        /* a couple of spares lying across the breadboard, as in the photographs */
        w(M.wireYellow, [[-13.8, 2.0, -2.6], [-12.0, 2.9, -3.0], [-10.0, 2.6, -2.4], [-8.6, 2.0, -2.8]], 0.06);
        w(M.wireWhite, [[-13.6, 2.0, 2.0], [-12.4, 2.8, 2.6], [-10.6, 2.7, 2.0], [-9.2, 2.0, 2.4]], 0.06);
        w(M.wirePurple, [[-6.4, 1.9, 2.2], [-4.0, 2.4, 3.4], [-1.2, 2.2, 4.6], [0.4, 1.6, 5.6]], 0.06);
        return out;
      })()
    }
  ];

  window.STORESENSE_PARTS = {
    name: 'StoreSense prototype',
    units: 'cm',
    materials: M,
    camera: { target: [0, 9, 0], yaw: 10, pitch: 36 },
    parts: PARTS
  };
})();

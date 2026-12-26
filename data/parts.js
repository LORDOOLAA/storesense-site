/* StoreSense — the prototype as data.
   This file is the single source of truth for the 3D model. The viewer draws it, the exporter
   (js/export-model.mjs) writes the .glb, .obj and .mtl from it, and the still image used when
   WebGL is missing is rendered from the same numbers. Change a dimension here and every output
   moves with it.

   Units are centimetres. The origin is the middle of the tub floor: +x to the right, +y up,
   +z towards the viewer. Each part is one named object; a part is made of primitives that
   share one material, so the object name in Blender is the part name. */
(function () {
  'use strict';

  /* Tub, lid and box, shared by the parts that have to line up with them. */
  const TUB = { l: 40, h: 22, d: 26, wall: 0.5 };
  const LID = { l: 41.4, h: 1.2, d: 27.4, y: 22.6 };
  const BOX = { x: -6.5, y: 0.5, z: -1, inner: [20, 15, 14], wall: 0.6 };

  const PARTS = [
    {
      id: 'tub',
      name: 'Clear storage tub',
      color: '#cfe1e6', roughness: 0.25, metalness: 0.02, opacity: 0.22,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [0, -0.35, -1], dist: 32,
      pieces: [
        { shape: 'box', size: [TUB.l, TUB.wall, TUB.d], at: [0, TUB.wall / 2, 0] },
        { shape: 'box', size: [TUB.wall, TUB.h, TUB.d], at: [-TUB.l / 2 + TUB.wall / 2, TUB.h / 2, 0] },
        { shape: 'box', size: [TUB.wall, TUB.h, TUB.d], at: [TUB.l / 2 - TUB.wall / 2, TUB.h / 2, 0] },
        { shape: 'box', size: [TUB.l, TUB.h, TUB.wall], at: [0, TUB.h / 2, -TUB.d / 2 + TUB.wall / 2] },
        { shape: 'box', size: [TUB.l, TUB.h, TUB.wall], at: [0, TUB.h / 2, TUB.d / 2 - TUB.wall / 2] },
        /* the moulded rim the lid clips onto */
        { shape: 'box', size: [TUB.l + 1, 1, TUB.d + 1], at: [0, TUB.h - 0.5, 0] }
      ]
    },
    {
      id: 'lid',
      name: 'Tub lid',
      color: '#cfe1e6', roughness: 0.28, metalness: 0.02, opacity: 0.42,
      at: [0, LID.y, 0], rot: [0, 0, 0], explode: [0, 1, 0], dist: 26,
      pieces: [
        { shape: 'box', size: [LID.l, LID.h, LID.d], at: [0, 0, 0] },
        { shape: 'box', size: [LID.l - 2, 0.5, LID.d - 2], at: [0, -0.8, 0] }
      ]
    },
    {
      id: 'box',
      name: 'Open wooden box',
      color: '#6b4a30', roughness: 0.85, metalness: 0,
      at: [BOX.x, BOX.y, BOX.z], rot: [0, 0, 0], explode: [-1, 0.15, 0], dist: 26,
      pieces: [
        /* floor */
        { shape: 'box', size: [BOX.inner[0] + 2 * BOX.wall, BOX.wall, BOX.inner[2] + 2 * BOX.wall], at: [0, BOX.wall / 2, 0] },
        /* back and both sides */
        { shape: 'box', size: [BOX.inner[0] + 2 * BOX.wall, BOX.inner[1], BOX.wall], at: [0, BOX.wall + BOX.inner[1] / 2, -BOX.inner[2] / 2 - BOX.wall / 2] },
        { shape: 'box', size: [BOX.wall, BOX.inner[1], BOX.inner[2] + 2 * BOX.wall], at: [-BOX.inner[0] / 2 - BOX.wall / 2, BOX.wall + BOX.inner[1] / 2, 0] },
        { shape: 'box', size: [BOX.wall, BOX.inner[1], BOX.inner[2] + 2 * BOX.wall], at: [BOX.inner[0] / 2 + BOX.wall / 2, BOX.wall + BOX.inner[1] / 2, 0] },
        /* front: a low panel and two uprights, leaving the opening the build is worked through */
        { shape: 'box', size: [BOX.inner[0] + 2 * BOX.wall, 3.2, BOX.wall], at: [0, BOX.wall + 1.6, BOX.inner[2] / 2 + BOX.wall / 2] },
        { shape: 'box', size: [4.4, 8.4, BOX.wall], at: [-BOX.inner[0] / 2 + 1.6, BOX.wall + 7.4, BOX.inner[2] / 2 + BOX.wall / 2] }
      ]
    },
    {
      id: 'breadboard',
      name: 'Breadboard',
      color: '#e9e7e0', roughness: 0.9, metalness: 0,
      at: [-10.5, 1.525, -0.5], rot: [0, 0, 0], explode: [-0.35, 1, 0.35], dist: 18,
      pieces: [
        { shape: 'box', size: [8.3, 0.85, 5.5], at: [0, 0, 0] },
        /* the two power rails, so the board reads as a breadboard rather than a slab */
        { shape: 'box', size: [7.6, 0.06, 0.5], at: [0, 0.44, -2.1] },
        { shape: 'box', size: [7.6, 0.06, 0.5], at: [0, 0.44, 2.1] }
      ]
    },
    {
      id: 'stm32',
      name: 'STM32F411 Black Pill',
      color: '#16232a', roughness: 0.6, metalness: 0.15,
      at: [-10.7, 2.2, -1.2], rot: [0, 0, 0], explode: [0.1, 1, 0.2], dist: 24,
      pieces: [
        { shape: 'box', size: [5.3, 0.32, 2.05], at: [0, 0, 0] },
        { shape: 'box', size: [0.9, 0.26, 1.1], at: [-0.9, 0.28, 0] },      /* the F411 package */
        { shape: 'box', size: [0.5, 0.22, 0.6], at: [1.4, 0.27, 0.4] },     /* crystal */
        { shape: 'box', size: [0.6, 0.34, 0.7], at: [-2.9, 0.1, 0] },       /* USB-C socket */
        { shape: 'box', size: [4.6, 0.28, 0.16], at: [0, 0.14, 0.95] },     /* pin headers */
        { shape: 'box', size: [4.6, 0.28, 0.16], at: [0, 0.14, -0.95] }
      ]
    },
    {
      id: 'relay',
      name: 'Relay module',
      color: '#1f5fa8', roughness: 0.65, metalness: 0.1,
      at: [-13.4, 2.05, -6.0], rot: [0, 0, 0], explode: [-1, 0.5, -0.6], dist: 21,
      pieces: [
        { shape: 'box', size: [5.3, 0.16, 2.6], at: [0, -0.87, 0] },        /* board */
        { shape: 'box', size: [1.9, 1.7, 1.7], at: [-1.2, 0.05, 0] },       /* relay can */
        { shape: 'box', size: [1.9, 1.7, 1.7], at: [1.0, 0.05, 0] },        /* second can */
        { shape: 'box', size: [0.7, 0.5, 0.9], at: [-1.2, 0.9, 0.7] },      /* terminal block */
        { shape: 'box', size: [0.7, 0.5, 0.9], at: [1.0, 0.9, 0.7] }
      ]
    },
    {
      id: 'battery',
      name: 'Battery holder',
      color: '#6f4fa0', roughness: 0.8, metalness: 0,
      at: [-12.0, 2.2, 4.6], rot: [0, 0, 0], explode: [-0.6, -0.2, 1], dist: 21,
      pieces: [
        { shape: 'box', size: [8, 0.4, 2.4], at: [0, -1.0, 0] },
        { shape: 'box', size: [8, 2.2, 0.3], at: [0, 0, -1.05] },
        { shape: 'box', size: [0.4, 2.2, 2.4], at: [-3.8, 0, 0] },
        { shape: 'box', size: [0.4, 2.2, 2.4], at: [3.8, 0, 0] }
      ]
    },
    {
      id: 'cells',
      name: '18650 cells',
      color: '#8fbf4a', roughness: 0.55, metalness: 0.25,
      at: [-12.0, 2.3, 4.6], rot: [0, 0, 0], explode: [-0.15, 0.7, 1], dist: 27,
      pieces: [
        { shape: 'cyl', size: [0.9, 6.6, 20], at: [0, 0, -0.5], rot: [0, 0, 90] },
        { shape: 'cyl', size: [0.9, 6.6, 20], at: [0, 1.8, -0.5], rot: [0, 0, 90] }
      ]
    },
    {
      id: 'fan',
      name: '5V fan',
      color: '#1a1d1f', roughness: 0.7, metalness: 0.05,
      at: [11.5, 11, 12.75], rot: [0, 0, 0], explode: [0.45, 0.3, 1], dist: 29,
      pieces: [
        /* square frame, four bars */
        /* the flange it is screwed through, a ring so the airflow still reads */
        { shape: 'box', size: [9.6, 1.1, 0.35], at: [0, 4.25, -1.1] },
        { shape: 'box', size: [9.6, 1.1, 0.35], at: [0, -4.25, -1.1] },
        { shape: 'box', size: [1.1, 7.4, 0.35], at: [-4.25, 0, -1.1] },
        { shape: 'box', size: [1.1, 7.4, 0.35], at: [4.25, 0, -1.1] },
        { shape: 'box', size: [8.5, 1.1, 2.6], at: [0, 3.7, 0] },
        { shape: 'box', size: [8.5, 1.1, 2.6], at: [0, -3.7, 0] },
        { shape: 'box', size: [1.1, 6.3, 2.6], at: [-3.7, 0, 0] },
        { shape: 'box', size: [1.1, 6.3, 2.6], at: [3.7, 0, 0] },
        /* hub and blades, on the tub axis */
        { shape: 'cyl', size: [1.5, 1.4, 20], at: [0, 0, 0.2], rot: [90, 0, 0] },
        { shape: 'box', size: [2.6, 0.5, 0.18], at: [1.5, 0.9, 0.2], rot: [0, 0, 25] },
        { shape: 'box', size: [2.6, 0.5, 0.18], at: [-1.4, 1.0, 0.2], rot: [0, 0, 145] },
        { shape: 'box', size: [2.6, 0.5, 0.18], at: [1.0, -1.6, 0.2], rot: [0, 0, -60] },
        { shape: 'box', size: [2.6, 0.5, 0.18], at: [-1.1, -1.5, 0.2], rot: [0, 0, 60] },
        { shape: 'box', size: [2.6, 0.5, 0.18], at: [0.1, 2.0, 0.2], rot: [0, 0, 90] }
      ]
    },
    {
      id: 'buzzer',
      name: 'Buzzer',
      color: '#f0efe8', roughness: 0.75, metalness: 0,
      at: [17.0, 13.0, 12.4], rot: [0, 0, 0], explode: [1, 0.55, 0.6], dist: 22,
      pieces: [
        { shape: 'cyl', size: [1.3, 1.6, 20], at: [0, 0, 0], rot: [90, 0, 0] },
        { shape: 'cyl', size: [0.35, 1.8, 12], at: [0, 0, 0], rot: [90, 0, 0] }
      ]
    },
    {
      id: 'led-green',
      name: 'Green LED',
      color: '#3fbf6a', roughness: 0.4, metalness: 0.05,
      at: [2.2, 5.2, 13.0], rot: [0, 0, 0], explode: [0.5, -0.7, 1], dist: 18,
      pieces: [
        { shape: 'cyl', size: [0.3, 1.5, 14], at: [0, 0, 0], rot: [90, 0, 0] },
        { shape: 'cyl', size: [0.42, 0.35, 14], at: [0, 0, 0.85], rot: [90, 0, 0] }
      ]
    },
    {
      id: 'led-yellow',
      name: 'Yellow LED',
      color: '#e8c53a', roughness: 0.4, metalness: 0.05,
      at: [2.2, 6.4, 13.0], rot: [0, 0, 0], explode: [0.55, -0.35, 1], dist: 19,
      pieces: [
        { shape: 'cyl', size: [0.3, 1.5, 14], at: [0, 0, 0], rot: [90, 0, 0] },
        { shape: 'cyl', size: [0.42, 0.35, 14], at: [0, 0, 0.85], rot: [90, 0, 0] }
      ]
    },
    {
      id: 'led-red',
      name: 'Red LED',
      color: '#d4452f', roughness: 0.4, metalness: 0.05,
      at: [2.2, 7.6, 13.0], rot: [0, 0, 0], explode: [0.6, 0, 1], dist: 21,
      pieces: [
        { shape: 'cyl', size: [0.3, 1.5, 14], at: [0, 0, 0], rot: [90, 0, 0] },
        { shape: 'cyl', size: [0.42, 0.35, 14], at: [0, 0, 0.85], rot: [90, 0, 0] }
      ]
    },
    {
      id: 'button',
      name: 'Override button',
      color: '#a3301f', roughness: 0.55, metalness: 0.05,
      at: [-4.5, 5.0, 12.95], rot: [0, 0, 0], explode: [-0.5, -0.5, 1], dist: 20,
      pieces: [
        { shape: 'box', size: [2.4, 3.2, 1.5], at: [0, 0, 0] },
        { shape: 'box', size: [1.9, 2.6, 0.7], at: [0, 0, 0.75] }
      ]
    },
    {
      id: 'dht22',
      name: 'DHT22 sensor',
      color: '#f2f1ea', roughness: 0.85, metalness: 0,
      at: [6.8, 12.5, 13.35], rot: [0, 0, 0], explode: [-0.8, 0.5, 0.85], dist: 34,
      pieces: [
        { shape: 'box', size: [4.2, 2.6, 1.3], at: [0, 0, 0] },
        { shape: 'box', size: [3.2, 0.5, 0.3], at: [0, 0.7, 0.75] },        /* grille slots */
        { shape: 'box', size: [3.2, 0.5, 0.3], at: [0, -0.1, 0.75] },
        { shape: 'box', size: [0.25, 0.9, 0.25], at: [-1.6, -1.6, 0] },     /* pins */
        { shape: 'box', size: [0.25, 0.9, 0.25], at: [1.6, -1.6, 0] }
      ]
    },
    {
      id: 'dht11',
      name: 'DHT11 sensor',
      color: '#2a6fb0', roughness: 0.7, metalness: 0.05,
      at: [14, 23.9, -6], rot: [0, 0, 0], explode: [0.5, 1, 0], dist: 29,
      pieces: [
        { shape: 'box', size: [3.2, 1.6, 1.1], at: [0, 0, 0] },
        { shape: 'box', size: [2.4, 0.7, 0.2], at: [0, 0.1, 0.62] },
        { shape: 'box', size: [0.2, 0.8, 0.2], at: [-1.2, -1.1, 0] },
        { shape: 'box', size: [0.2, 0.8, 0.2], at: [1.2, -1.1, 0] }
      ]
    },
    {
      id: 'esp01s',
      name: 'ESP-01S module',
      color: '#2a6fb0', roughness: 0.65, metalness: 0.1,
      at: [-2.6, 1.4, 5.5], rot: [0, 0, 0], explode: [0.4, 0.2, -1], dist: 19,
      pieces: [
        { shape: 'box', size: [2.4, 0.16, 1.4], at: [0, 0, 0] },
        { shape: 'box', size: [1.3, 0.3, 1.0], at: [0.35, 0.22, 0] },       /* the ESP8266 can */
        { shape: 'box', size: [1.2, 0.45, 0.3], at: [-0.6, -0.3, 0] },      /* 2x4 header */
        { shape: 'box', size: [0.4, 0.1, 1.0], at: [-1.2, 0.1, 0] }         /* PCB antenna */
      ]
    },
    {
      id: 'wiring',
      name: 'Jumper wiring',
      color: '#b9c2bd', roughness: 0.9, metalness: 0,
      at: [0, 0, 0], rot: [0, 0, 0], explode: [-0.2, 0.9, 0.35], dist: 16,
      pieces: [
        { shape: 'wire', r: 0.1, from: [-11.1, 1.95, -2.2], to: [-13.4, 2.45, -4.9] },
        { shape: 'wire', r: 0.1, from: [-11.7, 1.95, 1.6], to: [-12.0, 2.7, 3.7] },
        { shape: 'wire', r: 0.1, from: [-9.7, 1.95, -0.2], to: [9.6, 10.2, 11.7] },
        { shape: 'wire', r: 0.1, from: [-10.1, 2.0, 0.4], to: [16.1, 7.4, 11.9] },
        { shape: 'wire', r: 0.1, from: [-10.3, 1.95, 0.9], to: [2.1, 6.4, 11.9] },
        { shape: 'wire', r: 0.1, from: [-6.5, 1.95, 2.0], to: [-2.7, 1.55, 5.4] },
        { shape: 'wire', r: 0.1, from: [-2.7, 1.7, 5.2], to: [13.9, 23.2, -5.8] },
        { shape: 'wire', r: 0.1, from: [-6.4, 1.95, -0.6], to: [6.7, 12.4, 12.6] }
      ]
    }
  ];

  window.STORESENSE_PARTS = {
    name: 'StoreSense prototype',
    units: 'cm',
    camera: { target: [0, 10, 0], yaw: 10, pitch: 28 },
    parts: PARTS
  };
})();

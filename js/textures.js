/* StoreSense — small procedural textures, shared by the viewer and the exporter.
   Nothing is downloaded: the wood grain and the soft contact shadow are computed from a
   seeded noise function, so the page, the .glb and the still image all carry the same
   pixels. Every function returns raw RGBA bytes; the viewer wraps them in a CanvasTexture
   and js/export-model.mjs packs the same bytes into a PNG. */
(function (global) {
  'use strict';

  /* a small deterministic hash-based value noise */
  function hash(x, y, seed) {
    let h = x * 374761393 + y * 668265263 + seed * 1442695040888963407;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function noise2(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
    const c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
    return (a + (b - a) * xf) + ((c + (d - c) * xf) - (a + (b - a) * xf)) * yf;
  }
  function fbm(x, y, seed, octaves) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < (octaves || 4); i++) {
      v += noise2(x * f, y * f, seed + i * 17) * amp;
      amp *= 0.5; f *= 2.03;
    }
    return v;
  }

  /* the same noise with a lattice that wraps, so a tile repeats without a seam.
     Frequencies are whole numbers of cells, which is what makes the wrap land exactly. */
  function noise2p(x, y, px, py, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const wx = i => ((i % px) + px) % px, wy = i => ((i % py) + py) % py;
    const a = hash(wx(xi), wy(yi), seed), b = hash(wx(xi + 1), wy(yi), seed);
    const c = hash(wx(xi), wy(yi + 1), seed), d = hash(wx(xi + 1), wy(yi + 1), seed);
    const ab = a + (b - a) * xf, cd = c + (d - c) * xf;
    return ab + (cd - ab) * yf;
  }
  function fbmP(x, y, fx, fy, seed, octaves) {
    let v = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < (octaves || 4); i++) {
      v += noise2p(x * fx * f, y * fy * f, fx * f, fy * f, seed + i * 17) * amp;
      norm += amp;
      amp *= 0.5; f *= 2;
    }
    return v / norm;
  }

  /* Walnut: fine straight grain along u, thin pores, a quiet drift of tone.
     A real board is a narrow band of browns, so the whole map stays between a dark
     heart and a pale edge — no high-contrast stripes, and the tile repeats seamlessly. */
  function wood(size) {
    size = size || 512;
    const data = new Uint8ClampedArray(size * size * 4);
    const ramp = [
      [0.00, [34, 22, 13]],
      [0.38, [50, 33, 20]],
      [0.70, [68, 46, 29]],
      [1.00, [86, 61, 40]]
    ];
    const sample = t => {
      t = Math.min(1, Math.max(0, t));
      for (let i = 1; i < ramp.length; i++) {
        if (t <= ramp[i][0]) {
          const a = ramp[i - 1], b = ramp[i];
          const k = (t - a[0]) / ((b[0] - a[0]) || 1);
          return [0, 1, 2].map(c => a[1][c] + (b[1][c] - a[1][c]) * k);
        }
      }
      return ramp[ramp.length - 1][1];
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        /* growth rings: a handful of soft bands across the board, drifting along it */
        const warp = fbmP(u, v, 3, 2, 7, 3) - 0.5;
        const ring = v * 6 + warp * 0.7 + (fbmP(u, v, 5, 6, 31, 2) - 0.5) * 0.16;
        let band = 0.5 + 0.5 * Math.sin(ring * Math.PI * 2);
        band = Math.pow(band, 1.3);
        /* pores: short dark dashes running with the grain, not across it */
        const pore = fbmP(u, v, 3, 44, 91, 2);
        const streak = Math.max(0, pore - 0.56) * 1.3;
        /* a slow tone drift, so two panels never carry the same patch of grain */
        const drift = fbmP(u, v, 2, 2, 5, 2) - 0.5;
        const k = 0.58 + band * 0.26 + drift * 0.30 - streak * 0.40;
        const c = sample(k);
        const i = (y * size + x) * 4;
        data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
      }
    }
    return { width: size, height: size, data };
  }

  /* a soft round shadow, used to seat the model on the paper */
  function contact(size) {
    size = size || 256;
    const data = new Uint8ClampedArray(size * size * 4);
    const c = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - c) / c, dy = (y - c) / c;
        const r = Math.min(1, Math.hypot(dx, dy * 1.06));
        const a = Math.pow(1 - r, 2.6);
        const i = (y * size + x) * 4;
        data[i] = 42; data[i + 1] = 38; data[i + 2] = 30;
        data[i + 3] = Math.round(a * 255);
      }
    }
    return { width: size, height: size, data };
  }

  /* a very soft studio gradient, used as the scene environment */
  function studio(w, h) {
    w = w || 256; h = h || 128;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      /* bright ceiling, warm mid, darker floor */
      const top = [252, 251, 248], mid = [236, 238, 236], bot = [176, 176, 172];
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        const band = v < 0.5 ? v / 0.5 : (v - 0.5) / 0.5;
        const from = v < 0.5 ? top : mid, to = v < 0.5 ? mid : bot;
        /* one brighter panel on the left, a softer one on the right */
        const panel = Math.max(0, 1 - Math.abs(u - 0.28) * 3.4) * (1 - Math.abs(v - 0.22) * 2.2) * 26;
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          data[i + c] = Math.min(255, from[c] + (to[c] - from[c]) * band + panel);
        }
        data[i + 3] = 255;
      }
    }
    return { width: w, height: h, data };
  }

  const API = { wood, contact, studio, fbm };
  global.StoreSenseTextures = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

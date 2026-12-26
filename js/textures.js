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

  /* walnut veneer: long grain running along u, with darker ring lines across it */
  function wood(size) {
    size = size || 512;
    const data = new Uint8ClampedArray(size * size * 4);
    const dark = [50, 32, 20], mid = [84, 56, 35], light = [108, 75, 48];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size;
        /* the grain lines wander along the length and repeat across the width */
        const warp = fbm(u * 2.2, v * 1.6, 7, 4) - 0.5;
        const ring = v * 24 + warp * 1.5 + (fbm(u * 1.2, v * 9, 31, 3) - 0.5) * 0.5;
        let t = 0.5 + 0.5 * Math.sin(ring * Math.PI * 2);
        t = Math.pow(t, 2.4);
        /* fine pores and a slow colour drift */
        const pores = (fbm(u * 90, v * 22, 91, 3) - 0.5) * 0.30;
        const drift = (fbm(u * 1.1, v * 0.9, 5, 2) - 0.5) * 0.20;
        const k = Math.min(1, Math.max(0, t * 0.85 + 0.12 + pores + drift));
        const i = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) {
          const lo = dark[c], hi = mid[c], top = light[c];
          const value = k < 0.62
            ? lo + (hi - lo) * (k / 0.62)
            : hi + (top - hi) * ((k - 0.62) / 0.38);
          data[i + c] = value;
        }
        data[i + 3] = 255;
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

'use strict';
// Hand-rolled charts: drawn once on scroll into view, redrawn (finished) on resize.
window.Charts = (() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tip;
  const hide = () => tip && (tip.hidden = true);
  function show(e) {
    const t = e.target.closest('[data-tip]'); if (!t) return hide();
    if (!tip) { tip = document.body.appendChild(document.createElement('div')); tip.className = 'tip'; }
    tip.textContent = t.getAttribute('data-tip'); tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 12)) + 'px';
    tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + 'px';
  }
  function bars(el, c, p) {
    const w = el.clientWidth, h = c.rows.length * 46 + 24, n = v => v.toFixed(c.dec);
    el.innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="${c.rows.map(r => r[0] + ' ' + n(r[1]) + c.unit).join(', ')}">`
      + c.rows.map(([l, v, t], i) => `<g data-tip="${t || l + ': ' + n(v) + c.unit}" transform="translate(0 ${i * 46})"><rect class="hit" width="${w}" height="42"/><text y="15">${l}</text><text x="${w}" y="15" text-anchor="end">${n(v * p)}${c.unit}</text><rect class="track" y="24" width="${w}" height="12" rx="3"/><rect class="bar" y="24" width="${w * v / c.max * p}" height="12" rx="3"/></g>`).join('')
      + [0, .25, .5, .75, 1].map(f => `<text class="tick" x="${w * f}" y="${h - 6}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${+(c.max * f * p).toFixed(c.max < 4 ? 2 : 0)}</text>`).join('') + '</svg>';
  }
  function mount(root, specs) {
    const run = (el, draw) => {
      const t0 = performance.now();
      const step = now => { const k = still ? 1 : Math.min(1, (now - t0) / 1200); draw(1 - Math.pow(1 - k, 3)); if (k < 1) requestAnimationFrame(step); else el.done = true; };
      requestAnimationFrame(step);
    };
    const drawer = el => el.dataset.chart ? p => bars(el, specs[el.dataset.chart], p)
      : el.dataset.count ? p => el.textContent = (+el.dataset.count * p).toFixed((el.dataset.count.split('.')[1] || '').length)
      : p => el.querySelectorAll('b').forEach(b => { b.textContent = Math.round(b.dataset.v * p); b.style.setProperty('--a', b.dataset.a * p); });
    const els = [...root.querySelectorAll('[data-chart],[data-count],[data-matrix]')];
    els.forEach(el => drawer(el)(0));
    const io = new IntersectionObserver(list => list.forEach(x => { if (x.isIntersecting) { io.unobserve(x.target); run(x.target, drawer(x.target)); } }), { rootMargin: '0px 0px -90px 0px' });
    els.forEach(el => io.observe(el));
    const ro = new ResizeObserver(() => els.forEach(el => el.done && el.dataset.chart && drawer(el)(1)));
    ro.observe(root);
    root.addEventListener('pointermove', show); root.addEventListener('pointerdown', show); root.addEventListener('pointerleave', hide);
    addEventListener('scroll', hide, { passive: true });
    return () => { io.disconnect(); ro.disconnect(); hide(); root.removeEventListener('pointermove', show); root.removeEventListener('pointerdown', show); };
  }
  return { mount };
})();

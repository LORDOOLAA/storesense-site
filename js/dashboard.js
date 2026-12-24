'use strict';
(() => {
// Simulated device feed (same 5 s cycle and decision rules as the firmware) and its dashboard.
const T = DATA.thresholds, F = DATA.fan;
const NAMES = ['Normal', 'Warning', 'Critical'];
const rule = (t, rh) => (t >= T.critT || rh >= T.critRH) ? 2 : (t > T.warnT || rh > T.warnRH) ? 1 : 0;
const absHum = (t, rh) => 216.7 * (rh / 100 * 6.112 * Math.exp(17.62 * t / (243.12 + t))) / (273.15 + t);

// [indoor T, indoor RH, outdoor T, outdoor RH, samples held]
const SCRIPT = [[23.5, 52, 22, 48, 6], [26.8, 63, 24, 50, 6], [31, 71, 24, 46, 7], [30.8, 72, 33, 78, 6], [26, 61, 23, 45, 4], [23, 50, 21, 50, 5]];
const s = { inT: 23.5, inRH: 52, outT: 22, outRH: 48, step: 0, left: 6, tick: 0, want: 0, fan: false, override: false, paused: false };
const history = [], listeners = new Set();
let latest = null;

function sample(time) {
  if (--s.left < 0) { s.step = (s.step + 1) % SCRIPT.length; s.left = SCRIPT[s.step][4]; }
  const [a, b, c, d] = SCRIPT[s.step], noise = k => (Math.random() - 0.5) * k;
  const day = Math.sin(++s.tick / 40 * Math.PI);        // slow daily-style swing
  s.inT += (a - s.inT) * 0.45 + noise(0.25) + day * 0.04;
  s.inRH += (b - s.inRH) * 0.45 + noise(0.8);
  s.outT += (c - s.outT) * 0.4 + noise(0.2) + day * 0.08;
  s.outRH += (d - s.outRH) * 0.4 + noise(0.9);
  const inT = +s.inT.toFixed(1), inRH = +s.inRH.toFixed(1), outT = Math.round(s.outT), outRH = Math.round(s.outRH); // DHT11 steps in whole units
  const inAH = absHum(inT, inRH), outAH = absHum(outT, outRH), state = rule(inT, inRH);
  const helps = outT <= inT - F.coolerBy || outAH <= inAH - F.drierBy;
  s.want = (state === 2 && helps) ? s.want + 1 : 0;
  s.fan = !s.override && s.want >= F.confirm;
  const why = s.override ? 'Manual override: fan held off'
    : state === 2 ? (s.fan ? 'Outside air helps, ventilating' : helps ? 'Confirming before the fan starts' : 'Outside air would not help, fan stays off')
    : state === 1 ? 'Warning is an alert only, fan off' : 'Conditions are safe, fan off';
  latest = { time, inT, inRH, outT, outRH, inAH, outAH, diff: inAH - outAH, state, fan: s.fan, why, override: s.override };
  history.push(latest); if (history.length > 60) history.shift();
  listeners.forEach(f => f(latest));
}
const now = Date.now();
for (let i = 30; i > 0; i--) sample(now - i * DATA.timing.sample * 1000);
setInterval(() => { if (!s.paused) sample(Date.now()); }, DATA.timing.sample * 1000);
const onSample = f => { listeners.add(f); f(latest); return () => listeners.delete(f); };

function mountDashboard(root) {
  const card = (id, label, unit) => `<div class="dcard"><span>${label}</span><b data-v="${id}">–</b><i>${unit}</i></div>`;
  root.innerHTML = `
  <p class="sim-note"><span class="pulse"></span>This is a rehearsal: a simulated store, not the device. A new reading arrives every ${DATA.timing.sample} seconds.</p>
  <div class="alert" role="status" aria-live="polite"><b data-v="state"></b><span data-v="why"></span></div>
  <div class="dgrid">
    ${card('inT', 'Indoor temperature', '°C')}${card('inRH', 'Indoor humidity', '% RH')}${card('inAH', 'Indoor absolute', 'g/m³')}
    ${card('outT', 'Outdoor temperature', '°C')}${card('outRH', 'Outdoor humidity', '% RH')}${card('outAH', 'Outdoor absolute', 'g/m³')}
    ${card('diff', 'Difference, in − out', 'g/m³')}
    <div class="dcard fan"><span>Ventilation fan</span><svg viewBox="0 0 48 48" aria-hidden="true"><g class="blades"><path d="M24 24C20 10 30 4 33 10S30 22 24 24ZM24 24C38 20 44 30 38 33S26 30 24 24ZM24 24C28 38 18 44 15 38S18 26 24 24ZM24 24C10 28 4 18 10 15S22 18 24 24Z"/></g></svg><b data-v="fan"></b></div>
    <div class="dcard leds"><span>Board signals</span><div><em class="g"></em><em class="y"></em><em class="r"></em></div><i data-v="buzz"></i></div>
  </div>
  <figure class="history"><figcaption><span><u class="k1"></u>Indoor °C</span><span><u class="k2"></u>Indoor % RH</span><span><u class="k3"></u>Outdoor °C</span><span>Dashed: ${T.warnT}/${T.critT} °C and ${T.warnRH}/${T.critRH} %</span></figcaption><svg role="img" aria-label="History of the last five minutes"></svg></figure>
  <div class="controls"><button data-c="hot">Heat the store</button><button data-c="cool">Cool it down</button><button data-c="override" aria-pressed="${s.override}">Fan override button</button><button data-c="pause" aria-pressed="${s.paused}">Pause feed</button></div>
  <p class="small">The state shown here comes from the threshold rule (${T.warnT} °C / ${T.warnRH} % warns, ${T.critT} °C / ${T.critRH} % is critical). These are prototype thresholds, not a food-safety standard.</p>`;
  const q = k => root.querySelector(`[data-v="${k}"]`), svg = root.querySelector('.history svg');
  function chart() {
    const W = Math.max(280, svg.clientWidth), H = 220, L = 28, R = 6;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const X = i => L + (W - L - R) * i / 59, Y = v => H - 18 - (H - 28) * v / 90;
    const line = (k, c) => `<polyline class="${c}" points="${history.map((d, i) => `${X(60 - history.length + i)},${Y(d[k])}`).join(' ')}"/>`;
    svg.innerHTML = [0, 25, 30, 60, 70, 90].map(v => `<line class="grid${[25, 30, 60, 70].includes(v) ? ' th' : ''}" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="2" y="${Y(v) + (v === 25 ? 8 : v === 30 ? 0 : 4)}">${v}</text>`).join('')
      + line('inT', 'k1') + line('inRH', 'k2') + line('outT', 'k3')
      + `<text x="${L}" y="${H - 3}">5 minutes ago</text><text x="${W - R}" y="${H - 3}" text-anchor="end">now</text>`;
  }
  const off = onSample(d => {
    for (const k of ['inT', 'inRH', 'inAH', 'outAH', 'diff']) q(k).textContent = d[k].toFixed(1);
    q('outT').textContent = d.outT; q('outRH').textContent = d.outRH;
    q('state').textContent = NAMES[d.state]; q('why').textContent = d.why;
    q('fan').textContent = d.fan ? 'On' : 'Off';
    q('buzz').textContent = ['Green light, quiet', 'Yellow light, buzzer alert', 'Red light, buzzer alert'][d.state];
    root.dataset.state = d.state; root.classList.toggle('fan-on', d.fan);
    chart();
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const c = b.dataset.c;
    if (c === 'override') { s.override = !s.override; b.setAttribute('aria-pressed', s.override); sample(Date.now()); }
    else if (c === 'pause') { s.paused = !s.paused; b.setAttribute('aria-pressed', s.paused); }
    else { s.step = c === 'hot' ? 2 : 5; s.left = SCRIPT[s.step][4]; sample(Date.now()); }
  });
  const ro = new ResizeObserver(chart); ro.observe(svg);
  return () => { off(); ro.disconnect(); };
}
Object.assign(window, { NAMES, rule, absHum, onSample, mountDashboard });
})();

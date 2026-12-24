'use strict';
(() => {
// The five sections: prose and in-page diagrams.
const D = DATA, T = D.thresholds, M = D.model, P = D.publicEval;
const n = v => v.toLocaleString('en-US');
const tag = t => `<span class="tagline">${t}</span>`;
const block = (inner, cls = '') => `<section class="block rv ${cls}">${inner}</section>`;
const head = (eyebrow, title) => `<p class="eyebrow">${eyebrow}</p><h3>${title}</h3>`;
const zoom = svg => `<figure class="fig"><div class="figbox">${svg}</div><button class="zoom">Enlarge diagram</button></figure>`;

/* ---------- Idea ---------- */
function idea() {
  const scene = `<svg viewBox="0 0 640 330" role="img" aria-label="Sacks of rice in a closed room with a hot window and a thermometer nobody is reading">
    <rect class="room" x="10" y="10" width="620" height="290" rx="6"/><path class="ln" d="M10 300H630"/>
    <circle class="sun" cx="525" cy="85" r="30"/><rect class="ln" x="470" y="40" width="110" height="90"/><path class="ln" d="M525 40v90M470 85h110"/>
    ${[[70, 300], [190, 300], [310, 300], [130, 214], [250, 214]].map(([x, y]) => `<path class="sack" d="M${x} ${y}c-8-30-4-66 16-76l-8-14c14 6 42 6 56 0l-8 14c22 10 30 46 20 76z"/>`).join('')}
    <path class="wave" d="M440 250q10-18 0-36t0-36M470 262q10-18 0-36t0-36M500 250q10-18 0-36t0-36"/>
    <rect class="ln" x="575" y="160" width="14" height="100" rx="7"/><rect class="hot" x="579" y="190" width="6" height="68"/><circle class="hot" cx="582" cy="266" r="14"/></svg>`;
  return block(`<p class="lede">The sacks are stacked, the door is shut, the afternoon is hot. Inside one of them the air between the grains is getting warm and damp. It looks exactly the same as yesterday.</p>${scene}`)
  + block(head('The problem', 'Mould arrives before anyone notices') + `<p>Rice and other grain spoil in a warehouse when temperature and humidity drift into the range where moulds grow. The person who pays is the one who grew or stored it: a farmer finds out when a sack smells wrong or is already mouldy, and by then the loss has happened. Nothing was measuring the store.</p>`)
  + block(head('The idea', 'Cheap sensors and a small model, not expensive equipment') + `<p>StoreSense puts one sensor inside the store and one outside, on a small microcontroller. It works out whether the store is Normal, Warning or Critical, lights a lamp and sounds a buzzer where someone can see and hear it, sends the readings to a dashboard, and runs a fan when the outside air would actually help.</p>
    <ol class="steps"><li><b>Measure</b><span>Temperature and humidity, indoors and out.</span></li><li><b>Judge</b><span>A model on the chip names the state.</span></li><li><b>Act</b><span>Alert, and ventilate only when outside air is cooler or drier.</span></li></ol>`);
}

/* ---------- Model ---------- */
const PARTS = [
  ['Load sessions', 37, 58, 'Every CSV captured from the device is read into one table. Rows from a failed sensor are removed. Made-up data is refused unless someone asks for it on purpose.'],
  ['Recompute labels', 29, 34, 'Each row gets its label again from the thresholds, so a typo in a stored label cannot teach the model something false.'],
  ['Split whole sessions', 61, 90, 'Complete recording sessions go to training, validation or test, about 70 / 15 / 15. The test sessions are never seen during learning.'],
  ['Search settings', 183, 195, 'Several tree counts and depths are tried. The winner is picked on the validation set only; a tie goes to the smaller model.'],
  ['Report once', 197, 207, 'The chosen forest is scored on the test sessions and the result is printed, with a session-grouped cross-check beside it.'],
  ['Export to C', 100, 141, 'The trained trees become plain arrays in a C header. The firmware compiles them in, so the chip needs no Python and no network to decide.'],
];
function flow() {
  const nodes = [['Sensor readings arrive', 'saved as recording sessions'], ['Each row holds 9 clues', 'temperature, humidity, trends'], ['Thresholds give the label', 'Normal, Warning or Critical'],
    ['Sessions are split', 'the test set stays unseen'], ['The forest learns', 'and is tuned on validation'], ['One final score', 'on the test sessions'], ['Exported as C', 'compiled into the device'],
    ['Device labels each reading', 'the forest answers'], ['Threshold rule underneath', 'final state is never lower']];
  const H = 92;
  return `<svg class="flow" viewBox="0 0 360 ${nodes.length * H - 26}" role="img" aria-label="Flow chart: ${nodes.map(x => x.join(', ')).join('. Then ')}">
    ${nodes.map(([a, b], i) => `<g transform="translate(0 ${i * H})"><rect class="node${i === 8 ? ' floor' : ''}" x="2" y="2" width="356" height="62" rx="14"/><circle class="num" cx="34" cy="33" r="16"/><text class="numt" x="34" y="38">${i + 1}</text><text class="nt" x="62" y="29">${a}</text><text class="ns" x="62" y="49">${b}</text>${i < nodes.length - 1 ? '<path class="arrow" d="M180 66v20m-6-7 6 7 6-7"/>' : ''}</g>`).join('')}</svg>`;
}
function results() {
  const max = Math.max(...M.matrix.flat()), names = M.perClass.map(c => c[0]);
  const imp = M.importance
    ? `<ul class="bars">${[...M.importance].sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li><span>${(FEATURES.find(f => f[0] === k) || [k, k])[1]}</span><i style="width:${v / Math.max(...M.importance.map(x => x[1])) * 100}%"></i><b>${v.toFixed(2)}</b></li>`).join('')}</ul>`
    : `<div class="clues">${['indoor', 'outdoor', 'computed', 'trend'].map(g => `<div><p class="eyebrow">${g}</p>${FEATURES.filter(f => f[2] === g).map(f => `<span>${f[1]}</span>`).join('')}</div>`).join('')}</div>`;
  return `${head('Results', 'The model on sessions it never saw')}${tag(D.status.model)}
  <div class="results">
    <div><p class="score">${M.accuracy}<small>%</small></p><p>test accuracy · ${n(M.rows)} rows in ${M.sessions} sessions, ${M.testRows} rows held out</p>
      <table><tr><th>Class</th><th>Precision</th><th>Recall</th><th>Rows</th></tr>${M.perClass.map(c => `<tr><td>${c[0]}</td><td>${c[1].toFixed(2)}</td><td>${c[2].toFixed(2)}</td><td>${c[3]}</td></tr>`).join('')}</table></div>
    <div><p class="eyebrow">Confusion matrix · rows true, columns predicted</p>
      <div class="matrix"><span></span>${names.map(x => `<em>${x}</em>`).join('')}${M.matrix.map((r, i) => `<em>${names[i]}</em>${r.map(v => `<b style="--a:${v / max}" class="${v / max > .5 ? 'dark' : ''}">${v}</b>`).join('')}`).join('')}</div></div>
  </div>
  <p class="eyebrow gap">${M.importance ? 'Feature importance' : `The ${M.features} inputs the forest weighs`}</p>${imp}`;
}
function model() {
  return `<section class="block wide split rv">
    <div class="codeside">${head('The code', 'train_model.py, in six parts')}
      <div class="tabs" role="group" aria-label="Parts of the script">${PARTS.map((p, i) => `<button data-part="${i}" aria-pressed="${!i}">${p[0]}</button>`).join('')}<button data-part="all" aria-pressed="false">Whole file</button></div>
      <p class="note" aria-live="polite"></p><pre class="code" tabindex="0" aria-label="Source code"><code></code></pre></div>
    <div>${head('In plain words', 'From sensor to decision')}${zoom(flow())}</div></section>`
  + block(results(), 'wide');
}
const KW = 'def|return|if|else|elif|for|in|while|import|from|not|and|or|with|as|continue|is|None|True|False';
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function highlight(src) {
  const re = new RegExp(`("""[\\s\\S]*?"""|f?"(?:\\\\.|[^"\\\\\\n])*"|f?'(?:\\\\.|[^'\\\\\\n])*')|(#.*)|\\b(${KW})\\b|\\b(\\d+(?:\\.\\d+)?)\\b|\\b([A-Za-z_]\\w*)(?=\\()`, 'g');
  let out = '', last = 0;
  for (const m of src.matchAll(re)) {
    const c = m[1] ? 's' : m[2] ? 'c' : m[3] ? 'k' : m[4] ? 'n' : 'f';
    out += esc(src.slice(last, m.index)) + `<span class="t${c}">${esc(m[0])}</span>`; last = m.index + m[0].length;
  }
  return out + esc(src.slice(last));
}
function mountCode(root) {
  const code = root.querySelector('.code code'), pre = code.parentNode, note = root.querySelector('.note');
  let lines;
  lines = highlight(window.TRAIN_SOURCE).split('\n');
  function show(k) {
    const p = PARTS[k], a = p ? p[1] : 1, b = p ? p[2] : lines.length;
    note.textContent = p ? p[3] : 'The complete script, exactly as it runs.';
    // close and reopen spans so a multi-line string never breaks a line's markup
    let open = '';
    const rows = lines.map(l => { const row = open + l; const tags = row.match(/<span class="t.">|<\/span>/g) || []; let st = []; tags.forEach(t => t === '</span>' ? st.pop() : st.push(t)); open = st.join(''); return row + '</span>'.repeat(st.length); });
    code.innerHTML = rows.slice(a - 1, b).map((l, i) => `<span class="row"><i>${a + i}</i>${l}</span>`).join('');
    pre.scrollTop = 0; pre.scrollLeft = 0;
    root.querySelectorAll('[data-part]').forEach(x => x.setAttribute('aria-pressed', x.dataset.part === String(k)));
  }
  root.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-part]'); if (b) show(b.dataset.part); });
  show(0);
}

/* ---------- Analysis ---------- */
function ruler(label, unit, min, max, marks) {
  const X = v => 20 + 600 * (v - min) / (max - min);
  const [w, c] = marks;
  return `<svg class="ruler" viewBox="0 0 640 112" role="img" aria-label="${label}: warning above ${w} ${unit}, critical at ${c} ${unit}">
    <rect class="z0" x="20" y="44" width="${X(w) - 20}" height="18"/><rect class="z1" x="${X(w)}" y="44" width="${X(c) - X(w)}" height="18"/><rect class="z2" x="${X(c)}" y="44" width="${620 - X(c)}" height="18"/>
    <text x="20" y="18">${label}</text><text x="${X(w)}" y="88" text-anchor="middle">${w}${unit}</text><text x="${X(c)}" y="88" text-anchor="middle">${c}${unit}</text>
    ${marks[2] ? `<path class="irri" d="M${X(marks[2])} 30v40"/><text x="${X(marks[2])}" y="106" text-anchor="middle">IRRI ${marks[2]}${unit}</text>` : ''}</svg>`;
}
function analysis() {
  return block(`${head('Public data', `${P.range} on sources the model had not seen`)}${tag(D.status.public)}
    <p>We trained fresh forests on real sensor values from public sources: a wheat warehouse, two indoor-climate sets and Cairo weather. Each time, one source was kept back for testing, using indoor readings only.</p>
    <ul class="bars">${P.rows.map(r => `<li><span>${r[0]} · ${n(r[1])} rows</span><i style="width:${r[2]}%"></i><b>${r[2].toFixed(1)} %</b></li>`).join('')}</ul>
    <p>Holding out weeks inside one source gives ${P.withinSource}. Cairo is the exception at ${P.cairo} % (Critical recall ${P.cairoCritRecall} %): it is outdoor weather with many hot hours the other sources rarely showed.</p>
    <p class="caveat">These sets carry no storage labels. We derived them with our own thresholds, so a high score means the forest re-learned the rule from real-world ranges and noise, not that it agrees with an expert. None is rice. An hour-ahead forecast did not beat "nothing changes" on the storage-like sets, so StoreSense reports the present state and does not predict spoilage.</p>`)
  + block(head('Why the score is high', 'By design, and on purpose') + `<p>The classes are defined by temperature and humidity thresholds, and the model is given the temperature and humidity those thresholds are computed from. It should agree almost everywhere. What matters in a grain store is that a smart part can never talk the system out of an alarm, so the firmware keeps the plain rule as a floor.</p>
    <div class="floor-d"><span>Forest says<b>Normal</b></span><i>and</i><span>Rule says<b class="c">Critical</b></span><i>→</i><span>Device reports<b class="c">Critical</b></span></div>
    <p class="small">The floor protects against a wrong model, not a wrong sensor: readings close to ${T.critT} °C or ${T.critRH} % with sensor noise can still land one class low.</p>`)
  + block(head('The thresholds', 'Set below the mould line, with margin') + `<p>IRRI guidance holds that an equilibrium relative humidity of ${T.irriRH} % or less is safe against moulds in stored rice, alongside a grain moisture target of about ${T.moisture} %. Our warning at ${T.warnRH} % fires before that line; critical at ${T.critRH} % sits above it. ${T.warnT} °C and ${T.critT} °C do the same job for heat.</p>
    ${ruler('Relative humidity', '%', 40, 90, [T.warnRH, T.critRH, T.irriRH])}${ruler('Temperature', '°C', 15, 40, [T.warnT, T.critT])}
    <p class="caveat">These are prototype thresholds, not a food-safety standard.</p>`)
  + block(head('Known limits', 'Where it can fail') + `<dl class="limits">
    <dt>Coarse outdoor sensor</dt><dd>The DHT11 reads in whole degrees and whole percent, which is rough against a ${D.fan.drierBy} g/m³ ventilation margin.</dd>
    <dt>Fan chatter</dt><dd>When the two air masses differ by about the margin, the fan could switch repeatedly. The fan waits for two confirming samples before starting, which reduces this but may not remove it.</dd>
    <dt>No public rice data</dt><dd>We found no open rice-storage dataset. The closest real grain store is wheat.</dd></dl>`);
}

/* ---------- Methods ---------- */
function wiring() {
  const L = [['DHT22 indoor', 'PA1', 'data'], ['DHT11 outdoor', 'PA4', 'data'], ['ESP-01S Wi-Fi', 'PA9 · PA10', 'serial'], ['Override button', 'PA0', 'ground']];
  const R = [['MOSFET → fan', 'PA8', '100 Ω'], ['Green LED', 'PB12', '330 Ω'], ['Yellow LED', 'PB13', '330 Ω'], ['Red LED', 'PB14', '330 Ω'], ['NPN → buzzer', 'PB15', '1 kΩ']];
  const side = (list, x, wx1, wx2, px, anchor) => list.map(([a, pin, via], i) => { const y = 30 + i * 66; return `<rect class="node" x="${x}" y="${y}" width="170" height="46" rx="10"/><text class="nt" x="${x + 85}" y="${y + 28}" text-anchor="middle">${a}</text><path class="wire" d="M${wx1} ${y + 23}H${wx2}"/><text class="ns" x="${(wx1 + wx2) / 2}" y="${y + 17}" text-anchor="middle">${via}</text><text class="pin" x="${px}" y="${y + 28}" text-anchor="${anchor}">${pin}</text>`; }).join('');
  const narrow = `<svg class="schem wire-narrow" viewBox="0 0 340 ${[...L, ...R].length * 52}" role="img" aria-label="Pin map">${[...L, ...R].map(([a, pin, via], i) => `<g transform="translate(0 ${i * 52})"><rect class="chip" x="2" y="4" width="92" height="40" rx="8"/><text class="chipt" x="48" y="29" text-anchor="middle" style="font:600 13px var(--sans)">${pin}</text><path class="wire" d="M94 24H168"/><text class="ns" x="131" y="17" text-anchor="middle">${via}</text><rect class="node" x="168" y="4" width="170" height="40" rx="8"/><text class="nt" x="253" y="29" text-anchor="middle">${a}</text></g>`).join('')}</svg>`;
  return narrow + `<svg class="schem wire-wide" viewBox="0 0 720 392" role="img" aria-label="Wiring: ${[...L, ...R].map(x => x[0] + ' on ' + x[1]).join(', ')}">
    <rect class="chip" x="270" y="14" width="180" height="340" rx="14"/><text class="chipt" x="360" y="378" text-anchor="middle" style="fill:var(--pine)">STM32F411 Black Pill</text>
    ${side(L, 10, 180, 270, 280, 'start')}${side(R, 540, 450, 540, 440, 'end')}</svg>`;
}
function fanCircuit() {
  return `<svg class="schem" viewBox="0 0 570 380" role="img" aria-label="Fan circuit: the fan sits between 5 volts and the MOSFET drain with a flyback diode across it; PA8 drives the gate through 100 ohms with a 10 kilohm pull-down; grounds are shared">
    <path class="wire" d="M300 30v50M300 130v70M300 260v80M300 50h110v45M410 115v45H300M60 230h40M160 230h105M210 230v30M210 320v20M120 340H410"/>
    <text class="nt" x="300" y="22" text-anchor="middle">+5 V fan supply</text><circle class="node" cx="300" cy="105" r="28"/><text class="nt" x="300" y="111" text-anchor="middle">M</text><text class="ns" x="255" y="110" text-anchor="end">5 V fan</text>
    <path class="node" d="M396 115h28l-14-20zM396 95h28"/><text class="ns" x="432" y="103">flyback diode</text><text class="ns" x="432" y="120">stripe to +5 V</text>
    <rect class="node" x="265" y="200" width="70" height="60" rx="8"/><text class="ns" x="300" y="234" text-anchor="middle">MOSFET</text><text class="ns" x="345" y="212">drain</text><text class="ns" x="345" y="256">source</text><text class="ns" x="258" y="222" text-anchor="end">gate</text>
    <rect class="node" x="100" y="219" width="60" height="22"/><text class="ns" x="130" y="212" text-anchor="middle">100 Ω</text><text class="pin" x="14" y="235">PA8</text>
    <rect class="node" x="199" y="260" width="22" height="60"/><text class="ns" x="190" y="295" text-anchor="end">10 kΩ</text><path class="wire" d="M270 340h60M282 350h36M293 360h14"/><text class="ns" x="338" y="362">shared ground</text></svg>`;
}
function video() {
  const cap = '<figcaption>Building the prototype: sensors, board, radio and fan coming together on the breadboard.</figcaption>';
  const poster = `<svg class="poster" viewBox="0 0 640 360" aria-hidden="true"><rect class="room" width="640" height="360"/><rect class="chip" x="70" y="90" width="500" height="180" rx="14"/>${Array.from({ length: 24 }, (_, i) => `<circle class="hole" cx="${95 + i * 20}" cy="115" r="4"/><circle class="hole" cx="${95 + i * 20}" cy="245" r="4"/>`).join('')}<rect class="node" x="250" y="145" width="140" height="70" rx="8"/><text class="nt" x="320" y="186" text-anchor="middle">Black Pill</text><path class="wire" d="M95 115C140 200 200 120 250 165M390 180C450 90 500 260 550 115"/><text class="chipt" x="320" y="320" text-anchor="middle">Prototype construction</text></svg>`;
  const v = D.video;
  const inner = v.embed ? `<iframe src="${v.embed}" title="Prototype construction video" allowfullscreen loading="lazy"></iframe>` : v.file ? `<video src="${v.file}" controls preload="metadata" poster="media/poster.jpg"></video>` : poster;
  return `<figure class="video"><div class="screen">${inner}</div>${cap}</figure>`;
}
function methods() {
  return block(head('The build', 'On the bench') + video(), 'wide')
  + block(head('Hardware', 'What is on the board') + `<ul class="parts"><li><b>STM32 Black Pill</b>runs the sensing, the forest and the rule</li><li><b>DHT22, indoors</b>temperature and humidity inside the store</li><li><b>DHT11, outdoors</b>the air the fan would pull in</li><li><b>ESP-01S</b>Wi-Fi and MQTT to ThingsBoard</li><li><b>Fan through a MOSFET</b>ventilation, with a flyback diode</li><li><b>LEDs and buzzer</b>the local alarm</li></ul>`)
  + `<section class="block wide split even rv"><div>${head('Pin map', 'Wiring')}${zoom(wiring())}</div><div>${head('Power stage', 'Driving the fan')}${zoom(fanCircuit())}</div></section>`
  + block(head('Test plan', 'Six tests, each with a pass mark') + `<div class="tests">${D.tests.map(t => `<article><b class="id">${t[0]}</b><h4>${t[1]}</h4><p><em>Measures</em>${t[2]}</p><p><em>Passes if</em>${t[3]}</p><p><em>Outcome</em>${t[4]} ${tag(t[5])}</p></article>`).join('')}</div>`, 'wide');
}

const RENDER = { idea, model, analysis, live: () => '<div class="block wide dash"></div>', methods };
function mountSection(key, root) {
  root.innerHTML = RENDER[key]();
  if (key === 'model') mountCode(root);
  return key === 'live' ? mountDashboard(root.querySelector('.dash')) : () => {};
}
Object.assign(window, { mountSection });
})();

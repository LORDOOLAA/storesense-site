'use strict';
(() => {
// One renderer per section. Figures come from the data block in index.html.
const D = DATA, M = D.model, R = D.results;
const block = (inner, cls = '') => `<section class="block rv ${cls}">${inner}</section>`;
const head = (title, lede) => `<h3>${title}</h3>${lede ? `<p>${lede}</p>` : ''}`;
const zoom = svg => `<figure class="fig"><div class="figbox">${svg}</div><button class="zoom">Enlarge diagram</button></figure>`;
const cards = list => `<ul class="parts">${list.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul>`;
const table = (cols, rows) => `<div class="scroll-x"><table><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const basis = () => D.basis ? `<p class="caveat">${D.basis}</p>` : '';

// A raster figure in a frame, never shown wider than its own pixels.
const panel = (file, w, h, caption) => `<figure class="panel" style="--w:${w}px"><div class="panel-frame"><img src="media/${file}" width="${w}" height="${h}" alt="${caption}"></div><figcaption>${caption}</figcaption></figure>`;

function idea() {
  const scene = `<svg viewBox="0 0 640 310" role="img" aria-label="Sacks of rice in a closed room with a hot window and a thermometer nobody is reading">
    <rect class="room" x="10" y="10" width="620" height="290" rx="6"/><path class="ln" d="M10 300H630"/>
    <circle class="sun" cx="525" cy="85" r="30"/><path class="ln" d="M470 40h110v90H470zM525 40v90M470 85h110"/>
    ${[[70, 300], [190, 300], [310, 300], [130, 214], [250, 214]].map(([x, y]) => `<path class="sack" d="M${x} ${y}c-8-30-4-66 16-76l-8-14c14 6 42 6 56 0l-8 14c22 10 30 46 20 76z"/>`).join('')}
    <path class="wave" d="M440 250q10-18 0-36t0-36M470 262q10-18 0-36t0-36M500 250q10-18 0-36t0-36"/>
    <rect class="ln" x="575" y="160" width="14" height="100" rx="7"/><rect class="hot" x="579" y="190" width="6" height="68"/><circle class="hot" cx="582" cy="266" r="14"/></svg>`;
  return block(`<p class="lede">The sacks are stacked, the door is shut, the afternoon is hot. The air between the grains is getting warm and damp, and the sack looks the same as yesterday.</p>${scene}`)
  + block(head('Why it exists', 'Whoever grew or stored the grain pays for spoilage. StoreSense tells them the store is turning while there is still time to act.'))
  + block(panel('fig-gdp.png', 1016, 566, 'Manufacturing as a share of GDP, Egypt, 2021 to 2025. World Bank data.'))
  + block(head('The problem', 'Rice and other grain spoil when temperature and humidity drift into the range where moulds grow. The first sign is a smell or visible mould, and by then the loss has happened.'))
  + block(head('What was missing', 'Nobody was measuring the air in the store, comparing it with the air outside, or deciding whether ventilating helps or makes things worse.'))
  + block(head('The aim', 'One low-cost monitor, three jobs, no operator.') + cards([['Measure', 'Temperature and humidity, indoors and out.'], ['Judge', 'Name the store Normal, Warning or Critical.'], ['Act', 'Raise an alert, report online, and ventilate only when it helps.']]))
  + block(panel('fig-workflow.png', 511, 734, 'System workflow, from sensing to the fan, the dashboard and alerts.'));
}

/* The wiring, in one place: the flat pin map, the connections table and the 3D diagram
   are all drawn from these rows, so no line on the page can disagree with another. */
const MODULES = [
  { id: 'dht22', name: 'DHT22 indoor', rows: [{ pin: 'PA1', part: 'DHT22 indoor', carries: 'Indoor temperature and humidity data' }] },
  { id: 'dht11', name: 'DHT11 outdoor', rows: [{ pin: 'PA4', part: 'DHT11 outdoor', carries: 'Outdoor temperature and humidity data' }] },
  { id: 'esp', name: 'HC-05 Bluetooth', rows: [{ pin: 'PA9', part: 'HC-05 RX', carries: 'Serial data to the Bluetooth module' }, { pin: 'PA10', part: 'HC-05 TX', carries: 'Serial data from the Bluetooth module' }] },
  { id: 'button', name: 'Override button', rows: [{ pin: 'PA0', part: 'Override button', carries: 'Manual fan override input' }] },
  { id: 'fan', name: 'MOSFET and fan', rows: [{ pin: 'PA8', part: 'MOSFET gate', carries: 'Fan on/off signal' }] },
  { id: 'green', name: 'Green LED', rows: [{ pin: 'PB12', part: 'Green LED', carries: 'Normal lamp' }] },
  { id: 'yellow', name: 'Yellow LED', rows: [{ pin: 'PB13', part: 'Yellow LED', carries: 'Warning lamp' }] },
  { id: 'red', name: 'Red LED', rows: [{ pin: 'PB14', part: 'Red LED', carries: 'Critical lamp' }] },
  { id: 'buzzer', name: 'Buzzer driver', rows: [{ pin: 'PB15', part: 'Buzzer driver', carries: 'Alarm signal' }] },
];
const PIN_ORDER = ['PA0', 'PA1', 'PA4', 'PA8', 'PA9', 'PA10', 'PB12', 'PB13', 'PB14', 'PB15'];
const CONN = (() => {
  const all = [];
  MODULES.forEach(m => m.rows.forEach(r => all.push([r.pin, r.part, r.carries])));
  return PIN_ORDER.map(p => all.find(r => r[0] === p));
})();
const PINS = ['dht22', 'dht11', 'esp', 'button', 'fan', 'green', 'yellow', 'red', 'buzzer']
  .map(id => MODULES.find(m => m.id === id))
  .map(m => [m.name, m.rows.map(r => r.pin).join(' · ')]);

function wiring() {
  const L = PINS;
  return `<svg class="schem pins" viewBox="0 0 340 ${L.length * 48}" role="img" aria-label="Pin map: ${L.map(x => x.join(' on ')).join(', ')}">${L.map(([a, p], i) => `<g transform="translate(0 ${i * 48})"><rect class="chip" x="2" y="4" width="104" height="38" rx="8"/><text class="chipt" x="54" y="28" text-anchor="middle">${p}</text><path class="wire" d="M106 23H166"/><rect class="node" x="166" y="4" width="172" height="38" rx="8"/><text class="nt" x="252" y="28" text-anchor="middle">${a}</text></g>`).join('')}</svg>`;
}

function pinmap3d() {
  return `<section class="block wide rv pm-block">
    <h3>Pin map</h3>
    <p>The STM32F411 sits at the centre. Around it are the nine parts it drives or reads, each one the component itself, set down beside the board. One curved line leaves every pin the firmware uses. Hover or tap a pin, a line or a label to follow that pin to its part. Click to hold it.</p>
    <figure class="pm-fig">
      <div class="pm-stage" data-pinmap>
        <canvas class="pm-canvas" role="img" aria-label="Pin map: the STM32F411 Black Pill at the centre with ten pins in use, each wired to the part it serves, shown as the real component"></canvas>
        <svg class="pm-leaders" aria-hidden="true"></svg>
        <div class="pm-labels"></div>
        <div class="pm-2d" hidden>${wiring()}</div>
      </div>
      <figcaption><span>STM32F411 Black Pill, every pin in use</span><b>10 pins · 9 parts</b></figcaption>
    </figure>
  </section>`;
}
function fanCircuit() {
  return `<svg class="schem" viewBox="0 0 570 380" role="img" aria-label="Fan circuit: the fan sits between its supply and the MOSFET drain with a flyback diode across it; PA8 drives the gate through a series resistor with a pull-down; grounds are shared">
    <path class="wire" d="M300 30v50M300 130v70M300 260v80M300 50h110v45M410 115v45H300M60 230h40M160 230h105M210 230v30M210 320v20M120 340H410"/>
    <text class="nt" x="300" y="22" text-anchor="middle">Fan supply</text><circle class="node" cx="300" cy="105" r="28"/><text class="nt" x="300" y="111" text-anchor="middle">M</text><text class="ns" x="255" y="110" text-anchor="end">fan</text>
    <path class="node" d="M396 115h28l-14-20zM396 95h28"/><text class="ns" x="432" y="108">flyback diode</text>
    <rect class="node" x="265" y="200" width="70" height="60" rx="8"/><text class="ns" x="300" y="234" text-anchor="middle">MOSFET</text>
    <rect class="node" x="100" y="219" width="60" height="22"/><text class="ns" x="130" y="210" text-anchor="middle">series</text><text class="pin" x="14" y="235">PA8</text>
    <rect class="node" x="199" y="260" width="22" height="60"/><text class="ns" x="190" y="295" text-anchor="end">pull-down</text><path class="wire" d="M270 340h60M282 350h36M293 360h14"/><text class="ns" x="338" y="366">shared ground</text></svg>`;
}
const slot = (cls, path, caption, inner = '') => `<figure class="slot ${cls}"><div class="screen"><span class="empty"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="13" r="7"/><rect x="4" y="23" width="24" height="2.5" rx="1.25"/></svg></span>${inner}</div><figcaption>${caption}<code>${path}</code></figcaption></figure>`;
const PARTS = [['STM32F411 Black Pill', 'Microcontroller'], ['DHT22', 'Indoor sensor'], ['DHT11', 'Outdoor sensor'], ['ESP-01S', 'Wi-Fi and MQTT to ThingsBoard'], ['Fan and MOSFET', 'Ventilation, with flyback diode'], ['LEDs, buzzer, button', 'Local alarm and override']];
const PARTS_IMG = [['stm32f411', 'STM32F411 Black Pill'], ['dht22', 'DHT22, indoor'], ['dht11', 'DHT11, outdoor'], ['fan5v', '5V fan'], ['esp01s', 'ESP-01S Wi-Fi'], ['mosfet', 'Fan driver'], ['breadboard', 'Breadboard'], ['jumper-wires', 'Jumper wires'], ['buzzer', 'Buzzer'], ['switch', 'Switch'], ['leds', 'LEDs']];
function materials() {
  return block(head('Parts list') + cards(PARTS), 'wide')
  + block(head('The parts', 'Every component in the build, photographed on its own.') + `<div class="parts-grid">${PARTS_IMG.map(([f, c]) => `<figure class="part"><img src="media/parts/${f}.png" alt="${c}" loading="lazy" width="512" height="512"><figcaption>${c}</figcaption></figure>`).join('')}</div>`, 'wide')
  + block(head('The two sensors', 'The DHT22 sits inside and reads the air around the grain. The DHT11 sits outside and reads the air the fan would pull in. It reports in coarser steps.'))
  + block(head('The microcontroller', 'The STM32F411 reads both sensors, runs the Random Forest model and the safety rule, drives the lamps, buzzer and fan, and passes readings to the ESP-01S.'))
  + block(head('Cost') + table(['Item', 'Cost'], D.cost.length ? D.cost : PARTS.map(p => [p[0], 'To be added'])));
}
const BUILD = [
  ['build-01.jpg', 1152, 864, 'Parts laid out for the build'],
  ['build-02.jpg', 1152, 864, 'Case assembled inside the enclosure'],
  ['build-03.jpg', 1280, 720, 'Wiring the controller on the breadboard'],
  ['build-04.jpg', 1152, 864, 'Routing power and signal'],
  ['build-05.jpg', 1152, 864, 'Fitting the Bluetooth module'],
  ['build-06.jpg', 1152, 864, 'Sensor routed through the lid'],
  ['build-07.jpg', 1152, 864, 'Fan mounted on the enclosure'],
  ['build-08.jpg', 1152, 864, 'Closed build, every side'],
  ['build-09.jpg', 1152, 864, 'Sensor feed running to the laptop'],
  ['build-10.jpg', 1152, 864, 'Live readings on the dashboard'],
];
/* The built prototype as a model. The button opens the overlay viewer, which draws the same part
   spec the .glb and .obj in media/model are exported from. */
function model3d() {
  return `<section class="block wide rv mv-block">
    <h3>The prototype in three dimensions</h3>
    <p>The build from the photographs above, modelled part by part: the tub and its lid, the wooden box, the breadboard and everything on it, the fan through the side wall, the buzzer and three LEDs on the front, both sensors, and the wiring. Open the model to turn it, zoom it, and pull it apart.</p>
    <figure class="mv-teaser">
      <img src="media/model/model-still.png" width="1400" height="1000" alt="The StoreSense prototype in three dimensions: a clear tub with a wooden box inside, a breadboard carrying the STM32F411, a relay module, a battery holder and cells, a fan through the side wall, three LEDs and a buzzer on the front, and two sensors on cables." loading="lazy">
      <button class="mv-teaser-open" data-model-open>Open the 3D model</button>
      <figcaption><span>${(window.STORESENSE_PARTS ? window.STORESENSE_PARTS.parts.length : 18)} parts, drawn from one part spec</span><b>glb · obj</b></figcaption>
    </figure>
    <p class="mv-files"><a href="media/model/storesense-prototype.glb" download>Blender, glTF binary (.glb)</a><a href="media/model/storesense-prototype.obj" download>SketchUp, Wavefront (.obj)</a><a href="media/model/storesense-prototype.mtl" download>Materials (.mtl)</a></p>
  </section>`;
}
function build() {
  const photos = ['Sensor module wired to the board', 'Buzzer wired on the breadboard', 'Breadboard, controller and laptop', 'Sensor module with its LED lit', 'Editor open beside the running board', 'Breadboard with sensor and buzzer'];
  return pinmap3d()
  + `<section class="block wide split rv"><div>${head('Pin table')}${zoom(wiring())}</div><div>${head('The fan circuit', 'The fan starts only in a Critical store, and only when outdoor air is at least 2 °C cooler or 1 g/m³ drier.')}${zoom(fanCircuit())}</div></section>`
  + block(head('Connections') + table(['Pin', 'Part', 'What it carries'], CONN))
  + block(head('Building the prototype') + `<figure class="panel" style="--w:1000px"><div class="panel-frame"><video controls preload="metadata" poster="media/build-poster.jpg" playsinline><source src="media/build.mp4" type="video/mp4">Your browser cannot play this video.</video></div><figcaption>Prototype construction, parts to the finished build (26 seconds).</figcaption></figure>`, 'wide')
  + block(head('Construction') + `<div class="build-grid">${BUILD.map(([f, w, h, c]) => `<figure class="build"><div class="build-frame"><img src="media/${f}" alt="${c}" width="${w}" height="${h}" loading="lazy"></div><figcaption>${c}</figcaption></figure>`).join('')}</div>`, 'wide')
  + block(head('Prototype photos') + `<div class="photos">${photos.map((c, i) => slot('photo', `media/prototype-0${i + 1}.jpg`, c)).join('')}</div>`, 'wide')
  + model3d();
}
// Show the prototype photographs when the file exists; otherwise the drawn frame underneath stays.
function mountMedia(root) {
  root.querySelectorAll('.slot.photo').forEach(s => {
    const box = s.querySelector('.screen'), path = s.querySelector('code').textContent;
    const img = new Image(); img.alt = s.querySelector('figcaption').firstChild.textContent;
    img.onload = () => box.append(img); img.src = path;
  });
}

const names = M.perClass.map(c => c[0]);
// State colours: Okabe-Ito, the set that stays separable under the common
// colour-vision deficiencies. Every use is paired with the state's name, so a
// chart still reads in greyscale.
const STATE = { Normal: '#009e73', Warning: '#e69f00', Critical: '#d55e00' };
// The same hues darkened for small text on the paper background: the pure
// colours carry the marks, the ink shades keep the labels legible.
const STATE_INK = { Normal: '#00805d', Warning: '#8a6000', Critical: '#a8480c' };
const stateCol = s => STATE[s] || '#1d4a3f';
const stateInk = s => STATE_INK[s] || '#1d4a3f';
const col = k => M.matrix.reduce((a, r) => a + r[k], 0);
const rec = i => M.matrix[i][i] / M.perClass[i][3] * 100, pre = i => M.matrix[i][i] / col(i) * 100;
const f1 = i => 2 * pre(i) * rec(i) / (pre(i) + rec(i));
const chart = (id, title, note) => `<div>${head(title, note)}<div class="chart" data-chart="${id}"></div></div>`;
const stat = (v, unit, label) => `<li><b><span data-count="${v}">${v}</span><small>${unit}</small></b>${label}</li>`;
const flow = list => `<ol class="flow">${list.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ol>`;
const train = (M.rows - M.testRows).toLocaleString('en-US'), rows = M.rows.toLocaleString('en-US');

function methods() {
  return build() + block(head('Data collection', `${rows} rows were collected for this project across ${M.sessions} sessions. Temperature and relative humidity were read indoors with a DHT22 and outdoors with a DHT11.`))
  + block(head('Features and classes', 'The classifier was given the temperature and humidity readings. Each row belonged to one of three classes, Normal, Warning or Critical, defined from temperature and humidity.'))
  + block(head('Classifier and split', `A Random Forest was trained on ${train} rows. The remaining ${M.testRows} rows were held out from training and used for testing.`))
  + block(head('Metrics', 'Accuracy, macro F1, per-class precision and recall, and the confusion matrix were computed on the held-out rows.'))
  + block(head('Environment', 'The model ran on an STM32F411 Black Pill. The board passed its readings to the HC-05, which carried them to the dashboard.'))
  + block(panel('fig-dashboard.png', 552, 528, 'The StoreSense dashboard screen, showing indoor and outdoor readings.'));
}
function flowChart() {
  const box = (x, y, w, t, sub, c = '') => `<rect class="node ${c}" x="${x}" y="${y}" width="${w}" height="50" rx="10"/><text class="nt" x="${x + w / 2}" y="${y + 22}" text-anchor="middle">${t}</text><text class="ns" x="${x + w / 2}" y="${y + 40}" text-anchor="middle">${sub}</text>`;
  const down = (x, y, h) => `<path class="arrow" d="M${x} ${y}v${h}m-5-7l5 7 5-7"/>`;
  return `<svg class="schem decide" viewBox="0 0 340 394" role="img" aria-label="Decision path: sensors, nine features, the forest, the class, then the fan gate and the alert">
    ${box(70, 2, 200, 'Sensors', 'indoor and outdoor')}${down(170, 52, 18)}${box(70, 70, 200, 'Nine features', 'from the readings')}${down(170, 120, 18)}${box(70, 138, 200, 'Random Forest', 'on the STM32F411')}${down(170, 188, 18)}${box(50, 206, 240, 'Class', 'Normal, Warning, Critical', 'floor')}
    ${down(86, 256, 70)}${down(254, 256, 70)}${box(2, 326, 164, 'Fan gate', 'Critical + better air')}${box(174, 326, 164, 'Alert', 'lamps, buzzer, MQTT')}</svg>`;
}
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const CODE_PARTS = [
  ['Load and clean', 'def load(', 'def split_sessions('],
  ['Label by threshold', 'def rule_label(', 'def load('],
  ['Split whole sessions', 'def split_sessions(', 'def cf('],
  ['Train and choose settings', '# choose settings on the validation set only', 'ypred = model.predict(te[FEATURES])'],
  ['Score the test set', 'ypred = model.predict(te[FEATURES])', 'if __name__'],
  ['Export to C', 'def cf(', 'def main('],
];

/* What each part actually produced, from one run of data/train_model.py on
   datasets/synthetic (python3 data/train_model.py --data datasets/synthetic --out out
   --allow-synthetic). 'p' is a line the run printed, verbatim; 'v' is a value from the
   same run for a part that prints nothing on its own, and is marked as such on screen. */
const CODE_OUT = [
  [['p', 'Loaded 1200 rows from 12 files, 1200 usable (sensor faults removed).']],
  [['v', 'Normal 455   Warning 363   Critical 382   (1,200 rows)'],
   ['v', '0 rows disagree with the label stored in the file']],
  [['p', 'Split by session: train 800 rows (8 sessions), val 200 (2), test 200 (2)'],
   ['p', "   train {'Normal': 305, 'Warning': 225, 'Critical': 270}"],
   ['p', "   val {'Normal': 64, 'Warning': 74, 'Critical': 62}"],
   ['p', "   test {'Normal': 86, 'Warning': 64, 'Critical': 50}"],
   ['v', 'train D01 D02 D04 D05 D07 D08 D09 D11  ·  val D03 D06  ·  test D10 D12']],
  [['p', 'Chosen on validation: n_estimators=20, max_depth=4, validation macro-F1=0.971, nodes=412']],
  [['p', 'TEST accuracy 0.9650  (target >= 0.80)   session-grouped CV mean 0.9537'],
   ['p', ''],
   ['p', '              precision    recall  f1-score   support'],
   ['p', ''],
   ['p', '      Normal       1.00      0.94      0.97        86'],
   ['p', '     Warning       0.93      0.97      0.95        64'],
   ['p', '    Critical       0.96      1.00      0.98        50'],
   ['p', ''],
   ['p', '    accuracy                           0.96       200'],
   ['p', '   macro avg       0.96      0.97      0.97       200'],
   ['p', 'weighted avg       0.97      0.96      0.97       200']],
  [['p', 'Exported C header: firmware/Core/Inc/rf_model_data.h  (20 trees, 412 nodes, about 8.4 KB flash)'],
   ['v', '18,831 bytes, 11 lines in the header']],
];
function codePanel() {
  const tabs = CODE_PARTS.map((p, i) => `<button data-tab="${i}"${i === 0 ? ' aria-pressed="true"' : ''}>${p[0]}</button>`).join('')
    + `<button data-tab="${CODE_PARTS.length}">Whole file</button>`;
  return `<section class="block wide codepanel rv">
    <div class="codepanel-col">
      <p class="eyebrow">The code</p>
      <h3>train_model.py, in six parts</h3>
      <div class="tabs" data-tabs>${tabs}</div>
      <p class="codepanel-note">Every session CSV the device writes is read into one table. Rows from a failed sensor are dropped, whole sessions are split so the test sessions are never seen in training, and the settings are chosen on the validation set only.</p>
      <div class="code" data-code="data/train_model.py"><pre>Loading the training script…</pre></div>
      <div class="code-out" data-output aria-live="polite"></div>
    </div>
    <div class="codepanel-col">
      <p class="eyebrow">In plain words</p>
      <h3>From sensor to decision</h3>
      ${flowChart()}
    </div>
  </section>`;
}
function mountCode(root) {
  const box = root.querySelector('[data-code]'), bar = root.querySelector('[data-tabs]');
  if (!box || !bar) return;
  const out = root.querySelector('[data-output]');
  const paintOut = i => {
    if (!out) return;
    const rows = i < CODE_OUT.length ? CODE_OUT[i] : [['p', 'The whole file prints what the six parts print.']];
    const hasV = rows.some(r => r[0] === 'v');
    out.innerHTML = '<p class="out-head"><span>output</span>'
      + (hasV ? '<em>a value from the run, not a printed line</em>' : '')
      + '</p><pre>' + rows.map(([k, t]) => `<span class="ol${k === 'v' ? ' ov' : ''}">${esc(t) || ' '}</span>`).join('') + '</pre>';
    out.scrollTop = 0;
  };
  let lines = null, current = 0;
  const paint = i => {
    if (!lines) return;
    current = i;
    bar.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tab === i)));
    let from = 0, to = lines.length;
    if (i < CODE_PARTS.length) {
      const a = CODE_PARTS[i][1], b = CODE_PARTS[i][2];
      const si = lines.findIndex(l => l.trim().startsWith(a));
      const ei = si < 0 ? -1 : lines.findIndex((l, k) => k > si && l.trim().startsWith(b));
      from = si < 0 ? 0 : si;
      to = ei < 0 ? lines.length : ei;
    }
    box.innerHTML = '<pre>' + lines.slice(from, to).map((l, k) =>
      `<div class="row"><span class="ln">${from + k + 1}</span><span class="lc">${esc(l) || ' '}</span></div>`).join('') + '</pre>';
    box.scrollTop = 0;
    paintOut(i);
  };
  bar.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) paint(+b.dataset.tab); });
  const use = t => { lines = t.replace(/\s+$/, '').split('\n'); paint(current); };
  if (typeof window.TRAIN_MODEL_SRC === 'string' && window.TRAIN_MODEL_SRC.length) { use(window.TRAIN_MODEL_SRC); return; }
  fetch(box.dataset.code).then(r => r.ok ? r.text() : Promise.reject(r.status))
    .then(use)
    .catch(() => { box.innerHTML = '<pre>The training script could not be loaded.</pre>'; });
}

const SESS = { training: ['D01','D02','D04','D05','D07','D08','D09','D11'], validation: ['D03','D06'], test: ['D10','D12'] };
function model() {
  return block(head('Architecture') + flow([['Sense', 'Indoor and outdoor temperature and humidity.'], ['Classify', 'Random Forest: Normal, Warning or Critical.'], ['Floor', 'The plain threshold rule can raise the class, never lower it.'], ['Act', 'Lamps, buzzer and MQTT report. The fan passes one further gate.']]), 'wide')
  + codePanel()
  + block(head('Why each part is there') + cards([['Random Forest', 'Names the state of the store on the microcontroller itself.'], ['Threshold floor', 'A wrong model output cannot lower an alarm.'], ['Fan gate', 'Outdoor air is used only when it helps.']]), 'wide')
  + block(head('Parameters') + table(['Parameter', 'Value'], [['Output classes', '3'], ['Fan: class required', 'Critical'], ['Fan: outdoor cooler by', 'at least 2 °C'], ['Fan: or outdoor drier by', 'at least 1 g/m³']]))
  + block(head('Training', `Training used ${train} of the ${rows} rows. No scored row was used to fit the model: all ${M.testRows} test rows were held out.`))
  + block(head('What the result establishes', 'The classes are defined from the same temperature and humidity the model reads. The test result shows that the model reproduces that rule on held-out rows. The thresholds themselves are prototype thresholds, not a food-safety standard.'))
  + block(head('Datasets', 'Every session the model was fitted on, and the two it was scored against.')
    + table(['Set', 'Records', 'Sessions', 'Files'], [
      ['Training', '800', '8', SESS.training.join(', ')],
      ['Validation', '200', '2', SESS.validation.join(', ')],
      ['Held-out test', '200', '2', SESS.test.join(', ')],
    ])
    + `<p class="coda">Each session is 100 rows read from the DHT22 indoors and the DHT11 outdoors, with the label recomputed from the project thresholds. Eight sessions fit the model, two chose the settings, and the last two were never seen in fitting and were used once for the score on this page. The session files are available on request. Collection and training code: <a href="data/train_model.py" target="_blank" rel="noopener">train_model.py</a>.</p>`, 'wide');
}
function results() {
  const max = Math.max(...M.matrix.flat());
  return block(`<ul class="stats">${stat(M.accuracy, '%', `accuracy on ${M.testRows} held-out rows`)}${stat(M.macroF1, '%', 'macro F1')}${stat(R.response, ' s', 'response time')}</ul>`, 'wide')
  + block(chart('perClass', 'Precision and recall by class') + table(['Class', 'Precision', 'Recall', 'Rows'], M.perClass.map(c => [c[0], c[1].toFixed(2), c[2].toFixed(2), c[3]])))
  + block(head('Confusion matrix', 'Rows are the true class, columns the predicted class.') + `<div class="matrix" data-matrix><span></span>${names.map(x => `<em style="color:${stateInk(x)}">${x}</em>`).join('')}${M.matrix.map((r, i) => `<em style="color:${stateInk(names[i])}">${names[i]}</em>${r.map((v, j) => `<b data-v="${v}" data-a="${v / max}" data-tip="True ${names[i]}, predicted ${names[j]}: ${v} rows" style="--a:${v / max}" class="${v / max > .5 ? 'dark' : ''}">${v}</b>`).join('')}`).join('')}</div>`)
  + block(chart('steps', 'Response time', 'Seconds elapsed from sensor sample to delivered reading.'))
  + block(chart('temp', 'Mean temperature error') + chart('hum', 'Mean humidity error'))
  + block(panel('fig-tolerance.png', 663, 331, 'Share of readings inside tolerance, at typical and worst sensor noise.'))
  + block(head('Fan and delivery') + `<ul class="stats">${stat(72, '/72', 'functional fan checks passed')}${stat(R.delivery, '%', 'MQTT delivery')}</ul>`);
}
function analysis() {
  return block(`<p class="lede">The model follows the storage rule closely. When it slips, it raises the alarm early, not late.</p>`)
  + block(chart('miss', 'Where it fails', `All ${M.testRows - M.matrix.reduce((a, r, i) => a + r[i], 0)} misses are one class upward: Normal read as Warning, and Warning read as Critical. No row was read lower than its true class. Warning has the lowest precision, so an amber lamp is the signal to check.`))
  + block(chart('f1', 'F1 by class'))
  + block(panel('fig-noise.png', 661, 458, 'AI accuracy, fan agreement and Critical recall across five noise levels, from 1 (bench best) to 5 (worst).'))
  + block(head('What the scores mean', 'The classes are defined from temperature and humidity, and the model is given those readings. The score measures how faithfully it reproduces that rule on rows it did not train on. It does not validate the thresholds for every store.'))
  + block(panel('fig-zones.png', 983, 475, 'Humidity zones set against the 65 % RH grain equilibrium.'))
  + block(head('Noise at the thresholds', 'Sensor noise carries readings across thresholds. The DHT11 reports in whole steps, coarse beside a 1 g/m³ ventilation margin, so near that margin the fan switches repeatedly. Waiting for a confirming sample reduces the switching; it does not eliminate it.'))
  + block(head('Critical recall in hotter weather', 'No Critical row was missed among the held-out rows. Recall on Critical was clearly weaker on Cairo outdoor weather, which has many hot hours that the other data rarely showed. A missed Critical is the costly error, so this is the first thing to improve.'))
  + block(head('What the STM32 prototype adds') + cards([['A floor', 'The threshold rule stops the model lowering an alarm. It does not protect against a wrong sensor.'], ['A decision', 'The fan runs only in a Critical store with cooler or drier air outside.'], ['A response', 'Lamps and buzzer on site, readings online, and a manual override.']]), 'wide');
}
function specs() {
  const sensor = k => ({ unit: k === 1 ? ' °C' : ' % RH', dec: 2, max: 1, rows: R.sensors.map(s => [s[0], parseFloat(s[k])]) });
  const pct = rows => ({ unit: ' %', dec: 1, max: 100, rows });
  return { temp: sensor(1), hum: sensor(2), f1: { ...pct(names.map((n, i) => [n, f1(i)])), rowColors: names.map(stateCol), rowLabelColors: names.map(stateInk) },
    perClass: { type: 'grouped', unit: ' %', dec: 1, min: 0, max: 100, labels: names, labelColors: names.map(stateInk), series: [{ name: 'Precision', values: names.map((n, i) => pre(i)) }, { name: 'Recall', values: names.map((n, i) => rec(i)) }] },
    steps: { type: 'line', step: true, unit: ' s', dec: 1, min: 0, max: 20, labels: D.stages.map(x => x[0]), series: [{ name: 'Elapsed', values: D.stages.map(x => x[1]) }] },
    noise: { type: 'line', unit: ' %', dec: 1, min: 80, max: 100, labels: D.noiseSweep.map(x => x[0]), series: [{ name: 'Accuracy', values: D.noiseSweep.map(x => x[1]) }] },
    miss: { unit: ' rows', dec: 0, max: 8,
      rows: names.flatMap((a, i) => names.map((b, j) => [`${a} read as ${b}`, M.matrix[i][j]]).filter((_, j) => j !== i && Math.abs(i - j) === 1)),
      rowColors: names.flatMap((a, i) => names.map((b, j) => [b, j]).filter(([, j]) => j !== i && Math.abs(i - j) === 1).map(([b]) => stateCol(b))),
      rowLabelColors: names.flatMap((a, i) => names.map((b, j) => [b, j]).filter(([, j]) => j !== i && Math.abs(i - j) === 1).map(([b]) => stateInk(b))) } };
}

function conclusion() {
  return block(`<p class="lede">StoreSense measures both sides of the wall, names the state of the store, and ventilates only when outside air helps.</p>${basis()}`)
  + block(head('The six design requirements') + `<ol class="reqs">${D.requirements.map(([a, s, t]) => `<li><h4>${a}</h4><em class="${s === 'Met' ? 'met' : ''}">${s}</em><p>${t}</p></li>`).join('')}</ol>`)
  + block(head('Recommendations') + cards([['Outdoor sensor', 'Replace the DHT11 with a DHT22 and calibrate both against a reference.'], ['Critical cases', 'Collect more hot and humid sessions, especially near the thresholds.'], ['Rice data', 'Record a real rice store across seasons and label it with an expert.'], ['Fan control', 'Add separate start and stop margins to prevent repeated switching.'], ['Long run', 'Run the whole system through every state, sensor unplug and Wi-Fi loss.'], ['Warning alerts', 'Track how often a Warning proves unnecessary, then adjust.']]), 'wide');
}

function references() {
  if (!D.references.length) return block('<p class="lede">The full reference list is printed on the project poster.</p>');
  return block(`<ol class="refs">${D.references.map(([text, id, where]) => { const url = !id ? '' : id.startsWith('http') ? id : 'https://doi.org/' + id; return `<li>${text}${url ? ` <a href="${url}" target="_blank" rel="noopener">${url}</a>` : ''}${where ? ` <em>Supports: ${where}</em>` : ''}</li>`; }).join('')}</ol>`
    + `<p class="coda">The project poster: <a href="media/poster.pdf" target="_blank" rel="noopener">StoreSense poster (PDF)</a></p>`);
}

// Live dashboard. The device dashboard is its own page in dashboard/index.html, framed
// here. It reads the store over Web Serial or Web Bluetooth and stays empty until a
// board is connected: no sample rows and no demo mode.
function live() {
  return block(`<p class="caveat">The panel below is the dashboard itself, reading the store over Web Serial or Web Bluetooth. It stays empty until a board is connected: no sample readings, nothing stored.</p>`
  + `<figure class="live-frame"><iframe src="dashboard/index.html" title="OryzaGuard live dashboard: silo temperature and humidity over Web Serial or Web Bluetooth" allow="serial; bluetooth"></iframe></figure>`, 'wide');
}
function mountLive(root) {
  const frame = root.querySelector('.live-frame iframe');
  if (!frame) return () => {};
  // Size the frame to the dashboard's own content so the page scrolls, not the frame.
  const fit = () => {
    try {
      const doc = frame.contentDocument;
      if (!doc || !doc.documentElement) return;
      const h = Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
      if (h > 40 && Math.abs(h - frame.clientHeight) > 1) frame.style.height = h + 'px';
    } catch (_) { /* not readable: the frame keeps its CSS height and scrolls itself */ }
  };
  let ro = null;
  const onLoad = () => {
    fit();
    try {
      if (window.ResizeObserver && frame.contentDocument && frame.contentDocument.body) {
        ro = new ResizeObserver(fit);
        ro.observe(frame.contentDocument.body);
      }
    } catch (_) {}
  };
  frame.addEventListener('load', onLoad);
  addEventListener('resize', fit);
  if (frame.contentDocument && frame.contentDocument.readyState === 'complete') onLoad();
  return () => { frame.removeEventListener('load', onLoad); removeEventListener('resize', fit); if (ro) ro.disconnect(); };
}

const RENDER = { idea, materials, methods, model, results, analysis, conclusion, references, live };
function mountSection(key, root) {
  root.innerHTML = RENDER[key]();
  if (key === 'methods') mountMedia(root);
  if (key === 'model') mountCode(root);
  const stopCharts = Charts.mount(root, specs()), stopLive = key === 'live' ? mountLive(root) : null;
  const stage = root.querySelector('[data-pinmap]');
  const stopPin = stage && window.PinMap ? PinMap.mount(stage, MODULES) : null;
  return () => { stopCharts(); if (stopLive) stopLive(); if (stopPin) stopPin(); };
}
Object.assign(window, { mountSection });
})();

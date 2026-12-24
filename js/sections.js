'use strict';
(() => {
// The six sections. Figures come from the data block in index.html.
const D = DATA, M = D.model, R = D.results;
const block = (inner, cls = '') => `<section class="block rv ${cls}">${inner}</section>`;
const head = (title, lede) => `<h3>${title}</h3>${lede ? `<p>${lede}</p>` : ''}`;
const zoom = svg => `<figure class="fig"><div class="figbox">${svg}</div><button class="zoom">Enlarge diagram</button></figure>`;
const cards = list => `<ul class="parts">${list.map(([a, b]) => `<li><b>${a}</b>${b}</li>`).join('')}</ul>`;
const table = (cols, rows) => `<div class="scroll-x"><table><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const basis = () => D.basis ? `<p class="caveat">${D.basis}</p>` : '';

function idea() {
  const scene = `<svg viewBox="0 0 640 310" role="img" aria-label="Sacks of rice in a closed room with a hot window and a thermometer nobody is reading">
    <rect class="room" x="10" y="10" width="620" height="290" rx="6"/><path class="ln" d="M10 300H630"/>
    <circle class="sun" cx="525" cy="85" r="30"/><path class="ln" d="M470 40h110v90H470zM525 40v90M470 85h110"/>
    ${[[70, 300], [190, 300], [310, 300], [130, 214], [250, 214]].map(([x, y]) => `<path class="sack" d="M${x} ${y}c-8-30-4-66 16-76l-8-14c14 6 42 6 56 0l-8 14c22 10 30 46 20 76z"/>`).join('')}
    <path class="wave" d="M440 250q10-18 0-36t0-36M470 262q10-18 0-36t0-36M500 250q10-18 0-36t0-36"/>
    <rect class="ln" x="575" y="160" width="14" height="100" rx="7"/><rect class="hot" x="579" y="190" width="6" height="68"/><circle class="hot" cx="582" cy="266" r="14"/></svg>`;
  return block(`<p class="lede">The sacks are stacked, the door is shut, the afternoon is hot. The air between the grains is getting warm and damp, and the sack looks the same as yesterday.</p>${scene}`)
  + block(head('Why it exists', 'Whoever grew or stored the grain pays for spoilage. StoreSense is meant to tell them the store is turning while there is still time to act.'))
  + block(head('The problem', 'Rice and other grain spoil when temperature and humidity drift into the range where moulds grow. The first sign is often a smell or visible mould, and by then the loss has happened.'))
  + block(head('What was missing', 'Nobody was measuring the air in the store, comparing it with the air outside, or deciding whether ventilating would help or make things worse.'))
  + block(head('The aim', 'A low-cost monitor that does three things on its own.') + cards([['Measure', 'Temperature and humidity, indoors and out.'], ['Judge', 'Name the store Normal, Warning or Critical.'], ['Act', 'Raise an alert, report online, and ventilate only when it helps.']]));
}

function wiring() {
  const L = [['DHT22 indoor', 'PA1'], ['DHT11 outdoor', 'PA4'], ['ESP-01S Wi-Fi', 'PA9 · PA10'], ['Override button', 'PA0'], ['MOSFET and fan', 'PA8'], ['Green LED', 'PB12'], ['Yellow LED', 'PB13'], ['Red LED', 'PB14'], ['Buzzer driver', 'PB15']];
  return `<svg class="schem pins" viewBox="0 0 340 ${L.length * 48}" role="img" aria-label="Pin map: ${L.map(x => x.join(' on ')).join(', ')}">${L.map(([a, p], i) => `<g transform="translate(0 ${i * 48})"><rect class="chip" x="2" y="4" width="104" height="38" rx="8"/><text class="chipt" x="54" y="28" text-anchor="middle">${p}</text><path class="wire" d="M106 23H166"/><rect class="node" x="166" y="4" width="172" height="38" rx="8"/><text class="nt" x="252" y="28" text-anchor="middle">${a}</text></g>`).join('')}</svg>`;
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
function materials() {
  const photos = ['The assembled prototype', 'Sensors, indoors and outdoors', 'Controller and radio', 'Fan and driver circuit'];
  return block(head('Parts list') + cards([['STM32F411 Black Pill', 'Microcontroller'], ['DHT22', 'Indoor sensor'], ['DHT11', 'Outdoor sensor'], ['ESP-01S', 'Wi-Fi and MQTT to ThingsBoard'], ['Fan and MOSFET', 'Ventilation, with flyback diode'], ['LEDs, buzzer, button', 'Local alarm and override']]), 'wide')
  + block(head('The two sensors', 'The DHT22 sits inside and reads the air around the grain. The DHT11 sits outside and reads the air the fan would pull in. It reports in coarser steps.'))
  + block(head('The microcontroller', 'The STM32F411 reads both sensors, runs the Random Forest model and the safety rule, drives the lamps, buzzer and fan, and passes readings to the ESP-01S.'))
  + `<section class="block wide split rv"><div>${head('Pin map')}${zoom(wiring())}</div><div>${head('The fan circuit', 'The fan starts only in a Critical store, and only when outdoor air is at least 2 °C cooler or 1 g/m³ drier.')}${zoom(fanCircuit())}</div></section>`
  + block(head('Cost') + (D.cost.length ? table(['Item', 'Cost'], D.cost) : '<p class="small">The itemised cost of the build is not listed here yet.</p>'))
  + block(head('Building the prototype') + slot('video', 'media/build.mp4', 'Construction of the prototype'), 'wide')
  + block(head('Prototype photos') + `<div class="photos">${photos.map((c, i) => slot('photo', `media/prototype-0${i + 1}.jpg`, c)).join('')}</div>`, 'wide');
}
// Show a file when it exists; otherwise the drawn frame underneath stays.
function mountMedia(root) {
  root.querySelectorAll('.slot').forEach(s => {
    const box = s.querySelector('.screen'), path = s.querySelector('code').textContent;
    if (s.classList.contains('photo')) {
      const img = new Image(); img.alt = s.querySelector('figcaption').firstChild.textContent;
      img.onload = () => box.append(img); img.src = path; return;
    }
    const poster = new Image(), v = document.createElement('video');
    v.controls = true; v.preload = 'metadata'; v.playsInline = true;
    poster.alt = ''; poster.onload = () => { v.poster = poster.src; if (!v.isConnected) box.append(poster); }; poster.src = 'media/build-poster.jpg';
    v.onloadedmetadata = () => box.append(v); v.src = path;
  });
}

const stat = (v, unit, label) => `<li><b>${v}<small>${unit}</small></b>${label}</li>`;
function results() {
  const max = Math.max(...M.matrix.flat()), names = M.perClass.map(c => c[0]);
  return block(`${basis()}<ul class="stats">${stat(M.accuracy, '%', `accuracy on ${M.testRows} held-out rows`)}${stat(M.macroF1, '%', 'macro F1')}${stat(R.response, ' s', 'response time')}</ul>
    <p class="small">Dataset: ${M.rows.toLocaleString('en-US')} rows across ${M.sessions} sessions.</p>`, 'wide')
  + `<section class="block wide split even rv"><div>${head('Per-class scores')}${table(['Class', 'Precision', 'Recall', 'Rows'], M.perClass.map(c => [c[0], c[1].toFixed(2), c[2].toFixed(2), c[3]]))}</div>
    <div>${head('Confusion matrix', 'Rows are the true class, columns the predicted class.')}<div class="matrix"><span></span>${names.map(x => `<em>${x}</em>`).join('')}${M.matrix.map((r, i) => `<em>${names[i]}</em>${r.map(v => `<b style="--a:${v / max}" class="${v / max > .5 ? 'dark' : ''}">${v}</b>`).join('')}`).join('')}</div></div></section>`
  + block(head('Sensor error') + table(['Sensor', 'Mean temperature error', 'Mean humidity error'], R.sensors))
  + block(head('Fan and delivery') + `<ul class="stats">${stat(R.fan, '', 'functional fan checks passed')}${stat(R.delivery, '%', 'MQTT delivery')}</ul>`);
}

function analysis() {
  return block(`<p class="lede">The model follows the storage rule closely. Where it slips, it raises the alarm early instead of late.</p>`)
  + block(head('What the scores mean', 'The classes are defined from temperature and humidity, and the model is given those readings. A high score shows it reproduces that rule on rows it did not train on. It does not show that the thresholds are right for every store.'))
  + block(head('Where it fell short', 'Every miss in the matrix is one class upward: some Normal rows were called Warning and a few Warning rows Critical. Warning has the lowest precision, so an amber lamp is the signal most worth a second look.'))
  + block(head('Noise behaviour', 'A reading close to a threshold can move across it with sensor noise. The firmware keeps the plain threshold rule as a floor, so the model can never lower an alarm. That guards against a wrong model, not a wrong sensor.') + `<p>The DHT11 reports in whole steps, which is coarse beside a 1 g/m³ ventilation margin. Near that margin the fan could switch repeatedly; waiting for a confirming sample reduces this but may not remove it.</p>`)
  + block(head('Weak Critical recall', 'No Critical row was missed among the held-out rows, but that does not carry over everywhere. Recall on Critical was clearly weaker when the method was tried on Cairo outdoor weather, which has many hot hours that the other data rarely showed.') + '<p>A missed Critical is the costly error, so this is the first thing to improve. No open rice-storage dataset was found to check it against.</p>');
}

function conclusion() {
  return block(`<p class="lede">StoreSense measures both sides of the wall, names the state of the store, and ventilates only when outside air would help.</p>${basis()}`)
  + block(head('The six design requirements') + `<ol class="reqs">${D.requirements.map(([a, s, t]) => `<li><h4>${a}</h4><em class="${s === 'Met' ? 'met' : ''}">${s}</em><p>${t}</p></li>`).join('')}</ol>`)
  + block(head('Recommendations') + cards([['Outdoor sensor', 'Replace the DHT11 with a DHT22 and calibrate both against a reference.'], ['Critical cases', 'Collect more hot and humid sessions, especially near the thresholds.'], ['Rice data', 'Record a real rice store across seasons and label it with an expert.'], ['Fan control', 'Add separate start and stop margins to prevent repeated switching.'], ['Long run', 'Run the whole system through every state, sensor unplug and Wi-Fi loss.'], ['Warning alerts', 'Track how often a Warning proves unnecessary, then adjust.']]), 'wide');
}

function references() {
  if (!D.references.length) return block('<p class="lede">The full reference list is printed on the project poster.</p>');
  return block(`<ol class="refs">${D.references.map(([text, doi]) => `<li>${text}${doi ? ` <a href="https://doi.org/${doi}" target="_blank" rel="noopener">https://doi.org/${doi}</a>` : ''}</li>`).join('')}</ol>`);
}

const RENDER = { idea, materials, results, analysis, conclusion, references };
function mountSection(key, root) {
  root.innerHTML = RENDER[key]();
  if (key === 'materials') mountMedia(root);
  return () => {};
}
Object.assign(window, { mountSection });
})();

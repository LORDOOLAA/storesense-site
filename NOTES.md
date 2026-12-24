# StoreSense site: notes

Open `index.html` by double-clicking it, or serve the folder. No build step, no server code.

## Kept from the base page
Loader, top bar, giant title, curved WebGL drum, glass-shard opening, smooth scroll section view, control dock, about card, enlarge view.

## Replaced, and why
- Six photo series -> five sections (Idea, Model, Analysis, Live, Methods), with drum plates drawn in code.
- Tagline -> section navigation, for keyboard access.
- Photo frames and photo lightbox -> prose, diagrams, dashboard; the enlarge view now shows diagrams.
- Three.js now also draws drifting grains that follow the simulated feed's state and fan.
- Three.js and fonts are stored as ordinary local files so the page opens from disk. `vendor/three.classic.js` is Three.js r186 wrapped once; you never need to rebuild it.

## Needed but missing
- Video: set `video.file` or `video.embed` in the data block in index.html.
- Feature importances: not in any attached file. Paste them into `model.importance`.
- wiring_diagram.png and mosfet_fan_circuit.png: redrawn from 01_HARDWARE.md. Check them against your board.
- Challenge brief: not attached.
- Sensor, response, delivery measurements: marked as not recorded.

## Read before judging
1. The full results report (2 Dec) marks 96.5 %, the per-class scores and the matrix as SIMULATED, so the site labels them that way. After training on captured data, change the numbers and `status.model`.
2. The poster states 100 trees at depth 8. The train_model.py shown searches only 10/20/30 trees at depth 4/6/8, so it cannot produce that model.
3. The poster reports board timings, delivery and fan trials; the report says these were not measured. Check the poster.
4. The brief calls 99.9-100 % "within source". It is the unseen-source test (Cairo, 85.9 %, is the exception). Within-source is 99.6-100 %.
5. The old dashboard starts the fan on any Critical. This one follows the firmware rule.

`code/train_model.js` is a display copy of `train_model.py`; update both if the script changes.

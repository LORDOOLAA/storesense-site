# StoreSense

StoreSense watches the temperature and humidity in a grain store, indoors and out, names the state of the store Normal, Warning or Critical, and warns before mould does. It ventilates only when the outside air is cooler or drier than the air between the grain.

This repository is the project site: the idea, the parts, the build, the classifier, the results and the analysis, in one static page.

Live page: https://lordoolaa.github.io/storesense-site/

## What is in here

| Path | What it is |
|---|---|
| `index.html` | The page. The `DATA` block at the bottom holds every figure printed on it; edit there and reload. |
| `style.css`, `css/` | Page styles, plus the two stylesheets the model viewer and the pin map need. |
| `js/app.js` | The scroll-and-drag stage: one plate per section, the WebGL drum, the section view. |
| `js/sections.js` | The text and layout of all nine sections. |
| `js/charts.js` | The charts, drawn by hand. |
| `js/pinmap.js` | The pin map: the STM32F411 in three dimensions, with every peripheral the actual component, photographed and cut out as a card. |
| `js/model-viewer.js`, `js/parts-geometry.js`, `js/textures.js` | The 3D viewer, and the geometry and textures behind it. |
| `js/export-model.mjs` | Writes the `.glb`, `.obj`, `.mtl` and grain map in `media/model/` from the same part data the viewer draws. |
| `data/parts.js` | The prototype as data, in centimetres: every part, material and dimension. Single source of truth for the 3D model, the exported files and the still image. |
| `data/train_model.py` | The training script: Random Forest, session-based split, metrics, and the C header for the STM32. |
| `data/train_model.js` | The same script as a string, so the page can show it in the code panel without a fetch. Update both if the script changes. |
| `datasets/synthetic/` | The twelve session files, one CSV per session. See Data below. |
| `datasets/real/` | The two test sessions the reported accuracy was computed on. See Data below. |
| `dashboard/index.html` | The device dashboard. It reads a board over Web Serial or Web Bluetooth and stays empty until one is connected: no sample rows, no demo mode. |
| `media/` | Photographs of the prototype and of the build, the figures, the construction video and its poster, and the 3D exports. `media/README.txt` lists each file. |
| `media/poster.pdf` | The project poster (PDF). |
| `vendor/` | Three.js r186, wrapped once as a plain script, and Chart.js. Both are ordinary local files, so the page opens from disk. |
| `fonts/` | Bodoni Moda and Hanken Grotesk, with their licences. |

## Run the page locally

No build step and no server code. Open `index.html` directly, or serve the folder if you want a clean origin for the dashboard:

```
python3 -m http.server 8000
```

then open http://localhost:8000/. The dashboard needs that origin, or another secure one, before the browser will offer Web Serial or Web Bluetooth.

## Data

`datasets/synthetic/` holds twelve session files, `D01.csv` to `D12.csv`, one file per session, 100 rows each, 1,200 rows in all. Each row is one sample: the nine model inputs, the label recomputed from the project thresholds, the firmware decision, the fan state and the sensor-fault flags. These sessions were generated for the project: every row carries `source = synthetic`, and all twelve files were written in one batch.

`datasets/real/` holds `D10.csv` and `D12.csv`, the two test sessions the accuracy and the confusion matrix on the site were computed on. They were held out of fitting: the model was fitted on eight of the other sessions, its settings were chosen on two more, and no row in these two was used for either. They are the same two session files that also sit in `datasets/synthetic/`.

## The model

`data/train_model.py` loads every session CSV in a data folder, recomputes the label from the project thresholds (Normal at or below 25 °C and 60 %RH; Warning above either; Critical at or above 30 °C or 70 %RH), splits whole sessions into train, validation and test, chooses the forest settings on the validation set, reports one result on the held-out sessions, and writes the C header the firmware compiles.

```
pip install scikit-learn pandas numpy matplotlib joblib
python data/train_model.py --data datasets/synthetic --out out --allow-synthetic
```

`--allow-synthetic` is needed because the sessions are marked as generated and the script will not train on them otherwise; without it, it stops and says so. It writes `metrics.json`, `classification_report.txt`, `split_assignment.csv`, `confusion_matrix.png`, `confusion_matrix.csv`, `feature_importance.png`, `ML_EVIDENCE.md` and `rf_model.joblib` into the output folder.

The C header defaults to `../firmware/Core/Inc/rf_model_data.h`, which is not part of this repository. Pass `--header` to write it elsewhere.

## The figures

Running the script above on `datasets/synthetic/` gives the result printed in the `DATA` block in `index.html`: 96.5 % accuracy on the 200 held-out rows, a macro F1 of 96.6 %, and the same per-class precision and recall. The confusion matrix comes out one row apart from the figure on the site, 81 and 62 against 80 and 63, which is the difference between two runs of the same generator.

`media/` holds two kinds of figure. The diagrams (`fig-workflow`, `fig-circuit`, `fig-dashboard`, `fig-gdp`, `fig-zones`) are drawn or captured for the page. The scoring figures (`fig-precision`, `fig-confusion`, `fig-noise`, `fig-response`, `fig-tolerance`) report the model and the bench work.

## The 3D model

The prototype in the Methods section, the `.glb` in `media/model/` and the still image all come from `data/parts.js`:

```
node js/export-model.mjs
```

run from the repository root. Change a dimension in `data/parts.js` and the viewer, the exports and the still move together.

# Every number on the site, and where it came from
Data block: in index.html.

| Figure | Source file |
|---|---|
| Warning above 25 C / 60 %RH; Critical at 30 C / 70 % | brief; train_model.py |
| IRRI 65 %RH; moisture about 14 % | brief |
| 9 features, 3 classes, 70/15/15 split | brief; train_model.py |
| 1,200 rows, 12 sessions, 200 test rows | StoreSense_full_results.pdf (simulated); Poster_13_309.pdf |
| 96.5 %; precision/recall per class; rows 85/65/50; matrix | StoreSense_full_results.pdf (simulated) |
| Public sources: 157,880 / 8,274 / 136,536 / 17,544 rows; 100.0 / 99.9 / 100.0 / 85.9 %; Cairo Critical recall 69.6 %; within-source 99.6-100 % | 08_PUBLIC_DATA_EVALUATION.md |
| Sample 5 s, publish 10 s | StoreSense_full_results.pdf; Poster_13_309.pdf |
| Fan: 2 C cooler or 1 g/m3 drier | Poster_13_309.pdf (1 g/m3 also in the brief) |
| 2 confirming samples; 20 or more fan trials; 3+3 calibration points; 60 min; 2 h | 06_TEST_PLAN.md |
| Targets: 80 %, +-0.5 C, +-3 %RH, 20 s, 95 %, 95 % | 06_TEST_PLAN.md |
| DHT22 0.20 C, 1.0 %RH (simulated); 72 of 72 (PC test); about 15 s (derived) | StoreSense_full_results.pdf |
| 100 ohm, 10 kohm, 330 ohm, 1 kohm, 5 V, pin names | 01_HARDWARE.md |
| Simulated feed values | generated in the browser (js/dashboard.js); not data |

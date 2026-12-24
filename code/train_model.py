#!/usr/bin/env python3
"""StoreSense Random Forest training, evaluation and C export.

Usage (PC or Google Colab):
    pip install scikit-learn pandas numpy matplotlib joblib
    python train_model.py --data data/real --out out_real

What it does
  1. loads every session CSV written by tools/capture_serial.py
  2. recomputes the label (Normal/Warning/Critical) from the plan thresholds (section 7)
  3. splits WHOLE SESSIONS into train / validation / test (about 70 / 15 / 15 % of the records),
     so the test set comes from collection sessions the model never saw
  4. picks Random Forest settings on the validation set, reports ONE final result on the test set
  5. writes metrics, confusion matrix, rubric/evidence file and the C header for the STM32

Data from tools/make_demo_data.py is SYNTHETIC and is refused unless --allow-synthetic is given.
A model trained on it is stamped DEMO-SYNTHETIC and must never be shown as collected data.
"""
import argparse, datetime, glob, itertools, json, os, sys
import numpy as np
import pandas as pd

FEATURES = ["in_temp_c", "in_rh_pct", "out_temp_c", "out_rh_pct", "in_abs_humidity_gm3",
            "out_abs_humidity_gm3", "ah_diff_gm3", "in_temp_trend_c_min", "in_rh_trend_pct_min"]
CLASSES = ["Normal", "Warning", "Critical"]
TARGETS = {"accuracy": 0.80}


def rule_label(t, rh):
    if t >= 30.0 or rh >= 70.0:
        return 2
    if t > 25.0 or rh > 60.0:
        return 1
    return 0


def load(data_dir, allow_synth):
    files = sorted(glob.glob(os.path.join(data_dir, "*.csv")))
    if not files:
        sys.exit(f"No CSV files in {data_dir}. Collect sessions with tools/capture_serial.py first.")
    df = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    need = ["session", "source"] + FEATURES + ["fault"]
    miss = [c for c in need if c not in df.columns]
    if miss:
        sys.exit(f"Columns missing in data: {miss}")
    synth = (df["source"] == "synthetic").any()
    if synth and not allow_synth:
        sys.exit("These files contain SYNTHETIC data. Refusing to train (it is not evidence of accuracy).\n"
                 "Use --allow-synthetic only for a software demo.")
    n0 = len(df)
    df = df[df["fault"] == 0].dropna(subset=FEATURES).reset_index(drop=True)
    df["y"] = [rule_label(t, r) for t, r in zip(df["in_temp_c"], df["in_rh_pct"])]
    if "label" in df.columns:
        mism = (df["label"] != df["y"].map(dict(enumerate(CLASSES)))).sum()
        if mism:
            print(f"WARNING: {mism} rows have a stored label that differs from the recomputed threshold label (recomputed one is used).")
    print(f"Loaded {n0} rows from {len(files)} files, {len(df)} usable (sensor faults removed).")
    return df, synth


def split_sessions(df, seed=7, tries=4000):
    """Assign whole sessions to train/val/test, closest to 70/15/15 with every class in every split."""
    sess = df.groupby("session").size()
    names = list(sess.index)
    if len(names) < 6:
        sys.exit(f"Only {len(names)} sessions. At least 6 separate sessions are needed for a session-based split (plan: about 12).")
    cls_by_sess = {s: np.bincount(df.loc[df.session == s, "y"], minlength=3) for s in names}
    total = sess.sum()
    rng = np.random.default_rng(seed)
    best, best_score = None, 1e9
    for _ in range(tries):
        order = list(rng.permutation(names))
        acc, parts, stage = 0, {"train": [], "val": [], "test": []}, 0
        cuts = [0.70 * total, 0.85 * total]
        for s in order:
            while stage < 2 and abs(acc - cuts[stage]) <= abs(acc + sess[s] - cuts[stage]):
                stage += 1                      # adding this session would move us further from the cut
            parts[("train", "val", "test")[stage]].append(s)
            acc += sess[s]
        if not parts["val"] or not parts["test"]:
            continue
        score = 0.0
        for k, target in (("train", .70), ("val", .15), ("test", .15)):
            n = sum(sess[s] for s in parts[k])
            score += abs(n / total - target)
            c = sum(cls_by_sess[s] for s in parts[k])
            score += 1.0 * int((c < 5).any())          # every class needs >= 5 rows in every split
        if score < best_score:
            best, best_score = parts, score
    return best, best_score


def cf(x):
    t = f"{x:.9g}"
    if not any(c in t for c in ".eE"):
        t += ".0"
    return t + "f"


def export_c_header(model, path, model_id):
    from sklearn.ensemble import RandomForestClassifier  # noqa
    feat, thr, left, right, val, roots = [], [], [], [], [], []
    off = 0
    for est in model.estimators_:
        t = est.tree_
        roots.append(off)
        v = t.value[:, 0, :].astype(np.float64)
        v = v / v.sum(axis=1, keepdims=True)
        for i in range(t.node_count):
            leaf = t.children_left[i] == -1
            feat.append(-1 if leaf else int(t.feature[i]))
            if leaf:
                thr.append(0.0); left.append(0); right.append(0)
            else:
                t32 = np.float32(t.threshold[i])
                if float(t32) > float(t.threshold[i]):          # round toward -inf so (x <= thr) is identical for float32 x
                    t32 = np.nextafter(t32, np.float32(-np.inf))
                thr.append(float(t32))
                left.append(int(t.children_left[i]) + off); right.append(int(t.children_right[i]) + off)
            val.append(v[i])
        off += t.node_count
    n = off
    if n > 65000:
        sys.exit("Model too large for 16-bit node indices. Use fewer/shallower trees.")
    def arr(vs, f):
        return ",".join(f(x) for x in vs)
    txt = [f"/* GENERATED by model/train_model.py on {datetime.datetime.now().isoformat(timespec='seconds')}. DO NOT EDIT. */",
           "#include <stdint.h>",
           f"#define RF_N_TREES {len(roots)}u", f"#define RF_N_NODES {n}u",
           f'static const char RF_MODEL_ID[] = "{model_id}";',
           f"static const unsigned short rf_root[RF_N_TREES] = {{{arr(roots, str)}}};",
           f"static const signed char rf_feat[RF_N_NODES] = {{{arr(feat, str)}}};",
           f"static const float rf_thr[RF_N_NODES] = {{{arr(thr, cf)}}};",
           f"static const unsigned short rf_left[RF_N_NODES] = {{{arr(left, str)}}};",
           f"static const unsigned short rf_right[RF_N_NODES] = {{{arr(right, str)}}};",
           "static const float rf_val[RF_N_NODES][3] = {" +
           ",".join("{" + ",".join(cf(x) for x in row) + "}" for row in val) + "};", ""]
    with open(path, "w") as f:
        f.write("\n".join(txt))
    return n, len(roots)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default="data/real")
    ap.add_argument("--out", default="out_real")
    ap.add_argument("--header", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "firmware", "Core", "Inc", "rf_model_data.h"),
                    help="where to write the C header for the firmware")
    ap.add_argument("--allow-synthetic", action="store_true")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import joblib
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.metrics import (accuracy_score, precision_recall_fscore_support, confusion_matrix,
                                 classification_report, f1_score)
    from sklearn.model_selection import GroupKFold, cross_val_score

    os.makedirs(a.out, exist_ok=True)
    df, synth = load(a.data, a.allow_synthetic)
    classes_present = sorted(df["y"].unique())
    if classes_present != [0, 1, 2]:
        sys.exit(f"Only classes {[CLASSES[i] for i in classes_present]} found. All three classes are needed (collect Warning and Critical data).")
    share = df["y"].value_counts(normalize=True).sort_index()
    for i, c in enumerate(CLASSES):
        if share.get(i, 0) < 0.10:
            print(f"WARNING: class {c} is only {share.get(i, 0):.0%} of the data. Collect more of it.")

    parts, sc = split_sessions(df, a.seed)
    asg = {s: k for k, v in parts.items() for s in v}
    df["split"] = df["session"].map(asg)
    pd.DataFrame({"session": list(asg), "split": list(asg.values()),
                  "records": [int((df.session == s).sum()) for s in asg]}).sort_values(["split", "session"]).to_csv(
        os.path.join(a.out, "split_assignment.csv"), index=False)
    tr, va, te = (df[df.split == k] for k in ("train", "val", "test"))
    print(f"Split by session: train {len(tr)} rows ({tr.session.nunique()} sessions), val {len(va)} ({va.session.nunique()}), test {len(te)} ({te.session.nunique()})")
    for name, d in (("train", tr), ("val", va), ("test", te)):
        print("  ", name, {CLASSES[i]: int((d.y == i).sum()) for i in range(3)})

    # choose settings on the validation set only
    best, best_key = None, None
    for n_est, depth in itertools.product([10, 20, 30], [4, 6, 8]):
        m = RandomForestClassifier(n_estimators=n_est, max_depth=depth, min_samples_leaf=2, random_state=a.seed)
        m.fit(tr[FEATURES], tr.y)
        f1 = f1_score(va.y, m.predict(va[FEATURES]), average="macro")
        nodes = sum(e.tree_.node_count for e in m.estimators_)
        key = (round(f1, 4), -nodes)               # best F1, then smallest model
        if best_key is None or key > best_key:
            best, best_key, best_cfg = m, key, (n_est, depth)
    model = best
    nodes = sum(e.tree_.node_count for e in model.estimators_)
    print(f"Chosen on validation: n_estimators={best_cfg[0]}, max_depth={best_cfg[1]}, validation macro-F1={best_key[0]:.3f}, nodes={nodes}")

    ypred = model.predict(te[FEATURES])
    acc = accuracy_score(te.y, ypred)
    p, r, f, sup = precision_recall_fscore_support(te.y, ypred, labels=[0, 1, 2], zero_division=0)
    cm = confusion_matrix(te.y, ypred, labels=[0, 1, 2])
    val_acc = accuracy_score(va.y, model.predict(va[FEATURES]))
    gkf = GroupKFold(n_splits=min(5, df.session.nunique()))
    cv = cross_val_score(RandomForestClassifier(n_estimators=best_cfg[0], max_depth=best_cfg[1], min_samples_leaf=2, random_state=a.seed),
                         df[FEATURES], df.y, groups=df.session, cv=gkf)
    # how well does the rule-only floor do? (shows what the model adds)
    print(f"TEST accuracy {acc:.4f}  (target >= {TARGETS['accuracy']:.2f})   session-grouped CV mean {cv.mean():.4f}")
    print(classification_report(te.y, ypred, labels=[0, 1, 2], target_names=CLASSES, zero_division=0))

    today = datetime.date.today().strftime("%Y%m%d")
    model_id = (f"DEMO-SYNTHETIC-{today}" if synth else f"RF-REAL-{today}-n{len(df)}-s{df.session.nunique()}")
    joblib.dump({"model": model, "features": FEATURES, "classes": CLASSES, "model_id": model_id}, os.path.join(a.out, "rf_model.joblib"))
    n_nodes, n_trees = export_c_header(model, a.header, model_id)
    est_flash = n_nodes * (1 + 4 + 2 + 2 + 12)
    print(f"Exported C header: {os.path.abspath(a.header)}  ({n_trees} trees, {n_nodes} nodes, about {est_flash/1024:.1f} KB flash)")

    fig, ax = plt.subplots(figsize=(5.2, 4.6))
    ax.imshow(cm, cmap="Blues")
    ax.set_xticks(range(3)); ax.set_xticklabels(CLASSES); ax.set_yticks(range(3)); ax.set_yticklabels(CLASSES)
    ax.set_xlabel("Predicted"); ax.set_ylabel("Actual (threshold label)")
    ax.set_title(f"Confusion matrix, test set (n={len(te)})" + ("\nDEMO SYNTHETIC DATA" if synth else ""))
    for i in range(3):
        for j in range(3):
            ax.text(j, i, int(cm[i, j]), ha="center", va="center", color="white" if cm[i, j] > cm.max() / 2 else "black", fontsize=13)
    fig.tight_layout(); fig.savefig(os.path.join(a.out, "confusion_matrix.png"), dpi=160); plt.close(fig)
    pd.DataFrame(cm, index=[f"actual_{c}" for c in CLASSES], columns=[f"pred_{c}" for c in CLASSES]).to_csv(os.path.join(a.out, "confusion_matrix.csv"))

    imp = pd.Series(model.feature_importances_, index=FEATURES).sort_values()
    fig, ax = plt.subplots(figsize=(6.4, 3.8))
    imp.plot(kind="barh", ax=ax, color="#2f6f4f"); ax.set_title("Feature importance"); fig.tight_layout()
    fig.savefig(os.path.join(a.out, "feature_importance.png"), dpi=160); plt.close(fig)

    metrics = {"model_id": model_id, "synthetic_data": bool(synth), "rows_used": int(len(df)), "sessions": int(df.session.nunique()),
               "split_rows": {"train": len(tr), "val": len(va), "test": len(te)},
               "n_estimators": best_cfg[0], "max_depth": best_cfg[1], "total_nodes": int(nodes),
               "validation_accuracy": round(float(val_acc), 4), "test_accuracy": round(float(acc), 4),
               "grouped_cv_accuracy_mean": round(float(cv.mean()), 4),
               "per_class": {CLASSES[i]: {"precision": round(float(p[i]), 4), "recall": round(float(r[i]), 4),
                                          "f1": round(float(f[i]), 4), "support": int(sup[i])} for i in range(3)},
               "macro_f1": round(float(f.mean()), 4), "target_accuracy": TARGETS["accuracy"],
               "target_met": bool(acc >= TARGETS["accuracy"])}
    json.dump(metrics, open(os.path.join(a.out, "metrics.json"), "w"), indent=2)
    open(os.path.join(a.out, "classification_report.txt"), "w").write(
        classification_report(te.y, ypred, labels=[0, 1, 2], target_names=CLASSES, zero_division=0))

    L = []
    L.append("# StoreSense AI model evidence (auto-generated)\n")
    if synth:
        L.append("> **DEMO ONLY. This file was produced from SYNTHETIC data. It is NOT evidence of accuracy. Do not show it to judges.**\n")
    L += [f"- Model ID: `{model_id}`", f"- Date: {datetime.date.today()}",
          "- Algorithm: Random Forest (scikit-learn), soft voting, exported to C for the STM32F411",
          f"- Settings chosen on the validation set: {best_cfg[0]} trees, max depth {best_cfg[1]}, {nodes} nodes in total",
          f"- Data: {len(df)} usable records from {df.session.nunique()} separate sessions (sensor-fault rows removed)",
          "- Classes and labels: Normal / Warning / Critical, from the project thresholds (T<=25 C and RH<=60 % Normal; T>25 C or RH>60 % Warning; T>=30 C or RH>=70 % Critical)",
          f"- Inputs ({len(FEATURES)}): " + ", ".join(FEATURES), "",
          "## Split (whole sessions, so test sessions were never seen in training)", "",
          "| Split | Sessions | Records | Normal | Warning | Critical |", "|---|---|---|---|---|---|"]
    for name, d in (("Training", tr), ("Validation", va), ("Test", te)):
        L.append(f"| {name} | {d.session.nunique()} | {len(d)} | " + " | ".join(str(int((d.y == i).sum())) for i in range(3)) + " |")
    L += ["", "## Result on the test set", "", f"- Accuracy: **{acc*100:.1f} %** (target at least 80 %): " + ("PASS" if acc >= .8 else "FAIL"),
          f"- Validation accuracy: {val_acc*100:.1f} %", f"- Session-grouped cross-validation accuracy: {cv.mean()*100:.1f} % (+/- {cv.std()*100:.1f})", "",
          "| Class | Precision | Recall | F1 | Records |", "|---|---|---|---|---|"]
    for i, c in enumerate(CLASSES):
        L.append(f"| {c} | {p[i]:.3f} | {r[i]:.3f} | {f[i]:.3f} | {int(sup[i])} |")
    L += [f"| Macro average | {p.mean():.3f} | {r.mean():.3f} | {f.mean():.3f} | {int(sup.sum())} |", "",
          "Confusion matrix: `confusion_matrix.png` / `confusion_matrix.csv` (rows = actual, columns = predicted).", "",
          "## Read this before presenting", "",
          "The class labels are defined by temperature and humidity thresholds, and the model also receives the internal temperature and humidity.",
          "A high accuracy therefore shows that the model reproduces the threshold rule on data from new sessions, including sensor noise and trend inputs.",
          "It does not show that the thresholds are scientifically correct for stored food (the plan itself says they are prototype thresholds).",
          "The firmware also keeps the plain threshold rule as a safety floor: the final class is never lower than the rule.", ""]
    open(os.path.join(a.out, "ML_EVIDENCE.md"), "w").write("\n".join(L))
    print(f"Results written to {os.path.abspath(a.out)}")


if __name__ == "__main__":
    main()

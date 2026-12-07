"""
Flood model v2 - honest, imbalance-aware retraining.

Why v2 exists (findings on v1):
  * v1 champion (HistGradientBoosting) had precision = recall = F1 = 0 on 2023 and
    ROC-AUC 0.705: its 96.8% accuracy came from predicting "no flood" almost always.
  * v1's top features were month/day_of_year (seasonality), not hydrology.
  * Years 2016, 2017, 2021, 2024 contain ZERO recorded flood onsets, which points to gaps
    in the flood inventory rather than genuinely flood-free years. Treating them as
    negatives injects label noise, so v2 trains/evaluates only on years with recorded events.

What v2 does:
  * removes calendar features (month, day_of_year); keeps the physical is_monsoon flag
  * class-balanced logistic regression (best and most stable in leave-one-year-out tests)
  * leave-one-year-out CV over all valid years (a single test year is too fragile here)
  * compares against a naive baseline (rank by 7-day rainfall) and the other model families
  * calibrates the score on out-of-fold predictions and derives risk levels from OOF quantiles
  * stores per-feature coefficients so every prediction can be explained exactly
    (for a linear model, contribution_j = coef_j * standardised_x_j)

Run:  python ml/training/train_flood_v2.py
"""
import json
import warnings
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "processed" / "flood" / "flood_training_dataset.parquet"
OUT_DIRS = [ROOT / "ml" / "artifacts" / "flood", ROOT / "backend" / "app" / "intelligence" / "artifacts" / "flood"]

FEATURES = [
    "rain_1d", "rain_3d", "rain_7d", "rain_14d", "rain_30d", "rain_max_3d", "rain_max_7d",
    "rain_anomaly", "temp_mean", "temp_max", "humidity_mean", "wind_max", "is_monsoon",
    "discharge_mean", "discharge_max", "discharge_change_24h", "rwl_change_24h", "dfsi_score",
]
TARGET = "flood_next_72h"


def make_lr():
    return Pipeline([
        ("imp", SimpleImputer(strategy="median")),
        ("sc", StandardScaler()),
        ("clf", LogisticRegression(class_weight="balanced", C=0.3, max_iter=1000)),
    ])


def make_hgb():
    return Pipeline([("imp", SimpleImputer(strategy="median")),
                     ("clf", HistGradientBoostingClassifier(max_depth=4, learning_rate=0.05, max_iter=200,
                                                            class_weight="balanced", random_state=0))])


def make_rf():
    return Pipeline([("imp", SimpleImputer(strategy="median")),
                     ("clf", RandomForestClassifier(n_estimators=300, min_samples_leaf=20,
                                                    class_weight="balanced_subsample", n_jobs=-1, random_state=0))])


PHYSICAL = ["rain_1d", "rain_3d", "rain_7d", "rain_14d", "rain_30d", "rain_max_3d",
            "is_monsoon", "dfsi_score", "discharge_mean", "humidity_mean"]
PHYSICAL_MONO = [1, 1, 1, 1, 1, 1, 0, 1, 1, 1]


def make_hgb_physical():
    """Physically consistent model: more rain / river discharge can never lower the score."""
    return HistGradientBoostingClassifier(max_depth=3, max_iter=150, learning_rate=0.05,
                                          class_weight="balanced", monotonic_cst=PHYSICAL_MONO,
                                          min_samples_leaf=100, random_state=0)


def recall_at_top(y, s, frac):
    k = max(1, int(len(y) * frac))
    idx = np.argsort(-s)[:k]
    return float(np.asarray(y)[idx].sum() / max(1, np.asarray(y).sum()))


def main():
    df = pd.read_parquet(DATA)
    df["year"] = df["date"].dt.year
    pos_by_year = df.groupby("year")[TARGET].sum()
    valid_years = [int(y) for y, n in pos_by_year.items() if n > 0]
    dropped_years = [int(y) for y, n in pos_by_year.items() if n == 0]
    d = df[df["year"].isin(valid_years)].reset_index(drop=True)
    print(f"Valid years: {valid_years}  | dropped (no recorded onsets): {dropped_years}")
    print(f"Rows: {len(d)}  positives: {int(d[TARGET].sum())}  prevalence: {d[TARGET].mean():.3%}")

    candidates = {"Logistic_Regression_balanced": make_lr, "HistGradientBoosting_balanced": make_hgb,
                  "RandomForest_balanced": make_rf}
    cv = {}
    oof_lr = np.zeros(len(d))
    for name, ctor in candidates.items():
        per_year, oof = [], np.zeros(len(d))
        for yr in valid_years:
            tr, te = d["year"] != yr, d["year"] == yr
            m = ctor().fit(d.loc[tr, FEATURES], d.loc[tr, TARGET])
            p = m.predict_proba(d.loc[te, FEATURES])[:, 1]
            oof[te.values] = p
            y = d.loc[te, TARGET].values
            per_year.append({"year": yr, "roc_auc": float(roc_auc_score(y, p)),
                             "pr_auc": float(average_precision_score(y, p)),
                             "prevalence": float(y.mean()),
                             "recall_top10pct": recall_at_top(y, p, 0.10)})
        cv[name] = {"per_year": per_year,
                    "mean_roc_auc": float(np.mean([r["roc_auc"] for r in per_year])),
                    "mean_pr_auc": float(np.mean([r["pr_auc"] for r in per_year])),
                    "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in per_year]))}
        if name.startswith("Logistic"):
            oof_lr = oof
        print(f"{name:32s} AUC={cv[name]['mean_roc_auc']:.3f}  PR-AUC={cv[name]['mean_pr_auc']:.3f}  "
              f"recall@top10%={cv[name]['mean_recall_top10pct']:.2f}")

    # physically-constrained candidate (uses its own feature subset)
    per_year = []
    for yr in valid_years:
        tr, te = d["year"] != yr, d["year"] == yr
        m = make_hgb_physical().fit(d.loc[tr, PHYSICAL], d.loc[tr, TARGET])
        p = m.predict_proba(d.loc[te, PHYSICAL])[:, 1]
        y = d.loc[te, TARGET].values
        per_year.append({"year": yr, "roc_auc": float(roc_auc_score(y, p)),
                         "pr_auc": float(average_precision_score(y, p)),
                         "prevalence": float(y.mean()), "recall_top10pct": recall_at_top(y, p, 0.10)})
    cv["HGB_monotonic_physical_features"] = {
        "per_year": per_year, "mean_roc_auc": float(np.mean([r["roc_auc"] for r in per_year])),
        "mean_pr_auc": float(np.mean([r["pr_auc"] for r in per_year])),
        "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in per_year]))}
    r = cv["HGB_monotonic_physical_features"]
    print(f"{'HGB_monotonic_physical':32s} AUC={r['mean_roc_auc']:.3f}  PR-AUC={r['mean_pr_auc']:.3f}  "
          f"recall@top10%={r['mean_recall_top10pct']:.2f}  (random = 0.10)")

    base = []
    for yr in valid_years:
        t = d[d["year"] == yr]
        base.append({"year": yr, "roc_auc": float(roc_auc_score(t[TARGET], t["rain_7d"])),
                     "pr_auc": float(average_precision_score(t[TARGET], t["rain_7d"])),
                     "recall_top10pct": recall_at_top(t[TARGET].values, t["rain_7d"].values, 0.10)})
    cv["Baseline_rank_by_rain_7d"] = {"per_year": base,
                                      "mean_roc_auc": float(np.mean([r["roc_auc"] for r in base])),
                                      "mean_pr_auc": float(np.mean([r["pr_auc"] for r in base])),
                                      "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in base]))}

    champion = "Logistic_Regression_balanced"  # best mean AUC and most stable across years
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0).fit(oof_lr, d[TARGET].values)
    q90, q98 = float(np.quantile(oof_lr, 0.90)), float(np.quantile(oof_lr, 0.98))
    y_all = d[TARGET].values
    lvl = {
        "MODERATE_or_above": {"score_threshold": q90, "flagged_share": 0.10,
                              "recall": float(y_all[oof_lr >= q90].sum() / y_all.sum())},
        "HIGH": {"score_threshold": q98, "flagged_share": 0.02,
                 "recall": float(y_all[oof_lr >= q98].sum() / y_all.sum())},
    }

    final = make_lr().fit(d[FEATURES], d[TARGET])
    coefs = dict(zip(FEATURES, final.named_steps["clf"].coef_[0].tolist()))
    artifact = {"pipeline": final, "calibrator": iso, "feature_columns": FEATURES,
                "feature_medians": d[FEATURES].median().to_dict(),
                "coefficients": coefs}
    meta = {
        "model_name": "indicative_flood_risk_predictor", "model_version": "v2.0.0",
        "algorithm": "Logistic_Regression_balanced + isotonic calibration",
        "prediction_horizon_hours": 72, "target": TARGET,
        "trained_date": datetime.now(timezone.utc).isoformat(),
        "validation": "leave-one-year-out over years with recorded flood onsets",
        "valid_years": valid_years, "dropped_years_no_events": dropped_years,
        "prevalence": float(d[TARGET].mean()), "n_rows": int(len(d)), "n_positives": int(d[TARGET].sum()),
        "feature_columns": FEATURES, "removed_features_vs_v1": ["month", "day_of_year"],
        "cv_results": cv, "champion": champion, "risk_levels_from_oof": lvl,
        "coefficients": coefs,
        "ml_role": "seasonal/climatological susceptibility ranking. Rainfall-driven escalation is handled by "
                   "the IMD rule engine; the served risk level is max(ML level, rule level).",
        "key_finding": "Physically-constrained models (monotonic in rainfall) score near chance on this label set "
                       "(recall@top10% ~ random). The logistic model's lift comes largely from climatology proxies "
                       "(monsoon flag, temperature, humidity), so it must not be used alone for rainfall-driven alerts.",
        "limitations": [
            "Positive labels are sparse (~0.3%) and the flood inventory has multi-year gaps, so absolute PR-AUC stays low.",
            "Use as a ranking / early-warning triage aid, not as a precise probability of flooding.",
            "Live inference derives 7/14/30-day rainfall from 24h/72h observations (approximation), flagged in output.",
            "Trained on Punjab districts only; do not apply to other regions without retraining.",
        ],
        "disclaimer": "Indicative statistical risk, not an official warning.",
    }
    for out in OUT_DIRS:
        out.mkdir(parents=True, exist_ok=True)
        joblib.dump(artifact, out / "flood_model_v2.joblib")
        (out / "flood_model_v2_metadata.json").write_text(json.dumps(meta, indent=2))
    b = cv["Baseline_rank_by_rain_7d"]
    print(f"{'Baseline rain_7d':32s} AUC={b['mean_roc_auc']:.3f}  PR-AUC={b['mean_pr_auc']:.3f}  "
          f"recall@top10%={b['mean_recall_top10pct']:.2f}")
    print("\nChampion:", champion)
    print("OOF operating points:", json.dumps(lvl, indent=2))
    print("Saved v2 artifacts to:", [str(o) for o in OUT_DIRS])


if __name__ == "__main__":
    main()

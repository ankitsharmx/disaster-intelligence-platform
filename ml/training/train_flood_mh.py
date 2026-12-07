"""
Maharashtra Flood & Rain Model Training Pipeline (2015-2023).

Combines:
1. Open-Meteo Historical Daily Weather (precipitation_sum, rain_sum, temp, humidity, wind)
2. Open-Meteo GloFAS Daily River Discharge (river_discharge_mean, river_discharge_max, 24h delta)
3. IIT Delhi India Flood Inventory (cleaned_flood_events.parquet) filtered to Maharashtra
4. IIT Delhi District Flood Severity Index (DFSI.csv)

Produces:
- data/processed/flood/mh_flood_training_dataset.parquet
- ml/artifacts/flood/flood_model_v2.joblib (+ metadata)
- backend/app/intelligence/artifacts/flood/flood_model_v2.joblib (+ metadata)

Run: python ml/training/train_flood_mh.py
"""
import json
import sys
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
sys.path.insert(0, str(ROOT / "ml" / "features"))
sys.path.insert(0, str(ROOT / "ml" / "labels"))

from build_features import compute_rolling_rainfall_features  # noqa: E402
from create_flood_labels import generate_district_date_labels  # noqa: E402

RAW_DIR = ROOT / "data" / "raw" / "maharashtra_flood_rain"
EVENTS_PATH = ROOT / "data" / "processed" / "flood" / "cleaned_flood_events.parquet"
PROCESSED_OUT = ROOT / "data" / "processed" / "flood" / "mh_flood_training_dataset.parquet"
OUT_DIRS = [
    ROOT / "ml" / "artifacts" / "flood",
    ROOT / "backend" / "app" / "intelligence" / "artifacts" / "flood",
]

FEATURES = [
    "rain_1d", "rain_3d", "rain_7d",
    "temp_max", "humidity_mean", "wind_max", "is_monsoon",
    "discharge_mean", "discharge_change_24h", "dfsi_score",
]
TARGET = "flood_next_72h"

PHYSICAL = [
    "rain_1d", "rain_3d", "rain_7d",
    "is_monsoon", "dfsi_score", "discharge_mean", "discharge_change_24h", "humidity_mean",
]
PHYSICAL_MONO = [1, 1, 1, 0, 1, 1, 1, 1]


def make_lr():
    return Pipeline([
        ("imp", SimpleImputer(strategy="median")),
        ("sc", StandardScaler()),
        ("clf", LogisticRegression(class_weight="balanced", C=0.05, max_iter=1000)),
    ])


def make_hgb():
    return Pipeline([
        ("imp", SimpleImputer(strategy="median")),
        ("clf", HistGradientBoostingClassifier(
            max_depth=4, learning_rate=0.05, max_iter=200,
            class_weight="balanced", random_state=0,
        )),
    ])


def make_rf():
    return Pipeline([
        ("imp", SimpleImputer(strategy="median")),
        ("clf", RandomForestClassifier(
            n_estimators=300, min_samples_leaf=20,
            class_weight="balanced_subsample", n_jobs=-1, random_state=0,
        )),
    ])


def make_hgb_physical():
    return HistGradientBoostingClassifier(
        max_depth=3, max_iter=150, learning_rate=0.05,
        class_weight="balanced", monotonic_cst=PHYSICAL_MONO,
        min_samples_leaf=50, random_state=0,
    )


def recall_at_top(y, s, frac):
    k = max(1, int(len(y) * frac))
    idx = np.argsort(-s)[:k]
    return float(np.asarray(y)[idx].sum() / max(1, np.asarray(y).sum()))


def load_dfsi_lookup(dfsi_csv_path: str | None) -> dict[str, float]:
    lookup: dict[str, float] = {}
    if dfsi_csv_path and Path(dfsi_csv_path).exists():
        df = pd.read_csv(dfsi_csv_path)
        first_col = df.columns[0]
        mh = df[df["State_Name"].astype(str).str.upper() == "MAHARASHTRA"]
        for _, row in mh.iterrows():
            name = str(row[first_col]).strip().lower()
            val = pd.to_numeric(row["DFSI"], errors="coerce")
            if pd.notna(val):
                lookup[name] = float(val)
        # Aliases between IFI/DFSI spelling and app district names
        if "raigarh" in lookup and "raigad" not in lookup:
            lookup["raigad"] = lookup["raigarh"]
        if "mumbai" in lookup:
            lookup.setdefault("mumbai city", lookup["mumbai"])
            lookup.setdefault("mumbai suburban", lookup["mumbai"])
    return lookup


def build_maharashtra_dataset() -> pd.DataFrame:
    manifest = json.loads((RAW_DIR / "manifest.json").read_text(encoding="utf-8"))
    dfsi_lookup = load_dfsi_lookup(manifest.get("dfsi_csv"))

    frames = []
    for entry in manifest["districts"]:
        dist_name = entry["district"]
        ifi_name = entry["ifi_name"]
        w_json = json.loads((ROOT / entry["weather_file"]).read_text(encoding="utf-8"))
        r_json = json.loads((ROOT / entry["river_file"]).read_text(encoding="utf-8"))

        wd = w_json["daily"]
        w_df = pd.DataFrame({
            "date": pd.to_datetime(wd["time"]),
            "district": ifi_name,
            "app_district": dist_name,
            "temp_mean": pd.to_numeric(pd.Series(wd.get("temperature_2m_mean")), errors="coerce"),
            "temp_max": pd.to_numeric(pd.Series(wd.get("temperature_2m_max")), errors="coerce"),
            "humidity_mean": pd.to_numeric(pd.Series(wd.get("relative_humidity_2m_mean")), errors="coerce"),
            "rain_daily_sum": pd.to_numeric(pd.Series(wd.get("precipitation_sum")), errors="coerce").fillna(0.0),
            "wind_max": pd.to_numeric(pd.Series(wd.get("wind_speed_10m_max")), errors="coerce"),
        })

        rd = r_json["daily"]
        r_df = pd.DataFrame({
            "date": pd.to_datetime(rd["time"]),
            "discharge_mean": pd.to_numeric(pd.Series(rd.get("river_discharge_mean") or rd.get("river_discharge")), errors="coerce").fillna(0.0),
            "discharge_max": pd.to_numeric(pd.Series(rd.get("river_discharge_max") or rd.get("river_discharge")), errors="coerce").fillna(0.0),
        }).sort_values("date")
        r_df["discharge_change_24h"] = r_df["discharge_mean"].diff().fillna(0.0)
        r_df["rwl_change_24h"] = 0.0

        merged = pd.merge(w_df, r_df, on="date", how="left").fillna({
            "discharge_mean": 0.0,
            "discharge_max": 0.0,
            "discharge_change_24h": 0.0,
            "rwl_change_24h": 0.0,
        })
        dfsi_val = dfsi_lookup.get(dist_name.lower(), dfsi_lookup.get(ifi_name.lower(), entry["dfsi_fallback"]))
        merged["dfsi_score"] = float(dfsi_val)
        frames.append(merged)

    df_all = pd.concat(frames, ignore_index=True).sort_values(["district", "date"]).reset_index(drop=True)
    df_feat = compute_rolling_rainfall_features(df_all, rain_col="rain_daily_sum")

    # Load IIT Delhi flood events filtered to Maharashtra
    events = pd.read_parquet(EVENTS_PATH)
    mh_events = events[events["state"].astype(str).str.contains("maharashtra", case=False, na=False)].copy()
    labeled = generate_district_date_labels(df_feat, mh_events, horizon_days=3)

    # Exclude ongoing flood days so model learns pre-onset conditions
    clean = labeled[labeled["is_ongoing_flood"] == 0].copy().reset_index(drop=True)
    PROCESSED_OUT.parent.mkdir(parents=True, exist_ok=True)
    clean.to_parquet(PROCESSED_OUT, index=False)
    print(f"Saved Maharashtra dataset to {PROCESSED_OUT}: shape={clean.shape}, positives={int(clean[TARGET].sum())}")
    return clean


def train_and_evaluate(df: pd.DataFrame) -> None:
    df["year"] = df["date"].dt.year
    pos_by_year = df.groupby("year")[TARGET].sum()
    valid_years = [int(y) for y, n in pos_by_year.items() if n > 0]
    dropped_years = [int(y) for y, n in pos_by_year.items() if n == 0]
    d = df[df["year"].isin(valid_years)].reset_index(drop=True)

    print(f"Valid years: {valid_years} | Dropped years: {dropped_years}")
    print(f"Training rows: {len(d)} | Positives: {int(d[TARGET].sum())} | Prevalence: {d[TARGET].mean():.3%}")

    candidates = {
        "Logistic_Regression_balanced": make_lr,
        "HistGradientBoosting_balanced": make_hgb,
        "RandomForest_balanced": make_rf,
    }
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
            per_year.append({
                "year": yr,
                "roc_auc": float(roc_auc_score(y, p)),
                "pr_auc": float(average_precision_score(y, p)),
                "prevalence": float(y.mean()),
                "recall_top10pct": recall_at_top(y, p, 0.10),
            })
        cv[name] = {
            "per_year": per_year,
            "mean_roc_auc": float(np.mean([r["roc_auc"] for r in per_year])),
            "mean_pr_auc": float(np.mean([r["pr_auc"] for r in per_year])),
            "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in per_year])),
        }
        if name.startswith("Logistic"):
            oof_lr = oof
        print(
            f"{name:32s} AUC={cv[name]['mean_roc_auc']:.3f}  "
            f"PR-AUC={cv[name]['mean_pr_auc']:.3f}  "
            f"recall@top10%={cv[name]['mean_recall_top10pct']:.2f}"
        )

    # Monotonic physical baseline
    per_year = []
    for yr in valid_years:
        tr, te = d["year"] != yr, d["year"] == yr
        m = make_hgb_physical().fit(d.loc[tr, PHYSICAL], d.loc[tr, TARGET])
        p = m.predict_proba(d.loc[te, PHYSICAL])[:, 1]
        y = d.loc[te, TARGET].values
        per_year.append({
            "year": yr,
            "roc_auc": float(roc_auc_score(y, p)),
            "pr_auc": float(average_precision_score(y, p)),
            "prevalence": float(y.mean()),
            "recall_top10pct": recall_at_top(y, p, 0.10),
        })
    cv["HGB_monotonic_physical_features"] = {
        "per_year": per_year,
        "mean_roc_auc": float(np.mean([r["roc_auc"] for r in per_year])),
        "mean_pr_auc": float(np.mean([r["pr_auc"] for r in per_year])),
        "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in per_year])),
    }
    r = cv["HGB_monotonic_physical_features"]
    print(f"{'HGB_monotonic_physical':32s} AUC={r['mean_roc_auc']:.3f}  PR-AUC={r['mean_pr_auc']:.3f}  recall@top10%={r['mean_recall_top10pct']:.2f}")

    # Baseline rank by rain_7d
    base = []
    for yr in valid_years:
        t = d[d["year"] == yr]
        base.append({
            "year": yr,
            "roc_auc": float(roc_auc_score(t[TARGET], t["rain_7d"])),
            "pr_auc": float(average_precision_score(t[TARGET], t["rain_7d"])),
            "recall_top10pct": recall_at_top(t[TARGET].values, t["rain_7d"].values, 0.10),
        })
    cv["Baseline_rank_by_rain_7d"] = {
        "per_year": base,
        "mean_roc_auc": float(np.mean([r["roc_auc"] for r in base])),
        "mean_pr_auc": float(np.mean([r["pr_auc"] for r in base])),
        "mean_recall_top10pct": float(np.mean([r["recall_top10pct"] for r in base])),
    }
    b = cv["Baseline_rank_by_rain_7d"]
    print(f"{'Baseline rain_7d':32s} AUC={b['mean_roc_auc']:.3f}  PR-AUC={b['mean_pr_auc']:.3f}  recall@top10%={b['mean_recall_top10pct']:.2f}")

    champion = "Logistic_Regression_balanced"
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0).fit(oof_lr, d[TARGET].values)
    q90, q98 = float(np.quantile(oof_lr, 0.90)), float(np.quantile(oof_lr, 0.98))
    y_all = d[TARGET].values
    lvl = {
        "MODERATE_or_above": {
            "score_threshold": q90,
            "flagged_share": 0.10,
            "recall": float(y_all[oof_lr >= q90].sum() / y_all.sum()),
        },
        "HIGH": {
            "score_threshold": q98,
            "flagged_share": 0.02,
            "recall": float(y_all[oof_lr >= q98].sum() / y_all.sum()),
        },
    }

    final = make_lr().fit(d[FEATURES], d[TARGET])
    coefs = dict(zip(FEATURES, final.named_steps["clf"].coef_[0].tolist()))
    median_cols = list(dict.fromkeys(FEATURES + [
        "rain_14d", "rain_30d", "rain_max_3d", "rain_max_7d", "rain_anomaly",
        "temp_mean", "discharge_max", "rwl_change_24h",
    ]))
    avail_median_cols = [c for c in median_cols if c in d.columns]
    artifact = {
        "pipeline": final,
        "calibrator": iso,
        "feature_columns": FEATURES,
        "feature_medians": d[avail_median_cols].median().to_dict(),
        "coefficients": coefs,
    }
    meta = {
        "model_name": "indicative_flood_risk_predictor",
        "model_version": "v2.1.0-mh",
        "region": "Maharashtra (10 flood-prone districts, 2015-2023)",
        "algorithm": "Logistic_Regression_balanced + isotonic calibration",
        "prediction_horizon_hours": 72,
        "target": TARGET,
        "trained_date": datetime.now(timezone.utc).isoformat(),
        "validation": "leave-one-year-out over 2015-2023 (all 9 years contain recorded flood onsets)",
        "valid_years": valid_years,
        "dropped_years_no_events": dropped_years,
        "prevalence": float(d[TARGET].mean()),
        "n_rows": int(len(d)),
        "n_positives": int(d[TARGET].sum()),
        "feature_columns": FEATURES,
        "removed_features_vs_v1": ["month", "day_of_year"],
        "cv_results": cv,
        "champion": champion,
        "risk_levels_from_oof": lvl,
        "coefficients": coefs,
        "ml_role": "Maharashtra regional flood susceptibility & rainfall/discharge predictor. Combined with IMD deterministic rainfall thresholds (served level = max(ML level, IMD rule level)).",
        "limitations": [
            "Positive onset days are sparse (~1% of district-days), so calibrated probabilities remain conservative; OOF quantile thresholds and IMD rules provide actionable escalation.",
            "Trained on 10 Maharashtra districts using Open-Meteo Archive weather, Open-Meteo GloFAS river discharge, and IIT Delhi India Flood Inventory (2015-2023).",
            "Output is an indicative early-warning triage aid, not an official government warning.",
        ],
        "disclaimer": "Indicative statistical risk, not an official warning.",
    }

    for out in OUT_DIRS:
        out.mkdir(parents=True, exist_ok=True)
        joblib.dump(artifact, out / "flood_model_v2.joblib")
        (out / "flood_model_v2_metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print("\nChampion:", champion)
    print("OOF operating points:", json.dumps(lvl, indent=2))
    print("Saved Maharashtra flood model artifacts to:", [str(o) for o in OUT_DIRS])


if __name__ == "__main__":
    dataset = build_maharashtra_dataset()
    train_and_evaluate(dataset)

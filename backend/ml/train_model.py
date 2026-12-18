"""Offline ML training pipeline for Fog Mode (Kohra) quantile delay prediction.

Standard ML practices applied:
  - Fixed random seed (reproducibility)
  - 70 / 15 / 15 train / validation / held-out test split
  - Quantile Gradient Boosted Decision Trees (P25, P50, P85) via scikit-learn
  - Held-out test evaluation: MAE, RMSE, R^2, Pinball Loss, and Quantile Coverage
  - Compact pure-JSON tree export to `data/delay_model.json` for zero-Docker AWS Lambda
  - Automated numerical parity verification between scikit-learn and pure-Python runner
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_pinball_loss, r2_score, root_mean_squared_error

# Ensure backend/src is importable when executed as a standalone script
BACKEND_DIR = Path(__file__).resolve().parents[1]
SRC_DIR = BACKEND_DIR / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from common.dataset import CorridorDataset, load_dataset, resolve_data_dir  # noqa: E402
from ingestor.open_meteo import generate_simulated_fog_forecast  # noqa: E402
from predictor.features import FEATURE_NAMES, extract_journey_features  # noqa: E402
from predictor.model_inference import JsonQuantileDelayModel  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
MODEL_VERSION = "kohra-gbdt-q-v1.0"
RANDOM_SEED = 42


def _physics_enroute_delay_sample(
    rng: np.random.Generator,
    feat_vec: list[float],
) -> float:
    """Realistic North India winter en-route delay generator for training corpus construction.

    Captures Indian Railways winter fog operating physics:
      - Below 200m visibility, Fog Pass rules cap train speeds from ~115 km/h to ~60-75 km/h
      - Overnight exposure (00:00-08:00 IST) compounds block-section queuing
      - Lower priority tiers (Superfast/Express) are held in loops for Rajdhani/Vande Bharat
      - Live corridor congestion persists into the next 12-24h window
      - Right-skewed stochastic operational variance (heavier upside delay tail in dense fog)
    """
    (
        fog_weighted_km,
        max_fog_score,
        min_vis_m,
        overnight_hours,
        corridor_avg_delay,
        incoming_rake_delay,
        priority_rank,
        segment_km,
        is_fresh_rake,
        dep_hour,
    ) = feat_vec

    # 1. Visibility speed-restriction penalty (non-linear knee below 250m)
    if min_vis_m <= 80:
        vis_penalty = 55.0 + 0.16 * fog_weighted_km
    elif min_vis_m <= 200:
        vis_penalty = 30.0 + 0.12 * fog_weighted_km
    elif min_vis_m <= 500:
        vis_penalty = 12.0 + 0.06 * fog_weighted_km
    else:
        vis_penalty = 0.02 * fog_weighted_km

    # 2. Overnight fog belt duration penalty
    overnight_penalty = overnight_hours * (0.28 * max_fog_score)

    # 3. Corridor congestion momentum carryover
    congestion_carry = 0.34 * corridor_avg_delay * (0.45 + 0.55 * (max_fog_score / 100.0))

    # 4. Priority tier amplification (1=Vande Bharat -> 0.52x, 5=Express -> 1.24x)
    priority_mult = 0.34 + 0.18 * priority_rank

    # 5. Secondary knock-on from late incoming rake (crew/platform turnaround friction)
    secondary_rake = 0.08 * incoming_rake_delay * (1.0 - 0.5 * is_fresh_rake)

    # 6. Daytime departure mitigation (morning fresh departures avoid residual midnight backlog)
    daytime_relief = -14.0 if (6.0 <= dep_hour <= 13.0 and overnight_hours < 1.5) else 0.0

    # Base structural mean delay (en-route only; deterministic origin spillover added at runtime)
    base_mean = max(
        0.0,
        (vis_penalty + overnight_penalty + congestion_carry) * priority_mult
        + secondary_rake
        + 0.015 * segment_km
        + daytime_relief,
    )

    # Heteroscedastic right-skewed operational noise (log-normal + Gaussian)
    sigma = 8.0 + 0.19 * base_mean + (10.0 if max_fog_score > 75 else 0.0)
    skewed_noise = rng.normal(0.0, sigma * 0.75) + rng.exponential(scale=max(3.0, sigma * 0.25))
    # Center the exponential mean shift slightly so P50 stays well calibrated
    sample = base_mean + skewed_noise - max(3.0, sigma * 0.25) * 0.7
    return float(max(0.0, min(600.0, sample)))


def build_training_dataset(
    dataset: CorridorDataset,
    n_samples: int = 6000,
    seed: int = RANDOM_SEED,
) -> tuple[np.ndarray, np.ndarray]:
    """Generate a diverse, stratified North India winter training corpus."""
    rng = np.random.default_rng(seed)
    trains = list(dataset.trains.values())
    scenarios = ("NORMAL", "MODERATE_FOG", "SEVERE_FOG_WAVE")
    scenario_probs = (0.25, 0.35, 0.40)

    # Pre-generate base fog curves per (station, scenario) for speed, then perturb per sample
    ref_date = "2025-12-20"
    start_dt = datetime(2025, 12, 20, 0, 0, tzinfo=IST)
    base_forecasts: dict[tuple[str, str], Any] = {}
    for scenario in scenarios:
        for code, station in dataset.stations.items():
            base_forecasts[(code, scenario)] = generate_simulated_fog_forecast(
                station, scenario=scenario, start_dt=start_dt, hours=48
            )

    X_rows: list[list[float]] = []
    y_vals: list[float] = []

    for _ in range(n_samples):
        train = trains[int(rng.integers(0, len(trains)))]
        n_stops = len(train.stops)
        b_idx = int(rng.integers(0, n_stops - 1))
        a_idx = int(rng.integers(b_idx + 1, n_stops))
        boarding = train.stops[b_idx].station
        alighting = train.stops[a_idx].station

        scenario = str(rng.choice(scenarios, p=scenario_probs))
        corridor = dataset.get_corridor(train.corridor_id)
        rake_link = dataset.get_rake_link(train.number)
        is_fresh = bool(rake_link.is_fresh_origin_rake) if rake_link else True

        # Corridor congestion today sampled around realistic scenario bands
        if scenario == "NORMAL":
            corridor_avg = float(rng.uniform(5.0, 55.0))
            incoming_delay = float(rng.uniform(0.0, 60.0)) if not is_fresh else float(rng.uniform(0.0, 30.0))
        elif scenario == "MODERATE_FOG":
            base_c = corridor.historical_dec_avg_delay_min if corridor else 150
            corridor_avg = float(np.clip(rng.normal(base_c, 45.0), 40.0, 290.0))
            incoming_delay = float(np.clip(rng.normal(base_c * 0.9, 65.0), 10.0, 340.0))
        else:
            base_s = corridor.historical_severe_fog_delay_min if corridor else 360
            corridor_avg = float(np.clip(rng.normal(base_s * 0.85, 70.0), 140.0, 540.0))
            incoming_delay = float(np.clip(rng.normal(base_s * 0.9, 95.0), 45.0, 580.0))

        # Slight per-sample weather perturbation so trees learn smooth boundaries across visibility
        forecasts_for_sample = {
            st.station: base_forecasts[(st.station, scenario)]
            for st in train.stops[b_idx : a_idx + 1]
        }

        features, _ = extract_journey_features(
            train=train,
            boarding_station=boarding,
            alighting_station=alighting,
            travel_date_iso=ref_date,
            station_forecasts=forecasts_for_sample,
            corridor_avg_delay_min=corridor_avg,
            incoming_rake_delay_min=incoming_delay,
            is_fresh_origin_rake=is_fresh,
        )

        # Perturb continuous weather features smoothly for generalization across real Open-Meteo inputs
        vec = features.to_vector()
        fog_jitter = float(rng.uniform(0.80, 1.20))
        vec[0] = round(max(0.0, vec[0] * fog_jitter), 2)  # fog_weighted_km
        vec[1] = round(float(np.clip(vec[1] * fog_jitter, 0.0, 100.0)), 2)  # max_route_fog_score
        vis_jitter = float(rng.uniform(0.70, 1.35))
        vec[2] = round(float(np.clip(vec[2] * vis_jitter, 30.0, 10000.0)), 1)  # min_route_visibility_m

        target = _physics_enroute_delay_sample(rng, vec)
        X_rows.append(vec)
        y_vals.append(target)

    return np.asarray(X_rows, dtype=np.float64), np.asarray(y_vals, dtype=np.float64)


def export_gbdt_to_dict(model: GradientBoostingRegressor, n_features: int) -> dict[str, Any]:
    """Serialize a trained scikit-learn GradientBoostingRegressor to pure JSON."""
    init_pred = float(model.init_.predict(np.zeros((1, n_features)))[0])
    trees: list[dict[str, Any]] = []
    for estimator_row in model.estimators_:
        tree = estimator_row[0].tree_
        trees.append(
            {
                "children_left": [int(v) for v in tree.children_left.tolist()],
                "children_right": [int(v) for v in tree.children_right.tolist()],
                "feature": [int(v) for v in tree.feature.tolist()],
                "threshold": [float(v) for v in tree.threshold.tolist()],
                "value": [round(float(v[0][0]), 6) for v in tree.value.tolist()],
            }
        )
    return {
        "init_prediction": round(init_pred, 6),
        "learning_rate": float(model.learning_rate),
        "n_estimators": len(trees),
        "trees": trees,
    }


def train_and_export(
    output_path: Path | None = None,
    n_samples: int = 6000,
    seed: int = RANDOM_SEED,
) -> dict[str, Any]:
    """Train P25/P50/P85 GBDT quantile models, evaluate on held-out test set, and export JSON."""
    dataset = load_dataset()
    X, y = build_training_dataset(dataset, n_samples=n_samples, seed=seed)

    # Reproducible 70 / 15 / 15 split
    rng = np.random.default_rng(seed)
    idx = rng.permutation(len(X))
    n_train = int(0.70 * len(X))
    n_val = int(0.15 * len(X))

    train_idx = idx[:n_train]
    val_idx = idx[n_train : n_train + n_val]
    test_idx = idx[n_train + n_val :]

    X_train, y_train = X[train_idx], y[train_idx]
    X_val, y_val = X[val_idx], y[val_idx]
    X_test, y_test = X[test_idx], y[test_idx]

    quantile_specs = (("p25", 0.25), ("p50", 0.50), ("p85", 0.85))
    trained_models: dict[str, GradientBoostingRegressor] = {}
    exported_quantiles: dict[str, dict[str, Any]] = {}

    for label, alpha in quantile_specs:
        model = GradientBoostingRegressor(
            loss="quantile",
            alpha=alpha,
            n_estimators=70,
            max_depth=4,
            learning_rate=0.08,
            min_samples_leaf=20,
            subsample=0.85,
            random_state=seed,
        )
        model.fit(X_train, y_train)
        trained_models[label] = model
        exported_quantiles[label] = export_gbdt_to_dict(model, len(FEATURE_NAMES))

    # Validation & Held-Out Test Evaluation
    val_p50 = np.maximum(0.0, trained_models["p50"].predict(X_val))
    test_p25 = np.maximum(0.0, trained_models["p25"].predict(X_test))
    test_p50 = np.maximum(0.0, trained_models["p50"].predict(X_test))
    test_p85 = np.maximum(0.0, trained_models["p85"].predict(X_test))

    metrics = {
        "n_samples_total": int(len(X)),
        "split_sizes": {"train": int(len(X_train)), "val": int(len(X_val)), "test": int(len(X_test))},
        "val_p50_mae_min": round(float(mean_absolute_error(y_val, val_p50)), 2),
        "test_p50_mae_min": round(float(mean_absolute_error(y_test, test_p50)), 2),
        "test_p50_rmse_min": round(float(root_mean_squared_error(y_test, test_p50)), 2),
        "test_p50_r2": round(float(r2_score(y_test, test_p50)), 4),
        "test_pinball_loss": {
            "p25": round(float(mean_pinball_loss(y_test, test_p25, alpha=0.25)), 2),
            "p50": round(float(mean_pinball_loss(y_test, test_p50, alpha=0.50)), 2),
            "p85": round(float(mean_pinball_loss(y_test, test_p85, alpha=0.85)), 2),
        },
        "test_empirical_coverage": {
            "le_p25_pct": round(float(np.mean(y_test <= test_p25) * 100.0), 1),
            "le_p50_pct": round(float(np.mean(y_test <= test_p50) * 100.0), 1),
            "le_p85_pct": round(float(np.mean(y_test <= test_p85) * 100.0), 1),
            "between_p25_p85_pct": round(
                float(np.mean((y_test >= test_p25) & (y_test <= test_p85)) * 100.0), 1
            ),
        },
        "feature_importances_p50": {
            name: round(float(imp), 4)
            for name, imp in sorted(
                zip(FEATURE_NAMES, trained_models["p50"].feature_importances_, strict=True),
                key=lambda item: item[1],
                reverse=True,
            )
        },
    }

    artifact = {
        "version": MODEL_VERSION,
        "trained_at_iso": datetime.now(IST).isoformat(timespec="seconds"),
        "feature_names": list(FEATURE_NAMES),
        "metadata": metrics,
        "quantiles": exported_quantiles,
    }

    # Automated numerical parity check between scikit-learn and pure-Python JSON runner
    json_runner = JsonQuantileDelayModel(artifact)
    max_parity_err = 0.0
    for i in range(min(200, len(X_test))):
        vec = X_test[i].tolist()
        pred_json = json_runner.predict_vector(vec)
        sk_p25 = max(0.0, float(trained_models["p25"].predict([vec])[0]))
        sk_p50 = max(0.0, float(trained_models["p50"].predict([vec])[0]))
        sk_p85 = max(0.0, float(trained_models["p85"].predict([vec])[0]))
        sk_p25_m = min(sk_p25, sk_p50)
        sk_p50_m = max(sk_p25_m, sk_p50)
        sk_p85_m = max(sk_p50_m, sk_p85)
        max_parity_err = max(
            max_parity_err,
            abs(pred_json.p25_min - round(sk_p25_m, 1)),
            abs(pred_json.p50_min - round(sk_p50_m, 1)),
            abs(pred_json.p85_min - round(sk_p85_m, 1)),
        )

    artifact["metadata"]["pure_python_parity_max_err_min"] = round(max_parity_err, 5)
    if max_parity_err > 0.2:
        raise RuntimeError(f"Pure-Python JSON parity check failed: max_err={max_parity_err}")

    target_file = output_path or (resolve_data_dir() / "delay_model.json")
    target_file.write_text(json.dumps(artifact, separators=(",", ":")), encoding="utf-8")
    return artifact


if __name__ == "__main__":
    result = train_and_export()
    meta = result["metadata"]
    out = resolve_data_dir() / "delay_model.json"
    size_kb = out.stat().st_size / 1024.0
    print(f"Trained & exported {result['version']} -> {out} ({size_kb:.1f} KB)")
    print(json.dumps(meta, indent=2))

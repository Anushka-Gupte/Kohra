"""Pure-Python JSON Decision-Tree Ensemble runner for zero-Docker AWS Lambda inference.

Executes scikit-learn GradientBoostingRegressor quantile ensembles (P25, P50, P85)
exported to JSON with <1e-4 numerical parity and zero native C/NumPy dependencies.
"""

from __future__ import annotations

import json
import struct
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from common.dataset import resolve_data_dir
from predictor.features import FEATURE_NAMES, DelayFeatures


@dataclass(frozen=True)
class QuantilePrediction:
    """Predicted en-route delay quantiles in minutes."""

    p25_min: float
    p50_min: float
    p85_min: float
    model_version: str


def _to_float32(val: float) -> float:
    """Match scikit-learn's internal float32 split comparison using stdlib struct."""
    return struct.unpack("f", struct.pack("f", float(val)))[0]


def _predict_single_tree(tree: dict[str, Any], x32: list[float]) -> float:
    """Traverse a single exported CART regression tree."""
    children_left: list[int] = tree["children_left"]
    children_right: list[int] = tree["children_right"]
    feature: list[int] = tree["feature"]
    threshold: list[float] = tree["threshold"]
    value: list[float] = tree["value"]

    node = 0
    while children_left[node] != -1:
        feat_idx = feature[node]
        if x32[feat_idx] <= threshold[node]:
            node = children_left[node]
        else:
            node = children_right[node]
    return float(value[node])


def _predict_gbdt(model_spec: dict[str, Any], x32: list[float]) -> float:
    """Evaluate an exported scikit-learn GradientBoostingRegressor."""
    pred = float(model_spec["init_prediction"])
    lr = float(model_spec["learning_rate"])
    for tree in model_spec["trees"]:
        pred += lr * _predict_single_tree(tree, x32)
    return pred


class JsonQuantileDelayModel:
    """Pure-Python runtime wrapper for exported P25/P50/P85 GBDT quantile models."""

    def __init__(self, artifact: dict[str, Any]) -> None:
        feature_names = tuple(artifact.get("feature_names", ()))
        if feature_names != FEATURE_NAMES:
            raise ValueError(
                f"Model feature mismatch: expected {FEATURE_NAMES}, got {feature_names}"
            )
        self.version: str = str(artifact.get("version", "unknown"))
        self.metadata: dict[str, Any] = dict(artifact.get("metadata", {}))
        self._quantiles: dict[str, dict[str, Any]] = artifact["quantiles"]
        for q in ("p25", "p50", "p85"):
            if q not in self._quantiles:
                raise ValueError(f"Model artifact missing quantile '{q}'")

    @classmethod
    def from_file(cls, path: str | Path) -> JsonQuantileDelayModel:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(raw)

    def predict_vector(self, x: list[float]) -> QuantilePrediction:
        if len(x) != len(FEATURE_NAMES):
            raise ValueError(f"Expected {len(FEATURE_NAMES)} features, got {len(x)}")
        x32 = [_to_float32(v) for v in x]
        raw_p25 = max(0.0, _predict_gbdt(self._quantiles["p25"], x32))
        raw_p50 = max(0.0, _predict_gbdt(self._quantiles["p50"], x32))
        raw_p85 = max(0.0, _predict_gbdt(self._quantiles["p85"], x32))

        # Enforce non-crossing quantile ordering (p25 <= p50 <= p85)
        p25 = min(raw_p25, raw_p50)
        p50 = max(p25, raw_p50)
        p85 = max(p50, raw_p85)

        return QuantilePrediction(
            p25_min=round(p25, 1),
            p50_min=round(p50, 1),
            p85_min=round(p85, 1),
            model_version=self.version,
        )

    def predict(self, features: DelayFeatures) -> QuantilePrediction:
        return self.predict_vector(features.to_vector())


@lru_cache(maxsize=2)
def load_default_delay_model(model_path: str | Path | None = None) -> JsonQuantileDelayModel:
    """Load the exported pure-JSON GBDT model artifact from `data/delay_model.json`."""
    if model_path is not None:
        return JsonQuantileDelayModel.from_file(model_path)
    default_path = resolve_data_dir() / "delay_model.json"
    if not default_path.exists():
        raise FileNotFoundError(
            f"Trained model artifact not found at {default_path}. "
            "Run `backend/ml/train_model.py` first."
        )
    return JsonQuantileDelayModel.from_file(default_path)

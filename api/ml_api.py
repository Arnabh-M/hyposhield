from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from ml.risk import calculate_risk

FEATURE_COLUMNS = [
    "glucose",
    "insulin",
    "carbs",
    "glucose_trend",
    "meal_gap",
    "insulin_gap",
    "activity_level",
]

ROOT_DIR = Path(__file__).resolve().parents[1]
ML_DIR = ROOT_DIR / "ml"
MODEL_PATH = ML_DIR / "model.pkl"
METADATA_PATH = ML_DIR / "model_metadata.json"


class PredictionRequest(BaseModel):
    glucose: float = Field(..., ge=20, le=500)
    insulin: float = Field(..., ge=0, le=100)
    carbs: float = Field(..., ge=0, le=300)
    glucose_trend: float = Field(..., ge=-50, le=50)
    meal_gap: float = Field(..., ge=0, le=24)
    insulin_gap: float = Field(..., ge=0, le=24)
    activity_level: float = Field(..., ge=0, le=5)


class WhatIfSimulationRequest(BaseModel):
    user_state: PredictionRequest
    parameter_changes: dict[str, float]


app = FastAPI(title="HypoShield ML API", version="1.0.0")


def _load_model() -> Any:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model file not found at {MODEL_PATH}. Run ml/train.py first."
        )
    return joblib.load(MODEL_PATH)


def _load_feature_importance() -> list[dict[str, Any]]:
    if not METADATA_PATH.exists():
        return []

    try:
        payload = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return []

    value = payload.get("feature_importance")
    if isinstance(value, list):
        return value
    return []


def _to_feature_row(payload: PredictionRequest) -> list[float]:
    data = payload.model_dump()
    return [float(data[col]) for col in FEATURE_COLUMNS]


def _predict_glucose(payload: PredictionRequest) -> float:
    model = app.state.model
    row = pd.DataFrame([_to_feature_row(payload)], columns=FEATURE_COLUMNS)
    prediction = float(model.predict(row)[0])
    return round(prediction, 2)


def _run_prediction(payload: PredictionRequest) -> dict[str, Any]:
    predicted_glucose = _predict_glucose(payload)
    risk = calculate_risk(
        glucose=predicted_glucose,
        meal_gap=payload.meal_gap,
        insulin_gap=payload.insulin_gap,
        activity_level=payload.activity_level,
    )
    return {
        "predicted_glucose": predicted_glucose,
        "risk_level": risk["risk_level"],
        "risk_score": risk["risk_score"],
    }


def _apply_parameter_changes(
    base: PredictionRequest,
    parameter_changes: dict[str, float],
) -> PredictionRequest:
    payload = base.model_dump()
    for key, value in parameter_changes.items():
        if key in payload and isinstance(value, (int, float)):
            payload[key] = float(value)
    return PredictionRequest(**payload)


@app.on_event("startup")
def startup_event() -> None:
    app.state.model = _load_model()
    app.state.feature_importance = _load_feature_importance()


@app.get("/ml/health")
def ml_health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model_loaded": app.state.model is not None,
        "feature_columns": FEATURE_COLUMNS,
    }


@app.post("/ml/predict")
def predict(payload: PredictionRequest) -> dict[str, Any]:
    try:
        return _run_prediction(payload)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"Prediction failed: {exc}") from exc


@app.get("/ml/feature-importance")
def feature_importance() -> dict[str, Any]:
    full_importance = app.state.feature_importance
    return {
        "top_features": full_importance[:5],
        "all_features": full_importance,
    }


@app.post("/ml/what-if")
def what_if_simulation(payload: WhatIfSimulationRequest) -> dict[str, Any]:
    try:
        before = _run_prediction(payload.user_state)
        updated_state = _apply_parameter_changes(payload.user_state, payload.parameter_changes)
        after = _run_prediction(updated_state)

        return {
            "before": {
                "glucose": before["predicted_glucose"],
                "risk_level": before["risk_level"],
                "risk_score": before["risk_score"],
            },
            "after": {
                "glucose": after["predicted_glucose"],
                "risk_level": after["risk_level"],
                "risk_score": after["risk_score"],
            },
            "delta": {
                "glucose_change": round(after["predicted_glucose"] - before["predicted_glucose"], 2),
                "risk_change": round(float(after["risk_score"]) - float(before["risk_score"]), 2),
            },
            "applied_changes": payload.parameter_changes,
        }
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"What-if simulation failed: {exc}") from exc

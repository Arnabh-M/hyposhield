from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.model_selection import train_test_split
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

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
TARGET_COLUMN = "glucose_next"


def resolve_default_dataset_path() -> Path:
    workspace_candidate = Path(__file__).resolve().parents[1] / "hyposhield_sample_dataset.csv"
    if workspace_candidate.exists():
        return workspace_candidate

    downloads_candidate = Path.home() / "Downloads" / "hyposhield_sample_dataset.csv"
    if downloads_candidate.exists():
        return downloads_candidate

    return workspace_candidate


def load_and_preprocess_data(csv_path: Path) -> pd.DataFrame:
    df = pd.read_csv(csv_path)

    if "timestamp" not in df.columns:
        raise ValueError("Dataset must include a 'timestamp' column")

    df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
    df = df.dropna(subset=["timestamp"]).sort_values("timestamp").reset_index(drop=True)

    # Shift by 6 rows to model roughly 30 minutes ahead with 5-minute samples.
    df[TARGET_COLUMN] = df["glucose"].shift(-6)
    df = df.dropna(subset=[TARGET_COLUMN]).reset_index(drop=True)

    return df


def build_feature_target_matrices(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    missing_columns = [col for col in FEATURE_COLUMNS if col not in df.columns]
    if missing_columns:
        raise ValueError(f"Dataset missing required feature columns: {missing_columns}")

    X = df[FEATURE_COLUMNS].apply(pd.to_numeric, errors="coerce")
    y = pd.to_numeric(df[TARGET_COLUMN], errors="coerce")

    valid_rows = X.notna().all(axis=1) & y.notna()
    X = X.loc[valid_rows].astype(float)
    y = y.loc[valid_rows].astype(float)

    if X.empty:
        raise ValueError("No valid numeric rows available after preprocessing")

    return X, y


def train_model(X: pd.DataFrame, y: pd.Series) -> tuple[RandomForestRegressor, dict[str, float], tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series]]:
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
    )

    model = RandomForestRegressor(
        n_estimators=300,
        max_depth=12,
        min_samples_split=4,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    predictions = model.predict(X_test)
    mae = mean_absolute_error(y_test, predictions)
    rmse = float(np.sqrt(mean_squared_error(y_test, predictions)))

    metrics = {
        "mae": float(mae),
        "rmse": rmse,
    }

    return model, metrics, (X_train, X_test, y_train, y_test)


def get_sorted_feature_importance(model: RandomForestRegressor) -> list[dict[str, float | str]]:
    importance = [
        {
            "feature": feature,
            "importance": float(score),
        }
        for feature, score in zip(FEATURE_COLUMNS, model.feature_importances_)
    ]

    return sorted(importance, key=lambda item: item["importance"], reverse=True)


def export_model_to_onnx(model: RandomForestRegressor, output_path: Path) -> None:
    initial_types = [("float_input", FloatTensorType([None, len(FEATURE_COLUMNS)]))]
    onnx_model = convert_sklearn(model, initial_types=initial_types)
    output_path.write_bytes(onnx_model.SerializeToString())


def print_training_summary(metrics: dict[str, float], sorted_importance: list[dict[str, float | str]]) -> None:
    print("=" * 64)
    print("HypoShield ML Training Summary")
    print("=" * 64)
    print(f"MAE : {metrics['mae']:.4f}")
    print(f"RMSE: {metrics['rmse']:.4f}")
    print("\nFeature Importance (sorted):")
    for item in sorted_importance:
        print(f"- {item['feature']}: {item['importance']:.6f}")

    top_five = sorted_importance[:5]
    print("\nTop 5 Features:")
    for item in top_five:
        print(f"- {item['feature']}")


def save_training_artifacts(
    model: RandomForestRegressor,
    output_dir: Path,
    metrics: dict[str, float],
    sorted_importance: list[dict[str, float | str]],
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)

    model_path = output_dir / "model.pkl"
    onnx_path = output_dir / "model.onnx"
    metadata_path = output_dir / "model_metadata.json"

    joblib.dump(model, model_path)
    export_model_to_onnx(model, onnx_path)

    metadata = {
        "feature_columns": FEATURE_COLUMNS,
        "target_column": TARGET_COLUMN,
        "metrics": metrics,
        "feature_importance": sorted_importance,
        "top_5_features": sorted_importance[:5],
        "risk_function_example": calculate_risk(85.0, 4.0, 1.5, 2.0),
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train HypoShield RandomForest model")
    parser.add_argument(
        "--data",
        type=str,
        default=str(resolve_default_dataset_path()),
        help="Path to hyposhield_sample_dataset.csv",
    )
    parser.add_argument(
        "--output",
        type=str,
        default=str(Path(__file__).resolve().parent),
        help="Directory to write model artifacts",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_path = Path(args.data)
    output_dir = Path(args.output)

    if not data_path.exists():
        raise FileNotFoundError(f"Dataset not found at: {data_path}")

    df = load_and_preprocess_data(data_path)
    X, y = build_feature_target_matrices(df)
    model, metrics, _ = train_model(X, y)
    sorted_importance = get_sorted_feature_importance(model)

    print_training_summary(metrics, sorted_importance)
    save_training_artifacts(model, output_dir, metrics, sorted_importance)

    print("\nArtifacts saved:")
    print(f"- {output_dir / 'model.pkl'}")
    print(f"- {output_dir / 'model.onnx'}")
    print(f"- {output_dir / 'model_metadata.json'}")


if __name__ == "__main__":
    main()

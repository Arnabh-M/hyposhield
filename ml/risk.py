from __future__ import annotations


def _base_risk_level(glucose: float) -> str:
    if glucose < 70:
        return "HIGH"
    if glucose < 90:
        return "MEDIUM"
    return "LOW"


def calculate_risk(
    glucose: float,
    meal_gap: float,
    insulin_gap: float,
    activity_level: float,
) -> dict[str, float | str]:
    """Calculate risk level and score for hypoglycemia.

    Risk level follows explicit glucose thresholds.
    Risk score is adjusted using contextual behavior factors.
    """
    risk_level = _base_risk_level(glucose)

    # Baseline score from current glucose state.
    if glucose < 70:
        score = 85.0
    elif glucose < 90:
        score = 55.0
    else:
        score = 25.0

    # Longer meal gap can increase risk.
    meal_gap = max(float(meal_gap), 0.0)
    score += min(meal_gap * 5.0, 20.0)

    # More recent insulin (smaller insulin_gap) can increase risk.
    insulin_gap = max(float(insulin_gap), 0.0)
    recent_insulin_weight = max(0.0, 3.0 - insulin_gap)
    score += min(recent_insulin_weight * 6.0, 18.0)

    # Higher activity can accelerate glucose utilization.
    activity_level = max(float(activity_level), 0.0)
    score += min(activity_level * 4.0, 12.0)

    risk_score = round(max(0.0, min(score, 100.0)), 2)

    return {
        "risk_level": risk_level,
        "risk_score": risk_score,
    }

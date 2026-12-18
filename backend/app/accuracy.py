"""
Forecast vs actual: compare a saved daily forecast with what the meter really read.

The numbers are the same ones used to test the model (WAPE: total absolute error divided by
total actual use), so users see exactly how the published accuracy is measured.
"""
from __future__ import annotations


def compare(days: list[dict], actuals: dict[str, float] | None) -> dict | None:
    """days: the forecast's saved days; actuals: {"YYYY-MM-DD": kWh}. None if nothing to compare."""
    if not actuals:
        return None
    rows = []
    for d in days:
        a = actuals.get(d["date"])
        if a is None:
            continue
        p = float(d["kwh"])
        rows.append({"date": d["date"], "predicted": p, "low": d.get("low"), "high": d.get("high"), "actual": float(a),
                     "error_pct": (p - a) / a * 100 if a > 0 else None,
                     "inside_range": d.get("low") is not None and d["low"] <= a <= d["high"]})
    if not rows:
        return None
    total_a = sum(r["actual"] for r in rows)
    total_p = sum(r["predicted"] for r in rows)
    abs_err = sum(abs(r["predicted"] - r["actual"]) for r in rows)
    return {
        "days": rows,
        "n_days": len(rows),
        "total_actual": round(total_a, 1),
        "total_predicted": round(total_p, 1),
        "total_error_pct": round((total_p - total_a) / total_a * 100, 1) if total_a > 0 else None,
        "wape_pct": round(abs_err / total_a * 100, 1) if total_a > 0 else None,
        "inside_range": sum(r["inside_range"] for r in rows),
    }

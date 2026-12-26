def summarize_metrics(values):
    if not values:
        return {"count": 0, "mean": 0, "min": 0, "max": 0}
    return {
        "count": len(values),
        "mean": round(sum(values) / len(values), 2),
        "min": min(values),
        "max": max(values),
    }

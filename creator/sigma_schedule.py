"""Explicit H3 noise schedules. No model, filesystem, or server dependencies."""

import math
import re

PIKA_TEXT = "1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0"


def parse(raw):
    if not isinstance(raw, str):
        raise ValueError("Manual sigmas must be a comma-separated list of numbers.")
    text = raw.strip()
    if text.startswith("[") and text.endswith("]"):
        text = text[1:-1].strip()
    try:
        values = tuple(float(item) for item in re.split(r"[,;\s]+", text) if item)
    except ValueError as exc:
        raise ValueError("Manual sigmas must be a comma-separated list of numbers.") from exc
    if not 2 <= len(values) <= 10001 or not all(math.isfinite(v) and v >= 0 for v in values):
        raise ValueError("Manual sigmas need 2 to 10001 finite, non-negative values.")
    if values[0] <= 0 or values[-1] != 0 or any(a <= b for a, b in zip(values, values[1:])):
        raise ValueError("Manual sigmas must strictly decrease and end at 0.")
    return values


def tail(values, denoise):
    """Partial passes use an unchanged suffix, never a newly shifted grid."""
    if denoise >= 1:
        return values
    count = max(1, min(len(values) - 1, math.ceil((len(values) - 1) * float(denoise))))
    return values[-(count + 1):]


def resample(values, steps):
    """Give an explicit curve a new step count, retaining both endpoints."""
    existing = len(values) - 1
    if steps == existing:
        return values
    result = [values[0]]
    for index in range(1, steps):
        segment, remainder = divmod(index * existing, steps)
        start, end = values[segment], values[segment + 1]
        result.append(start + (end - start) * (remainder / steps))
    return (*result, values[-1])


def encode(values):
    return ", ".join(str(value) for value in values)

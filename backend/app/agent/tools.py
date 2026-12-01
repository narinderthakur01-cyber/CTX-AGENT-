import ast
import operator
import re
from datetime import date, datetime, timedelta
from typing import Any

_SAFE_BINOPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_SAFE_UNARYOPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


def safe_eval_arithmetic(expr: str) -> float:
    """Safely evaluate a pure numeric arithmetic expression via AST (no eval/exec)."""
    cleaned = expr.strip().replace(",", "")
    if len(cleaned) > 120:
        raise ValueError("Expression too long")
    tree = ast.parse(cleaned, mode="eval")

    def _eval(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _SAFE_UNARYOPS:
            return _SAFE_UNARYOPS[type(node.op)](_eval(node.operand))
        if isinstance(node, ast.BinOp) and type(node.op) in _SAFE_BINOPS:
            left = _eval(node.left)
            right = _eval(node.right)
            if isinstance(node.op, ast.Pow) and abs(right) > 100:
                raise ValueError("Exponent out of safe range")
            if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
                raise ValueError("Division by zero")
            return _SAFE_BINOPS[type(node.op)](left, right)
        raise ValueError(f"Disallowed expression node: {type(node).__name__}")

    return _eval(tree)


def math_calculator(operation: str, values: list[float] | None = None, expression: str | None = None) -> dict[str, Any]:
    """Deterministic mathematical calculator tool."""
    op = operation.lower().strip()
    if op == "expression" and expression:
        res = safe_eval_arithmetic(expression)
        return {"operation": "expression", "expression": expression, "result": round(res, 6)}

    nums = [float(v) for v in (values or [])]
    if not nums:
        raise ValueError("At least one numeric value is required.")

    if op in ("add", "sum", "total"):
        res = sum(nums)
    elif op == "subtract":
        res = nums[0] - sum(nums[1:])
    elif op == "multiply":
        res = 1.0
        for n in nums:
            res *= n
    elif op == "divide":
        if len(nums) < 2 or nums[1] == 0:
            raise ValueError("Division requires two numbers with non-zero divisor.")
        res = nums[0] / nums[1]
    elif op == "average":
        res = sum(nums) / len(nums)
    elif op == "percentage":
        if len(nums) < 2 or nums[1] == 0:
            raise ValueError("Percentage requires [part, total] with non-zero total.")
        res = (nums[0] / nums[1]) * 100.0
    elif op == "growth_rate":
        if len(nums) < 2 or nums[0] == 0:
            raise ValueError("Growth rate requires [old_value, new_value] with non-zero old_value.")
        res = ((nums[1] - nums[0]) / abs(nums[0])) * 100.0
    elif op == "ratio":
        if len(nums) < 2 or nums[1] == 0:
            raise ValueError("Ratio requires [a, b] with non-zero b.")
        res = nums[0] / nums[1]
    else:
        raise ValueError(f"Unsupported math operation: {operation}")

    return {"operation": op, "inputs": nums, "result": round(res, 6)}


def _parse_date(val: str) -> date:
    s = val.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%B %d, %Y", "%b %d, %Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Unrecognized date format: {val}")


def date_calculator(
    operation: str,
    start_date: str,
    end_date: str | None = None,
    days: int | None = None,
) -> dict[str, Any]:
    """Deterministic date difference, duration, age, and timeline calculator."""
    d1 = _parse_date(start_date)
    op = operation.lower().strip()

    if op == "add_days":
        if days is None:
            raise ValueError("'days' is required for add_days.")
        result_date = d1 + timedelta(days=int(days))
        return {"operation": op, "start_date": d1.isoformat(), "days": int(days), "result": result_date.isoformat()}

    if not end_date:
        raise ValueError("'end_date' is required for date comparison.")
    d2 = _parse_date(end_date)
    delta_days = (d2 - d1).days

    if op == "diff_days":
        return {"operation": op, "start_date": d1.isoformat(), "end_date": d2.isoformat(), "result_days": delta_days}
    if op in ("age_years", "duration_years"):
        years = d2.year - d1.year - ((d2.month, d2.day) < (d1.month, d1.day))
        return {
            "operation": op,
            "start_date": d1.isoformat(),
            "end_date": d2.isoformat(),
            "result_years": years,
            "total_days": delta_days,
        }
    raise ValueError(f"Unsupported date operation: {operation}")


_LENGTH_TO_M = {"m": 1.0, "km": 1000.0, "cm": 0.01, "mm": 0.001, "mi": 1609.344, "ft": 0.3048, "in": 0.0254}
_WEIGHT_TO_KG = {"kg": 1.0, "g": 0.001, "mg": 1e-6, "lb": 0.45359237, "oz": 0.028349523125}
_TIME_TO_SEC = {"s": 1.0, "sec": 1.0, "min": 60.0, "h": 3600.0, "hr": 3600.0, "d": 86400.0}


def unit_converter(value: float, from_unit: str, to_unit: str) -> dict[str, Any]:
    """Deterministic unit conversion for length, weight, temperature, and time."""
    f = from_unit.lower().strip()
    t = to_unit.lower().strip()
    v = float(value)

    if f in _LENGTH_TO_M and t in _LENGTH_TO_M:
        res = v * _LENGTH_TO_M[f] / _LENGTH_TO_M[t]
    elif f in _WEIGHT_TO_KG and t in _WEIGHT_TO_KG:
        res = v * _WEIGHT_TO_KG[f] / _WEIGHT_TO_KG[t]
    elif f in _TIME_TO_SEC and t in _TIME_TO_SEC:
        res = v * _TIME_TO_SEC[f] / _TIME_TO_SEC[t]
    elif f in ("c", "f", "k") and t in ("c", "f", "k"):
        if f == t:
            res = v
        elif f == "c" and t == "f":
            res = v * 9.0 / 5.0 + 32.0
        elif f == "f" and t == "c":
            res = (v - 32.0) * 5.0 / 9.0
        elif f == "c" and t == "k":
            res = v + 273.15
        elif f == "k" and t == "c":
            res = v - 273.15
        elif f == "f" and t == "k":
            res = (v - 32.0) * 5.0 / 9.0 + 273.15
        else:
            res = (v - 273.15) * 9.0 / 5.0 + 32.0
    else:
        raise ValueError(f"Incompatible or unsupported units: {from_unit} -> {to_unit}")

    return {"value": v, "from_unit": f, "to_unit": t, "result": round(res, 6)}


def compare_numeric_values(items: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministically compare named numeric values."""
    if len(items) < 2:
        raise ValueError("Need at least two items to compare.")
    parsed = [(str(i["label"]), float(i["value"])) for i in items]
    max_item = max(parsed, key=lambda x: x[1])
    min_item = min(parsed, key=lambda x: x[1])
    diff = max_item[1] - min_item[1]
    return {
        "highest": {"label": max_item[0], "value": max_item[1]},
        "lowest": {"label": min_item[0], "value": min_item[1]},
        "difference": round(diff, 6),
    }


def extract_structured_facts(text: str) -> dict[str, list[str]]:
    """Deterministically extract dates, numbers/currencies, emails, and URLs from text."""
    dates = re.findall(r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\b(?:19|20)\d{2}\b)\b", text)
    numbers = re.findall(r"(?:₹|\$|€|£)?\b\d[\d,]*(?:\.\d+)?%?", text)
    emails = re.findall(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", text)
    return {
        "dates": list(dict.fromkeys(dates))[:15],
        "numbers": list(dict.fromkeys(numbers))[:20],
        "emails": list(dict.fromkeys(emails))[:10],
    }


def validate_citations(cited_labels: list[str], valid_labels: set[str]) -> list[str]:
    """Filter out any hallucinated citation labels not present in authorized evidence."""
    seen: set[str] = set()
    verified: list[str] = []
    for lbl in cited_labels:
        clean = lbl.strip().upper()
        if clean in valid_labels and clean not in seen:
            seen.add(clean)
            verified.append(clean)
    return verified

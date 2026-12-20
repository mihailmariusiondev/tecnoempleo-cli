"""Check a command's data against the schema inferred from the recorded reads (fixtures/response-schema.json); names the first field that drifted."""
import json
from pathlib import Path

SCHEMAS = json.loads((Path(__file__).resolve().parent / "fixtures/response-schema.json").read_text())["$defs"]
VARIANTS = {
    "redirected": {"type": "object", "required": ["items", "items_on_page", "total", "redirected"],
                   "properties": {"items": {"type": "array"}, "items_on_page": {"type": "integer"}, "total": {"type": "integer"},
                                  "next_url": {"type": "null"}, "redirected": {"type": "boolean"}}},
    "past_last_page": {"type": "object", "required": ["items", "items_on_page", "last_page", "past_last_page"],
                       "properties": {"items": {"type": "array"}, "items_on_page": {"type": "integer"}, "last_page": {"type": "integer"},
                                      "next_url": {"type": "null"}, "text": {"type": "null"}, "past_last_page": {"type": "boolean"}}},
}


def type_of(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    if isinstance(value, str):
        return "string"
    return "integer" if isinstance(value, int) or value.is_integer() else "number"


def empty(value):
    return value is None or isinstance(value, (str, list, dict)) and not (value.strip() if isinstance(value, str) else value)


def dropped(obj, key):
    """An empty list beside count 0 is the page's own empty state (inbox), not a field the site dropped."""
    return empty(obj.get(key)) and not (isinstance(obj.get(key), list) and obj.get("count") == 0)


def accepts_type(schema, value):
    return any(b.get("type") == type_of(value) and (b.get("maxProperties") is None or len(value) <= b["maxProperties"]) for b in schema.get("anyOf", [schema]))


def validate(value, schema, path, warn):
    kind = type_of(value)
    if "anyOf" in schema:
        sample = value[0] if kind == "array" and value else value

        def present(candidate):
            node = candidate.get("items") if kind == "array" else candidate
            return sum(isinstance(sample, dict) and key in sample for key in (node or {}).get("properties", {}))

        first = path
        for index, alternative in enumerate(sorted((c for c in schema["anyOf"] if c.get("type") == kind), key=lambda c: -present(c))):
            warnings = []
            failure = validate(value, alternative, path, warnings.append)
            if not failure:
                for message in warnings:
                    warn(message)
                return None
            if index == 0:
                first = failure
        return first
    if kind != schema.get("type"):
        return path
    if kind == "array" and "items" in schema:
        for index, item in enumerate(value):
            failure = validate(item, schema["items"], f"{path}[{index}]", warn)
            if failure:
                return failure
    if kind == "object":
        if schema.get("maxProperties") is not None and len(value) > schema["maxProperties"]:
            return path
        for key in schema.get("required", []):
            if value.get(key) is None:
                return f"{path}.{key}"
        for key, child in schema.get("properties", {}).items():
            field = f"{path}.{key}"
            if key not in schema.get("required", []) and (key not in value or dropped(value, key) or not accepts_type(child, value[key])):
                warn(field)
                continue
            failure = validate(value[key], child, field, warn)
            if failure:
                return failure
    return None


def response_drift(command, data, warn=lambda field: None):
    """None when the data fits; the path of the first field that does not; optional fields that went missing, null, empty or of another type go to `warn`."""
    variant = "redirected" if command == "buscar-ofertas" and isinstance(data, dict) and data.get("redirected") else \
        "past_last_page" if command == "mis-candidaturas" and isinstance(data, dict) and data.get("past_last_page") else None
    schema = VARIANTS.get(variant) or SCHEMAS.get(command)
    return validate(data, schema, "data", warn) if schema else "data (no recorded schema)"

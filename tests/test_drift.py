"""The response schema: recorded reads pass, and a missing, null or mistyped field is named exactly."""
import copy
import json

from conftest import ROOT

from response_schema import response_drift

SCHEMAS = json.loads((ROOT / "fixtures/response-schema.json").read_text())["$defs"]


def fixture(name):
    return json.loads((ROOT / "fixtures" / name).read_text())


def samples():
    for row in fixture("manifest.json")["routes"]:
        if row["classification"] == "read":
            envelope = fixture(row["output"])
            if envelope["ok"]:
                yield row["command"], envelope["data"]


def type_name(value):
    return "null" if value is None else "array" if isinstance(value, list) else "boolean" if isinstance(value, bool) else "integer" if isinstance(value, int) else \
        "object" if isinstance(value, dict) else "string" if isinstance(value, str) else "number"


def required_fields(value, schema, path=()):
    if "anyOf" in schema:
        kind = type_name(value)
        branch = next((n for n in schema["anyOf"] if n.get("type") == kind and (not n.get("items", {}).get("required") or all(all(k in item for k in n["items"]["required"]) for item in value))), None)
        if branch:
            yield from required_fields(value, branch, path)
    elif schema.get("type") == "object":
        for key in schema.get("required", []):
            yield path, key, schema["properties"][key]
        for key, child in schema.get("properties", {}).items():
            if key in value:
                yield from required_fields(value[key], child, (*path, key))
    elif schema.get("type") == "array" and "items" in schema:
        for index, item in enumerate(value):
            yield from required_fields(item, schema["items"], (*path, index))


def test_every_successful_shipped_read_passes_the_generated_schema():
    found = list(samples())
    assert len(found) >= 60
    for command, data in found:
        assert response_drift(command, data) is None, command


def test_two_independently_recorded_reads_held_out_of_schema_inference_have_no_drift_errors():
    held_out = json.loads((ROOT / "tests/fixtures/response-holdout.json").read_text())  # captures of a later recheck, values scrubbed and shapes kept
    for command, data in held_out.items():
        assert response_drift(command, data) is None, command
    assert len(held_out) == 2


def test_missing_null_and_wrong_type_required_fields_in_at_least_20_recorded_reads_are_named_exactly():
    found = list(samples())
    assert len(found) >= 20
    detected = 0
    for command, data in found:
        for parent, key, prop in required_fields(data, SCHEMAS[command]):
            expected = "data" + "".join(f"[{p}]" if isinstance(p, int) else f".{p}" for p in parent) + "." + key
            types = [b.get("type") for b in prop.get("anyOf", [prop])]
            wrong = next(v for t, v in {"boolean": False, "integer": -42, "string": "invalid", "array": [], "object": {"mutated": True}}.items() if t not in types)
            for mutate in (lambda o, key=key: o.pop(key), lambda o, key=key: o.__setitem__(key, None), lambda o, key=key, wrong=wrong: o.__setitem__(key, wrong)):
                copied = copy.deepcopy(data)
                owner = copied
                for part in parent:
                    owner = owner[part]
                mutate(owner)
                assert response_drift(command, copied) == expected, command
                detected += 1
    assert detected > 100


def test_optional_missing_null_empty_and_wrong_types_warn_while_additional_keys_are_accepted():
    data = fixture("outputs/ver-oferta.json")["data"]
    for value in ("missing", None, "", [], {}, 7):
        if value == "missing":
            data.pop("company_url", None)
        else:
            data["company_url"] = value
        data["additional_metadata"] = {"revision": 2}
        warnings = []
        assert response_drift("ver-oferta", data, warnings.append) is None
        assert "data.company_url" in warnings, value
        assert "data.additional_metadata" not in warnings
    data["reference"] = 7
    assert response_drift("ver-oferta", data) == "data.reference"
    del data["reference"]
    assert response_drift("ver-oferta", data) == "data.reference"

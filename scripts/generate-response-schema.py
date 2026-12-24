#!/usr/bin/env python3
"""Infer response contracts from recorded successful CLI envelopes. Output contains no response values."""

import argparse
import collections
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "fixtures"
ROUTES = json.loads((FIXTURES / "manifest.json").read_text())["routes"]
TYPES = {dict: "object", list: "array", str: "string", int: "integer", bool: "boolean", type(None): "null"}


def infer(samples):
    groups = collections.defaultdict(list)
    for sample in samples:
        groups[TYPES[type(sample)]].append(sample)
    branches = []
    for kind, values in sorted(groups.items()):
        schema = {"type": kind}
        if kind == "object":
            keys = sorted(set().union(*values))
            schema["properties"] = {key: infer([value[key] for value in values if key in value]) for key in keys}
            schema["required"] = [key for key in keys if all(value.get(key) is not None for value in values)]
        if kind == "array":
            items = [item for value in values for item in value]
            if items:
                schema["items"] = infer(items)
        branches.append(schema)
    return branches[0] if len(branches) == 1 else {"anyOf": branches}


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("captures", nargs="*", type=Path, help="Private directories with NAME.json or tecnoempleo.NAME.json captures")
    args = parser.parse_args()
    schemas = {}
    for entry in ROUTES:
        if entry["classification"] != "read":
            continue
        name = entry["command"]
        paths = [FIXTURES / entry["output"]]
        for directory in args.captures:
            paths.extend(path for prefix in ("", "tecnoempleo.") for suffix in ("", "-retry")
                         if (path := directory / f"{prefix}{name}{suffix}.json").is_file())
        samples = []
        for path in sorted(set(paths)):
            raw = path.read_text()
            if not raw.strip():
                continue
            envelope = json.loads(raw)
            if envelope.get("ok") and isinstance(envelope.get("data"), dict):
                sample = envelope["data"].copy()
                # Runtime validation handles result variants separately from normal list results.
                if sample.get("redirected") or sample.get("past_last_page"):
                    continue
                samples.append(sample)
        if samples:
            schema = infer(samples)
            schemas[name] = schema
    # The candidate login/signup pages only have recorded challenges. They share the plain-page parser.
    for name in ["acceso-candidatos", "alta-de-candidatos"]:
        schemas[name] = schemas["mi-cuenta"]
    # Keep every native facet name, but individual facets depend on what the search page offers.
    schemas["buscar-empleo"]["properties"]["facets"]["required"] = []
    # The browser parser emits these variants even when a recording has none.
    editor_names = ("mis-cvs", *(entry["command"] for entry in ROUTES if entry["handler"] == "editor"))
    editor_shapes = [
        infer([[{"label": "", "url": ""}]]),
        infer([[{"editor": "", "urls": [""], "items": [{"id": "", "url": ""}]}]]),
    ]
    for command in editor_names:
        schemas[command]["properties"]["editors"] = {"anyOf": editor_shapes}
        form = schemas[command]["properties"]["forms"]["items"]
        if "id" in form["required"]:
            form["required"].remove("id")
        form["properties"]["id"] = {
            "anyOf": [{"type": "null"}, {"type": "string"}, {"type": "object", "maxProperties": 0}]
        }
    inbox_schema = schemas["mensajes-con-empresas"]
    inbox_schema["required"] = [key for key in inbox_schema["required"] if key not in ("count", "items")]
    inbox = inbox_schema["properties"]
    inbox["count"] = {"anyOf": [{"type": "null"}, {"type": "integer"}]}
    inbox["items"] = {"anyOf": [{"type": "null"}, infer([[{"id": "", "label": "", "url": ""}]])]}
    # Paginated commands emit null on the last page.
    for command in ("buscar-ofertas", "ofertas-por-tecnologia", "mis-candidaturas"):
        paginated = schemas[command]
        paginated["required"] = [key for key in paginated["required"] if key != "next_url"]
        paginated["properties"]["next_url"] = infer([None, ""])
    # Archived or closed offers show no status badge.
    schemas["mis-candidaturas"]["properties"]["items"]["items"]["required"].remove("status")
    search_schema = schemas["buscar-ofertas"]
    search_schema["required"] = [key for key in search_schema["required"] if key != "total"]
    search = search_schema["properties"]
    search["total"] = {"anyOf": [{"type": "null"}, {"type": "integer"}]}
    search["items"]["items"]["properties"]["company_url"] = {"type": "string"}
    search["items"]["items"]["required"].remove("company")  # an offer can hide its company
    schemas["ver-cv-en-texto"]["properties"]["curriculum"] = {"type": "string"}
    schemas["ver-oferta"]["properties"]["company_url"] = {"type": "string"}
    print(json.dumps({"$schema": "https://json-schema.org/draft/2020-12/schema", "$defs": schemas},
                     ensure_ascii=False, separators=(",", ":"), sort_keys=True))


if __name__ == "__main__":
    main()

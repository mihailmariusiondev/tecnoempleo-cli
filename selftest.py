"""Offline: every task's recorded response still fits its schema. --live: run each safe read task through the CLI, paced, with inputs discovered from earlier reads."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from response_schema import response_drift

ROOT = Path(__file__).resolve().parent
DEFERRED = {"ver-oferta", "ver-empresa", "informacion-del-proceso", "ver-cv-en-texto", "ver-experiencia", "ver-tecnologias"}


def run_selftest(tasks, routes, live, cli):
    rows, results, halted, session_unavailable = [], {}, None, None
    for command in [t for t in tasks if t not in DEFERRED] + [t for t in tasks if t in DEFERRED]:
        def report(status, reason, field=None, command=command):
            rows.append({"command": command, "status": status, "reason": reason, **({"field": field} if field else {})})

        if not live:
            sample = json.loads((ROOT / "fixtures" / routes[command]["output"]).read_text())
            field = response_drift(command, sample["data"])
            report("ok" if sample["ok"] and not field else "fail", "drift" if field else (sample.get("error") or {}).get("code") or "Recorded response matches its schema", field)
            continue
        if command == "ver-cuestionario":
            report("n.a.", "The questionnaire is part of the application flow and requires a private link")
            continue
        if halted:
            report("fail", f"Skipped after {halted} stopped the run")
            continue
        account = routes[command]["route"].startswith("GET /profesionales/")
        if account and session_unavailable:
            report("fail", f"Candidate session unavailable after {session_unavailable}")
            continue
        search, technology = results.get("buscar-ofertas"), results.get("ofertas-por-tecnologia")
        offer = next(iter((search or {}).get("items") or (technology or {}).get("items") or []), None)
        company = next((i["company_url"] for i in (search or {}).get("items", []) if i.get("company_url")), None) or (results.get("ver-oferta") or {}).get("company_url") or None
        reference = next(iter((results.get("mis-candidaturas") or {}).get("items", [])), {}).get("reference")
        editor = {"ver-cv-en-texto": "cvtxt", "ver-experiencia": "experiencia", "ver-tecnologias": "tecnologias"}.get(command)
        target = next((e for e in (results.get("mis-cvs") or {}).get("editors", []) if e["editor"] == editor), None)
        editor_url = (target["items"][0]["url"] if target and target["items"] else target["urls"][0] if target and target["urls"] else None)
        args = {"buscar-ofertas": ["angular", "--limit", "5"], "ofertas-por-tecnologia": ["angular"], "ver-oferta": [offer and offer["url"]],
                "ver-empresa": [company], "informacion-del-proceso": [reference], **({command: ["--url", editor_url]} if editor else {})}.get(command, [])
        if None in args:
            report("n.a.", "The preceding successful reads provided no applicable record or link")
            if not search and not technology and command == "ver-oferta" or not results.get("mis-candidaturas") and command == "informacion-del-proceso" or not results.get("mis-cvs") and editor:
                rows[-1].update(status="fail", reason="The prerequisite reads failed")
            continue
        time.sleep(10)
        invocation = [sys.executable, str(cli), "--json", command, *map(str, args)]
        if os.environ.get("TECNOEMPLEO_COORDINATION_LOCK"):
            invocation = ["flock", "-o", "-w", "45", os.environ["TECNOEMPLEO_COORDINATION_LOCK"], *invocation]
        try:
            result = json.loads(subprocess.run(invocation, env={**os.environ, "TECNOEMPLEO_MIN_INTERVAL_MS": "10000"}, capture_output=True, text=True, timeout=120).stdout)
        except (ValueError, subprocess.SubprocessError):
            result = None
        if not result or not result.get("ok"):
            reason = ((result or {}).get("error") or {}).get("code") or "CLI or coordination lock returned no JSON"
            report("fail", reason, result["error"].get("details", {}).get("field") if reason == "drift" and result and result.get("error") else None)
            if result and result.get("exit_code") == 5:
                halted = f"{command} ({reason})"
            if account and result and result.get("exit_code") == 3:
                session_unavailable = command
            continue
        results[command] = result["data"]
        report("ok", "Exit 0, response schema passed")
    return {"mode": "live" if live else "offline", "failures": sum(r["status"] == "fail" for r in rows), "rows": rows}

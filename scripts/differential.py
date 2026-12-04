#!/usr/bin/env python3
"""Compare CLI reads with the website DOM in a dedicated, already-open candidate tab."""

import argparse
import datetime
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.tecnoempleo.com"
PAIRINGS = {
    "buscar-ofertas": (["angular", "--limit", "5"], "/ofertas-trabajo/?te=angular"),
    "ofertas-por-tecnologia": (["angular"], "/ofertas-trabajo/angular"),
    "ultimas-ofertas": ([], "/ultimas-ofertas-de-empleo.php"),
    "ofertas-recomendadas": ([], "/profesionales/seleccion_ofertas.php"),
    "mis-ofertas-favoritas": ([], "/profesionales/favoritos_buscador.php"),
    "mis-notificaciones": ([], "/profesionales/notificaciones.php"),
    "quien-ve-mi-cv": ([], "/profesionales/quien_me_ve.php"),
    "configuracion": ([], "/profesionales/configuracion.php"),
    "mi-cuenta": ([], "/profesionales/candidat.php"),
    "mensajes-con-empresas": ([], "/profesionales/mensajesp.php"),
}
DOM = r"""async path => {
  if (location.origin !== new URL(path).origin) return {status: 0};
  const response = await fetch(path, {redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(14000)});
  if (!response.ok || response.headers.get('cf-mitigated') === 'challenge') {
    return {status: response.status, challenge: response.headers.get('cf-mitigated') === 'challenge',
      retryAfter: response.headers.get('retry-after')};
  }
  // Inert template, same-origin response. This does not run page scripts or load related resources.
  const template = document.createElement('template');
  template.innerHTML = await response.text();
  const doc = template.content;
  const title = doc.querySelector('title')?.textContent.trim() || '';
  if (doc.querySelector('#challenge-form, #cf-challenge-running') ||
      /just a moment|attention required|verifica que eres humano/i.test(title)) {
    return {status: response.status, challenge: true, retryAfter: response.headers.get('retry-after')};
  }
  const normal = text => (text || '').replace(/\s+/g, ' ').trim();
  const url = link => new URL(link.getAttribute('href'), response.url);
  const offers = [...doc.querySelectorAll('a[href*="/rf-"]')].flatMap(link => {
    const u = url(link);
    const reference = u.pathname.match(/\/rf-([a-z\d]{20})\/?$/i)?.[1];
    const name = normal(link.textContent) || link.title;
    return u.origin === location.origin && reference && name ? [{reference, title: name, url: u.origin + u.pathname}] : [];
  });
  const cards = [...doc.querySelectorAll('a[name^="rf-"] + div')].flatMap(card => {
    const link = card.querySelector('h3 a[href]');
    const box = card.querySelector('.text-right');
    if (!link || !box) return [];
    const u = url(link);
    return [{reference: card.previousElementSibling.name.slice(3), title: normal(link.textContent), url: u.origin + u.pathname,
      company: normal(card.querySelector('.link-muted')?.textContent) || null,
      date: box.textContent.match(/\d\d\/\d\d\/\d{4}/)?.[0] ?? null}];
  });
  const links = [...doc.querySelectorAll('a[href*="/re-"]')].map(url).filter(u => u.origin === location.origin);
  const company = links.find(u => /\/re-\d+\/?$/.test(u.pathname))?.pathname ?? null;
  const forms = [...doc.querySelectorAll('form')].flatMap(form => {
    if (form.method !== 'post' || form.querySelector('input[type=password]')) return [];
    const action = new URL(form.getAttribute('action') || response.url, response.url);
    return action.origin === location.origin ? [action.pathname] : [];
  });
  for (const element of doc.querySelectorAll('nav,header,footer,script,style,noscript')) element.remove();
  const headings = [...doc.querySelectorAll('h1,h2,h3,h4')].map(element => element.textContent.trim()).filter(Boolean);
  const text = (doc.querySelector('main,[role=main]') || doc).textContent;
  return {status: response.status, title, headings, forms, cards, offers, company,
    path: new URL(response.url).pathname, emptyInbox: /no tienes ningún mensaje/i.test(text),
    total: Number(headings.find(heading => /^\d+\s+Ofertas/i.test(heading))?.match(/^\d+/)?.[0]) || null};
}"""


def compare(command, data, native):
    checks = {}

    def check(label, actual, expected):
        checks[label] = actual == expected

    for name, actual in (("title", data["title"]), ("headings", data["headings"]), ("path", data["path"])):
        check(name, actual, native[name])
    if command == "buscar-ofertas":
        check("total", data["total"], native["total"])
        check("items_on_page", data["items_on_page"], len(native["cards"]))
        for i, item in enumerate(data["items"]):
            for field in ("reference", "title", "url", "company", "date"):
                check(f"items[{i}].{field}", item[field], (native["cards"][i] if i < len(native["cards"]) else {}).get(field))
    elif command == "ofertas-por-tecnologia":
        unique = {item["reference"]: item for item in reversed(native["offers"])}
        ordered = list(reversed(unique.values()))
        check("count", len(data["items"]), len(ordered))
        for i, item in enumerate(data["items"]):
            for field in ("reference", "title", "url"):
                check(f"items[{i}].{field}", item[field], (ordered[i] if i < len(ordered) else {}).get(field))
    elif "forms" in data and all("path" in form for form in data["forms"]):
        check("form_paths", [form["path"] for form in data["forms"]], native["forms"])
    if command == "mensajes-con-empresas" and native["emptyInbox"]:
        check("count", data["count"], 0)
        check("items", data["items"], [])
    if command == "ver-oferta":
        check("reference", data["reference"], native["path"].split("/rf-")[-1].rstrip("/"))
    return checks


def run_json(argv, **kwargs):
    run = subprocess.run(argv, capture_output=True, text=True, timeout=75, **kwargs)
    try:
        return json.loads(run.stdout)
    except ValueError:
        return {"error": {"code": "launcher", "message": f"Exit {run.returncode}; no JSON"}}


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--directory", type=Path, required=True, help="Private scratch directory, outside the repository")
    parser.add_argument("--lock", type=Path, required=True, help="Shared Chrome coordination lock")
    parser.add_argument("--session", required=True, help="agent-browser session owning the active Tecnoempleo tab")
    parser.add_argument("--tab", required=True, help="Chrome targetId of that tab")
    parser.add_argument("--cdp", default="9222")
    parser.add_argument("--agent-browser", default="agent-browser")
    parser.add_argument("--only", action="append", choices=PAIRINGS)
    args = parser.parse_args()
    directory = args.directory.resolve()
    if not directory.is_relative_to(Path(tempfile.gettempdir()).resolve()) or directory.is_relative_to(ROOT):
        parser.error("--directory must be under the system temp directory and outside the repository")
    os.umask(0o077)
    directory.mkdir(parents=True, exist_ok=True)
    lock = ["flock", "-o", "-w", "45", str(args.lock)]
    browser = [args.agent_browser, "--session", args.session, "--cdp", args.cdp, "--json"]
    env = {**os.environ, "TECNOEMPLEO_CDP_TAB": args.tab, "TECNOEMPLEO_CDP_PORT": args.cdp}
    runtime = Path(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"))
    cooldown = runtime / "tecnoempleo.backoff"
    rows = []
    pairs = {name: pair for name, pair in PAIRINGS.items() if not args.only or name in args.only}
    pending = list(pairs)
    for command in pending:
        words, path = pairs[command]
        envelope = run_json([*lock, str(ROOT / "tecnoempleo"), "--json", "--no-relogin", command, *words], env=env)
        (directory / (command + ".json")).write_text(json.dumps(envelope, ensure_ascii=False))
        if not envelope.get("ok"):
            error = envelope.get("error") or {}
            rows.append({"command": command, "error": error.get("code")})
            if envelope.get("exit_code") == 5:
                break
            time.sleep(10)
            continue
        started = time.monotonic()
        time.sleep(10)
        probe = run_json([*lock, *browser, "eval", "(" + DOM + ")(" + json.dumps(SITE + path) + ")"])
        data = probe.get("data") or {}
        native = data.get("result", data)
        if not isinstance(native, dict):
            native = {}
        if not probe.get("success"):
            native["probe_error"] = "agent-browser did not return DOM data"
        (directory / (command + ".native.json")).write_text(json.dumps(native, ensure_ascii=False))
        if native.get("challenge") or native.get("status") in (403, 429):
            hint = native.get("retryAfter")
            wait = float(hint) if hint and hint.isdecimal() else 60
            if hint and not hint.isdecimal():
                from email.utils import parsedate_to_datetime
                try:
                    wait = parsedate_to_datetime(hint).timestamp() - time.time()
                except ValueError:
                    pass
            cooldown.write_text(str(int((time.time() + max(60, wait)) * 1000)))
            rows.append({"command": command, "error": "site cooldown", "status": native.get("status"), "retry_after": native.get("retryAfter")})
            break
        elapsed = round(time.monotonic() - started, 2)
        if native.get("status") != 200 or elapsed >= 60:
            rows.append({"command": command, "error": native.get("probe_error", "DOM missing or outside the 60-second window"), "elapsed": elapsed})
            time.sleep(10)
            continue
        values = envelope["data"]
        checks = compare(command, values, native)
        rows.append({"command": command, "elapsed": elapsed, "fields": len(checks), "matches": sum(checks.values()),
            "mismatches": [name for name, match in checks.items() if not match]})
        print(json.dumps(rows[-1]), flush=True)
        if not args.only and command == "buscar-ofertas" and values["items"]:
            offer = values["items"][0]["url"]
            pairs["ver-oferta"] = ([offer], offer.removeprefix(SITE))
            pending.append("ver-oferta")
        if not args.only and command in ("buscar-ofertas", "ver-oferta") and "ver-empresa" not in pairs and (company := native.get("company")):
            pairs["ver-empresa"] = ([SITE + company], company)
            pending.append("ver-empresa")
        if command != pending[-1]:
            time.sleep(10)
    report = {"at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "pairs": rows}
    report["fields"] = sum(row.get("fields", 0) for row in rows)
    report["matches"] = sum(row.get("matches", 0) for row in rows)
    (directory / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False))
    return 0 if len(rows) == len(pairs) and all(not row.get("error") and not row.get("mismatches") for row in rows) else 1


if __name__ == "__main__":
    raise SystemExit(main())

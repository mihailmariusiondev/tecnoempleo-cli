"""Offline harness: pytest-socket blocks the network (pyproject addopts); curl_cffi's Session is replaced by a recorder that answers from a path table."""
import importlib.machinery
import importlib.util
import json
import sys
import types
from pathlib import Path
from urllib.parse import urlsplit

import cli_session.jar
import cli_session.pacing
import cli_session.session
import pytest
from cli_session import installed
from curl_cffi.requests import Headers
from curl_cffi.requests.exceptions import RequestException

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
OFFER = "https://www.tecnoempleo.com/desarrollador/angular/rf-0123456789abcdefghij"
COOKIES = [
    {"name": "PHPSESSID", "value": "fake-session", "domain": "www.tecnoempleo.com", "path": "/", "secure": True, "expires": -1},
    {"name": "te_sesion_token", "value": "fake-token", "domain": ".www.tecnoempleo.com", "path": "/", "secure": True, "expires": -1},
    {"name": "cf_clearance", "value": "fake-clearance", "domain": ".tecnoempleo.com", "path": "/", "secure": True, "expires": 4102444800},
    {"name": "unrelated", "value": "x", "domain": ".example.com", "path": "/", "secure": True, "expires": -1},
]


def page_html(title="Tecnoempleo", authenticated=False, forms=(), nav_links=(), main_lines=()):
    """A page real enough for the parser: title, forms, links, text, all required lists present."""
    def field(f):
        if f["type"] == "select":
            return f'<select name="{f["name"]}">' + "".join(f'<option value="{o["value"]}"{" selected" if o.get("selected") else ""}>{o["label"]}</option>' for o in f.get("options", [])) + "</select>"
        if f["type"] == "textarea":
            return f'<textarea name="{f["name"]}">{f.get("value") or ""}</textarea>'
        attrs = " ".join(a for a in (f'type="{f["type"]}"', f'name="{f["name"]}"', f'value="{f["value"]}"' if f.get("value") is not None else "", "checked" if f.get("checked") else "") if a)
        return f"<input {attrs}>"

    forms_html = "".join(f'<form{" id=" + chr(34) + f["id"] + chr(34) if f.get("id") else ""} method="{f["method"]}" action="{f["action"]}">{"".join(map(field, f["fields"]))}</form>' for f in forms)
    nav = "<nav>" + "".join(f'<a href="{l["path"]}">{l["label"]}</a>' for l in nav_links) + "</nav>" if nav_links else ""
    main = "".join(f"<p>{line}</p>" for line in main_lines)
    out = '<a href="/profesionales/sessionabandon.php">Salir</a>' if authenticated else ""
    return f"<html><head><title>{title}</title></head><body>{nav}{out}{forms_html}<main>{main}</main></body></html>"


class Harness:
    def __init__(self, module, capsys, monkeypatch, tmp_path):
        self.m, self.capsys, self.monkeypatch, self.tmp = module, capsys, monkeypatch, tmp_path
        self.http, self.requests, self.chrome = {}, [], {}

    def run(self, *argv, http=None, config=None, cv="", profile=None):
        """One CLI call in this process: (exit code, parsed envelope or raw text); the requests it sent are in self.requests."""
        self.http = http or {}
        self.requests.clear()
        if config is not None:
            (self.tmp / "tecnoempleo-cli").mkdir(exist_ok=True)
            (self.tmp / "tecnoempleo-cli/config").write_text(config)
        self.monkeypatch.setenv("TECNOEMPLEO_CV_ID", cv)
        self.monkeypatch.setenv("TECNOEMPLEO_CHROME_PROFILE", str(profile or self.tmp / "no-chrome"))
        self.monkeypatch.setattr(sys, "argv", ["tecnoempleo", *argv])
        self.capsys.readouterr()
        code = self.m.main()
        out = self.capsys.readouterr().out
        try:
            return code, json.loads(out)
        except ValueError:
            return code, out

    def sent(self):
        """Requests that are not plain GETs."""
        return [r for r in self.requests if r["method"] != "GET"]

    def reads(self):
        return [r["path"] for r in self.requests]

    def login(self):
        """A cookie jar as `auth login --cookie-file` writes it."""
        file = self.tmp / "cookies-in.json"
        file.write_text(json.dumps(COOKIES))
        code, out = self.run("auth", "login", "--cookie-file", str(file))
        assert code == 0, out

    def chrome_profile(self, session="chrome-session", version="188.0.1.2", last_version=True):
        """A user-data dir whose cookie store holds a signed-in Tecnoempleo session (the reader itself is cli_session's, faked here)."""
        profile = self.tmp / f"chrome-{session}"
        profile.mkdir(exist_ok=True)
        if last_version:
            (profile / "Last Version").write_text(version)
        host = ".tecnoempleo.com"
        self.chrome[str(profile)] = [
            {"name": "PHPSESSID", "value": session, "domain": "www.tecnoempleo.com", "path": "/", "secure": True, "expires": -1},
            {"name": "te_sesion_token", "value": "token-" + session, "domain": ".www.tecnoempleo.com", "path": "/", "secure": True, "expires": -1},
            {"name": "cf_clearance", "value": "clearance-" + session, "domain": host, "path": "/", "secure": True, "expires": 4102444800}]
        return profile


@pytest.fixture
def cli(tmp_path, monkeypatch, capsys):
    """The CLI module with every state file under tmp_path, a fake socket layer and no sleeping."""
    for name in ("XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME"):
        monkeypatch.setenv(name, str(tmp_path))
    monkeypatch.delenv("TECNOEMPLEO_MIN_INTERVAL_MS", raising=False)
    for name in ("TECNOEMPLEO_USER_AGENT", "TECNOEMPLEO_CDP", "TECNOEMPLEO_CHROME_START", "TECNOEMPLEO_BITWARDEN_ITEM"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.delenv("TECNOEMPLEO_COORDINATION_LOCK", raising=False)
    spec = importlib.util.spec_from_loader("tecnoempleo_under_test", importlib.machinery.SourceFileLoader("tecnoempleo_under_test", str(ROOT / "tecnoempleo")))
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    h = Harness(module, capsys, monkeypatch, tmp_path)

    class FakeCurl:
        def __init__(self, **_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def request(self, method, url, data=None, timeout=None, allow_redirects=None, impersonate=None, headers=None):
            path = urlsplit(url).path
            h.requests.append({"method": method, "path": path, "url": url, "body": data.decode() if isinstance(data, bytes) else data, "headers": headers, "cookie": (headers or {}).get("Cookie", ""),
                               "agent": (headers or {}).get("User-Agent"), "origin": (headers or {}).get("Origin"), "redirect": allow_redirects, "impersonate": impersonate})
            reply = h.http.get(path)
            reply = reply() if callable(reply) else reply
            if reply is None:
                raise RequestException("network blocked by the test harness")
            lines = [(k, v) for k, v in (reply.get("headers") or {}).items()] + [("set-cookie", c) for c in reply.get("setCookie", [])]
            body = reply.get("body", "")
            return types.SimpleNamespace(status_code=reply.get("status", 200), headers=Headers(lines), content=body if isinstance(body, bytes) else body.encode())

    monkeypatch.setattr(cli_session.session.curl, "Session", FakeCurl)
    monkeypatch.setattr("cli_session.signin.enter", lambda *a: pytest.fail("the suite reached the real Chrome"))  # curl_cffi is not stopped by pytest-socket
    monkeypatch.setattr(cli_session.jar, "chrome_cookies", lambda chrome_dir, domain, profile="Default": h.chrome.get(str(chrome_dir), []))
    monkeypatch.setattr(cli_session.pacing, "time", types.SimpleNamespace(sleep=lambda s: None, time=__import__("time").time))
    return h


@pytest.fixture(autouse=True)
def checkout_counts_as_installed(monkeypatch, tmp_path):
    """cli_session refuses live traffic outside a mise install; the suite never has any (sockets are disabled), so its checkout venv counts as one."""
    monkeypatch.setattr(installed, "INSTALLS", Path(installed.__file__).resolve().parent.parent)
    monkeypatch.setattr(cli_session.pacing, "COUNTS", tmp_path / "counts")  # the shared count and its caps are the user's
    monkeypatch.setattr(cli_session.pacing, "CAPS", tmp_path / "caps.json")

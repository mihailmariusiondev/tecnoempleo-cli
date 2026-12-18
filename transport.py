"""Paced plain-HTTP reads and writes with the session of the owner Chrome profile: no browser, no sign-in (the login page sits behind a Cloudflare managed challenge)."""
import json
import os
import re
import secrets
from pathlib import Path

import cli_session.jar as chrome_jar
from cli_session import Blocked, CoolingDown, LoggedOut, Pacer, Session, jar_from_entries, read_jar, renew_from_chrome, save_jar, user_agent

from pages import ORIGIN, Url, form_encode, form_parse, parse_page

DOMAIN = "tecnoempleo.com"
OPEN_CHROME = "Open Tecnoempleo once in the owner Chrome, signed in, then retry."
CHALLENGE = re.compile(r"just a moment|attention required|security verification|verificaci[oó]n de seguridad|verify (?:that )?you are human|verifica que eres humano|un momento[.…]|comprobando si eres humano", re.I)


class CliError(Exception):
    def __init__(self, code, message, http=None, next_step=None):
        super().__init__(message)
        self.code, self.http, self.next_step = code, http, next_step
        self.write_unknown = self.drift = False
        self.details = self.response_field = None


def config_file():
    """Optional KEY=VALUE file with non-secret settings; the environment always wins over it."""
    return Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config") / "tecnoempleo-cli/config"


def setting(key, default=""):
    value = os.environ.get(key)
    if not value:
        try:
            for line in config_file().read_text().split("\n"):
                at = line.find("=")
                if at > 0 and not line[:at].strip().startswith("#") and line[:at].strip() == key:
                    value = re.sub(r"^[\"']|[\"']$", "", line[at + 1:].strip())
        except OSError:
            pass
    return value or default


def chrome_profile():
    """The owner Chrome's user-data dir: its files are read for the session and its version gives the User-Agent; no browser is started."""
    return os.path.expanduser(setting("TECNOEMPLEO_CHROME_PROFILE", "~/.config/google-chrome"))


def jar_file():
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "tecnoempleo-cli/cookies.json"


def state_file():
    """In XDG_STATE_HOME so a reboot does not wipe an active cool-down."""
    return Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "tecnoempleo-cli/rate"


def pacer():
    """Pacing clock and cool-down in one file under flock: one command at a time, one to three seconds apart (TECNOEMPLEO_MIN_INTERVAL_MS: exactly that)."""
    try:
        seconds = float(os.environ.get("TECNOEMPLEO_MIN_INTERVAL_MS") or 0) / 1000
    except ValueError:
        seconds = 0
    return Pacer(state_file(), (seconds, seconds) if seconds > 0 else (1.0, 3.0))


def cookie_names():
    return sorted({e["name"] for e in read_jar(jar_file())})


def import_cookies(entries):
    """Keep only Tecnoempleo's cookies of a cookie list (or {"cookies": [...]}), 0600; values are never printed."""
    entries = entries.get("cookies") if isinstance(entries, dict) else entries
    keep = [{"name": c["name"], "value": c["value"], "domain": c["domain"], "path": c.get("path") or "/", "secure": bool(c.get("secure")),
             "expires": c["expires"] if isinstance(c.get("expires"), (int, float)) and c["expires"] > 0 else -1}
            for c in entries if isinstance(c, dict) and isinstance(c.get("name"), str) and isinstance(c.get("value"), str)
            and re.fullmatch(r"(?:.*\.)?tecnoempleo\.com", str(c.get("domain", "")).lstrip("."))] if isinstance(entries, list) else []
    if not keep:
        raise CliError(2, "No Tecnoempleo cookies in that file (expected a JSON list of name, value, domain, path, secure, expires).")
    save_jar(jar_file(), keep)
    return len(keep)


def import_from_chrome():
    """Copy the profile's Tecnoempleo cookies (anti-bot cf_clearance included) into the jar."""
    cookies = chrome_jar.chrome_cookies(chrome_profile(), DOMAIN)
    if not any(c["name"] == "te_sesion_token" for c in cookies):
        raise CliError(3, "No signed-in Tecnoempleo session in the owner Chrome profile.", None, OPEN_CHROME)
    save_jar(jar_file(), cookies)


def load_jar():
    """The saved session; with none, the owner Chrome's once."""
    if not read_jar(jar_file()):
        renew_from_chrome(jar_file(), chrome_profile(), DOMAIN)
        if not any(e["name"] == "te_sesion_token" for e in read_jar(jar_file())):
            raise CliError(3, "No signed-in Tecnoempleo session in the owner Chrome profile.", None, OPEN_CHROME)
    return jar_from_entries(read_jar(jar_file()))


def headers_for(post, ajax):
    agent = setting("TECNOEMPLEO_USER_AGENT") or user_agent(chrome_profile())
    major = re.search(r"Chrome/(\d+)", agent)
    major = major[1] if major else "0"
    return {**({"Origin": ORIGIN} if post else {}), "User-Agent": agent, "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Referer": ORIGIN + "/",
            "sec-ch-ua": f'"Chromium";v="{major}", "Not-A.Brand";v="24", "Google Chrome";v="{major}"', "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"Linux"', "Sec-Fetch-Dest": "empty", "Sec-Fetch-Mode": "same-origin", "Sec-Fetch-Site": "same-origin",
            **({"X-Requested-With": "XMLHttpRequest"} if ajax else {})}


def post_body(body):
    """(Content-Type, bytes) of a POST: a string is a urlencoded form, a list of (name, value) pairs is multipart like a native submit."""
    if isinstance(body, str):
        return "application/x-www-form-urlencoded;charset=UTF-8", form_encode(form_parse(body)).encode()
    boundary = "----TecnoempleoCLI" + secrets.token_hex(12)
    parts = []
    for name, value in body:
        name, value = name.replace("\n", "%0A").replace("\r", "%0D").replace('"', "%22"), re.sub(r"\r\n|\r|\n", "\r\n", value)
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n')
    return f"multipart/form-data; boundary={boundary}", ("".join(parts) + f"--{boundary}--\r\n").encode()


class Probe:
    """What one answer means: the verdict cli_session acts on, and the page parsed once on the way."""

    def __init__(self, url, public_read, account, signature, allow_redirect, writing, catalog):
        self.url, self.public_read, self.account, self.signature = url, public_read, account, signature
        self.allow_redirect, self.writing, self.catalog = allow_redirect, writing, catalog
        self.page, self.unclassified, self.suggestion, self.handshake = None, False, False, False

    def redirect_to(self, reply):
        location = reply.headers.get("location")
        try:
            return Url(location, self.url.href) if location else None
        except ValueError:
            return None

    def classify(self, reply):
        status, headers = reply.status, reply.headers
        redirected = 300 <= status < 400 and status != 304
        target = self.redirect_to(reply) if redirected else None
        if headers.get("cf-mitigated") == "challenge" or status in (403, 429):
            return "challenge" if headers.get("cf-mitigated") == "challenge" else "rate_limited"
        if redirected and self.public_read and (target is None or re.match(r"/cdn-cgi/challenge-platform(?:/|$)", target.pathname, re.I)
                                                or any(k.startswith("__cf_chl_") for k, _ in target.params) or re.search(r"security[-_/]verification", target.pathname, re.I)):
            self.unclassified = target is None
            return "challenge"
        if not redirected and not self.catalog and (200 <= status < 300 or self.public_read):
            self.page = parse_page(reply.text, self.url.href)
            if self.page["challenge_form"] or CHALLENGE.search(self.page["title"]):
                return "challenge"
        suggested = target and target.get("te")
        self.suggestion = bool(self.allow_redirect and target and target.origin == ORIGIN and target.pathname == self.url.pathname and suggested and suggested != self.url.get("te"))
        if redirected and (self.writing or self.suggestion):
            return "ok"
        # A session cookie the server does not know yet is answered with a redirect to the same page plus `ecuenta=`: the one that carries the new
        # session id, already signed in by te_sesion_token. A dead token goes to /finsesion.php instead.
        self.handshake = bool(redirected and not self.public_read and target and target.origin == ORIGIN and target.pathname == self.url.pathname and target.get("ecuenta"))
        if not self.public_read and (redirected or status == 401 or (status == 200 and self.account and not self.page["authenticated"]
                                                                   and not (self.signature and self.signature(self.page)))):
            return "logged_out"
        return "ok"


class Browser:
    """The paced HTTP session of one command. `read` and the two writes raise CliError; a write is never repeated."""

    def __init__(self, public_read=False):
        self.public_read = public_read
        self.renewed = self.nothing_newer = self.no_session = False
        self.probe = None
        self.site = Session(pacer(), jar_file(), chrome_profile(), load=load_jar, renew=self.renew)

    def renew(self):
        """The owner Chrome's files again (local disk, no network), once per command."""
        if self.renewed:
            return False
        self.renewed = True
        if self.probe.handshake:  # the jar already holds the new session id; Chrome's file copy of it is dead
            return True
        self.no_session = not any(c["name"] == "te_sesion_token" for c in chrome_jar.chrome_cookies(chrome_profile(), DOMAIN))
        self.nothing_newer = not renew_from_chrome(jar_file(), chrome_profile(), DOMAIN)
        return not self.nothing_newer

    def read(self, path, account=False, signature=None, update_body=None, application_write=False, allow_redirect=False, write_get=False):
        url = Url(path, ORIGIN + "/")
        if url.origin != ORIGIN or (url.pathname in ("/validacion_enviar.php", "/enviar.php") and not (application_write and url.pathname == "/enviar.php" and update_body is not None)):
            raise CliError(2, "The registration route may submit an application even on GET. It is blocked.")
        catalog = url.pathname == "/_ajax/select_ajax.php"
        writing = update_body is not None or write_get  # a write answers with a redirect to the page it came from
        probe = Probe(url, self.public_read, account, signature, allow_redirect, writing, catalog)
        self.site.classify, self.probe = probe.classify, probe
        headers, body = headers_for(update_body is not None, catalog), None
        if update_body is not None:
            headers["Content-Type"], body = post_body(update_body)
        try:
            reply = self.site.request("POST" if update_body is not None else "GET", url.href, headers, body)
        except CoolingDown:
            raise CliError(5, "Tecnoempleo cooldown is active.") from None
        except Blocked as stop:
            raise CliError(5, "Tecnoempleo returned an unclassified public redirect. Stopped without following it; cooldown saved."
                           if probe.unclassified else "Tecnoempleo asked this client to back off. No retry was sent.", stop.reply.status) from None
        except LoggedOut as stop:
            raise CliError(3, "No signed-in Tecnoempleo session in the owner Chrome profile." if self.no_session
                           else "The Tecnoempleo session expired and the owner Chrome holds no newer one." if self.nothing_newer
                           else "Tecnoempleo redirected or did not confirm the account session.", stop.reply.status, OPEN_CHROME) from None
        except OSError:
            if application_write:
                error = CliError(4, "The application POST may have been sent; its outcome is unknown.")
                error.write_unknown = True
                raise error from None
            raise CliError(4, "The Tecnoempleo request failed on the network.", None, "Check your network, then retry the read.") from None
        if 300 <= reply.status < 400 and reply.status != 304 and (writing or probe.suggestion):
            return {"redirected": True, "redirect": {"statusCode": reply.status, "headers": reply.headers}}
        if reply.status != 200:
            error = CliError(4, "Tecnoempleo returned an unexpected response.", reply.status)
            error.write_unknown = application_write and (reply.status >= 500 or reply.status == 408)
            raise error
        if catalog:
            return {"status": 200, "catalog_options": catalog_options(reply.text)}
        return {**probe.page, "status": 200}

    def send_application(self, path, body):
        pairs = form_parse(body) if isinstance(body, str) else list(body)
        names = [k for k, _ in pairs]
        if Url(path, ORIGIN).pathname != "/enviar.php" or names.count("enviar") != 1 or not dict(pairs).get("enviar"):
            raise CliError(2, "Expected the native final application POST.")
        return self.read(path, update_body=body, application_write=True)

    def send_form(self, path, body, routes, account=True):
        """The one POST of a `--confirm` write: only a candidate form route of the manifest, once, never repeated (a lost answer is write_unknown)."""
        if Url(path, ORIGIN).pathname not in routes:
            raise CliError(2, "Not a candidate form route; nothing was sent.")
        return self.read(path, update_body=body, application_write=True, account=account)

    def search_help(self, body):
        pairs = form_parse(body)
        if not dict(pairs).get("pclave") or "buscar" not in dict(pairs) or any(k not in ("pclave", "buscar") for k, _ in pairs):
            raise CliError(2, "Expected the native help search form.")
        return self.read("/ayuda.php", update_body=body)

    def fetch_asset(self, url):
        """An anonymous GET of a public asset (a throwaway jar, so no cookie is sent or kept): (status, body bytes)."""
        site = Session(pacer(), state_file().with_name("anonymous.json"), chrome_profile(), load=lambda: jar_from_entries([]), classify=asset_verdict)
        try:
            reply = site.request("GET", url, headers_for(False, False))
        except CoolingDown:
            raise CliError(5, "Tecnoempleo cooldown is active.") from None
        except Blocked as stop:
            raise CliError(5, "Tecnoempleo refused the anonymous asset request. Stopped; cooldown saved.", stop.reply.status) from None
        except OSError:
            raise CliError(4, "A pinned Tecnoempleo asset could not be fetched.") from None
        return reply.status, reply.body


def asset_verdict(reply):
    return "challenge" if reply.headers.get("cf-mitigated") == "challenge" else "rate_limited" if reply.status in (403, 429) else "ok"


def catalog_options(text):
    try:
        options = json.loads(text)
        if not isinstance(options, list):
            raise ValueError
    except ValueError:
        error = CliError(4, "Tecnoempleo returned an invalid CV option list.", 200)
        error.response_field = "page.catalogOptions"
        raise error from None
    return [{"label": o["label"], "value": str(o.get("value") if o.get("value") is not None else ""), "selected": o.get("selected") in (1, "1", True)}
            for o in options if isinstance(o, dict) and isinstance(o.get("label"), str)]


def browser_session(run, public_read=False):
    return run(Browser(public_read))

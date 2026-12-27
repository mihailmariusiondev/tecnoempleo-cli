# tecnoempleo-cli
Tecnoempleo candidate CLI over plain HTTP with the session of the user's Chrome profile: job search, applications, messages, CV forms; write commands preview unless explicitly requested.
Skill: `skill/SKILL.md`

## Commands
| Task | Command |
|------|---------|
| Test | `uv sync --locked --python 3.12 && uv run --locked pytest` |
| Test one | `uv run --locked pytest tests/test_cli.py -k <name>` |
| Offline contract checks | `scripts/check` |
| README command table | `uv run --locked python scripts/command-inventory.py` (`--check` is what CI runs) |
| Build | `uv build --wheel` |

## Runtime
- `uv`, Python >=3.11.5. Every request (reads and POSTs) uses the cookie jar the CLI copies by itself from the user's Chrome profile files (setting `TECNOEMPLEO_CHROME_PROFILE`; no browser) when the jar is missing or the session is rejected. With `TECNOEMPLEO_CDP` set, a read whose session is over in Chrome too signs that Chrome in again (`transport.sign_in`; `cli_session.signin`, stopped by a challenge). Live requests are refused outside a mise install. Tests fake the socket layer (curl_cffi's `Session`) and the cookie store. By hand: sign in once in the user's Chrome with «Recordar sesión» ticked (the session cookie then lasts about 30 days); the CLI copies it from the profile files, which Chrome may take a minute to flush after the sign-in.

## Gotchas
- The CLI is the root file `tecnoempleo`; `transport.py` (settings, jar, `Browser`: paced reads and the two writes, classification of Tecnoempleo's stop pages), `pages.py` (URLs and the HTML parser: forms, links, cards, text), `response_schema.py`, `selftest.py` are mapped into the wheel by `pyproject.toml`. Cookies, User-Agent, the one renewal, pacing and cool-down (`rate` state file) come from the `cli-session` library, a pinned git dependency.
- Settings `TECNOEMPLEO_CV_ID`, `TECNOEMPLEO_USER_AGENT`, `TECNOEMPLEO_CHROME_PROFILE`: environment first, then `${XDG_CONFIG_HOME:-~/.config}/tecnoempleo-cli/config`. `TECNOEMPLEO_MIN_INTERVAL_MS` and `TECNOEMPLEO_COORDINATION_LOCK` are environment only. Cookie jar `${XDG_DATA_HOME}/tecnoempleo-cli/cookies.json`, the account on record `account.json` beside it (its CV ids; `same_account` compares them before a renewal from Chrome), cool-down `${XDG_STATE_HOME}/tecnoempleo-cli/rate`.
- Keep the JSON envelope stable. Writes go out only with `apply --send`/`--confirm`, `--confirm` on the editor and account forms (`FORM_ROUTES`, read back after), `marcar-notificaciones-leidas --confirm` and the help search; a GET to the registration routes can register an application, so the transport refuses it and `abrir-inscripcion` is always blocked offline.
- The site signs a session id in from `te_sesion_token` with a 302 to the same page plus `ecuenta=`: that is a retry, not a logout (`Probe.handshake`); `/finsesion.php` is the logout. The profile's `PHPSESSID` is a session cookie Chrome may leave stale on disk.
- `--live` and `--live-form` read the real site over HTTP: by hand or a scheduled health probe only.

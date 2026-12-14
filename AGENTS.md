# tecnoempleo-cli
Tecnoempleo candidate CLI over plain HTTP with an imported cookie file: job search, applications, messages, CV forms; write commands preview unless explicitly requested.
Skill: `skill/SKILL.md`

## Commands
| Task | Command |
|------|---------|
| Test | `npm test` |
| Test one | `node --test --test-name-pattern=<name> tests/cli.test.mjs` |
| Offline contract checks | `scripts/check` |
| README command table | `python3 scripts/command-inventory.py` (`--check` is what CI runs) |

## Runtime
- Node >=22.13 (`node:sqlite`), Python 3 (inventory script). Every request (reads and POSTs) uses the cookie jar the CLI copies by itself from the owner Chrome profile's files (`chrome-cookies.mjs`, setting `TECNOEMPLEO_CHROME_PROFILE`; no browser, no CDP) when the jar is missing or the session is rejected (`npm install` for jsdom). The CLI cannot sign in: the login and sign-up pages sit behind a Cloudflare managed challenge. Tests fake the network, never a browser (`tests/guard.mjs`).

## Gotchas
- The CLI is the root file `tecnoempleo`; `browser.mjs` holds the whole transport: cookie jar, `jarFetch` for GET and POST, `httpDocument` (runs the real `readDocument` parser through jsdom). No browser code anywhere in the repo.
- Settings `TECNOEMPLEO_CV_ID`, `TECNOEMPLEO_USER_AGENT`, `TECNOEMPLEO_CHROME_PROFILE`: environment first, then `${XDG_CONFIG_HOME:-~/.config}/tecnoempleo-cli/config`. `TECNOEMPLEO_MIN_INTERVAL_MS` and `TECNOEMPLEO_COORDINATION_LOCK` are environment only.
- Keep the JSON envelope stable. Only `apply --send` and the help search POST; a GET to the registration routes can register an application, so the transport refuses it and `abrir-inscripcion` is always blocked offline.
- `--live` and `--live-form` read the real site over HTTP: manual only.

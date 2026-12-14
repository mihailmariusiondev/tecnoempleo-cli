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
- Node >=22, Python 3 (inventory script). Every request (reads and POSTs) needs the cookie file of `tecnoempleo auth login --cookie-file` (`npm install` for jsdom). The CLI cannot sign in: the login and sign-up pages sit behind a Cloudflare managed challenge. Tests fake the network and Chrome (`tests/guard.mjs`).

## Gotchas
- The CLI is the root file `tecnoempleo`; `browser.mjs` holds the HTTP transport (default: cookie jar, `jarFetch` for GET and POST, `httpDocument`) and the legacy Chrome CDP code behind `TECNOEMPLEO_TRANSPORT=chrome` (to be deleted).
- Settings `TECNOEMPLEO_CDP_PORT` (Chrome DevTools port), `TECNOEMPLEO_CDP_TAB`, `TECNOEMPLEO_CV_ID`: environment first, then `${XDG_CONFIG_HOME:-~/.config}/tecnoempleo-cli/config`. `TECNOEMPLEO_MIN_INTERVAL_MS` and `TECNOEMPLEO_COORDINATION_LOCK` are environment only.
- Keep the JSON envelope stable. Only `apply --send` posts; a GET to the registration routes can register an application, so the transport refuses it.
- `--live` and `--live-form` read the real site or Chrome tab: manual only.

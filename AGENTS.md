# tecnoempleo-cli
Tecnoempleo candidate CLI through the user's signed-in Chrome: job search, applications, messages, CV forms; write commands preview unless explicitly requested.
Skill: `skill/SKILL.md`

## Commands
| Task | Command |
|------|---------|
| Test | `npm test` |
| Test one | `node --test --test-name-pattern=<name> tests/cli.test.mjs` |
| Offline contract checks | `scripts/check` |
| README command table | `python3 scripts/command-inventory.py` (`--check` is what CI runs) |

## Runtime
- Node >=22, Python 3 (inventory script). Page reads need the cookie file of `tecnoempleo auth login` (HTTP transport, `npm install` for jsdom); writes and the autofill login need Chrome with remote debugging and a Tecnoempleo session. Tests fake Chrome and the network (`tests/guard.mjs`).

## Gotchas
- The CLI is the root file `tecnoempleo`; `browser.mjs` holds both transports: the Chrome CDP code and the HTTP one (cookie jar, `jarFetch`, `httpDocument`; `TECNOEMPLEO_TRANSPORT`).
- Settings `TECNOEMPLEO_CDP_PORT` (Chrome DevTools port), `TECNOEMPLEO_CDP_TAB`, `TECNOEMPLEO_CV_ID`: environment first, then `${XDG_CONFIG_HOME:-~/.config}/tecnoempleo-cli/config`. `TECNOEMPLEO_MIN_INTERVAL_MS` and `TECNOEMPLEO_COORDINATION_LOCK` are environment only.
- Keep the JSON envelope stable. Only `apply --send` posts; a GET to the registration routes can register an application, so the transport refuses it.
- `--live` and `--live-form` read the real site or Chrome tab: manual only.

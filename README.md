# Tecnoempleo CLI

A command-line client for the candidate side of Tecnoempleo (Spanish IT job board): search offers, read an offer, prepare an application, track applications, read employer messages and the CV. Version 1.1.0 ([changelog](CHANGELOG.md)). MIT licensed.

> Unofficial tool, not affiliated with or endorsed by Tecnoempleo. It works through your own signed-in browser session, on your own account.

Requires Python 3.11.5+ and [uv](https://docs.astral.sh/uv/), Linux. Every request, reads and writes, is plain HTTP with the session cookies copied from the user's Chrome profile files on disk (`TECNOEMPLEO_CHROME_PROFILE`, the cookies of its signed-in Tecnoempleo session, and that Chrome's User-Agent); no browser runs, ever, and no debugging port is used. The login and sign-up pages need a browser, so the CLI never signs in: when the session is missing or rejected it re-reads the Chrome profile once, and when that holds no newer session it ends in exit 3 (open Tecnoempleo once in the user's Chrome).

## Install

From a checkout with Python 3.11.5 or later:

```sh
git clone https://github.com/mihailmariusiondev/tecnoempleo-cli.git && cd tecnoempleo-cli
uv tool install .
```

Or run the checkout's root file `./tecnoempleo`: its `uv run --script` header installs what it needs.

## Task commands

Use `tecnoempleo COMMAND --help` for each command's arguments.

<!-- command-inventory:start -->
```text
Usage: tecnoempleo [--json] [--soft-drift] COMMAND [ARGS]

Tecnoempleo candidate account over plain HTTP with an imported cookie file. Task commands:

Buscar ofertas:
  buscar-ofertas [KEYWORD] [--filter NAME=VALUE ...] [--page N] [--limit N]
      Search offers: items with reference, title, url, company, date, location, remote, salary, applied. Filters from buscar-empleo, e.g. --filter en_remoto=1 (100% remote; 2 on-site, 3 hybrid), --filter pr=CODE (province), --filter ult_24h=1 (today). Tecnoempleo has no salary filter: search, then keep the items whose salary meets the minimum.
  buscar-empleo
      List the search filters and their native codes (provinces, remote modes, experience, contract...).
  ofertas-por-tecnologia TECHNOLOGY
      Offers for one technology slug, e.g. angular.
  ver-oferta OFFER_URL
      Read one offer by its URL: text, external (redirects to the employer ATS), announced_questions.
  ver-empresa COMPANY_URL
      Read a company page by its URL (…/re-ID).
  ultimas-ofertas [--param NAME=VALUE ...]
      Latest offers published on the portal.
  ofertas-recomendadas [--param NAME=VALUE ...]
      Offers Tecnoempleo recommends to me (selección de ofertas).
  mis-ofertas-favoritas [--param NAME=VALUE ...]
      Offers saved as favourites.

Candidaturas:
  mis-candidaturas [--page N] [--filter NAME=VALUE ...] [--limit N]
      List my applications and their status (page with --page; next_url null at the end). For archived applications use historial-de-candidaturas.
  informacion-del-proceso REFERENCE
      One application's status and history by its 20-character reference.
  historial-de-candidaturas [--param NAME=VALUE ...]
      Show my older applications history (archived applications).
  apply OFFER_URL --form-file FILE [--answers-file FILE] [--fields FILE] [--cv N] [--dry-run | --send]
      --form-file previews a saved native application form with --answers-file. Use --dry-run to preview. --send requires approval of the exact text.
  ver-cuestionario --url-file FILE
      Read (only) the questions of a screening questionnaire an employer sent; its link sits in a file (--url-file).
  responder-cuestionario --url-file FILE [--fields FILE] [--submit NAME] [--form-file FILE | --live-form] [--dry-run]
      Preview answering that questionnaire with --fields FILE (--dry-run only; never sent).

Mensajes y avisos:
  mensajes-con-empresas
      Read the employer message inbox: items (id, label, url) and count; both null when messages exist but their rows could not be read (then read text).
  mis-notificaciones [--param NAME=VALUE ...]
      Read the portal notifications.
  quien-ve-mi-cv [--param NAME=VALUE ...]
      Which companies viewed my CV.
  mis-alertas [--param NAME=VALUE ...]
      Read my job alerts.
  guardar-alertas [--form-file FILE | --live-form] [--fields FILE] [--control NAME] [--dry-run | --confirm]
      Preview changing the job alerts, or with --confirm send --fields once and read them back.

CV y cuenta:
  mis-cvs [--cv N]
      Read the CV (--cv N or TECNOEMPLEO_CV_ID) and its editors: one entry per section with its open/add urls and one url per existing item (id).
  ver-cv-en-texto [--url URL | --cv N]
      Read the free-text CV editor.
  guardar-cv-en-texto [--url URL | --cv N] [--fields FILE] [--submit NAME] [--live-form] [--dry-run | --confirm]
      Preview changing the free-text CV (--fields FILE), or with --confirm send it once and read it back.
  ver-experiencia [--url URL | --cv N]
      Read the work-experience editor of the CV.
  ver-tecnologias [--url URL | --cv N]
      Read the technologies editor of the CV.
  cartas-de-presentacion [--param NAME=VALUE ...]
      Read the saved cover letters.
  mi-cuenta [--param NAME=VALUE ...]
      Open the account home page. For account settings use configuracion.
  configuracion [--param NAME=VALUE ...]
      Open my account settings (privacy, e-mail, password and notices).

Setup:
  auth login [--cookie-file FILE|-] | status | logout
      Copy the session from the user's Chrome profile (or import a cookie file), check or drop the cookie file every request reads. Every command does the Chrome copy by itself when the session is missing or rejected.
  doctor [--live]
      Check local CLI configuration without network. Use doctor --live to verify the session with one account read and no sign-in attempt.
  selftest [--live]
      Check recorded responses offline or run every safe read task live with discovered inputs.
  drift [--live]
      Detect changes to the Tecnoempleo website or its CLI contract. Use drift --live to check the public site assets for changes; offline checks local fixtures.

Writes preview by default; --dry-run is explicit preview. A CV editor or account form (guardar-*, anadir-*, crear-cv, mover-candidaturas...) is sent once with --confirm and --fields, then read back; apply sends with --send. Never sent: the questionnaire answer, e-mail and password change, account closure, spontaneous CV and the registration routes.
A missing or rejected session is re-read once from the user's Chrome profile files (no browser is started); if that has none, exit 3: open Tecnoempleo once in the user's Chrome.
Output is always one JSON envelope (exit 0 ok, 2 usage, 3 session, 4 unavailable, 5 blocked, 6 sent but unconfirmed). COMMAND --help shows options.

Advanced: `tecnoempleo api --help` lists the 78 endpoint commands; call them as `tecnoempleo api COMMAND` or `tecnoempleo COMMAND`.
```
<!-- command-inventory:end -->

No read or preview reaches the registration routes (`/validacion_enviar.php`, `/enviar.php`): a GET there can register an application, so the transport refuses it. `abrir-inscripcion` (the `GET /enviar.php` endpoint command) is always blocked, offline. `apply` works only from a saved form (`--form-file`), posting only with `--send`.

## HTTP transport (no browser)

```sh
tecnoempleo auth login                          # copy the session from the user's Chrome profile (every command also does it by itself)
tecnoempleo auth login --cookie-file FILE|-     # or a JSON cookie list (name, value, domain, path, secure, expires) or {cookies, user_agent}
tecnoempleo mis-candidaturas
```

Cookies and the User-Agent they came from are kept 0600 in `${XDG_DATA_HOME:-~/.local/share}/tecnoempleo-cli/cookies.json`; cookies the site rotates are written back. `auth status` shows names only, `auth logout` deletes the file. The ids of the account's CVs, seen on its own pages, are kept beside it in `account.json`: when a session ends, the one in the user's Chrome is taken only if its account page links to one of them (one more request), else exit 3. `auth login` takes whatever account Chrome holds. Reads and writes (`apply --send`, the help search) go over HTTP; a POST carries the jar cookies and an `Origin` header and redirects are never followed. A logged-out session is exit 3 with the reason: signing in needs a browser: the running Chrome does it when `TECNOEMPLEO_CDP` is set.

## Advanced: endpoint commands

`tecnoempleo api --help` lists the endpoint layer, one command per observed route ([endpoint → command → fixtures and JSON output](docs/endpoints.md)). Call them as `tecnoempleo api COMMAND` or, as before, `tecnoempleo COMMAND`; every old name and its output are unchanged.

## Configuration

Every setting is read in this order: the environment variable, then the optional file `${XDG_CONFIG_HOME:-~/.config}/<tool>/config`, then the generic default. That file holds non-secret settings only, one `KEY=VALUE` per line (`#` starts a comment, surrounding quotes are dropped). See [config.example](config.example). The CLI holds no password: every request carries the cookies of `auth login --cookie-file`.

Here `<tool>` is `tecnoempleo-cli`.

| Variable | Default | Meaning |
|---|---|---|
| `TECNOEMPLEO_CHROME_PROFILE` | `~/.config/google-chrome` | Chrome user-data dir holding the signed-in Tecnoempleo session; read from its files, never launched |
| `TECNOEMPLEO_CDP` | unset | DevTools address of that running Chrome. When set, a read whose session is over in Chrome too opens the account page in a background tab, signs in once and is repeated; a write never does. It stops at a challenge |
| `TECNOEMPLEO_CHROME_START` | unset | Command that makes sure that Chrome is running |
| `TECNOEMPLEO_BITWARDEN_ITEM` | unset | Bitwarden item id of the login; without it only a session the site still remembers comes back |
| `TECNOEMPLEO_USER_AGENT` | the one saved with the cookies (the profile's Chrome version) | Overrides the User-Agent header of the HTTP transport |
| `TECNOEMPLEO_CV_ID` | unset | your CV version (`idversion_curri` in the CV page URL), used by `mis-cvs`, the CV editors and their previews when `--cv` is not given; without either they exit 2 |

Pacing, lock and cool-down files live under `/run/user/$UID/tecnoempleo*`. No secrets are read.

```sh
ln -s "$PWD/tecnoempleo" ~/.local/bin/tecnoempleo
tecnoempleo --help
tecnoempleo mi-cuenta
tecnoempleo buscar-empleo
tecnoempleo buscar-ofertas angular --filter en_remoto=1
tecnoempleo mis-candidaturas --page 1
tecnoempleo mensajes-con-empresas
tecnoempleo mis-cvs --cv 100000
tecnoempleo ver-experiencia --url "$EDITOR_URL"
```

Use each command's `--help` for parameters. Editor URLs come from `mis-cvs`: `editors` holds one entry per CV section with its open/add `urls` and one `{id, url}` per existing item. `mensajes-con-empresas` adds `items` (id, label, url) and `count`; both are `null` when the page has messages but no message link was recognised (no non-empty inbox has been captured yet), then read `text`. Tecnoempleo's search has no salary filter: filter the `salary` of `buscar-ofertas` items yourself. Search option codes come from `buscar-empleo`. `buscar-ofertas` and `mis-candidaturas` return the whole page unless `--limit` cuts it; `truncated: true` means something is missing, `note` says what and how to get it, and `next_url` is the next page.

`buscar-ofertas` items come from the result cards: `reference`, `title`, `url`, `company`, `date` (publication, dd/mm/yyyy; old 2023 offers stay listed), `location` («100% remoto», «Madrid (Híbrido)», «Barcelona y otras»), `remote`, `role`, `salary` and `applied`; `total` is the page heading's count. References are 20 lowercase alphanumerics, not only hex. A province filter (`pr`) also returns every 100% remote offer, and a province with no local offers returns only remote ones: read `remote`/`location`, or add `en_remoto=2,3` for local offers only. A search with no results answers a redirect to a different suggested keyword; the CLI returns `items: []`, `total: 0`, `redirected: true` instead of a session error.

`buscar-ofertas`, `ofertas-por-tecnologia` and `mis-candidaturas` always carry `truncated` and `next_cursor`: pass it to `--cursor` (the same as `--page`) for the next page; it is null when nothing is left or the list cannot go on from there (`--limit` cut the page: repeat without it). `mis-candidaturas` items add `company` and `external` («(Oferta externa)»: the click only registered on Tecnoempleo; the employer's own ATS application is separate and not tracked here). Past the last page the site repeats the last page; the CLI returns `items: []`, `past_last_page: true` and `last_page`. Page until `next_url` is null.

`ver-oferta` and `validar-inscripcion --live-form` add `external` (the page says «En esta oferta serás redirigido a la pagina web de la empresa»: «Inscribirme a Oferta» registers at once and leaves for the employer site, so the CLI cannot finish the application and the redirect URL is never seen) and `announced_questions` (the «Preguntas Valorativas» block some employers put in the description). Mandatory «Preguntas valorativas» otherwise live only on the final `/enviar.php` form; `apply` treats every visible control other than the CV, letter and template controls as a question and skips with `missing_answers` and `question_fields` until each one is answered. Questions asked after registering use `ver-cuestionario`.

## Application and other previews

```sh
tecnoempleo validar-inscripcion "$OFFER_URL" --dry-run
tecnoempleo apply "$OFFER_URL" --form-file ./saved-native-form.json --answers-file ./answers.json --fields ./fields.json --dry-run
```

`validar-inscripcion` shows a registration route template. Add `--live-form` to read the public offer and check its registration control. `--form-file` accepts a captured native POST form with `action`, `method`, `encoding` and `fields` (nothing captures a fresh one: the registration GET that would reveal it is itself blocked, see above). The current final form is `multipart/form-data` ([fixtures/enviar-form.json](fixtures/enviar-form.json)): the preview lists its parts in send order with `body: null`, and `--send` posts the same parts as `multipart/form-data` (the client adds the boundary). Preserve native option values, checked state and submit controls. Keep form captures and questionnaire URLs private. `--answers-file` holds fixed answers by native question name. `--fields` holds other native field overrides.

Use `apply --send` only after approval of the exact application and its answers. It performs one POST and checks the application list. An uncertain result stops without a resend. GET to either registration route is blocked because it can register an application directly. Use `responder-cuestionario --url-file FILE --form-file FILE` to build an offline questionnaire preview from a saved native form. CV editor and account forms send only with `--confirm`; the other observed write actions are preview-only. With or without `--dry-run`, previews send no portal requests by default. A shipped sample (`source: shipped_sample`) uses redacted or empty values. A route template (`source: route_template`) describes the action when the current form is needed. Use `--form-file FILE` where supported for a saved form, or `--live-form` to explicitly read the current form over HTTP. `--live-form` does not submit it. `COMMAND --help` lists the available options.

`tecnoempleo doctor` is an offline self-check (versions, route count, runtime-file names, secret names, auth source, cooldown left, exit table). It makes no network call. `doctor --live` adds exactly one GET of the account page (`/profesionales/candidat.php`) over HTTP; it never signs in and never repeats the read, so an expired session is exit 3. `tecnoempleo drift` checks offline that every fixture and handler in `fixtures/manifest.json` exists; `drift --live` re-fetches the pinned public assets (`bundles` in the manifest: `core.min.js` by hash, the home page by the public routes it links) and reports a non-200 answer or a missing literal as drift (exit 1); a changed `core.min.js` hash with every literal present is only shown as `same_bytes: false` in `data.bundles` (the vendor theme republishes the file; re-pin the hash after checking); a 403/429/challenge saves the shared cooldown and exits 5. Every blocked path saves that cooldown, including a challenge seen in the response of `doctor --live` itself. `scripts/check` runs the offline checks (abbreviated flags rejected, the session guard, counts, fixtures); `scripts/coverage.py` regenerates the counts in [docs/endpoints.md](docs/endpoints.md). Option parsing is strict: unknown or abbreviated flags (`--sen`, `--conf`) are usage errors.

### Selftest and response drift

`tecnoempleo selftest` checks the recorded response for every read task offline. Run `tecnoempleo selftest --live` to check the website over HTTP with the imported cookie file. It discovers offer, application and CV editor inputs from earlier reads, leaves at least ten seconds after each request, skips private screening links and stops on cooldown. If the candidate session fails, it continues with public reads and reports the account reads as failed. Use `--json` for the same result in a v2 envelope. Any failed row exits 4. An optional `TECNOEMPLEO_COORDINATION_LOCK` path takes a shared external `flock` for each live task, for runs sharing one cookie file. `TECNOEMPLEO_MIN_INTERVAL_MS` sets a minimum interval for ordinary CLI traffic when sharing a paced run.

Each read checks the response shape against `fixtures/response-schema.json`. A missing, null or wrongly typed required field exits 4 with outcome `drift` and names the command and field. Missing, null, empty or wrongly typed optional fields keep exit 0 and add entries to the envelope's `warnings` array, each with `code`, `command` and `field`. The default already uses this behavior, and `--soft-drift` remains accepted for existing callers. Selftest drift rows show the command and field.

Public job, offer and company reads skip the candidate session check. They never follow redirects. A recognized search suggestion returns an empty search result. A challenge or a redirect the client cannot identify exits 5 and saves a cooldown. An identified unexpected redirect exits 4.

`tecnoempleo drift` replays the recorded read envelopes against those schemas across the task and advanced layers. To update the schema, run `python3 scripts/generate-response-schema.py PRIVATE_CAPTURE_DIRECTORY` and review the structure before replacing the fixture. Keep captures outside Git.

There is no `withdraw` command: no saved capture of the candidate site shows a withdraw or cancel-application control (only move, mark and resend, all previews). Do not guess one; add it from a real capture of the control.

## Output and exit codes

`--json` is accepted before or after the command (output is always JSON). Every result, including usage errors, is one family envelope: `{"schema_version":2,"ok":…,"outcome":…,"exit_code":…,"data":…,"error":…}`. `outcome` is `ok`, `preview` (a `--dry-run` result) or the error name in the table below. Failure sets `data` to null and `error` to `{"code":"usage","message":…,"retryable":…,"write_happened":…,"next_step":…}` plus `http` (and `details` when known); `code` is the outcome name (`upstream` for `unconfirmed`), the number is `exit_code`. `write_happened` is `"unknown"` when a write was sent and got no plain yes or no (network cut, 5xx/408, a 403, 429 or challenge on the write itself, a read-back that fails or does not show it): exit 6, outcome `unconfirmed`, `code` `upstream`; it may have landed, `next_step` names the command that reads it back, never resend. It is `false` for everything else: a read, a cooldown that was already running (nothing was sent), a 401 or another 4xx. Non-GET requests never follow redirects. `schema_version` is the family contract version, 2 in every CLI (1 had a different `error` shape per CLI); new keys and new values of a key (`write_happened` says `"unknown"` where it said `null`) do not change it. Callers read `ok`, `outcome`, `exit_code` and ignore unknown keys. The saved output examples under `fixtures/outputs/` use the same envelope with sanitized or fictional data.

| Exit | Outcome | Meaning |
|---|---|---|
| 0 | `ok`, `preview` | success or preview |
| 1 | `failed` | local runtime failure, drift detected |
| 2 | `usage` | invalid input |
| 3 | `session` | session unavailable (also: a preview met an expired session) |
| 4 | `unavailable`, `drift` | Tecnoempleo failed (network, unexpected HTTP status, 503), rejected the request, the resource or contract is unavailable, or a response field changed |
| 5 | `blocked` | 403, 429 or challenge on a read, or a running cooldown; 403/429/challenge save a cooldown honouring Retry-After (seconds or HTTP date, at least 60 s; one hour when the site gave none) |
| 6 | `unconfirmed` | a write was sent and may have landed; read it back, never resend |

## Tests

Run `uv sync --locked --python 3.12 && uv run --locked pytest` for the offline suite. It blocks sockets and answers every page read from a recorder. Run `uv run --locked python scripts/command-inventory.py --check` to verify the generated help, or omit `--check` to regenerate it. CI checks the README and runs Gitleaks and TruffleHog on the committed tree.

## Troubleshooting

- Exit 3 `session`: the session expired and the user's Chrome profile holds no newer one, and it could not sign in by itself (stderr says why; `TECNOEMPLEO_CDP`): open Tecnoempleo once in the user's Chrome.
- Exit 5 `blocked`: wait out the cool-down or the other running command; never loop.
- Exit 2 asking for `--cv`: pass `--cv N` or set `TECNOEMPLEO_CV_ID`.
- Exit 4 `drift`: review the named response field and run `tecnoempleo drift` to check the recorded contract.
- `drift --live` exit 1: the site's assets changed; check the affected routes first.

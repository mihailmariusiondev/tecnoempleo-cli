# Tecnoempleo CLI

A command-line client for the candidate side of Tecnoempleo (Spanish IT job board): search offers, read an offer, prepare an application, track applications, read employer messages and the CV. Version 1.1.0 ([changelog](CHANGELOG.md)). MIT licensed.

> Unofficial tool, not affiliated with or endorsed by Tecnoempleo. It drives the site's candidate pages through your own browser session; automated use may break the site's terms and get the account suspended. Use it on your own account at your own risk.

Requires Node.js 22+, Linux with `flock`. Page reads go over plain HTTP once `tecnoempleo auth login` stored the site's cookies (see HTTP transport below); otherwise, and for writes, a Chrome signed in to Tecnoempleo with its DevTools port open (`--remote-debugging-port=9222`; never started by the CLI). A logged-out session renews itself: the CLI opens the login form and Chrome's password autofill fills it, with no credential read or stored. Reads repeat once after the login and writes never repeat. One attempt per command; a failed login pauses the CLI for 15 minutes. `--no-relogin` (before or after the command) turns that login off for one command: an expired session then fails with exit 3, for scripts that must never type into Chrome. Previews that explicitly read a current form never log in or open a tab. An expired or missing session fails with exit 3. Two-step verification or a captcha needs a human.

## Install

From a checkout with Node.js 22 or later:

```sh
git clone https://github.com/mihailmariusiondev/tecnoempleo-cli.git && cd tecnoempleo-cli
npm install -g .
```

## Task commands

Use `tecnoempleo COMMAND --help` for each command's arguments.

<!-- command-inventory:start -->
```text
Usage: tecnoempleo [--json] [--no-relogin] [--soft-drift] COMMAND [ARGS]

Tecnoempleo candidate account through your signed-in Chrome. Task commands:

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
  apply OFFER_URL [--form-file FILE | --form-out FILE] [--answers-file FILE] [--fields FILE] [--cv N] [--dry-run | --send]
      Prepare an application: --form-out saves the final form already loaded in Chrome, --form-file previews a saved form with --answers-file. Use --dry-run to preview. --send requires approval of the exact text.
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
  guardar-alertas [--form-file FILE | --live-form] [--fields FILE] [--control NAME] [--dry-run]
      Preview changing the job alerts (--dry-run only; never sent).

CV y cuenta:
  mis-cvs [--cv N]
      Read the CV (--cv N or TECNOEMPLEO_CV_ID) and its editors: one entry per section with its open/add urls and one url per existing item (id).
  ver-cv-en-texto [--url URL | --cv N]
      Read the free-text CV editor.
  guardar-cv-en-texto [--url URL | --cv N] [--fields FILE] [--submit NAME] [--live-form] [--dry-run]
      Preview changing the free-text CV (--fields FILE, --dry-run only; never sent).
  ver-experiencia [--url URL | --cv N]
      Read the work-experience editor of the CV.
  ver-tecnologias [--url URL | --cv N]
      Read the technologies editor of the CV.
  cartas-de-presentacion [--param NAME=VALUE ...]
      Read the saved cover letters.
  mi-cuenta [--param NAME=VALUE ...]
      Open the account home page and renew an expired Chrome session unless --no-relogin. For account settings use configuracion.
  configuracion [--param NAME=VALUE ...]
      Open my account settings (privacy, e-mail, password and notices).

Setup:
  auth login (--cookie-file FILE|- | --from-chrome) | status | logout
      Import, check or drop the cookie file the HTTP transport reads (no Chrome needed afterwards).
  doctor [--live]
      Check local CLI configuration without network. Use doctor --live to verify the Chrome session with one account read and no login attempt.
  selftest [--live]
      Check recorded responses offline or run every safe read task live with discovered inputs.
  drift [--live]
      Detect changes to the Tecnoempleo website or its CLI contract. Use drift --live to check the public site assets for changes; offline checks local fixtures.

Writes preview by default; --dry-run is explicit preview. Only apply can submit a change, with --send after approval.
A read whose session expired logs in once through Chrome autofill; --no-relogin (any position) makes it fail with exit 3 instead.
Output is always one JSON envelope (exit 0 ok, 2 usage, 3 session, 4 unavailable, 5 blocked). COMMAND --help shows options.

Advanced: `tecnoempleo api --help` lists the 78 endpoint commands; call them as `tecnoempleo api COMMAND` or `tecnoempleo COMMAND`.
```
<!-- command-inventory:end -->

No read or preview reaches the registration routes (`/validacion_enviar.php`, `/enviar.php`): a GET there can register an application, so the transport refuses it, and `apply` works only from a saved form (`--form-file`) or a final form already loaded in Chrome (`--form-out`), posting only with `--send`.

## HTTP transport (no browser)

```sh
tecnoempleo auth login --from-chrome        # or --cookie-file FILE|- : a JSON list of cookies (name, value, domain, path, secure, expires)
tecnoempleo mis-candidaturas
```

Cookies and the browser's User-Agent (Cloudflare binds its clearance to it) are kept 0600 in `${XDG_DATA_HOME:-~/.local/share}/tecnoempleo-cli/cookies.json`; cookies the site rotates are written back. `auth status` shows names only, `auth logout` deletes the file. Page reads (every command but `apply --send`) then need no Chrome. A logged-out session still renews itself through Chrome autofill and re-imports the new cookies, so Chrome is only the fallback for login and writes. `TECNOEMPLEO_TRANSPORT=chrome|http|auto` forces one (default `auto`: HTTP once the cookie file exists). The page parsing runs in jsdom, the only runtime dependency (`npm install`).

## Advanced: endpoint commands

`tecnoempleo api --help` lists the endpoint layer, one command per observed route ([endpoint → command → fixtures and JSON output](docs/endpoints.md)). Call them as `tecnoempleo api COMMAND` or, as before, `tecnoempleo COMMAND`; every old name and its output are unchanged.

## Configuration

Every setting is read in this order: the environment variable, then the optional file `${XDG_CONFIG_HOME:-~/.config}/<tool>/config`, then the generic default. That file holds non-secret settings only, one `KEY=VALUE` per line (`#` starts a comment, surrounding quotes are dropped). See [config.example](config.example). The CLI reads credentials through the active Chrome session.

Here `<tool>` is `tecnoempleo-cli`.

| Variable | Default | Meaning |
|---|---|---|
| `TECNOEMPLEO_CDP_PORT` | `9222` | DevTools port of the signed-in Chrome |
| `TECNOEMPLEO_TRANSPORT` | `auto` | `chrome`, `http` or `auto` (HTTP once a cookie file exists) |
| `TECNOEMPLEO_USER_AGENT` | the one saved by `auth login --from-chrome` | User-Agent of the HTTP transport |
| `TECNOEMPLEO_CDP_TAB` | unset | Optional Chrome target ID. Limits reads to that Tecnoempleo tab when coordinating multiple tools on one browser. |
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

Use each command's `--help` for parameters. Editor URLs come from `mis-cvs`: `editors` holds one entry per CV section with its open/add `urls` and one `{id, url}` per existing item. `mensajes-con-empresas` adds `items` (id, label, url) and `count`; both are `null` when the page has messages but no message link was recognised (no non-empty inbox has been captured yet), then read `text`. Tecnoempleo's search has no salary filter: filter the `salary` of `buscar-ofertas` items yourself. Search option codes come from `buscar-empleo`. Paginated commands expose a next URL when present.

`buscar-ofertas` items come from the result cards: `reference`, `title`, `url`, `company`, `date` (publication, dd/mm/yyyy; old 2023 offers stay listed), `location` («100% remoto», «Madrid (Híbrido)», «Barcelona y otras»), `remote`, `role`, `salary` and `applied`; `total` is the page heading's count. References are 20 lowercase alphanumerics, not only hex. A province filter (`pr`) also returns every 100% remote offer, and a province with no local offers returns only remote ones: read `remote`/`location`, or add `en_remoto=2,3` for local offers only. A search with no results answers a redirect to a different suggested keyword; the CLI returns `items: []`, `total: 0`, `redirected: true` instead of a session error.

`mis-candidaturas` items add `company` and `external` («(Oferta externa)»: the click only registered on Tecnoempleo; the employer's own ATS application is separate and not tracked here). Past the last page the site repeats the last page; the CLI returns `items: []`, `past_last_page: true` and `last_page`. Page until `next_url` is null.

`ver-oferta` and `validar-inscripcion --live-form` add `external` (the page says «En esta oferta serás redirigido a la pagina web de la empresa»: «Inscribirme a Oferta» registers at once and leaves for the employer site, so the CLI cannot finish the application and the redirect URL is only visible in Chrome after the click) and `announced_questions` (the «Preguntas Valorativas» block some employers put in the description). Mandatory «Preguntas valorativas» otherwise live only on the final `/enviar.php` form; `apply` treats every visible control other than the CV, letter and template controls as a question and skips with `missing_answers` and `question_fields` until each one is answered. Questions asked after registering use `ver-cuestionario`.

## Application and other previews

```sh
tecnoempleo validar-inscripcion "$OFFER_URL" --dry-run
tecnoempleo apply "$OFFER_URL" --form-out NEW_PRIVATE_FILE --dry-run
tecnoempleo apply "$OFFER_URL" --form-file ./saved-native-form.json --answers-file ./answers.json --fields ./fields.json --dry-run
```

`validar-inscripcion` shows a registration route template. Add `--live-form` to read the public offer and check its registration control. `--form-out` reads an already loaded final form over local CDP. `--form-file` accepts a captured native POST form with `action`, `method`, `encoding` and `fields`. The current final form is `multipart/form-data` ([fixtures/enviar-form.json](fixtures/enviar-form.json)): the preview lists its parts in send order with `body: null`, and `--send` posts the same parts as `FormData` (the browser adds the boundary). Preserve native option values, checked state and submit controls. Keep form captures and questionnaire URLs private. `--answers-file` holds fixed answers by native question name. `--fields` holds other native field overrides.

Use `apply --send` only after approval of the exact application and its answers. It performs one POST and checks the application list. An uncertain result stops without a resend. GET to either registration route is blocked because it can register an application directly. Use `responder-cuestionario --url-file FILE --form-file FILE` to build an offline questionnaire preview from a saved native form. Other observed write actions are preview-only. With or without `--dry-run`, previews send no portal requests by default. A shipped sample (`source: shipped_sample`) uses redacted or empty values. A route template (`source: route_template`) describes the action when the current form is needed. Use `--form-file FILE` where supported for a saved form, or `--live-form` to explicitly read the current form through Chrome. `--live-form` does not submit it. `COMMAND --help` lists the available options.

`tecnoempleo doctor` is an offline self-check (versions, route count, runtime-file names, secret names, auth source, cooldown left, exit table). It makes no network call and never touches Chrome. `doctor --live` adds exactly one GET of the account page (`/profesionales/candidat.php`) through the signed-in Chrome; like a preview it never logs in, never opens a tab and never repeats the read, so an expired session is exit 3. `tecnoempleo drift` checks offline that every fixture and handler in `fixtures/manifest.json` exists; `drift --live` re-fetches the pinned public assets (`bundles` in the manifest: `core.min.js` by hash, the home page by the public routes it links) and reports a changed `core.min.js` hash, a non-200 answer or a missing literal as drift (exit 1); a 403/429/challenge saves the shared cooldown and exits 5. Every blocked path saves that cooldown, including a challenge tab already open in Chrome before any request (`doctor --live` too). `scripts/check` runs the offline checks (abbreviated flags rejected, the preview login guard, counts, fixtures); `scripts/coverage.py` regenerates the counts in [docs/endpoints.md](docs/endpoints.md). Option parsing is strict: unknown or abbreviated flags (`--sen`, `--conf`) are usage errors.

### Selftest and response drift

`tecnoempleo selftest` checks the recorded response for every read task offline. Run `tecnoempleo selftest --live` to check the website through the current Chrome session. It discovers offer, application and CV editor inputs from earlier reads, leaves at least ten seconds after each request, skips private screening links and stops on cooldown. If the candidate session fails, it continues with public reads and reports the account reads as failed. Use `--json` for the same result in a v2 envelope. Any failed row exits 4. An optional `TECNOEMPLEO_COORDINATION_LOCK` path takes a shared external `flock` for each live task, for runs coordinating access to Chrome. `TECNOEMPLEO_MIN_INTERVAL_MS` sets a minimum interval for ordinary CLI traffic when sharing a paced run.

Each read checks the response shape against `fixtures/response-schema.json`. A missing, null or wrongly typed required field exits 4 with outcome `drift` and names the command and field. Missing, null, empty or wrongly typed optional fields keep exit 0 and add entries to the envelope's `warnings` array, each with `code`, `command` and `field`. The default already uses this behavior, and `--soft-drift` remains accepted for existing callers. Selftest drift rows show the command and field.

Public job, offer and company reads use Chrome as transport and skip the candidate session check. They never follow redirects. A recognized search suggestion returns an empty search result. A challenge or an opaque redirect Chrome cannot identify exits 5 and saves a cooldown. An identified unexpected redirect exits 4.

`tecnoempleo drift` replays the recorded read envelopes against those schemas across the task and advanced layers. To update the schema, run `python3 scripts/generate-response-schema.py PRIVATE_CAPTURE_DIRECTORY` and review the structure before replacing the fixture. Keep captures outside Git.

There is no `withdraw` command: no saved capture of the candidate site shows a withdraw or cancel-application control (only move, mark and resend, all previews). Do not guess one; add it from a real capture of the control.

## Output and exit codes

`--json` is accepted before or after the command (output is always JSON). Every result, including usage errors, is one family envelope: `{"schema_version":2,"ok":…,"outcome":…,"exit_code":…,"data":…,"error":…}`. `outcome` is `ok`, `preview` (a `--dry-run` result) or the error name in the table below. Failure sets `data` to null and `error` to `{"code":"usage","message":…,"retryable":…,"write_happened":…,"next_step":…}` plus `http` (and `details` when known); `code` is the outcome name, the number is `exit_code`. `write_happened` is `null` when the application POST was sent and no receipt followed (network cut, 5xx/408, failed or empty read-back): outcome `write_unverified`, exit 4, it may have landed, check `mis-candidaturas`, never resend. It is `false` for everything else, including a POST refused with 403/429/challenge or another 4xx. Non-GET requests never follow redirects. `schema_version` is the family contract version, 2 in every CLI (1 had a different `error` shape per CLI); a CLI bumps it only when it removes or retypes a documented key, new keys never bump. Callers read `ok`, `outcome`, `exit_code` and ignore unknown keys. The saved output examples under `fixtures/outputs/` use the same envelope with sanitized or fictional data.

| Exit | Outcome | Meaning |
|---|---|---|
| 0 | `ok`, `preview` | success or preview |
| 1 | `failed` | local runtime failure, drift detected |
| 2 | `usage` | invalid input |
| 3 | `session` | session unavailable (also: a preview met an expired session) |
| 4 | `unavailable`, `write_unverified`, `drift` | Tecnoempleo failed (network, unexpected HTTP status, 503), rejected the request, the resource or contract is unavailable, the application POST is unverified, or a response field changed |
| 5 | `blocked` | 403, 429, challenge, cooldown or lock timeout; 403/429/challenge save a cooldown honouring Retry-After (seconds or HTTP date, at least 60 s) |

## Tests

Run `npm test` for the offline suite. It blocks sockets and replaces Chrome with a recorder. Run `python3 scripts/command-inventory.py --check` to verify the generated help, or omit `--check` to regenerate it. CI checks the README and runs Gitleaks and TruffleHog on the committed tree.

## Troubleshooting

- Exit 3 `session`: Chrome is not on `TECNOEMPLEO_CDP_PORT`, has no Tecnoempleo tab, or the login renewal failed (no saved password, captcha or two-step verification): sign in by hand.
- Exit 5 `blocked`: wait out the cool-down or the other running command; never loop.
- Exit 2 asking for `--cv`: pass `--cv N` or set `TECNOEMPLEO_CV_ID`.
- Exit 4 `drift`: review the named response field and run `tecnoempleo drift` to check the recorded contract.
- `drift --live` exit 1: the site's assets changed; check the affected routes first.

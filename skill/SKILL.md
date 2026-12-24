---
name: tecnoempleo-cli
description: "Tecnoempleo via the tecnoempleo CLI: search IT offers, applications, employer messages, CV (oferta, candidatura)."
---

# Tecnoempleo CLI

1. Run `command -v tecnoempleo` and `tecnoempleo mi-cuenta`. Every request goes over plain HTTP with cookies the CLI copies by itself from the user's Chrome profile files (setting `TECNOEMPLEO_CHROME_PROFILE`); no browser is started. The CLI cannot sign in by itself (the login page needs a browser): exit 3 means the user's Chrome holds no signed-in session, so open Tecnoempleo once in the user's Chrome and retry, never paste cookies. Stop on challenges or rate limits.
2. Start from the task commands `tecnoempleo --help` lists, grouped by task (buscar ofertas, candidaturas, mensajes y avisos, CV y cuenta), each with its arguments; `tecnoempleo COMMAND --help` shows its options. Only when none fits, `tecnoempleo api --help` lists the endpoint commands (old names still work as `tecnoempleo COMMAND`); their endpoint and fixture table is the repo's `docs/endpoints.md`. Check the evidence type before treating a form capture as a response.
3. Use `buscar-empleo` for filter codes, `buscar-ofertas` for results, `mis-candidaturas` for references, and `mis-cvs` for editor links (`--cv N` or `TECNOEMPLEO_CV_ID` names the CV). Read the offer using `ver-oferta`. Search items carry `company`, `date`, `location` and `remote`. A `pr` province search also lists every 100% remote offer: filter on `remote`, or add `en_remoto=2,3` for local offers only. `redirected: true` means no results. Both lists return the whole page; `truncated: true` means more remains and `note` says how to get it (`--page N`, or drop `--limit`). Page `mis-candidaturas` until `next_url` is null. There is no salary filter: keep the items whose `salary` meets the minimum. `mensajes-con-empresas` gives `items` and `count` (null: read `text`).
   - `external: true` on `ver-oferta` or `validar-inscripcion` means «Inscribirme a Oferta» registers at once and leaves for the employer's site. Finish that application on the employer site, record its URL from wherever the click landed, and do not count it as complete because `mis-candidaturas` shows it.
   - `announced_questions` lists questions the employer put in the description. Other mandatory questions appear only on the final form. `apply` skips with `question_fields` until each one is answered.
4. Use `validar-inscripcion --dry-run` for the offline route template, or add `--live-form` to inspect the public offer's registration control. `apply` needs a previously saved native form (`--form-file`); never fetch the two registration GET routes (a GET there can itself register the application). Obtain approval for the full text and fixed answers before using `apply --send`.
5. Keep captured forms, questionnaire links and account responses private. Write previews are offline by default and use a shipped sample or route template; add `--live-form` for the current live form or `--form-file FILE` for a saved one (`COMMAND --help` explains `--fields` and `--control`). To change a CV editor or an account form for real, run the same command with `--confirm --fields FILE` (the user's approved values): it reads the live form, sends it once and reads it back (`verified`). `docs/COVERAGE.md` lists what is never sent (credentials, account closure, employer-facing answers).
6. `tecnoempleo doctor` is an offline self-check with no network; `doctor --live` adds one GET of the account page over HTTP and never signs in. Output is one envelope (`ok`, `outcome`, `exit_code`, `data`, `error{code,message,retryable,write_happened,next_step}`); see the README. Exit 5 means stop the batch. Exit 6 (`write_happened: "unknown"`) after `apply --send` means the application may exist, also when the site answered with a block: check `mis-candidaturas`, never resend. `tecnoempleo drift --live` fails (exit 1) when a pinned public asset changed its hash or lost a literal. Use `tecnoempleo selftest` to replay fixtures offline and `selftest --live` to check safe read tasks in the signed-in session. Exit 4 `drift` identifies the changed response field. There is no `withdraw`: the site shows no such control in any saved capture. `apply --send` (or `--confirm`) writes for real and needs the user's approval of the exact text.

```sh
tecnoempleo buscar-ofertas angular --filter en_remoto=1
tecnoempleo mis-candidaturas --page 1
tecnoempleo validar-inscripcion "$OFFER_URL" --dry-run
```

## Command outputs

Read `../fixtures/outputs/COMMAND.json` (one file per command, same name) to inspect the JSON contract before consuming it. Examples use sanitized or fictional data. Previews mask credentials and hidden tokens. Read commands such as `mi-cuenta` return visible page text, which can include personal data. Keep that output local. Write examples show the expected shape with `sin respuesta: no ejecutado por regla`.

## Traps

- Pipes: `set -o pipefail` first, or the exit code you see is the pipe's, not the CLI's. Never `| head -c N` on JSON (it cuts the envelope mid-object): use `--json | jq '...'` or the limit flag (`--limit N`).
- Exit codes: 0 ok or preview, 1 local failure, 2 usage (fix the arguments), 3 not logged in or session expired, 4 upstream failed or response drift, 5 blocked or cool-down (stop and report, never loop), 6 a write was sent but not confirmed, a block or challenge on the write itself included (it may have landed: read it back with the command in `next_step`, never resend). Read `ok`, `outcome`, `exit_code` and the `next_step` hint of the JSON envelope, not the message text.
- Commands have Spanish names: `tecnoempleo buscar-ofertas angular --filter en_remoto=1 --limit 10`, `tecnoempleo ver-oferta OFFER_URL`, `tecnoempleo mis-candidaturas`, `tecnoempleo mensajes-con-empresas`. Filters are NAME=VALUE (`tecnoempleo buscar-empleo` lists the codes), not flags. A bad command only says "Unknown command": read `tecnoempleo --help`.
- Writes preview by default. `tecnoempleo apply OFFER_URL --form-file FILE --dry-run` previews and `--send` sends (only an approved text); the CV, alert and account-form commands (never e-mail or password) send with `--confirm --fields FILE`; `responder-cuestionario` only previews.

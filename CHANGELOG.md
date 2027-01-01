# Changelog

## Unreleased

- `cli-session` 0.2.0: every request is added to the count the site tools share, and waits there when the user's caps file sets a figure for Tecnoempleo. `soupsieve` is pinned.
- A full count is exit 5 with `error.reason` `busy` (it said a cool-down was active), so a caller can tell it from a block. A full count is waited out two minutes at most; the reads that prove a change already sent are never held.
- `TECNOEMPLEO_CDP`: a read whose session is over in the user's Chrome too signs that Chrome in again and is repeated once.
- The reference of an offer is the last segment of its URL, in any case: a title with `rf-` in it gave a wrong one, and `/RF-…` ended in a local error.
- `auth login FILE` without `--cookie-file` is a usage error: the file was ignored and the Chrome session imported instead.
- A session taken from the user's Chrome: a block page that the site sends with a 200 to the account check starts the cool-down, also a Cloudflare or DataDome one in another language.
- A 403 or 429 whose page was cut half-way starts the cool-down like a whole one: it was a retryable network error, and the next request went out at once.
- `mis-candidaturas`: two applications with the same title each keep their own company and status. Both used to carry the first one's.
- `--confirm` no longer reports `verified: true` for a value the site did not keep: a form that shows another value is unconfirmed (exit 6) even if the new one appears elsewhere on the page, a bare number in the page text proves nothing, and `verified` is true only when every field read back.
- `buscar-ofertas`: an offer without a company no longer fails the whole page, `--filter en_remoto=2,3` works as documented, and a refused filter is named.
- `ver-cv-en-texto` returns the CV text as `curriculum`. `auth --help` and `auth login --help` print help, and `search` names `buscar-ofertas`. `doctor` gives `next_command`.
- A write that Tecnoempleo refuses with a 403, 429 or challenge is no longer reported as not sent: it may have landed. It ends in exit 6, `outcome` `unconfirmed`, `error.code` `upstream`, `write_happened` `"unknown"`, never retryable, and `next_step` names the command that reads it back. A timeout, a 5xx or a read-back that does not show the change, which were exit 4 `write_unverified` with `write_happened` null, now end the same way, and so does Ctrl+C, SIGTERM or a local error (a full disk) once the write left. `marcar-notificaciones-leidas --confirm` counts as the write it is: never repeated, a lost answer is unconfirmed, and a redirect to the sign-in is exit 3 instead of success.
- Another account in the user's Chrome never replaces the saved one by itself: the CV ids on the account's own pages are kept in `account.json`, and a renewal needs one of them on Chrome's account page. `auth login` is the deliberate switch.
- `buscar-ofertas`, `ofertas-por-tecnologia` and `mis-candidaturas` always carry `truncated` and `next_cursor`, and `--cursor` is accepted for `--page`. `next_url` stays.
- `cli-session` pin moved: a mistyped word gets a suggestion only when a valid one is one slip away, and an expired login cookie in the Chrome profile counts as no login.

- `buscar-ofertas` and `mis-candidaturas` return the whole page by default. The old default of 25 dropped offers 26 to 30 of each search page without saying so, and `next_url` moved past them. New `truncated` and `note`: what is missing (cut by `--limit`, or more pages) and how to get it.

- A session id the server does not know yet (none in the jar, or the dead copy from the Chrome profile) is answered with a 302 to the same page plus `?ecuenta=2` that signs the new id in with `te_sesion_token`; it was read as an expired session (exit 3, `doctor --live` failing right after a sign-in). The read now repeats once with the id the server issued, without replacing it from the profile. A dead token still goes to `/finsesion.php` and stays exit 3.

- A mistyped command or flag is a usage envelope (exit 2) that names the bad word and puts the corrected full command in `next_step` (`Did you mean \`tecnoempleo doctor --live\`?`), else the `--help` to run. `cli-session` pin bumped for its `hint()`.

- `--confirm` on every CV editor and account form command (`guardar-*`, `anadir-*`, `crear-cv`, `mover-candidaturas`, ...): reads the live form, puts `--fields` in, POSTs it once (never repeated) and reads the page back; a value that does not read back is exit 4 `write_unverified`. `marcar-notificaciones-leidas --confirm` sends its one GET. `apply --confirm` is an alias of `--send`. New `docs/COVERAGE.md` (generated table of every site feature and its command; what is never sent and why).

- `drift --live` no longer fails on new `core.min.js` bytes alone: the file is a vendor theme script that changes while the `data-ajax-url-self-populate` handling the CLI relies on stays; only a non-200 answer or a missing literal is drift. The pinned hash is refreshed.
- Rewritten in Python on the shared `cli-session` library: Chrome-profile cookies and User-Agent, the one renewal of a refused session, pacing and cool-down. Same commands, flags, JSON envelope and exit codes. Pages are parsed with BeautifulSoup and html5lib instead of jsdom. Needs `uv` and Python 3.11.5+ instead of Node 22.13+. Changes you can see: the cool-down and pacing live in one `rate` file under `${XDG_STATE_HOME:-~/.local/state}/tecnoempleo-cli/` (it survives a reboot; `tecnoempleo.lock`, `.backoff` and `.last-read` under `XDG_RUNTIME_DIR` are gone); a stop without `Retry-After` cools down for an hour instead of a minute; a second command waits for the first instead of failing with exit 5 after 45 s; the cookie jar is a plain list (a jar the Node version wrote is re-read from the Chrome profile once); `doctor` reports `python` and `state.state_file` instead of `node` and `state.runtime_prefix`/`lock_file_present`; the human table of `selftest` (without `--json`) is plain text. `scripts/differential.py` is dropped: it needed a browser tab.
- The session is copied by the CLI itself from the user's Chrome profile files (its Tecnoempleo cookies, that Chrome's User-Agent) when the jar is missing or rejected; no browser, no CDP. `auth login` without arguments does it on demand; the exit 3 next step is now to open Tecnoempleo once in the user's Chrome. Needs Node 22.13+.
- Deleted the Chrome transport. Every request, reads and writes (`apply --send`, the help search), is now plain HTTP with the cookie jar of `tecnoempleo auth login --cookie-file` (jsdom parses the real pages); no browser runs, ever. An expired session reports why it cannot renew by itself (the login page needs a browser) instead of driving Chrome's autofill. Removed: `auth login --from-chrome`, `--no-relogin`, `TECNOEMPLEO_CDP_PORT`/`TECNOEMPLEO_CDP_TAB`, `apply --form-out` (capturing the final application form needed the registration GET itself, which can register the application — there is no safe HTTP replacement; use a previously saved `--form-file`). `abrir-inscripcion` (`GET /enviar.php`) is now always blocked offline, consistent with its sibling registration route. New runtime dependency: jsdom.

- Add `selftest` for offline response replay and paced live checking of candidate read tasks.
- `mis-candidaturas`: archived and external applications show no status badge, so `status` is optional (null) instead of drift on pages that hold one; «Leído:» is no longer taken as a status; the last card of a page ends at the «Resultado:» footer instead of swallowing the certificate text. `mensajes-con-empresas` no longer warns on the empty inbox.
- Return optional response drift as structured warnings by default. Required field drift exits 4 with the command and field, including in selftest rows.
- Skip candidate session renewal for public reads. Stop on challenge redirects with exit 5 and a saved cooldown.
- Accept a saved native questionnaire form for an offline field-level preview.
- Add optional company URLs to search items and offer details when the site provides company links. Allow a read to target a dedicated Chrome tab.

- Command audit: no commands removed. All 29 task/setup commands and 78 advanced commands are discoverable through native help.
- Breaking preview behavior: write commands preview offline by default, with or without `--dry-run`. Use `--live-form` for the previous current-form behavior of CV, questionnaire and registration previews. Application submission still requires `--send`.

- `--no-relogin`: an expired session fails with exit 3 instead of the Chrome autofill login (default unchanged).
- `mensajes-con-empresas` returns `items` and `count` next to the page text.
- `mis-cvs` `editors`: one entry per CV section (`editor`, `urls`, `items` with ids) instead of 68 links with repeated labels.
- `buscar-ofertas` help says Tecnoempleo has no salary filter.
- Eval: 3 new tasks plus 1 known-uncovered row (withdraw an application: the portal has no withdraw action); 97.7 % against 90.7 % for the 1.1.0 help.

## 1.1.0 (2026-11-29)

- Task layer: `tecnoempleo --help` lists only 27 task commands (plus `doctor` and `drift`) grouped by job-hunt task, each with a task description and its arguments. No new route: the task layer is a curated set of existing commands, and none of them reaches the registration routes (`apply` still needs a saved or loaded form and posts only with `--send`).
- `tecnoempleo api --help` lists the endpoint layer; `tecnoempleo api COMMAND` and the old `tecnoempleo COMMAND` run the same command.
- Agent eval (`evals/`): 40 tasks, 97.5 % with the task layer against 50.0 % with the old help.
- MIT licence, security policy.

## 1.0.0 (2026-11-28)

- First packaged release: named commands for the observed candidate endpoints, envelope v2 and the family exit table, previews before every write, `doctor`, `drift`, offline test suite.

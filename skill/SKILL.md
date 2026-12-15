---
name: tecnoempleo-cli
description: "Use for any Tecnoempleo task: search IT offers, read applications and employer messages, read or preview CV changes, prepare an application (oferta, candidatura, CV). The tecnoempleo CLI does it with no browser, so never open tecnoempleo.com in Chrome for these."
---

# Tecnoempleo CLI

1. Run `command -v tecnoempleo` and `tecnoempleo mi-cuenta`. Every request goes over plain HTTP with cookies the CLI copies by itself from the owner Chrome profile's files (setting `TECNOEMPLEO_CHROME_PROFILE`); no browser is started. The CLI cannot sign in by itself (Cloudflare managed challenge on the login page): exit 3 means the owner Chrome holds no signed-in session, so open Tecnoempleo once in the owner Chrome and retry, never paste cookies. Stop on challenges or rate limits.
2. Start from the task commands `tecnoempleo --help` lists, grouped by task (buscar ofertas, candidaturas, mensajes y avisos, CV y cuenta), each with its arguments; `tecnoempleo COMMAND --help` shows its options. Only when none fits, `tecnoempleo api --help` lists the endpoint commands (old names still work as `tecnoempleo COMMAND`); their endpoint and fixture table is the repo's `docs/endpoints.md`. Check the evidence type before treating a form capture as a response.
3. Use `buscar-empleo` for filter codes, `buscar-ofertas` for results, `mis-candidaturas` for references, and `mis-cvs` for editor links (`--cv N` or `TECNOEMPLEO_CV_ID` names the CV). Read the offer using `ver-oferta`. Search items carry `company`, `date`, `location` and `remote`. A `pr` province search also lists every 100% remote offer: filter on `remote`, or add `en_remoto=2,3` for local offers only. `redirected: true` means no results. Page `mis-candidaturas` until `next_url` is null. There is no salary filter: keep the items whose `salary` meets the minimum. `mensajes-con-empresas` gives `items` and `count` (null: read `text`).
   - `external: true` on `ver-oferta` or `validar-inscripcion` means «Inscribirme a Oferta» registers at once and leaves for the employer's site. Finish that application on the employer site, record its URL from wherever the click landed, and do not count it as complete because `mis-candidaturas` shows it.
   - `announced_questions` lists questions the employer put in the description. Other mandatory questions appear only on the final form. `apply` skips with `question_fields` until each one is answered.
4. Use `validar-inscripcion --dry-run` for the offline route template, or add `--live-form` to inspect the public offer's registration control. `apply` needs a previously saved native form (`--form-file`); never fetch the two registration GET routes (a GET there can itself register the application). Obtain approval for the full text and fixed answers before using `apply --send`.
5. Keep captured forms, questionnaire links and account responses private. Write previews are offline by default and use a shipped sample or route template; add `--live-form` for the current live form or `--form-file FILE` for a saved one (`COMMAND --help` explains `--fields` and `--control`). To change a CV editor or an account form for real, run the same command with `--confirm --fields FILE` (the user's approved values): it reads the live form, sends it once and reads it back (`verified`). `docs/COVERAGE.md` lists what is never sent (credentials, account closure, employer-facing answers).
6. `tecnoempleo doctor` is an offline self-check with no network; `doctor --live` adds one GET of the account page over HTTP and never signs in. Output is one envelope (`ok`, `outcome`, `exit_code`, `data`, `error{code,message,retryable,write_happened,next_step}`); see the README. Exit 5 means stop the batch. `write_happened: null` (outcome `write_unverified`) after `apply --send` means the application may exist: check `mis-candidaturas`, never resend. `tecnoempleo drift --live` fails (exit 1) when a pinned public asset changed its hash or lost a literal. Use `tecnoempleo selftest` to replay fixtures offline and `selftest --live` to check safe read tasks in the signed-in session. Exit 4 `drift` identifies the changed response field. There is no `withdraw`: the site shows no such control in any saved capture. `apply --send` (or `--confirm`) writes for real and needs the user's approval of the exact text.

```sh
tecnoempleo buscar-ofertas angular --filter en_remoto=1
tecnoempleo mis-candidaturas --page 1
tecnoempleo validar-inscripcion "$OFFER_URL" --dry-run
```

## Command outputs

Use the links below to inspect the JSON contract before consuming a command. Examples use sanitized or fictional data. Previews mask credentials and hidden tokens. Read commands such as `mi-cuenta` return visible page text, which can include personal data. Keep that output local. Write examples show the expected shape with `sin respuesta: no ejecutado por regla`. The examples live in `fixtures/outputs/`.

- [`buscar-empleo`](../fixtures/outputs/buscar-empleo.json)
- [`buscar-ofertas`](../fixtures/outputs/buscar-ofertas.json)
- [`ofertas-por-tecnologia`](../fixtures/outputs/ofertas-por-tecnologia.json)
- [`ver-oferta`](../fixtures/outputs/ver-oferta.json)
- [`mis-candidaturas`](../fixtures/outputs/mis-candidaturas.json)
- [`informacion-del-proceso`](../fixtures/outputs/informacion-del-proceso.json)
- [`ver-oferta-inscrita`](../fixtures/outputs/ver-oferta-inscrita.json)
- [`mensajes-con-empresas`](../fixtures/outputs/mensajes-con-empresas.json)
- [`mis-cvs`](../fixtures/outputs/mis-cvs.json)
- [`guardar-cv`](../fixtures/outputs/guardar-cv.json)
- [`ver-cuestionario`](../fixtures/outputs/ver-cuestionario.json)
- [`responder-cuestionario`](../fixtures/outputs/responder-cuestionario.json)
- [`ver-cursos`](../fixtures/outputs/ver-cursos.json)
- [`anadir-cursos`](../fixtures/outputs/anadir-cursos.json)
- [`ver-cv-en-texto`](../fixtures/outputs/ver-cv-en-texto.json)
- [`guardar-cv-en-texto`](../fixtures/outputs/guardar-cv-en-texto.json)
- [`ver-datos-personales`](../fixtures/outputs/ver-datos-personales.json)
- [`guardar-datos-personales`](../fixtures/outputs/guardar-datos-personales.json)
- [`ver-estudios`](../fixtures/outputs/ver-estudios.json)
- [`guardar-estudios`](../fixtures/outputs/guardar-estudios.json)
- [`ver-experiencia`](../fixtures/outputs/ver-experiencia.json)
- [`guardar-experiencia`](../fixtures/outputs/guardar-experiencia.json)
- [`ver-funciones`](../fixtures/outputs/ver-funciones.json)
- [`guardar-funciones`](../fixtures/outputs/guardar-funciones.json)
- [`ver-identidad`](../fixtures/outputs/ver-identidad.json)
- [`guardar-identidad`](../fixtures/outputs/guardar-identidad.json)
- [`ver-idiomas`](../fixtures/outputs/ver-idiomas.json)
- [`guardar-idiomas`](../fixtures/outputs/guardar-idiomas.json)
- [`ver-otras-especificaciones`](../fixtures/outputs/ver-otras-especificaciones.json)
- [`guardar-otras-especificaciones`](../fixtures/outputs/guardar-otras-especificaciones.json)
- [`ver-referencias`](../fixtures/outputs/ver-referencias.json)
- [`anadir-referencias`](../fixtures/outputs/anadir-referencias.json)
- [`ver-tecnologias`](../fixtures/outputs/ver-tecnologias.json)
- [`guardar-tecnologias`](../fixtures/outputs/guardar-tecnologias.json)
- [`validar-inscripcion`](../fixtures/outputs/validar-inscripcion.json)
- [`abrir-inscripcion`](../fixtures/outputs/abrir-inscripcion.json)
- [`apply`](../fixtures/outputs/apply.json)
- [`opciones-cv`](../fixtures/outputs/opciones-cv.json)
- [`mi-cuenta`](../fixtures/outputs/mi-cuenta.json)
- [`crear-cv`](../fixtures/outputs/crear-cv.json)
- [`historial-de-candidaturas`](../fixtures/outputs/historial-de-candidaturas.json)
- [`candidaturas-espontaneas`](../fixtures/outputs/candidaturas-espontaneas.json)
- [`quien-ve-mi-cv`](../fixtures/outputs/quien-ve-mi-cv.json)
- [`mis-alertas`](../fixtures/outputs/mis-alertas.json)
- [`mis-ofertas-favoritas`](../fixtures/outputs/mis-ofertas-favoritas.json)
- [`ofertas-recomendadas`](../fixtures/outputs/ofertas-recomendadas.json)
- [`mis-recomendaciones`](../fixtures/outputs/mis-recomendaciones.json)
- [`mis-notificaciones`](../fixtures/outputs/mis-notificaciones.json)
- [`perfil-publico`](../fixtures/outputs/perfil-publico.json)
- [`formacion-it`](../fixtures/outputs/formacion-it.json)
- [`opinion-de-usuarios`](../fixtures/outputs/opinion-de-usuarios.json)
- [`configuracion`](../fixtures/outputs/configuracion.json)
- [`cartas-de-presentacion`](../fixtures/outputs/cartas-de-presentacion.json)
- [`importar-datos-de-linkedin`](../fixtures/outputs/importar-datos-de-linkedin.json)
- [`cerrar-sesion`](../fixtures/outputs/cerrar-sesion.json)
- [`encontrar-trabajo`](../fixtures/outputs/encontrar-trabajo.json)
- [`empleo-por-provincias`](../fixtures/outputs/empleo-por-provincias.json)
- [`enviar-cv-espontaneo`](../fixtures/outputs/enviar-cv-espontaneo.json)
- [`verificacion-en-dos-pasos`](../fixtures/outputs/verificacion-en-dos-pasos.json)
- [`descargar-datos`](../fixtures/outputs/descargar-datos.json)
- [`cerrar-cuenta`](../fixtures/outputs/cerrar-cuenta.json)
- [`pausar-cuenta`](../fixtures/outputs/pausar-cuenta.json)
- [`cambiar-correo`](../fixtures/outputs/cambiar-correo.json)
- [`cambiar-contrasena`](../fixtures/outputs/cambiar-contrasena.json)
- [`permisos-de-impresion`](../fixtures/outputs/permisos-de-impresion.json)
- [`boletin-y-avisos`](../fixtures/outputs/boletin-y-avisos.json)
- [`guardar-alertas`](../fixtures/outputs/guardar-alertas.json)
- [`gestionar-candidaturas-espontaneas`](../fixtures/outputs/gestionar-candidaturas-espontaneas.json)
- [`mover-candidaturas`](../fixtures/outputs/mover-candidaturas.json)
- [`guardar-carta-de-presentacion`](../fixtures/outputs/guardar-carta-de-presentacion.json)
- [`guardar-perfil-publico`](../fixtures/outputs/guardar-perfil-publico.json)
- [`enviar-opinion`](../fixtures/outputs/enviar-opinion.json)
- [`guardar-correo`](../fixtures/outputs/guardar-correo.json)
- [`guardar-contrasena`](../fixtures/outputs/guardar-contrasena.json)
- [`guardar-permisos-de-impresion`](../fixtures/outputs/guardar-permisos-de-impresion.json)
- [`guardar-boletin-y-avisos`](../fixtures/outputs/guardar-boletin-y-avisos.json)
- [`marcar-notificaciones-leidas`](../fixtures/outputs/marcar-notificaciones-leidas.json)
- [`marcar-candidatura`](../fixtures/outputs/marcar-candidatura.json)
- [`reenviar-candidatura`](../fixtures/outputs/reenviar-candidatura.json)
- [`cargar-carta-de-candidatura`](../fixtures/outputs/cargar-carta-de-candidatura.json)
- [`cargar-comentario-de-candidatura`](../fixtures/outputs/cargar-comentario-de-candidatura.json)
- [`enviar-oferta-a-un-amigo`](../fixtures/outputs/enviar-oferta-a-un-amigo.json)
- [`enviar-oferta-mas-tarde`](../fixtures/outputs/enviar-oferta-mas-tarde.json)
- [`gestionar-mensaje`](../fixtures/outputs/gestionar-mensaje.json)
- [`portada`](../fixtures/outputs/portada.json)
- [`ultimas-ofertas`](../fixtures/outputs/ultimas-ofertas.json)
- [`trabajo-en-madrid`](../fixtures/outputs/trabajo-en-madrid.json)
- [`trabajo-en-barcelona`](../fixtures/outputs/trabajo-en-barcelona.json)
- [`trabajo-por-funcion`](../fixtures/outputs/trabajo-por-funcion.json)
- [`empleo-en-inteligencia-artificial`](../fixtures/outputs/empleo-en-inteligencia-artificial.json)
- [`ayuda`](../fixtures/outputs/ayuda.json)
- [`encuentra-ofertas-de-empleo`](../fixtures/outputs/encuentra-ofertas-de-empleo.json)
- [`gestion-del-curriculum`](../fixtures/outputs/gestion-del-curriculum.json)
- [`empleo-en-el-movil`](../fixtures/outputs/empleo-en-el-movil.json)
- [`alertas-de-empleo-y-comunicaciones`](../fixtures/outputs/alertas-de-empleo-y-comunicaciones.json)
- [`empleo-en-redes-sociales`](../fixtures/outputs/empleo-en-redes-sociales.json)
- [`acciones-de-visibilidad`](../fixtures/outputs/acciones-de-visibilidad.json)
- [`ver-empresa`](../fixtures/outputs/ver-empresa.json)
- [`ver-curso-de-formacion`](../fixtures/outputs/ver-curso-de-formacion.json)
- [`buscar-en-ayuda`](../fixtures/outputs/buscar-en-ayuda.json)
- [`solicitar-copia-de-datos`](../fixtures/outputs/solicitar-copia-de-datos.json)
- [`normas-y-privacidad`](../fixtures/outputs/normas-y-privacidad.json)
- [`mapa-del-sitio`](../fixtures/outputs/mapa-del-sitio.json)
- [`acceso-candidatos`](../fixtures/outputs/acceso-candidatos.json)
- [`alta-de-candidatos`](../fixtures/outputs/alta-de-candidatos.json)

## Traps

- Pipes: `set -o pipefail` first, or the exit code you see is the pipe's, not the CLI's. Never `| head -c N` on JSON (it cuts the envelope mid-object): use `--json | jq '...'` or the limit flag (`--limit N`).
- Exit codes: 0 ok or preview, 1 local failure, 2 usage (fix the arguments), 3 not logged in or session expired, 4 upstream failed or response drift (`write_unverified`: a write may have landed, read it back, never resend), 5 blocked or cool-down (stop and report, never loop). Read `ok`, `outcome`, `exit_code` and the `next_step` hint of the JSON envelope, not the message text.
- Commands have Spanish names: `tecnoempleo buscar-ofertas angular --filter en_remoto=1 --limit 10`, `tecnoempleo ver-oferta OFFER_URL`, `tecnoempleo mis-candidaturas`, `tecnoempleo mensajes-con-empresas`. Filters are NAME=VALUE (`tecnoempleo buscar-empleo` lists the codes), not flags. A bad command only says "Unknown command": read `tecnoempleo --help`.
- Writes use their own word, not `--confirm`: `tecnoempleo apply OFFER_URL --form-file FILE --dry-run` previews, `--send` sends (only an approved text); the CV, alert and questionnaire commands are `--dry-run` only.

# Coverage: every Tecnoempleo candidate feature and its command

Every page and action a signed-in candidate has on tecnoempleo.com is a command, read or write (`tecnoempleo --help`, `tecnoempleo api --help`). Writes preview by default; a CV editor or account form is sent once with `--confirm --fields FILE` and read back (`verified`); `apply` sends with `--send`. The inventory behind the table is `fixtures/manifest.json`; `docs/endpoints.md` links each route to its recorded fixture.

Where the site has no feature the CLI could reach, it says why below. The employer message inbox is read (`mensajes-con-empresas`); replying needs a message an employer opened, which no account has, so the reply form was never observed and no command sends one.

<!-- table:start -->
| Site feature | Command | Status |
|---|---|---|
| `GET /busqueda-empleo.php` | `buscar-empleo` | done |
| `GET /ofertas-trabajo/` | `buscar-ofertas` | done |
| `GET /ofertas-trabajo/{technology}` | `ofertas-por-tecnologia` | done |
| `GET /{offer}/{technologies}/rf-{reference}` | `ver-oferta` | done |
| `GET /profesionales/segui.php` | `mis-candidaturas` | done |
| `GET /profesionales/seguimiento.php` | `informacion-del-proceso` | done |
| `GET /profesionales/leeroff5.php` | `ver-oferta-inscrita` | done |
| `GET /profesionales/mensajesp.php` | `mensajes-con-empresas` | done |
| `GET /profesionales/curriculum.php` | `mis-cvs` | done |
| `POST /profesionales/curriculum.php` | `guardar-cv` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /responder-kq.php` | `ver-cuestionario` | done |
| `POST /responder-kq.php` | `responder-cuestionario` | not sent: answers an employer's screening questionnaire (employer-facing); preview only |
| `GET /profesionales/ajax_controller/modal_cursos.php` | `ver-cursos` | done |
| `POST /profesionales/ajax_controller/modal_cursos.php` | `anadir-cursos` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_cvtxt.php` | `ver-cv-en-texto` | done |
| `POST /profesionales/ajax_controller/modal_cvtxt.php` | `guardar-cv-en-texto` | done: `--confirm`, proven on a test account 15/12/2026 |
| `GET /profesionales/ajax_controller/modal_datos_personales.php` | `ver-datos-personales` | done |
| `POST /profesionales/ajax_controller/modal_datos_personales.php` | `guardar-datos-personales` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_estudios.php` | `ver-estudios` | done |
| `POST /profesionales/ajax_controller/modal_estudios.php` | `guardar-estudios` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_experiencia.php` | `ver-experiencia` | done |
| `POST /profesionales/ajax_controller/modal_experiencia.php` | `guardar-experiencia` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_funciones.php` | `ver-funciones` | done |
| `POST /profesionales/ajax_controller/modal_funciones.php` | `guardar-funciones` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_identidad.php` | `ver-identidad` | done |
| `POST /profesionales/ajax_controller/modal_identidad.php` | `guardar-identidad` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_idiomas.php` | `ver-idiomas` | done |
| `POST /profesionales/ajax_controller/modal_idiomas.php` | `guardar-idiomas` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_otras_especificaciones.php` | `ver-otras-especificaciones` | done |
| `POST /profesionales/ajax_controller/modal_otras_especificaciones.php` | `guardar-otras-especificaciones` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_referencias.php` | `ver-referencias` | done |
| `POST /profesionales/ajax_controller/modal_referencias.php` | `anadir-referencias` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/ajax_controller/modal_tecnologias.php` | `ver-tecnologias` | done |
| `POST /profesionales/ajax_controller/modal_tecnologias.php` | `guardar-tecnologias` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /validacion_enviar.php` | `validar-inscripcion` | not sent: a GET that can register an application (use apply --send) |
| `GET /enviar.php` | `abrir-inscripcion` | not sent: a GET that can register an application (use apply --send) |
| `POST /enviar.php` | `apply` | done: `--send`, not run live (needs an open offer on a test account) |
| `GET /_ajax/select_ajax.php` | `opciones-cv` | done |
| `GET /profesionales/candidat.php` | `mi-cuenta` | done |
| `POST /profesionales/candidat.php` | `crear-cv` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /profesionales/historico_candidaturas_listado.php` | `historial-de-candidaturas` | done |
| `GET /profesionales/verenvios.php` | `candidaturas-espontaneas` | done |
| `GET /profesionales/quien_me_ve.php` | `quien-ve-mi-cv` | done |
| `GET /profesionales/alertas.php` | `mis-alertas` | done |
| `GET /profesionales/favoritos_buscador.php` | `mis-ofertas-favoritas` | done |
| `GET /profesionales/seleccion_ofertas.php` | `ofertas-recomendadas` | done |
| `GET /profesionales/recomendaciones.php` | `mis-recomendaciones` | done |
| `GET /profesionales/notificaciones.php` | `mis-notificaciones` | done |
| `GET /profesionales/conf_perfil_publico.php` | `perfil-publico` | done |
| `GET /profesionales/formacion_ts.php` | `formacion-it` | done |
| `GET /profesionales/encuesta.php` | `opinion-de-usuarios` | done |
| `GET /profesionales/configuracion.php` | `configuracion` | done |
| `GET /profesionales/carta_de_presentacion.php` | `cartas-de-presentacion` | done |
| `GET /profesionales/parseado-datos-linkedin.php` | `importar-datos-de-linkedin` | not sent: external OAuth with LinkedIn, needs the owner's browser |
| `GET /sessionabandon.php` | `cerrar-sesion` | not sent: ends the session the CLI itself uses |
| `GET /buscar-trabajo/encontrar-trabajo.php` | `encontrar-trabajo` | done |
| `GET /trabajo-provincias.php` | `empleo-por-provincias` | done |
| `GET /profesionales/enviocv.php` | `enviar-cv-espontaneo` | not sent: sends the CV to employers |
| `GET /profesionales/auth_2fa.php` | `verificacion-en-dos-pasos` | not sent: security setup that needs the owner's phone |
| `GET /profesionales/exportacion-datos-xml.php` | `descargar-datos` | done |
| `GET /profesionales/bajas.php` | `cerrar-cuenta` | not sent: irreversible account closure |
| `GET /profesionales/bajas_pausa.php` | `pausar-cuenta` | not sent: pauses the whole account; the owner decides |
| `GET /profesionales/cambemail.php` | `cambiar-correo` | done |
| `GET /profesionales/cambpas.php` | `cambiar-contrasena` | done |
| `GET /profesionales/imper.php` | `permisos-de-impresion` | done |
| `GET /profesionales/newsletter.php` | `boletin-y-avisos` | done |
| `POST /profesionales/alertas.php` | `guardar-alertas` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/verenvios.php` | `gestionar-candidaturas-espontaneas` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/segui.php` | `mover-candidaturas` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/carta_de_presentacion.php` | `guardar-carta-de-presentacion` | done: `--confirm`, proven on a test account 15/12/2026 |
| `POST /profesionales/conf_perfil_publico.php` | `guardar-perfil-publico` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/encuesta.php` | `enviar-opinion` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/cambemail.php` | `guardar-correo` | not sent: changes the login e-mail (credentials) |
| `POST /profesionales/cambpas.php` | `guardar-contrasena` | not sent: changes the password (credentials) |
| `POST /profesionales/imper.php` | `guardar-permisos-de-impresion` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `POST /profesionales/newsletter.php` | `guardar-boletin-y-avisos` | done: `--confirm`, proven on a test account 15/12/2026 |
| `GET /profesionales/notificaciones.php?cmd=leido_todo` | `marcar-notificaciones-leidas` | done: `--confirm` (one GET, nothing to read back) |
| `GET /profesionales/segui.php?accion=cmd_marcar` | `marcar-candidatura` | not sent: state-changing GET, never captured with a response |
| `GET /profesionales/segui.php?reenviar=1` | `reenviar-candidatura` | not sent: state-changing GET that resends an application |
| `GET /profesionales/segui.php?accion=cmd_cargar_carta` | `cargar-carta-de-candidatura` | done |
| `GET /profesionales/segui.php?accion=cmd_cargar_comentario` | `cargar-comentario-de-candidatura` | done |
| `POST /enviar-amigo.php` | `enviar-oferta-a-un-amigo` | not sent: emails a third party; preview only |
| `POST /{offer}/{technologies}/rf-{reference}` | `enviar-oferta-mas-tarde` | not sent: preview only |
| `GET /profesionales/ajax/ajax_mensajesp.php` | `gestionar-mensaje` | not sent: acts on an employer message; no account has one (employers open the threads), so the page and its reply form were never observed |
| `GET /` | `portada` | done |
| `GET /ultimas-ofertas-de-empleo.php` | `ultimas-ofertas` | done |
| `GET /trabajo-provincia-madrid.php` | `trabajo-en-madrid` | done |
| `GET /trabajo-provincia-barcelona.php` | `trabajo-en-barcelona` | done |
| `GET /trabajo-funciones-profesionales.php` | `trabajo-por-funcion` | done |
| `GET /profesionales-ia.php` | `empleo-en-inteligencia-artificial` | done |
| `GET /ayuda.php` | `ayuda` | done |
| `GET /buscar-trabajo/encuentra-ofertas-empleo.php` | `encuentra-ofertas-de-empleo` | done |
| `GET /buscar-trabajo/gestion-curriculum.php` | `gestion-del-curriculum` | done |
| `GET /buscar-trabajo/empleo-movil.php` | `empleo-en-el-movil` | done |
| `GET /buscar-trabajo/alertas-empleo-comunicaciones.php` | `alertas-de-empleo-y-comunicaciones` | done |
| `GET /buscar-trabajo/empleo-redes-sociales.php` | `empleo-en-redes-sociales` | done |
| `GET /buscar-trabajo/acciones-visibilidad.php` | `acciones-de-visibilidad` | done |
| `GET /{company}/re-{id}` | `ver-empresa` | done |
| `GET /cursos_formacion_ts.php` | `ver-curso-de-formacion` | done |
| `POST /ayuda.php` | `buscar-en-ayuda` | done |
| `POST /profesionales/exportacion-datos-xml.php` | `solicitar-copia-de-datos` | done: `--confirm` (same code path as the proven ones, not run on a test account) |
| `GET /politicaymarco.php` | `normas-y-privacidad` | done |
| `GET /sitemap.php` | `mapa-del-sitio` | done |
| `GET /demanda-trabajo-informatica.php` | `acceso-candidatos` | done, not verified live |
| `GET /newcand.php` | `alta-de-candidatos` | done, not verified live |
<!-- table:end -->

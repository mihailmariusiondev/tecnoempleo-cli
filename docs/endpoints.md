# Tecnoempleo candidate endpoints

[Machine-readable inventory](../fixtures/manifest.json)

Commands are named after the candidate UI action. The registry lists each observed HTTP method and route, plus separate query actions when they have side effects. Commands print JSON. Write commands preview the native request fields or the observed route by default. Historical captures of current forms correspond to `--live-form` where available. Unsafe GET actions stay in preview. `abrir-inscripcion` (`GET /enviar.php`) is always blocked, offline: a GET there can itself register an application.

| Endpoint | Command | Endpoint fixture | Command output |
|---|---|---|---|
| `GET /busqueda-empleo.php` | `buscar-empleo` | [busqueda-empleo.json](../fixtures/busqueda-empleo.json) | [Example output](../fixtures/outputs/buscar-empleo.json) |
| `GET /ofertas-trabajo/` | `buscar-ofertas` | [ofertas-trabajo.json](../fixtures/ofertas-trabajo.json) | [Example output](../fixtures/outputs/buscar-ofertas.json) |
| `GET /ofertas-trabajo/{technology}` | `ofertas-por-tecnologia` | [technology.json](../fixtures/technology.json) | [Example output](../fixtures/outputs/ofertas-por-tecnologia.json) |
| `GET /{offer}/{technologies}/rf-{reference}` | `ver-oferta` | [offer.json](../fixtures/offer.json) | [Example output](../fixtures/outputs/ver-oferta.json) |
| `GET /profesionales/segui.php` | `mis-candidaturas` | [segui.json](../fixtures/segui.json) | [Example output](../fixtures/outputs/mis-candidaturas.json) |
| `GET /profesionales/seguimiento.php` | `informacion-del-proceso` | [seguimiento.json](../fixtures/seguimiento.json) | [Example output](../fixtures/outputs/informacion-del-proceso.json) |
| `GET /profesionales/leeroff5.php` | `ver-oferta-inscrita` | [leeroff5.json](../fixtures/leeroff5.json) | [Example output](../fixtures/outputs/ver-oferta-inscrita.json) |
| `GET /profesionales/mensajesp.php` | `mensajes-con-empresas` | [mensajesp.json](../fixtures/mensajesp.json) | [Example output](../fixtures/outputs/mensajes-con-empresas.json) |
| `GET /profesionales/curriculum.php` | `mis-cvs` | [curriculum.json](../fixtures/curriculum.json) | [Example output](../fixtures/outputs/mis-cvs.json) |
| `POST /profesionales/curriculum.php` | `guardar-cv` | [curriculum.json](../fixtures/curriculum.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-cv.json) |
| `GET /responder-kq.php` | `ver-cuestionario` | [responder-kq.json](../fixtures/responder-kq.json) | [Example output](../fixtures/outputs/ver-cuestionario.json) |
| `POST /responder-kq.php` | `responder-cuestionario` | [responder-kq.json](../fixtures/responder-kq.json) | [Expected · no ejecutado por regla](../fixtures/outputs/responder-cuestionario.json) |
| `GET /profesionales/ajax_controller/modal_cursos.php` | `ver-cursos` | [modal_cursos.json](../fixtures/modal_cursos.json) | [Example output](../fixtures/outputs/ver-cursos.json) |
| `POST /profesionales/ajax_controller/modal_cursos.php` | `anadir-cursos` | [modal_cursos.json](../fixtures/modal_cursos.json) | [Expected · no ejecutado por regla](../fixtures/outputs/anadir-cursos.json) |
| `GET /profesionales/ajax_controller/modal_cvtxt.php` | `ver-cv-en-texto` | [modal_cvtxt.json](../fixtures/modal_cvtxt.json) | [Example output](../fixtures/outputs/ver-cv-en-texto.json) |
| `POST /profesionales/ajax_controller/modal_cvtxt.php` | `guardar-cv-en-texto` | [modal_cvtxt.json](../fixtures/modal_cvtxt.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-cv-en-texto.json) |
| `GET /profesionales/ajax_controller/modal_datos_personales.php` | `ver-datos-personales` | [modal_datos_personales.json](../fixtures/modal_datos_personales.json) | [Example output](../fixtures/outputs/ver-datos-personales.json) |
| `POST /profesionales/ajax_controller/modal_datos_personales.php` | `guardar-datos-personales` | [modal_datos_personales.json](../fixtures/modal_datos_personales.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-datos-personales.json) |
| `GET /profesionales/ajax_controller/modal_estudios.php` | `ver-estudios` | [modal_estudios.json](../fixtures/modal_estudios.json) | [Example output](../fixtures/outputs/ver-estudios.json) |
| `POST /profesionales/ajax_controller/modal_estudios.php` | `guardar-estudios` | [modal_estudios.json](../fixtures/modal_estudios.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-estudios.json) |
| `GET /profesionales/ajax_controller/modal_experiencia.php` | `ver-experiencia` | [modal_experiencia.json](../fixtures/modal_experiencia.json) | [Example output](../fixtures/outputs/ver-experiencia.json) |
| `POST /profesionales/ajax_controller/modal_experiencia.php` | `guardar-experiencia` | [modal_experiencia.json](../fixtures/modal_experiencia.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-experiencia.json) |
| `GET /profesionales/ajax_controller/modal_funciones.php` | `ver-funciones` | [modal_funciones.json](../fixtures/modal_funciones.json) | [Example output](../fixtures/outputs/ver-funciones.json) |
| `POST /profesionales/ajax_controller/modal_funciones.php` | `guardar-funciones` | [modal_funciones.json](../fixtures/modal_funciones.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-funciones.json) |
| `GET /profesionales/ajax_controller/modal_identidad.php` | `ver-identidad` | [modal_identidad.json](../fixtures/modal_identidad.json) | [Example output](../fixtures/outputs/ver-identidad.json) |
| `POST /profesionales/ajax_controller/modal_identidad.php` | `guardar-identidad` | [modal_identidad.json](../fixtures/modal_identidad.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-identidad.json) |
| `GET /profesionales/ajax_controller/modal_idiomas.php` | `ver-idiomas` | [modal_idiomas.json](../fixtures/modal_idiomas.json) | [Example output](../fixtures/outputs/ver-idiomas.json) |
| `POST /profesionales/ajax_controller/modal_idiomas.php` | `guardar-idiomas` | [modal_idiomas.json](../fixtures/modal_idiomas.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-idiomas.json) |
| `GET /profesionales/ajax_controller/modal_otras_especificaciones.php` | `ver-otras-especificaciones` | [modal_otras_especificaciones.json](../fixtures/modal_otras_especificaciones.json) | [Example output](../fixtures/outputs/ver-otras-especificaciones.json) |
| `POST /profesionales/ajax_controller/modal_otras_especificaciones.php` | `guardar-otras-especificaciones` | [modal_otras_especificaciones.json](../fixtures/modal_otras_especificaciones.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-otras-especificaciones.json) |
| `GET /profesionales/ajax_controller/modal_referencias.php` | `ver-referencias` | [modal_referencias.json](../fixtures/modal_referencias.json) | [Example output](../fixtures/outputs/ver-referencias.json) |
| `POST /profesionales/ajax_controller/modal_referencias.php` | `anadir-referencias` | [modal_referencias.json](../fixtures/modal_referencias.json) | [Expected · no ejecutado por regla](../fixtures/outputs/anadir-referencias.json) |
| `GET /profesionales/ajax_controller/modal_tecnologias.php` | `ver-tecnologias` | [modal_tecnologias.json](../fixtures/modal_tecnologias.json) | [Example output](../fixtures/outputs/ver-tecnologias.json) |
| `POST /profesionales/ajax_controller/modal_tecnologias.php` | `guardar-tecnologias` | [modal_tecnologias.json](../fixtures/modal_tecnologias.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-tecnologias.json) |
| `GET /validacion_enviar.php` | `validar-inscripcion` | [validacion_enviar.json](../fixtures/validacion_enviar.json) | [Expected · no ejecutado por regla](../fixtures/outputs/validar-inscripcion.json) |
| `GET /enviar.php` | `abrir-inscripcion` | [enviar-get.json](../fixtures/enviar-get.json) | [Expected · no ejecutado por regla](../fixtures/outputs/abrir-inscripcion.json) |
| `POST /enviar.php` | `apply` | [enviar.json](../fixtures/enviar.json), form [enviar-form.json](../fixtures/enviar-form.json) | [Expected · no ejecutado por regla](../fixtures/outputs/apply.json) |
| `GET /_ajax/select_ajax.php` | `opciones-cv` | [select_ajax.json](../fixtures/select_ajax.json) | [Example output](../fixtures/outputs/opciones-cv.json) |
| `GET /profesionales/candidat.php` | `mi-cuenta` | [mi-cuenta.json](../fixtures/mi-cuenta.json) | [Example output](../fixtures/outputs/mi-cuenta.json) |
| `POST /profesionales/candidat.php` | `crear-cv` | [crear-cv.json](../fixtures/crear-cv.json) | [Expected · no ejecutado por regla](../fixtures/outputs/crear-cv.json) |
| `GET /profesionales/historico_candidaturas_listado.php` | `historial-de-candidaturas` | [historial-de-candidaturas.json](../fixtures/historial-de-candidaturas.json) | [Example output](../fixtures/outputs/historial-de-candidaturas.json) |
| `GET /profesionales/verenvios.php` | `candidaturas-espontaneas` | [candidaturas-espontaneas.json](../fixtures/candidaturas-espontaneas.json) | [Example output](../fixtures/outputs/candidaturas-espontaneas.json) |
| `GET /profesionales/quien_me_ve.php` | `quien-ve-mi-cv` | [quien-ve-mi-cv.json](../fixtures/quien-ve-mi-cv.json) | [Example output](../fixtures/outputs/quien-ve-mi-cv.json) |
| `GET /profesionales/alertas.php` | `mis-alertas` | [mis-alertas.json](../fixtures/mis-alertas.json) | [Example output](../fixtures/outputs/mis-alertas.json) |
| `GET /profesionales/favoritos_buscador.php` | `mis-ofertas-favoritas` | [mis-ofertas-favoritas.json](../fixtures/mis-ofertas-favoritas.json) | [Example output](../fixtures/outputs/mis-ofertas-favoritas.json) |
| `GET /profesionales/seleccion_ofertas.php` | `ofertas-recomendadas` | [ofertas-recomendadas.json](../fixtures/ofertas-recomendadas.json) | [Example output](../fixtures/outputs/ofertas-recomendadas.json) |
| `GET /profesionales/recomendaciones.php` | `mis-recomendaciones` | [mis-recomendaciones.json](../fixtures/mis-recomendaciones.json) | [Example output](../fixtures/outputs/mis-recomendaciones.json) |
| `GET /profesionales/notificaciones.php` | `mis-notificaciones` | [mis-notificaciones.json](../fixtures/mis-notificaciones.json) | [Example output](../fixtures/outputs/mis-notificaciones.json) |
| `GET /profesionales/conf_perfil_publico.php` | `perfil-publico` | [perfil-publico.json](../fixtures/perfil-publico.json) | [Example output](../fixtures/outputs/perfil-publico.json) |
| `GET /profesionales/formacion_ts.php` | `formacion-it` | [formacion-it.json](../fixtures/formacion-it.json) | [Example output](../fixtures/outputs/formacion-it.json) |
| `GET /profesionales/encuesta.php` | `opinion-de-usuarios` | [opinion-de-usuarios.json](../fixtures/opinion-de-usuarios.json) | [Example output](../fixtures/outputs/opinion-de-usuarios.json) |
| `GET /profesionales/configuracion.php` | `configuracion` | [configuracion.json](../fixtures/configuracion.json) | [Example output](../fixtures/outputs/configuracion.json) |
| `GET /profesionales/carta_de_presentacion.php` | `cartas-de-presentacion` | [cartas-de-presentacion.json](../fixtures/cartas-de-presentacion.json) | [Example output](../fixtures/outputs/cartas-de-presentacion.json) |
| `GET /profesionales/parseado-datos-linkedin.php` | `importar-datos-de-linkedin` | [importar-datos-de-linkedin.json](../fixtures/importar-datos-de-linkedin.json) | [Expected · no ejecutado por regla](../fixtures/outputs/importar-datos-de-linkedin.json) |
| `GET /sessionabandon.php` | `cerrar-sesion` | [cerrar-sesion.json](../fixtures/cerrar-sesion.json) | [Expected · no ejecutado por regla](../fixtures/outputs/cerrar-sesion.json) |
| `GET /buscar-trabajo/encontrar-trabajo.php` | `encontrar-trabajo` | [encontrar-trabajo.json](../fixtures/encontrar-trabajo.json) | [Example output](../fixtures/outputs/encontrar-trabajo.json) |
| `GET /trabajo-provincias.php` | `empleo-por-provincias` | [empleo-por-provincias.json](../fixtures/empleo-por-provincias.json) | [Example output](../fixtures/outputs/empleo-por-provincias.json) |
| `GET /profesionales/enviocv.php` | `enviar-cv-espontaneo` | [enviar-cv-espontaneo.json](../fixtures/enviar-cv-espontaneo.json) | [Expected · no ejecutado por regla](../fixtures/outputs/enviar-cv-espontaneo.json) |
| `GET /profesionales/auth_2fa.php` | `verificacion-en-dos-pasos` | [verificacion-en-dos-pasos.json](../fixtures/verificacion-en-dos-pasos.json) | [Expected · no ejecutado por regla](../fixtures/outputs/verificacion-en-dos-pasos.json) |
| `GET /profesionales/exportacion-datos-xml.php` | `descargar-datos` | [descargar-datos.json](../fixtures/descargar-datos.json) | [Example output](../fixtures/outputs/descargar-datos.json) |
| `GET /profesionales/bajas.php` | `cerrar-cuenta` | [cerrar-cuenta.json](../fixtures/cerrar-cuenta.json) | [Expected · no ejecutado por regla](../fixtures/outputs/cerrar-cuenta.json) |
| `GET /profesionales/bajas_pausa.php` | `pausar-cuenta` | [pausar-cuenta.json](../fixtures/pausar-cuenta.json) | [Expected · no ejecutado por regla](../fixtures/outputs/pausar-cuenta.json) |
| `GET /profesionales/cambemail.php` | `cambiar-correo` | [cambiar-correo.json](../fixtures/cambiar-correo.json) | [Example output](../fixtures/outputs/cambiar-correo.json) |
| `GET /profesionales/cambpas.php` | `cambiar-contrasena` | [cambiar-contrasena.json](../fixtures/cambiar-contrasena.json) | [Example output](../fixtures/outputs/cambiar-contrasena.json) |
| `GET /profesionales/imper.php` | `permisos-de-impresion` | [permisos-de-impresion.json](../fixtures/permisos-de-impresion.json) | [Example output](../fixtures/outputs/permisos-de-impresion.json) |
| `GET /profesionales/newsletter.php` | `boletin-y-avisos` | [boletin-y-avisos.json](../fixtures/boletin-y-avisos.json) | [Example output](../fixtures/outputs/boletin-y-avisos.json) |
| `POST /profesionales/alertas.php` | `guardar-alertas` | [guardar-alertas.json](../fixtures/guardar-alertas.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-alertas.json) |
| `POST /profesionales/verenvios.php` | `gestionar-candidaturas-espontaneas` | [gestionar-candidaturas-espontaneas.json](../fixtures/gestionar-candidaturas-espontaneas.json) | [Expected · no ejecutado por regla](../fixtures/outputs/gestionar-candidaturas-espontaneas.json) |
| `POST /profesionales/segui.php` | `mover-candidaturas` | [mover-candidaturas.json](../fixtures/mover-candidaturas.json) | [Expected · no ejecutado por regla](../fixtures/outputs/mover-candidaturas.json) |
| `POST /profesionales/carta_de_presentacion.php` | `guardar-carta-de-presentacion` | [guardar-carta-de-presentacion.json](../fixtures/guardar-carta-de-presentacion.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-carta-de-presentacion.json) |
| `POST /profesionales/conf_perfil_publico.php` | `guardar-perfil-publico` | [guardar-perfil-publico.json](../fixtures/guardar-perfil-publico.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-perfil-publico.json) |
| `POST /profesionales/encuesta.php` | `enviar-opinion` | [enviar-opinion.json](../fixtures/enviar-opinion.json) | [Expected · no ejecutado por regla](../fixtures/outputs/enviar-opinion.json) |
| `POST /profesionales/cambemail.php` | `guardar-correo` | [guardar-correo.json](../fixtures/guardar-correo.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-correo.json) |
| `POST /profesionales/cambpas.php` | `guardar-contrasena` | [guardar-contrasena.json](../fixtures/guardar-contrasena.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-contrasena.json) |
| `POST /profesionales/imper.php` | `guardar-permisos-de-impresion` | [guardar-permisos-de-impresion.json](../fixtures/guardar-permisos-de-impresion.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-permisos-de-impresion.json) |
| `POST /profesionales/newsletter.php` | `guardar-boletin-y-avisos` | [guardar-boletin-y-avisos.json](../fixtures/guardar-boletin-y-avisos.json) | [Expected · no ejecutado por regla](../fixtures/outputs/guardar-boletin-y-avisos.json) |
| `GET /profesionales/notificaciones.php?cmd=leido_todo` | `marcar-notificaciones-leidas` | [marcar-notificaciones-leidas.json](../fixtures/marcar-notificaciones-leidas.json) | [Expected · no ejecutado por regla](../fixtures/outputs/marcar-notificaciones-leidas.json) |
| `GET /profesionales/segui.php?accion=cmd_marcar` | `marcar-candidatura` | [marcar-candidatura.json](../fixtures/marcar-candidatura.json) | [Expected · no ejecutado por regla](../fixtures/outputs/marcar-candidatura.json) |
| `GET /profesionales/segui.php?reenviar=1` | `reenviar-candidatura` | [reenviar-candidatura.json](../fixtures/reenviar-candidatura.json) | [Expected · no ejecutado por regla](../fixtures/outputs/reenviar-candidatura.json) |
| `GET /profesionales/segui.php?accion=cmd_cargar_carta` | `cargar-carta-de-candidatura` | [cargar-carta-de-candidatura.json](../fixtures/cargar-carta-de-candidatura.json) | [Example output](../fixtures/outputs/cargar-carta-de-candidatura.json) |
| `GET /profesionales/segui.php?accion=cmd_cargar_comentario` | `cargar-comentario-de-candidatura` | [cargar-comentario-de-candidatura.json](../fixtures/cargar-comentario-de-candidatura.json) | [Example output](../fixtures/outputs/cargar-comentario-de-candidatura.json) |
| `POST /enviar-amigo.php` | `enviar-oferta-a-un-amigo` | [enviar-oferta-a-un-amigo.json](../fixtures/enviar-oferta-a-un-amigo.json) | [Expected · no ejecutado por regla](../fixtures/outputs/enviar-oferta-a-un-amigo.json) |
| `POST /{offer}/{technologies}/rf-{reference}` | `enviar-oferta-mas-tarde` | [enviar-oferta-mas-tarde.json](../fixtures/enviar-oferta-mas-tarde.json) | [Expected · no ejecutado por regla](../fixtures/outputs/enviar-oferta-mas-tarde.json) |
| `GET /profesionales/ajax/ajax_mensajesp.php` | `gestionar-mensaje` | [gestionar-mensaje.json](../fixtures/gestionar-mensaje.json) | [Expected · no ejecutado por regla](../fixtures/outputs/gestionar-mensaje.json) |
| `GET /` | `portada` | [portada.json](../fixtures/portada.json) | [Example output](../fixtures/outputs/portada.json) |
| `GET /ultimas-ofertas-de-empleo.php` | `ultimas-ofertas` | [ultimas-ofertas.json](../fixtures/ultimas-ofertas.json) | [Example output](../fixtures/outputs/ultimas-ofertas.json) |
| `GET /trabajo-provincia-madrid.php` | `trabajo-en-madrid` | [trabajo-en-madrid.json](../fixtures/trabajo-en-madrid.json) | [Example output](../fixtures/outputs/trabajo-en-madrid.json) |
| `GET /trabajo-provincia-barcelona.php` | `trabajo-en-barcelona` | [trabajo-en-barcelona.json](../fixtures/trabajo-en-barcelona.json) | [Example output](../fixtures/outputs/trabajo-en-barcelona.json) |
| `GET /trabajo-funciones-profesionales.php` | `trabajo-por-funcion` | [trabajo-por-funcion.json](../fixtures/trabajo-por-funcion.json) | [Example output](../fixtures/outputs/trabajo-por-funcion.json) |
| `GET /profesionales-ia.php` | `empleo-en-inteligencia-artificial` | [empleo-en-inteligencia-artificial.json](../fixtures/empleo-en-inteligencia-artificial.json) | [Example output](../fixtures/outputs/empleo-en-inteligencia-artificial.json) |
| `GET /ayuda.php` | `ayuda` | [ayuda.json](../fixtures/ayuda.json) | [Example output](../fixtures/outputs/ayuda.json) |
| `GET /buscar-trabajo/encuentra-ofertas-empleo.php` | `encuentra-ofertas-de-empleo` | [encuentra-ofertas-de-empleo.json](../fixtures/encuentra-ofertas-de-empleo.json) | [Example output](../fixtures/outputs/encuentra-ofertas-de-empleo.json) |
| `GET /buscar-trabajo/gestion-curriculum.php` | `gestion-del-curriculum` | [gestion-del-curriculum.json](../fixtures/gestion-del-curriculum.json) | [Example output](../fixtures/outputs/gestion-del-curriculum.json) |
| `GET /buscar-trabajo/empleo-movil.php` | `empleo-en-el-movil` | [empleo-en-el-movil.json](../fixtures/empleo-en-el-movil.json) | [Example output](../fixtures/outputs/empleo-en-el-movil.json) |
| `GET /buscar-trabajo/alertas-empleo-comunicaciones.php` | `alertas-de-empleo-y-comunicaciones` | [alertas-de-empleo-y-comunicaciones.json](../fixtures/alertas-de-empleo-y-comunicaciones.json) | [Example output](../fixtures/outputs/alertas-de-empleo-y-comunicaciones.json) |
| `GET /buscar-trabajo/empleo-redes-sociales.php` | `empleo-en-redes-sociales` | [empleo-en-redes-sociales.json](../fixtures/empleo-en-redes-sociales.json) | [Example output](../fixtures/outputs/empleo-en-redes-sociales.json) |
| `GET /buscar-trabajo/acciones-visibilidad.php` | `acciones-de-visibilidad` | [acciones-de-visibilidad.json](../fixtures/acciones-de-visibilidad.json) | [Example output](../fixtures/outputs/acciones-de-visibilidad.json) |
| `GET /{company}/re-{id}` | `ver-empresa` | [ver-empresa.json](../fixtures/ver-empresa.json) | [Example output](../fixtures/outputs/ver-empresa.json) |
| `GET /cursos_formacion_ts.php` | `ver-curso-de-formacion` | [ver-curso-de-formacion.json](../fixtures/ver-curso-de-formacion.json) | [Example output](../fixtures/outputs/ver-curso-de-formacion.json) |
| `POST /ayuda.php` | `buscar-en-ayuda` | [buscar-en-ayuda.json](../fixtures/buscar-en-ayuda.json) | [Example output](../fixtures/outputs/buscar-en-ayuda.json) |
| `POST /profesionales/exportacion-datos-xml.php` | `solicitar-copia-de-datos` | [solicitar-copia-de-datos.json](../fixtures/solicitar-copia-de-datos.json) | [Expected · no ejecutado por regla](../fixtures/outputs/solicitar-copia-de-datos.json) |
| `GET /politicaymarco.php` | `normas-y-privacidad` | [normas-y-privacidad.json](../fixtures/normas-y-privacidad.json) | [Example output](../fixtures/outputs/normas-y-privacidad.json) |
| `GET /sitemap.php` | `mapa-del-sitio` | [mapa-del-sitio.json](../fixtures/mapa-del-sitio.json) | [Example output](../fixtures/outputs/mapa-del-sitio.json) |
| `GET /demanda-trabajo-informatica.php` | `acceso-candidatos` | [acceso-candidatos.json](../fixtures/acceso-candidatos.json) | [Last attempt](../fixtures/outputs/acceso-candidatos.json) |
| `GET /newcand.php` | `alta-de-candidatos` | [alta-de-candidatos.json](../fixtures/alta-de-candidatos.json) | [Last attempt](../fixtures/outputs/alta-de-candidatos.json) |

## Coverage

<!-- counts:start -->
Current counts (generated by `scripts/coverage.py` from `fixtures/manifest.json`; the only counts in this file): 105 entries, 105 commands, 65 reads (63 verified live), 40 writes (22 form writes that `--confirm` sends, 2 form previews, 14 blocked templates; `apply --send` sends an application), 105 linked JSON output files.
<!-- counts:end -->

- Example output files preserve the JSON envelope and field types. Private values are masked or fictional and long arrays are shortened.
- Write entries save the observed request and the expected CLI output. They carry `sin respuesta: no ejecutado por regla`. This also applies to GET actions that submit, change account state or have unverified side effects. No portal write was performed.
- Help search uses the portal's POST search form and only returns results. Exporting account data is split into a read of the export screen and a separate request to generate the copy.
- The Cloudflare guard checks the mitigation header and challenge markup. A script embedded in an authenticated HTTP 200 page is not enough to classify it as a challenge.
- Registration GET remains off limits. This inventory covers the observed candidate and candidate-facing routes. The employer inbox was empty and a live message thread was unavailable.

## Transport

Plain HTTP with the cookie jar copied from the owner Chrome profile (`tecnoempleo auth login`). Portal requests are serialized and paced at 1–3 seconds with jitter. Cloudflare challenges and rate limits stop the current sequence.

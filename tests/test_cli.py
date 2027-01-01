"""Offline suite, one test per behaviour of the former Node suite: no sockets, no Chrome (conftest.py fakes the socket layer and the cookie store)."""
import json
import os
import re
import signal
import socket
import stat
import sys
import types

import pytest
from conftest import OFFER, ROOT, page_html
from pytest_socket import SocketBlockedError

import selftest

MANIFEST = json.loads((ROOT / "fixtures/manifest.json").read_text())
ACCOUNT = page_html(title="Seguimiento de Candidaturas - tecnoempleo", authenticated=True, main_lines=["Mis candidaturas"])
LOGGED_OUT = {"status": 302, "headers": {"location": "../finsesion.php?r=c"}}
OPEN_CHROME = "Open Tecnoempleo once in the user's Chrome"


def test_every_write_command_previews_without_network_with_or_without_dry_run(cli, tmp_path):
    writes = [r for r in MANIFEST["routes"] if r["classification"] == "write_not_run" and r["handler"] not in ("apply", "registration-view")]
    assert len(writes) > 30
    link = tmp_path / "url"
    link.write_text("https://www.tecnoempleo.com/responder-kq.php?refer=00000000000000000000&TK=synthetic\n")
    for route in writes:
        args = [route["command"], *([OFFER] if route["handler"] in ("offer-preview", "registration-preview") else []), *(["--url-file", str(link)] if route["handler"] == "screening" else [])]
        for flags in ([], ["--dry-run"]):
            code, out = cli.run(*args, *flags, cv="1")
            assert code == 0, (route["command"], out["error"])
            assert out["outcome"] == "preview" and out["data"]["transmitted"] is False, route["command"]
            assert cli.requests == [], route["command"]


def test_abrir_inscripcion_never_fetches_because_a_get_there_can_register_an_application(cli):
    code, out = cli.run("abrir-inscripcion", OFFER)
    assert code == 0 and out["data"]["transmitted"] is False
    assert cli.requests == []


def test_apply_previews_a_saved_form_offline_and_only_send_may_post(cli):
    args = ["apply", OFFER.replace("rf-0123456789abcdefghij", "rf-00000000000000000000"), "--form-file", str(ROOT / "fixtures/enviar-form.json")]
    for flags in ([], ["--dry-run"]):
        code, out = cli.run(*args, *flags)
        assert code == 0 and out["outcome"] == "preview" and out["data"]["transmitted"] is False
        assert cli.requests == []
    assert cli.run(*args, "--dry-run", "--send")[0] == 2


def test_registration_preview_can_inspect_a_public_offer_without_fetching_either_registration_route(cli):
    cli.login()
    html = page_html(title="Oferta", authenticated=True, forms=[{"method": "GET", "action": "/validacion_enviar.php", "fields": [
        {"name": "refer", "type": "hidden", "value": "0123456789abcdefghij"}, {"name": "TK", "type": "hidden", "value": "synthetic"}]}])
    code, out = cli.run("validar-inscripcion", OFFER, "--live-form", http={"/desarrollador/angular/rf-0123456789abcdefghij": {"body": html}})
    assert code == 0, out
    assert out["data"]["first_step"]["path"] == "/validacion_enviar.php" and out["data"]["registration_blocked"] is True
    assert cli.reads() == ["/desarrollador/angular/rf-0123456789abcdefghij"]
    assert "synthetic" not in json.dumps(out)


@pytest.mark.parametrize("path", ["/ingeniero-rf-senior/angular/rf-0123456789abcdefghij", "/Desarrollador/Angular/RF-0123456789abcdefghij"])
def test_the_offer_reference_is_the_last_segment_in_any_case(cli, path):
    reference, offer = "0123456789abcdefghij", "https://www.tecnoempleo.com" + path
    cli.login()
    assert cli.m.offer_links({"links": [{"path": path, "label": "Oferta"}]})[0]["reference"] == reference
    assert cli.run("validar-inscripcion", offer)[1]["data"]["first_step"]["query"][0] == ["refer", reference]
    assert cli.run("ver-oferta", offer, http={path: {"body": page_html(title="Oferta")}})[1]["data"]["reference"] == reference
    form = cli.tmp / "form.json"
    form.write_text((ROOT / "fixtures/enviar-form.json").read_text().replace("0" * 20, reference))
    code, out = cli.run("apply", offer, "--form-file", str(form))
    assert code == 0, out


def test_success_envelope_from_the_offline_doctor(cli):
    code, out = cli.run("doctor")
    assert code == 0 and out["schema_version"] == 2 and out["ok"] is True and out["error"] is None
    assert sorted(out["data"]["exit_codes"]) == ["0", "1", "2", "3", "4", "5", "6"]
    assert cli.requests == []


def test_usage_error_envelope_and_abbreviated_flags_rejected(cli):
    for args in (["no-such-command"], ["no-such-command", "--help"], ["apply", OFFER, "--form-file", "x", "--sen"], ["apply", OFFER, "--form-file", "x", "--conf"]):
        code, out = cli.run(*args)
        assert code == 2 and out["outcome"] == "usage", args
        if args[0] == "apply":
            assert "Invalid command arguments" in out["error"]["message"]
        assert {"code", "message", "retryable", "write_happened", "next_step"} <= set(out["error"])


@pytest.mark.parametrize("args, word, fix", [
    (["doctr"], "doctr", "Did you mean `tecnoempleo doctor`?"),
    (["doctor", "--liev"], "--liev", "Did you mean `tecnoempleo doctor --live`?"),
    (["apply", OFFER, "--form-file", "x", "--sen"], "--sen", "Did you mean `tecnoempleo apply %s --form-file x --send`?" % OFFER),
    (["doctor", "--zzz"], "--zzz", "Run `tecnoempleo doctor --help`."),
])
def test_usage_errors_name_the_fix(cli, args, word, fix):
    code, out = cli.run(*args)
    assert code == 2 and word in out["error"]["message"] and out["error"]["next_step"] == fix and cli.requests == []


def test_session_error_without_a_cookie_file_and_a_missing_cv_id_is_a_usage_error(cli):
    code, out = cli.run("mi-cuenta")
    assert code == 3 and out["outcome"] == "session"
    cli.login()
    code, out = cli.run("mis-cvs")
    assert code == 2 and "TECNOEMPLEO_CV_ID" in out["error"]["message"]
    assert cli.requests == []


def test_search_parser_on_a_synthetic_result_page(cli):
    cli.login()
    html = page_html(title="Ofertas").replace("<main></main>", "<h2>2 Ofertas de empleo</h2>"
        '<a name="rf-abcdefghij0123456789"></a><div><h3><a href="/desarrollador/angular/rf-abcdefghij0123456789">Desarrollador de ejemplo</a></h3>'
        '<a class="link-muted" href="/empresa/ejemplo">Empresa Ejemplo</a><div class="text-right">01/11/2026<br>100% remoto<br>Programador<br>30.000€</div></div>')
    code, out = cli.run("buscar-ofertas", "angular", http={"/ofertas-trabajo/": {"body": html}})
    assert code == 0, out
    assert out["data"]["total"] == 2
    assert out["data"]["items"][0] == {"reference": "abcdefghij0123456789", "title": "Desarrollador de ejemplo", "company": "Empresa Ejemplo", "date": "01/11/2026",
        "location": "100% remoto", "role": "Programador", "salary": "30.000€", "applied": False, "url": "https://www.tecnoempleo.com/desarrollador/angular/rf-abcdefghij0123456789", "remote": True}


def offer_cards(count, *links):
    cards = "".join(f'<a name="rf-{n:020d}"></a><div><h3><a href="/desarrollador/angular/rf-{n:020d}">Oferta {n}</a></h3><a class="link-muted" href="/empresa/ejemplo">Empresa Ejemplo</a>'
                    '<div class="text-right">01/11/2026<br>100% remoto<br>Programador<br>30.000€</div></div>' for n in range(count))
    return page_html(title="Ofertas", nav_links=links).replace("<main></main>", f"<main><h2>45 Ofertas de empleo</h2>{cards}</main>")


def test_a_search_returns_the_whole_page_and_says_what_is_missing(cli):
    cli.login()
    page = {"/ofertas-trabajo/": {"body": offer_cards(30, {"path": "/ofertas-trabajo/?te=angular&pagina=2", "label": "2"})}}
    code, out = cli.run("buscar-ofertas", "angular", http=page)
    data = out["data"]
    assert (code, len(data["items"]), data["items_on_page"]) == (0, 30, 30)  # the site's page holds 30: no default limit below it
    assert data["truncated"] is True and "--page 2" in data["note"] and data["next_url"].endswith("pagina=2") and data["next_cursor"] == "2"
    assert cli.run("buscar-ofertas", "angular", "--cursor", "2", http=page)[0] == 0 and "pagina=2" in cli.requests[0]["url"]
    data = cli.run("buscar-ofertas", "angular", "--limit", "25", http=page)[1]["data"]
    assert len(data["items"]) == 25 and data["truncated"] is True and data["note"].startswith("5 of the 30 items on this page were left out by --limit 25") and data["next_cursor"] is None
    data = cli.run("buscar-ofertas", "angular", http={"/ofertas-trabajo/": {"body": offer_cards(3)}})[1]["data"]
    assert len(data["items"]) == 3 and data["truncated"] is False and data["next_cursor"] is None and "note" not in data
    data = cli.run("ofertas-por-tecnologia", "angular", http={"/ofertas-trabajo/angular": page["/ofertas-trabajo/"]})[1]["data"]
    assert data["truncated"] is True and data["next_cursor"] is None


def test_an_offer_without_a_company_does_not_fail_the_page_and_a_filter_takes_a_comma_list(cli):
    cli.login()
    page = {"/ofertas-trabajo/": {"body": offer_cards(2).replace('<a class="link-muted" href="/empresa/ejemplo">Empresa Ejemplo</a>', "", 1)}}
    code, out = cli.run("buscar-ofertas", "angular", "--filter", "en_remoto=2,3", http=page)
    assert (code, [i["company"] for i in out["data"]["items"]]) == (0, [None, "Empresa Ejemplo"]), out
    assert "en_remoto=%2C2%2C3%2C" in cli.requests[0]["url"]


def test_doctor_live_is_exactly_one_account_get_and_reports_the_session_state(cli):
    cli.login()
    code, out = cli.run("doctor", "--live", http={"/profesionales/candidat.php": {"body": page_html(authenticated=True)}})
    assert code == 0, out
    assert cli.reads() == ["/profesionales/candidat.php"] and out["data"]["live"]["authenticated"] is True
    code, out = cli.run("doctor", "--live", http={"/profesionales/candidat.php": {"body": page_html(authenticated=False)}})
    assert code == 3 and cli.sent() == []


def test_drift_live_only_informs_of_a_changed_asset_hash_while_every_literal_is_present(cli):
    body = "\n".join(lit for bundle in MANIFEST["bundles"] for lit in bundle["literals"])
    http = {re.sub(r"https://[^/]+", "", b["url"]).split("?")[0]: {"body": body} for b in MANIFEST["bundles"]}
    code, out = cli.run("drift", "--live", http=http)
    assert code == 0, out
    assert any(item["same_bytes"] is False and not item["missing_literals"] for item in out["data"]["bundles"]) and out["data"]["drift"] == []
    http["/assets5/js/core.min.js"]["body"] = "no literal here"
    code, out = cli.run("drift", "--live", http=http)
    assert code == 1 and out["error"]["details"]["drift"][0]["missing_literals"] == ["ajax-url", "ajax-url-self-populate"]


def test_applications_cv_and_inbox_reads_on_synthetic_pages(cli):
    cli.login()
    applications = page_html(authenticated=True, nav_links=[{"path": "/profesionales/leeroff5.php?refer=synthetic0000000000001", "label": "Desarrollador de ejemplo"},
                                                          {"path": "/profesionales/segui.php?pagina=2", "label": "2"}],
                             main_lines=["Mis candidaturas", "Desarrollador de ejemplo", "Empresa Ejemplo", "En proceso", "01/11/2026"])
    code, listing = cli.run("mis-candidaturas", http={"/profesionales/segui.php": {"body": applications}})
    assert code == 0, listing
    assert [{k: v for k, v in item.items() if k != "detail"} for item in listing["data"]["items"]] == [
        {"reference": "synthetic0000000000001", "title": "Desarrollador de ejemplo", "company": "Empresa Ejemplo", "external": False, "status": "En proceso"}]
    assert listing["data"]["next_url"] == "/profesionales/segui.php?pagina=2" and listing["data"]["truncated"] is True and "--page 2" in listing["data"]["note"]

    cv_html = page_html(title="Mi CV", authenticated=True,
                        nav_links=[{"path": "/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar", "label": "Idiomas"}],
                        forms=[{"id": "cv", "method": "POST", "action": "/profesionales/curriculum.php", "fields": [
                            {"name": "idversion_curri", "type": "hidden", "value": "1"}, {"name": "titulo", "type": "text", "value": "Perfil de ejemplo"}]}])
    code, cv = cli.run("mis-cvs", cv="1", http={"/profesionales/curriculum.php": {"body": cv_html}})
    assert code == 0, cv
    assert cv["data"]["editors"] == [{"editor": "idiomas", "urls": ["/profesionales/ajax_controller/modal_idiomas.php?idversion_curri=1&cmd_accion=cargar"], "items": []}]
    assert next(f for f in cv["data"]["forms"][0]["fields"] if f["name"] == "titulo")["value"] == "Perfil de ejemplo"

    repeated = page_html(title="Mi CV", authenticated=True, nav_links=[
        {"path": "/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1" + rest, "label": "Modificar esta tecnología" if rest else "Añadir"}
        for rest in ("", "&idtecno=7&cmd_accion=cargar", "&idtecno=8&cmd_accion=cargar", "&idtecno=8&cmd_accion=cargar")])
    code, out = cli.run("mis-cvs", cv="1", http={"/profesionales/curriculum.php": {"body": repeated}})
    base = "/profesionales/ajax_controller/modal_tecnologias.php?idversion_curri=1"
    assert out["data"]["editors"] == [{"editor": "tecnologias", "urls": [base], "items": [{"id": i, "url": f"{base}&idtecno={i}&cmd_accion=cargar"} for i in ("7", "8")]}]

    inbox_html = page_html(title="Mensajes", authenticated=True, main_lines=["Empresa Ejemplo", "Hola, gracias por tu candidatura"])
    code, inbox = cli.run("mensajes-con-empresas", http={"/profesionales/mensajesp.php": {"body": inbox_html}})
    assert code == 0, inbox
    assert [inbox["data"][k] for k in ("title", "text", "items", "count")] == ["Mensajes", "Empresa Ejemplo\nHola, gracias por tu candidatura", None, None]

    empty_html = page_html(title="Mensajes", authenticated=True, main_lines=["Actualmente no tienes ningún mensaje en esta sección o filtro."])
    code, empty = cli.run("mensajes-con-empresas", http={"/profesionales/mensajesp.php": {"body": empty_html}})
    assert [empty["data"]["items"], empty["data"]["count"]] == [[], 0]
    assert "warnings" not in empty  # the empty state is not drift

    one_html = page_html(title="Mensajes", authenticated=True, nav_links=[{"path": "/profesionales/mensajesp.php?id=5", "label": "Empresa Ejemplo"}], main_lines=["Empresa Ejemplo"])
    code, one = cli.run("mensajes-con-empresas", http={"/profesionales/mensajesp.php": {"body": one_html}})
    assert [one["data"]["items"], one["data"]["count"]] == [[{"id": "5", "label": "Empresa Ejemplo", "url": "https://www.tecnoempleo.com/profesionales/mensajesp.php?id=5"}], 1]
    assert cli.sent() == []


def test_applications_without_a_status_badge_parse_and_the_last_card_stops_at_the_footer(cli):
    def card(n, *lines):
        return [f"Oferta {n}", *lines, "CV enviado: Perfil de ejemplo", "- 01/11/2026"]

    cards = [card(1, "Empresa A"), card(2, "Empresa B [Oferta Archivada]"), card(3, "Empresa C (Oferta externa)", "[Oferta Archivada]"), card(4, "Empresa D")]
    cards[0] += ["En proceso", "Leído:", "02/11/2026", "Recibir ofertas similares"]
    cards[1] += ["Recibir ofertas similares"]
    cards[2] += ["Recibir ofertas similares"]
    cards[3] += ["Leído:", "02/11/2026", "Recibir ofertas similares", "+ Info del proceso"]  # read by the employer, no badge: «Leído:» is a label, not a status
    footer = ["Resultado: 7-10 de 10 Candidaturas", "Certificado Búsqueda Activa de Empleo", "Que D/ Nombre Ejemplo, con NIF/NIE DOCUMENTO-DE-PRUEBA"]
    lines = ["Mis candidaturas", *[l for c in cards for l in c], *footer, "Oferta 1"]  # the print table repeats titles after the footer
    html = page_html(authenticated=True, nav_links=[{"path": f"/profesionales/leeroff5.php?refer=synthetic000000000000{n}", "label": f"Oferta {n}"} for n in (1, 2, 3, 4)], main_lines=lines)
    cli.login()
    code, out = cli.run("mis-candidaturas", "--page", "2", http={"/profesionales/segui.php": {"body": html}})
    assert code == 0, out
    items = out["data"]["items"]
    assert [[i["title"], i["company"], i["external"], i["status"]] for i in items] == [
        ["Oferta 1", "Empresa A", False, "En proceso"], ["Oferta 2", "Empresa B [Oferta Archivada]", False, None],
        ["Oferta 3", "Empresa C", True, None], ["Oferta 4", "Empresa D", False, None]]
    assert not any(re.search("Resultado|NIF", line) for line in items[3]["detail"]), "the last card must not swallow the footer"
    assert all(re.search(r"\.status$|next_url$", w["field"]) for w in out.get("warnings", [])), out.get("warnings")


def test_applications_with_the_same_title_keep_their_own_company_and_status(cli):
    cli.login()
    links = [{"path": f"/profesionales/leeroff5.php?refer=synthetic000000000000{n}", "label": label} for n, label in ((1, "Desarrollador"), (2, "Desarrollador"), (3, "Tester"))]
    lines = ["Mis candidaturas", "Desarrollador", "Empresa A", "En proceso", "Desarrollador", "Empresa B", "Descartada", "Tester", "Empresa C", "En proceso", "Resultado: 1-3 de 3 Candidaturas"]
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": {"body": page_html(authenticated=True, nav_links=links, main_lines=lines)}})
    assert code == 0, out
    assert [(i["reference"][-1], i["company"], i["status"]) for i in out["data"]["items"]] == [("1", "Empresa A", "En proceso"), ("2", "Empresa B", "Descartada"), ("3", "Empresa C", "En proceso")]


def test_drift_offline_checks_every_fixture(cli):
    code, out = cli.run("drift")
    assert code == 0, out
    assert cli.requests == []


def test_the_published_candidate_examples_use_fictional_references_and_optional_local_settings(cli):
    data = json.loads((ROOT / "fixtures/outputs/mis-candidaturas.json").read_text())["data"]
    assert data["items"]
    for item in data["items"]:
        assert re.fullmatch(r"fixture\d{13}", item["reference"]) and item["title"].startswith("Oferta ficticia ")
    code, out = cli.run("doctor", config=(ROOT / "config.example").read_text())
    assert out["data"]["config"]["exists"] is True and out["data"]["config"]["TECNOEMPLEO_CV_ID"] is False


def test_every_command_has_non_empty_help(cli):
    for route in MANIFEST["routes"]:
        code, out = cli.run(route["command"], "--help")
        assert code == 0 and re.match(r"Usage: tecnoempleo \S+", out), route["command"]


@pytest.mark.filterwarnings("ignore:A test tried to use socket")
def test_the_socket_layer_is_blocked_in_the_suite():
    with pytest.raises(SocketBlockedError):
        socket.socket().connect(("192.0.2.1", 443))


def test_settings_come_from_the_environment_then_the_config_file_then_the_default(cli, monkeypatch):
    config = '# comment\nTECNOEMPLEO_CV_ID="42"\n'
    assert cli.run("--json", "doctor", config=config)[1]["data"]["config"]["TECNOEMPLEO_CV_ID"] is True
    assert cli.run("doctor", config=config, cv="")[1]["data"]["config"]["TECNOEMPLEO_CV_ID"] is True  # an empty variable does not hide the file
    monkeypatch.setenv("XDG_CONFIG_HOME", str(cli.tmp / "none"))
    assert cli.run("doctor")[1]["data"]["config"]["exists"] is False


FORM_PREVIEWS = ["guardar-alertas", "guardar-boletin-y-avisos", "guardar-perfil-publico", "guardar-permisos-de-impresion", "guardar-carta-de-presentacion", "mover-candidaturas",
                 "enviar-opinion", "gestionar-candidaturas-espontaneas", "solicitar-copia-de-datos", "enviar-oferta-a-un-amigo", "enviar-oferta-mas-tarde"]
OFFER_PATH = "/desarrollador/angular/rf-0123456789abcdefghij"
FORM_PREVIEW_PATHS = {"guardar-alertas": "/profesionales/alertas.php", "guardar-boletin-y-avisos": "/profesionales/newsletter.php", "guardar-perfil-publico": "/profesionales/conf_perfil_publico.php",
                      "guardar-permisos-de-impresion": "/profesionales/imper.php", "guardar-carta-de-presentacion": "/profesionales/carta_de_presentacion.php", "mover-candidaturas": "/profesionales/segui.php",
                      "enviar-opinion": "/profesionales/encuesta.php", "gestionar-candidaturas-espontaneas": "/profesionales/verenvios.php", "solicitar-copia-de-datos": "/profesionales/exportacion-datos-xml.php",
                      "enviar-oferta-a-un-amigo": OFFER_PATH, "enviar-oferta-mas-tarde": OFFER_PATH}
# The friend form lives ON the offer page but posts to its own route, not back to the offer.
FORM_PREVIEW_ACTIONS = {"enviar-oferta-a-un-amigo": "/enviar-amigo.php"}


def test_non_cv_form_previews_are_offline_from_the_shipped_sample_and_only_live_form_reads_the_page(cli):
    pages = {}
    for command in FORM_PREVIEWS:
        path = FORM_PREVIEW_PATHS[command]
        fields = [{"name": "campo", "type": "text", "value": ""}] + ([{"name": "boton", "type": "submit", "value": "Guardar"}] if command == "guardar-alertas" else [])
        pages.setdefault(path, []).append({"method": "POST", "action": FORM_PREVIEW_ACTIONS.get(command, path), "fields": fields})
    for command in FORM_PREVIEWS:
        handler = next(r["handler"] for r in MANIFEST["routes"] if r["command"] == command)
        args = [command, *([OFFER] if handler == "offer-preview" else []), "--dry-run", *(["--control", "boton"] if command == "guardar-alertas" else [])]
        code, out = cli.run(*args, cv="1")
        assert code == 0, (command, out)
        assert out["outcome"] == "preview" and out["data"]["source"] == "shipped_sample" and cli.requests == [], command
        path = FORM_PREVIEW_PATHS[command]
        cli.login()
        code, live = cli.run(*args, "--live-form", cv="1", http={path: {"body": page_html(authenticated=True, forms=pages[path])}})
        assert code == 0, (command, live)
        assert cli.reads() == [path] and cli.sent() == [], command


def test_preview_command_help_explains_the_options(cli):
    code, out = cli.run("guardar-alertas", "--help")
    for option in ("--form-file", "--fields", "--control", "--live-form", "--dry-run"):
        assert re.search(rf"^  {option}\b.*\S{{3,}}.*\w", out, re.M), option


def test_top_help_lists_only_the_task_commands_and_api_help_lists_every_other_command(cli):
    code, top = cli.run("--help")
    listed = re.findall(r"^  ([a-z][a-z-]*)\b", top, re.M)
    assert code == 0 and 20 <= len(listed) <= 40 and "doctor" in listed
    assert "tecnoempleo api --help" in top and "abrir-inscripcion" not in listed and "validar-inscripcion" not in listed
    endpoints = re.findall(r"^  ([a-z][a-z-]*) ", cli.run("api", "--help")[1], re.M)
    assert sorted([*endpoints, *[n for n in listed if n not in ("auth", "doctor", "drift", "selftest")]]) == sorted(r["command"] for r in MANIFEST["routes"])


def test_api_command_and_the_old_top_level_name_run_the_same_command(cli):
    for args in (["api", "mi-cuenta"], ["mi-cuenta"], ["api", "cerrar-sesion", "--dry-run"]):
        code, out = cli.run(*args)
        assert code in (3, 0) and out["outcome"] != "usage", args
        assert cli.sent() == []


def test_a_cloudflare_challenge_by_title_or_by_redirect_saves_a_cooldown_without_retrying(cli):
    for path, reply, command in (("/ultimas-ofertas-de-empleo.php", {"body": page_html(title="Just a moment...")}, ["ultimas-ofertas"]),
                                 ("/ofertas-trabajo/", {"status": 302, "headers": {"location": "/cdn-cgi/challenge-platform/example"}}, ["buscar-ofertas", "angular"])):
        cli.login()
        code, out = cli.run(*command, http={path: reply})
        assert code == 5 and out["outcome"] == "blocked", out
        assert json.loads((cli.tmp / "tecnoempleo-cli/rate").read_text())["until"] > __import__("time").time()
        assert cli.reads() == [path]
        (cli.tmp / "tecnoempleo-cli/rate").unlink()


def test_a_search_redirect_to_a_suggested_keyword_is_not_a_challenge_and_an_unrelated_redirect_is_unavailable(cli):
    cli.login()
    code, out = cli.run("buscar-ofertas", "angular", http={"/ofertas-trabajo/": {"status": 302, "headers": {"location": "/ofertas-trabajo/?te=typescript"}}})
    assert code == 0 and out["data"]["redirected"] is True, out
    code, out = cli.run("buscar-ofertas", "angular", http={"/ofertas-trabajo/": {"status": 302, "headers": {"location": "/enviar.php"}}})
    assert code == 4 and out["outcome"] == "unavailable"
    assert "/enviar.php" not in cli.reads()


def test_403_429_and_a_response_header_challenge_all_stop_immediately_with_a_durable_cooldown(cli):
    for reply in ({"status": 403}, {"status": 429, "headers": {"retry-after": "120"}}, {"status": 200, "headers": {"cf-mitigated": "challenge"}}):
        cli.login()
        code, out = cli.run("mi-cuenta", http={"/profesionales/candidat.php": reply})
        assert code == 5 and out["error"]["write_happened"] is False, reply
        assert "Wait out the challenge, rate limit, cooldown" in out["error"]["next_step"]
        assert (cli.tmp / "tecnoempleo-cli/rate").exists()
        (cli.tmp / "tecnoempleo-cli/rate").unlink()


def test_a_dead_network_names_checking_it_and_drift_stays_offline_clean(cli):
    cli.login()
    code, out = cli.run("mi-cuenta", http={})  # no matching path: the fake refuses
    assert code == 4 and "Check your network" in out["error"]["next_step"]
    assert cli.run("mi-cuenta", http={"/profesionales/candidat.php": {"body": ACCOUNT}})[0] == 0


def test_optional_response_fields_warn_in_the_exit_0_envelope_in_both_default_and_compatibility_mode(cli):
    html = page_html(title="Oferta")  # no company link: data.company_url stays absent, an optional-field warning
    for flags in ([], ["--soft-drift"]):
        cli.login()
        code, out = cli.run("ver-oferta", OFFER, *flags, http={OFFER_PATH: {"body": html}})
        assert code == 0, out
        assert out["data"]["reference"] == "0123456789abcdefghij"
        assert any(w["code"] == "drift" and w["command"] == "ver-oferta" and w["field"] == "data.company_url" for w in out["warnings"])


def test_selftest_works_offline_and_never_opens_a_connection(cli):
    code, out = cli.run("--json", "selftest")
    assert code == 0, out
    assert out["data"]["mode"] == "offline" and len(out["data"]["rows"]) >= 20 and all(r["status"] == "ok" for r in out["data"]["rows"])
    assert cli.requests == []
    assert cli.run("--json", "selftest", "--liv")[0] == 2


def test_apply_preview_matches_the_redacted_native_multipart_capture_field_by_field(cli):
    reference = "00000000000000000000"
    code, out = cli.run("apply", OFFER.replace("rf-0123456789abcdefghij", "rf-" + reference), "--form-file", str(ROOT / "fixtures/enviar-form.json"))
    assert cli.requests == [] and out["data"]["transmitted"] is False
    assert out["data"]["request"] == {"method": "POST", "path": f"/enviar.php?refer={reference}&TK=%3Credacted%3E", "encoding": "multipart/form-data",
        "fields": [["idversion_curri_enviar", "100000"], ["select_cartas", "no_carta"], ["comentarios", ""], ["plantilla_titulo", ""], ["enviar", "Enviar Cv a esta Oferta"]], "body": None}


def test_doctor_rejects_unknown_and_abbreviated_options(cli):
    assert cli.run("doctor", "--liv")[0] == 2


def test_screening_preview_builds_a_saved_native_post_offline_and_redacts_the_token(cli, tmp_path):
    action = "/responder-kq.php?refer=00000000000000000000&TK=fake"
    (tmp_path / "url").write_text("https://www.tecnoempleo.com" + action)
    (tmp_path / "form.json").write_text(json.dumps({"action": action, "method": "POST", "encoding": "application/x-www-form-urlencoded", "fields": [
        {"name": "respuestas_kq_despues1", "type": "radio", "checked": True, "value": "yes"}, {"name": "respuestas_kq_despues1", "type": "radio", "checked": False, "value": "no"},
        {"name": "respuestas_kq_despues2", "type": "textarea", "value": "Example"}, {"name": "enviar_despues", "type": "submit", "value": "Enviar"}]}))
    code, out = cli.run("responder-cuestionario", "--url-file", str(tmp_path / "url"), "--form-file", str(tmp_path / "form.json"))
    assert code == 0, out
    assert out["data"]["transmitted"] is False and cli.requests == []
    assert out["data"]["request"] == {"method": "POST", "path": "/responder-kq.php?refer=00000000000000000000&TK=%3Credacted%3E", "encoding": "application/x-www-form-urlencoded",
        "fields": [["respuestas_kq_despues1", "yes"], ["respuestas_kq_despues2", "Example"], ["enviar_despues", "Enviar"]],
        "body": "respuestas_kq_despues1=yes&respuestas_kq_despues2=Example&enviar_despues=Enviar"}


def test_live_selftest_reports_a_challenge_and_stops_before_any_other_request(cli, monkeypatch):
    def child(invocation, **kwargs):  # the CLI each live row spawns, run in this process against the same fake network
        monkeypatch.setattr(sys, "argv", ["tecnoempleo", *invocation[invocation.index("--json"):]])
        monkeypatch.setenv("TECNOEMPLEO_MIN_INTERVAL_MS", kwargs["env"]["TECNOEMPLEO_MIN_INTERVAL_MS"])
        cli.capsys.readouterr()
        cli.m.main()
        return types.SimpleNamespace(stdout=cli.capsys.readouterr().out)

    monkeypatch.setattr(selftest.subprocess, "run", child)
    monkeypatch.setattr(selftest.time, "sleep", lambda s: None)
    cli.login()
    code, out = cli.run("--json", "selftest", "--live", http={"/ofertas-trabajo/": {"status": 429, "headers": {"retry-after": "120"}}})
    assert code == 4, out
    rows = out["error"]["details"]["rows"]
    assert rows[0] == {"command": "buscar-ofertas", "status": "fail", "reason": "blocked"}
    assert next(r for r in rows if r["command"] == "ver-cuestionario")["status"] == "n.a."
    assert cli.reads() == ["/ofertas-trabajo/"] and cli.sent() == []


# --- the session: a cookie jar copied from the user's Chrome profile, or imported once; every request plain HTTP ---

def test_auth_login_keeps_only_tecnoempleo_cookies_in_a_private_file_and_never_prints_a_value(cli):
    cli.login()
    jar = cli.tmp / "tecnoempleo-cli/cookies.json"
    assert stat.S_IMODE(jar.stat().st_mode) == 0o600
    assert [c["name"] for c in json.loads(jar.read_text())] == ["PHPSESSID", "te_sesion_token", "cf_clearance"]
    code, out = cli.run("auth", "status")
    assert out["data"]["cookie_names"] == ["PHPSESSID", "cf_clearance", "te_sesion_token"] and out["data"]["transport"] == "http"
    assert "fake-" not in json.dumps(out)
    assert cli.run("auth", "logout")[1]["data"]["present"] is False and not jar.exists()
    assert cli.run("auth", "login", "--cookie-file")[0] == 2


def test_a_read_over_http_sends_the_jar_cookies_and_stores_a_rotated_session_cookie(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": {"body": ACCOUNT, "setCookie": ["PHPSESSID=rotated; Path=/; Secure; HttpOnly"]}})
    assert code == 0 and out["ok"] is True, out
    (read,) = cli.requests
    assert all(f"{n}={v}" in read["cookie"] for n, v in (("PHPSESSID", "fake-session"), ("te_sesion_token", "fake-token"), ("cf_clearance", "fake-clearance")))
    assert "unrelated" not in read["cookie"]
    assert "Chrome/" in read["agent"] and read["redirect"] is False and read["impersonate"].startswith("chrome")
    assert read["headers"]["sec-ch-ua-platform"] == '"Linux"' and f'v="{read["agent"].split("Chrome/")[1].split(".")[0]}"' in read["headers"]["sec-ch-ua"]
    assert any(c["name"] == "PHPSESSID" and c["value"] == "rotated" for c in json.loads((cli.tmp / "tecnoempleo-cli/cookies.json").read_text()))


def test_http_a_post_the_help_search_goes_over_http_with_the_jar_cookies_and_an_origin_header(cli):
    cli.login()
    page = ('<html><head><title>Ayuda</title></head><body><main><form action="/ayuda.php" method="post"><input name="pclave">'
            '<input type="submit" name="buscar" value="Buscar"></form><p>respuesta</p></main></body></html>')
    code, out = cli.run("buscar-en-ayuda", "curriculum", http={"/ayuda.php": {"body": page}})
    assert code == 0, out
    get, post = cli.requests
    assert (get["method"], post["method"]) == ("GET", "POST")
    assert "pclave=curriculum" in post["body"] and "buscar=Buscar" in post["body"]
    assert post["origin"] == "https://www.tecnoempleo.com" and "PHPSESSID=fake-session" in post["cookie"]
    assert post["headers"]["Content-Type"].startswith("application/x-www-form-urlencoded")


def test_http_an_expired_session_the_user_chrome_cannot_refresh_says_what_to_do_and_sends_no_second_read(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": LOGGED_OUT})
    assert code == 3 and OPEN_CHROME in out["error"]["next_step"] and "No signed-in Tecnoempleo session" in out["error"]["message"]
    assert len(cli.requests) == 1


def test_chrome_profile_with_no_jar_the_session_and_the_real_user_agent_come_from_the_profile_files(cli):
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(), http={"/profesionales/segui.php": {"body": ACCOUNT}})
    assert code == 0, out
    (read,) = cli.requests
    assert all(x in read["cookie"] for x in ("PHPSESSID=chrome-session", "te_sesion_token=token-chrome-session", "cf_clearance=clearance-chrome-session"))
    assert "unrelated" not in read["cookie"] and "Chrome/188.0.0.0 " in read["agent"]
    assert stat.S_IMODE((cli.tmp / "tecnoempleo-cli/cookies.json").stat().st_mode) == 0o600


def test_chrome_profile_without_a_last_version_file_the_old_fixed_user_agent_is_sent(cli):
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(last_version=False), http={"/profesionales/segui.php": {"body": ACCOUNT}})
    assert code == 0, out
    assert "Chrome/159.0.0.0 " in cli.requests[0]["agent"]


def test_chrome_profile_a_rejected_session_is_replaced_from_the_profile_and_the_read_repeats_once(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={"/profesionales/segui.php": LOGGED_OUT})
    assert code == 3 and "redirected or did not confirm" in out["error"]["message"]
    assert cli.reads() == ["/profesionales/segui.php", "/profesionales/candidat.php", "/profesionales/segui.php"]  # with no account on record: the account page signs the new id in
    assert "PHPSESSID=fake-session" in cli.requests[0]["cookie"] and "PHPSESSID=newer" in cli.requests[2]["cookie"]


def test_a_session_id_the_server_does_not_know_yet_is_the_ecuenta_handshake_read_again_with_the_issued_id_not_the_profile_copy(cli):
    cli.login()
    replies = iter([{"status": 302, "headers": {"location": "segui.php?ecuenta=2"}, "setCookie": ["PHPSESSID=issued; Path=/"]}, {"body": ACCOUNT}])
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={"/profesionales/segui.php": lambda: next(replies)})
    assert code == 0, out
    assert len(cli.requests) == 2 and "PHPSESSID=issued" in cli.requests[1]["cookie"] and "newer" not in cli.requests[1]["cookie"]


def account_page(*cvs):
    return page_html(authenticated=True, nav_links=[{"path": f"/profesionales/curriculum.php?idversion_curri={n}", "label": "Mi CV"} for n in cvs], main_lines=["Mis candidaturas"])


@pytest.mark.parametrize("jar_kept", [True, False])
def test_another_account_in_the_user_chrome_never_replaces_the_saved_one(cli, jar_kept):
    jar, record = (cli.tmp / "tecnoempleo-cli" / name for name in ("cookies.json", "account.json"))
    cli.login()
    segui, account = "/profesionales/segui.php", "/profesionales/candidat.php"
    assert cli.run("mis-candidaturas", http={segui: {"body": account_page(7)}})[0] == 0 and json.loads(record.read_text()) == ["7"]
    ended = lambda: LOGGED_OUT if "newer" not in cli.requests[-1]["cookie"] else {"body": account_page(7, 8)}
    if not jar_kept:
        jar.unlink()
    for other in ({"body": account_page(9)}, LOGGED_OUT, {"status": 500}, None):  # someone else's, dead, or no answer: not shown to be the same account
        code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={segui: ended, account: other})
        assert code == 3 and "same account" in out["error"]["message"] and "If you replaced your CVs" in out["error"]["next_step"] and "auth login" in out["error"]["next_step"], out
        assert not jar.exists() if not jar_kept else "newer" not in jar.read_text()
    replies = iter([{"status": 302, "headers": {"location": "candidat.php?ecuenta=2"}, "setCookie": ["PHPSESSID=newer-issued; Path=/"]}, {"body": account_page(7)}])
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={segui: ended, account: lambda: next(replies)})
    assert code == 0 and "PHPSESSID=newer-issued" in cli.requests[-1]["cookie"] and json.loads(record.read_text()) == ["7", "8"], out
    cli.run("auth", "login", profile=cli.chrome_profile(session="other"))  # the deliberate switch forgets the account on record
    assert not record.exists()


def test_a_first_renewal_with_no_account_on_record_signs_the_chrome_session_id_in(cli):
    cli.login()
    account = iter([{"status": 302, "headers": {"location": "candidat.php?ecuenta=2"}, "setCookie": ["PHPSESSID=issued; Path=/"]}, {"body": account_page(7)}])

    def segui():
        cookie = cli.requests[-1]["cookie"]
        return {"body": account_page(7)} if "PHPSESSID=issued" in cookie else {"status": 302, "headers": {"location": "segui.php?ecuenta=2"}} if "newer" in cookie else LOGGED_OUT
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={"/profesionales/segui.php": segui, "/profesionales/candidat.php": lambda: next(account)})
    assert code == 0 and len(cli.requests) == 4, out


def test_a_block_while_asking_whose_session_it_is_starts_the_cooldown(cli):
    cli.login()
    segui = "/profesionales/segui.php"
    cli.run("mis-candidaturas", http={segui: {"body": account_page(7)}})
    code, out = cli.run("mis-candidaturas", profile=cli.chrome_profile(session="newer"), http={segui: LOGGED_OUT, "/profesionales/candidat.php": {"status": 429}})
    assert code == 5 and cli.run("mis-candidaturas")[0] == 5 and cli.requests == []


def test_chrome_profile_with_no_signed_in_session_is_exit_3_with_the_open_chrome_step_and_no_request(cli, tmp_path):
    (tmp_path / "empty-profile").mkdir()
    code, out = cli.run("mis-candidaturas", profile=tmp_path / "empty-profile")
    assert code == 3 and OPEN_CHROME in out["error"]["next_step"]
    assert cli.requests == []


@pytest.mark.parametrize("saved", [True, False])
def test_a_session_over_in_chrome_too_signs_in_once_and_a_write_never_does(cli, tmp_path, monkeypatch, saved):
    monkeypatch.setenv("TECNOEMPLEO_CDP", "http://127.0.0.1:1")
    entered = []
    monkeypatch.setattr("cli_session.signin.enter", lambda *a: entered.append(a) or [{"name": "te_sesion_token", "value": "signed-again", "domain": ".www.tecnoempleo.com", "path": "/", "secure": True, "expires": -1}])
    if saved:
        cli.login()
    (tmp_path / "empty-profile").mkdir()
    segui = lambda: {"body": account_page(7)} if "signed-again" in cli.requests[-1]["cookie"] else LOGGED_OUT
    code, out = cli.run("mis-candidaturas", profile=tmp_path / "empty-profile", http={"/profesionales/segui.php": segui, "/profesionales/candidat.php": {"body": account_page(7)}})
    assert code == 0 and len(entered) == 1, out
    args, reference = apply_args(tmp_path, "--send")
    (tmp_path / "tecnoempleo-cli/cookies.json.signin").unlink()
    http = {"/profesionales/segui.php": listing(), "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 401}}
    code, out = cli.run(*args, profile=tmp_path / "empty-profile", http=http)
    assert code == 3 and len(cli.sent()) == 1 and len(entered) == 1, out


def test_a_challenge_at_the_sign_in_is_exit_5_and_starts_the_cooldown(cli, tmp_path, monkeypatch):
    monkeypatch.setenv("TECNOEMPLEO_CDP", "http://127.0.0.1:1")
    def challenge(*_): raise cli.m.transport.Blocked("challenge")
    monkeypatch.setattr("cli_session.signin.enter", challenge)
    (tmp_path / "empty-profile").mkdir()
    assert cli.run("mis-candidaturas", profile=tmp_path / "empty-profile")[0] == 5 and cli.requests == []


def test_auth_login_without_a_file_copies_the_session_from_the_chrome_profile_and_prints_no_value(cli):
    code, out = cli.run("auth", "login", profile=cli.chrome_profile())
    assert code == 0, out
    assert out["data"]["cookie_names"] == ["PHPSESSID", "cf_clearance", "te_sesion_token"] and "chrome-session" not in json.dumps(out)


def test_auth_login_refuses_a_file_without_its_flag_and_keeps_the_saved_session(cli):
    cli.login()
    before = cli.m.transport.jar_file().read_text()
    code, out = cli.run("auth", "login", "cookies.json", profile=cli.chrome_profile(session="other"))
    assert code == 2 and "--cookie-file" in out["error"]["message"] and cli.m.transport.jar_file().read_text() == before


def test_http_a_cloudflare_challenge_stops_with_a_saved_cooldown_and_no_retry(cli):
    cli.login()
    http = {"/profesionales/segui.php": {"status": 403, "headers": {"cf-mitigated": "challenge"}, "body": "<title>Just a moment...</title>"}}
    code, out = cli.run("mis-candidaturas", http=http)
    assert code == 5 and len(cli.requests) == 1
    assert cli.run("mis-candidaturas", http=http)[1]["error"]["message"] == "Tecnoempleo cooldown is active."


# --- chaos matrix on the HTTP transport: every row ends in its exit code, never a false ok ---

def test_chaos_http_an_expired_session_with_no_self_sign_in_route_is_exit_3_not_ok(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": LOGGED_OUT})
    assert code == 3 and out["ok"] is False and out["error"]["write_happened"] is False


def test_chaos_http_a_dead_network_is_exit_4_with_nothing_written(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", http={"/elsewhere": {"body": ""}})
    assert code == 4 and out["ok"] is False and out["error"]["write_happened"] is False


def test_chaos_http_a_cooldown_already_on_disk_stops_before_any_request(cli):
    cli.login()
    (cli.tmp / "tecnoempleo-cli/rate").write_text(json.dumps({"until": __import__("time").time() + 600, "reason": "challenge", "last": 0}))
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": {"body": ACCOUNT}})
    assert code == 5, out
    assert cli.requests == []


def test_chaos_http_a_200_page_that_lost_the_account_markers_counts_as_a_lapsed_session_never_ok(cli):
    cli.login()
    code, out = cli.run("mis-candidaturas", http={"/profesionales/segui.php": {"body": "<html><head><title>Mantenimiento</title></head><body>vuelve pronto</body></html>"}})
    assert code == 3 and out["ok"] is False


# --- writes: the only POST of the CLI is apply --send, once, never repeated ---

def unconfirmed(code, out, read="mis-candidaturas"):
    error = out["error"]
    return (code, out["exit_code"], out["outcome"], error["code"], error["write_happened"], error["retryable"]) == (6, 6, "unconfirmed", "upstream", "unknown", False) and "never resend" in error["next_step"].lower() and f"`tecnoempleo {read}`" in error["next_step"]


def apply_args(tmp_path, *flags):
    reference = "00000000000000000000"
    return ["apply", OFFER.replace("rf-0123456789abcdefghij", "rf-" + reference), "--form-file", str(ROOT / "fixtures/enviar-form.json"), *flags], reference


def listing(reference=None):
    links = [{"path": f"/profesionales/leeroff5.php?refer={reference}", "label": "Oferta ficticia"}] if reference else []
    return {"body": page_html(authenticated=True, nav_links=links, main_lines=["Mis candidaturas"])}


def offer_page(reference):
    return {"body": page_html(authenticated=True, forms=[{"method": "GET", "action": "/validacion_enviar.php", "fields": [{"name": "refer", "type": "hidden", "value": reference}]}])}


def test_apply_send_posts_once_as_multipart_and_verifies_the_application_in_the_list(cli, tmp_path):
    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    http = {"/profesionales/segui.php": lambda: listing(reference if cli.sent() else None),  # the application shows up once the POST went out
            "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 302, "headers": {"location": "/profesionales/segui.php"}}}
    code, out = cli.run(*args, http=http)
    assert code == 0, out
    assert out["data"] == {"offer": f"https://www.tecnoempleo.com/desarrollador/angular/rf-{reference}", "reference": reference, "status": "sent", "verified": True}
    (post,) = cli.sent()
    assert post["path"] == "/enviar.php" and post["headers"]["Content-Type"].startswith("multipart/form-data; boundary=") and post["origin"] == "https://www.tecnoempleo.com"
    assert 'name="enviar"' in post["body"] and 'name="idversion_curri_enviar"' in post["body"]


def test_apply_send_skips_an_application_that_is_already_in_the_list(cli, tmp_path):
    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    code, out = cli.run(*args, http={"/profesionales/segui.php": listing(reference)})
    assert code == 0 and out["data"]["reason"] == "already_applied" and cli.sent() == []


def test_apply_send_never_repeats_a_post_and_reports_an_unconfirmed_write(cli, tmp_path):
    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    http = {"/profesionales/segui.php": listing(), "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 500}}
    code, out = cli.run(*args, http=http)
    assert unconfirmed(code, out)
    assert len(cli.sent()) == 1
    http["/enviar.php"] = {"status": 401}  # a lapsed session on the POST: exit 3, and no renewal repeats it
    code, out = cli.run(*args, profile=cli.chrome_profile(session="newer"), http=http)
    assert code == 3 and len(cli.sent()) == 1


@pytest.mark.parametrize("reply,exits", [({"status": 403}, 6), ({"status": 429}, 6), ({"body": "<title>Just a moment...</title>"}, 6), (None, 6), ({"status": 201}, 6), ({"status": 304}, 6), ({"status": 401}, 3), ({"status": 404}, 4)])
def test_a_refused_write_may_have_landed_and_a_plain_refusal_did_not(cli, tmp_path, reply, exits):
    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    fields = tmp_path / "f.json"
    fields.write_text(json.dumps({"curriculum": "Synthetic CV"}))
    for argv, http, read in (
            (args, {"/profesionales/segui.php": listing(), "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": reply}, "mis-candidaturas"),
            (["guardar-cv-en-texto", "--cv", "7", "--confirm", "--fields", str(fields)], {CVTXT: lambda: reply if cli.sent() else cvtxt_page()}, "ver-cv-en-texto"),
            (["marcar-notificaciones-leidas", "--confirm"], {"/profesionales/notificaciones.php": reply}, "mis-notificaciones")):  # a write sent as a GET
        code, out = cli.run(*argv, profile=cli.chrome_profile(session="newer"), http=http)
        assert unconfirmed(code, out, read) if exits == 6 else (code, out["error"]["write_happened"]) == (exits, False), (argv, out)
        assert len(cli.sent()) == (argv[0] != "marcar-notificaciones-leidas") and cli.reads().count("/profesionales/notificaciones.php") <= 1  # never repeated
        if exits == 6 and reply and reply.get("status") not in (201, 304):  # the refusal started a cool-down: the next write is not sent and says so
            code, out = cli.run(*argv, http=http)
            assert (code, out["error"]["write_happened"], cli.requests) == (5, False, [])
        (cli.tmp / "tecnoempleo-cli/rate").unlink()


def test_a_write_from_a_copy_that_is_not_installed_was_not_sent(cli, monkeypatch):
    cli.login()
    monkeypatch.setattr("cli_session.installed.INSTALLS", cli.tmp)
    code, out = cli.run("marcar-notificaciones-leidas", "--confirm")
    assert (code, out["error"]["write_happened"], cli.requests) == (4, False, [])


@pytest.mark.parametrize("stop", ["disk", "bug", "interrupt", "sigterm"])
def test_a_write_cut_short_by_anything_still_ends_in_the_exit_6_envelope(cli, tmp_path, monkeypatch, stop):
    cli.login()
    fields = tmp_path / "f.json"
    fields.write_text(json.dumps({"curriculum": "Synthetic CV"}))

    def reply():
        if cli.sent() and stop == "bug":
            raise ZeroDivisionError
        if cli.sent() and stop == "sigterm":
            os.kill(os.getpid(), signal.SIGTERM)
        if cli.sent() and stop == "interrupt":
            raise KeyboardInterrupt
        page = cvtxt_page()["body"]
        return {"body": page.replace("<main>", '<a href="/profesionales/sessionabandon.php">Salir</a><a href="/profesionales/curriculum.php?idversion_curri=7">CV</a><main>') if cli.sent() else page}
    real = cli.m.transport.save_jar

    def save(path, entries):
        if path.name == "account.json":
            raise OSError(28, "No space left on device")
        real(path, entries)
    monkeypatch.setattr(cli.m.transport, "save_jar", save)
    monkeypatch.setattr(cli.m.transport.Browser, "send_form", lambda self, path, body, routes, account=True: self.read(path, update_body=body, application_write=True, account=True))  # the disk case needs a signed-in page
    old = signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(RuntimeError("nobody turned SIGTERM into an envelope")))
    try:
        code, out = cli.run("guardar-cv-en-texto", "--cv", "7", "--confirm", "--fields", str(fields), http={CVTXT: reply})
        assert unconfirmed(code, out, "ver-cv-en-texto") and len(cli.sent()) == 1, out
        if stop != "disk":  # the same stop in a read wrote nothing
            monkeypatch.setattr(cli, "sent", lambda: True)
            code, out = cli.run("ver-cv-en-texto", "--cv", "7", http={CVTXT: reply})
            assert (code, out["error"]["write_happened"]) == (1, False)
    finally:
        signal.signal(signal.SIGTERM, old)


@pytest.mark.parametrize("location", ["../finsesion.php?r=c", "notificaciones.php?ecuenta=2"])
def test_a_get_write_sent_to_the_sign_in_did_not_happen(cli, location):
    cli.login()
    code, out = cli.run("marcar-notificaciones-leidas", "--confirm", http={"/profesionales/notificaciones.php": {"status": 302, "headers": {"location": location}}})
    assert (code, out["ok"], out["error"] and out["error"]["write_happened"], len(cli.requests)) == (3, False, False, 1), out


def test_a_refused_help_search_is_a_read_and_keeps_exit_5(cli):
    cli.login()
    page = page_html(title="Ayuda", forms=[{"method": "POST", "action": "/ayuda.php", "fields": [{"name": "pclave", "type": "text"}, {"name": "buscar", "type": "submit", "value": "Buscar"}]}])
    code, out = cli.run("buscar-en-ayuda", "curriculum", http={"/ayuda.php": lambda: {"status": 403} if cli.sent() else {"body": page}})
    assert (code, out["error"]["write_happened"], len(cli.sent())) == (5, False, 1)


CVTXT = "/profesionales/ajax_controller/modal_cvtxt.php"


def cvtxt_page(text="", cmd="x"):
    form = {"id": "form_cvtxt", "method": "POST", "action": CVTXT + "?idversion_curri=7", "fields": [
        {"name": "idversion_curri", "type": "hidden", "value": "7"}, {"name": "cmd_accion", "type": "hidden", "value": cmd},
        {"name": "curriculum", "type": "textarea", "value": text}, {"name": "guardar_cv_txt", "type": "submit", "value": "Guardar Curriculum"}]}
    return {"body": page_html(title="Mi CV", forms=[form], main_lines=["Modificar CV en formato texto"])}


def test_confirm_posts_the_live_editor_once_with_real_hidden_values_and_reads_the_text_back(cli, tmp_path):
    cli.login()
    fields = tmp_path / "f.json"
    fields.write_text(json.dumps({"curriculum": "Synthetic CV"}))
    http = {CVTXT: lambda: cvtxt_page("Synthetic CV" if cli.sent() else "")}  # the text shows once the POST went out
    code, out = cli.run("guardar-cv-en-texto", "--cv", "7", "--confirm", "--fields", str(fields), http=http)
    assert code == 0, out
    assert out["outcome"] == "ok" and out["data"]["transmitted"] is True and out["data"]["verified"] is True and out["data"]["checked_fields"] == 1
    (post,) = cli.sent()
    assert post["path"] == CVTXT and post["url"].endswith("?idversion_curri=7")
    assert "curriculum=Synthetic+CV" in post["body"] and "cmd_accion=x" in post["body"] and "redacted" not in post["body"]
    assert ["cmd_accion", "<redacted>"] in out["data"]["request"]["fields"]  # the report hides hidden values, the POST does not


def test_confirm_reports_an_unconfirmed_write_when_the_page_does_not_show_the_new_text_and_never_posts_twice(cli, tmp_path):
    cli.login()
    fields = tmp_path / "f.json"
    fields.write_text(json.dumps({"curriculum": "Synthetic CV"}))
    code, out = cli.run("guardar-cv-en-texto", "--cv", "7", "--confirm", "--fields", str(fields), http={CVTXT: cvtxt_page("old")})
    assert unconfirmed(code, out, "ver-cv-en-texto")
    assert len(cli.sent()) == 1


@pytest.mark.parametrize("fields, kept, line, exits, verified", [
    ({"nivel": "2"}, {"nivel": "1"}, "Página 2", 6, None),  # the site kept 1; the 2 is elsewhere on the page
    ({"nivel": "2"}, {"nivel": "2"}, "", 0, True),
    ({"nivel": "2"}, {"nivel": ""}, "Página 2", 0, False),  # a blank form and a bare number: not proven
    ({"nivel": "2", "nota": "Nota de ejemplo"}, {"nivel": "2", "nota": ""}, "", 0, False),  # one of two read back
    ({"nivel": "2", "nota": ""}, {"nivel": "2", "nota": ""}, "", 0, True),
])
def test_confirm_is_verified_only_when_every_field_reads_back(cli, tmp_path, fields, kept, line, exits, verified):
    cli.login()
    file = tmp_path / "f.json"
    file.write_text(json.dumps(fields))
    path = "/profesionales/carta_de_presentacion.php"

    def page():
        values = {"nivel": "1", "nota": "", **(kept if cli.sent() else {})}
        inputs = [{"name": n, "type": "text", "value": v} for n, v in values.items()] + [{"name": "cmd_anadir", "type": "submit", "value": "Guardar"}]
        return {"body": page_html(authenticated=True, forms=[{"method": "POST", "action": path, "fields": inputs}], main_lines=[line])}

    code, out = cli.run("guardar-carta-de-presentacion", "--confirm", "--fields", str(file), http={path: page})
    assert (code, len(cli.sent())) == (exits, 1), out
    assert exits == 6 or out["data"]["verified"] is verified, out


def test_ver_cv_en_texto_returns_the_text_as_one_field(cli):
    cli.login()
    code, out = cli.run("ver-cv-en-texto", "--cv", "7", http={CVTXT: cvtxt_page("Synthetic CV")})
    assert (code, out["data"]["curriculum"]) == (0, "Synthetic CV"), out


@pytest.mark.parametrize("argv", [("auth", "--help"), ("auth", "login", "--help"), ("auth", "status", "-h")])
def test_auth_help_prints_help(cli, argv):
    code, out = cli.run(*argv)
    assert code == 0 and out.startswith("Usage: tecnoempleo auth login") and cli.requests == []


def test_a_wrong_call_gets_a_way_forward(cli):
    assert cli.run("doctor")[1]["data"]["next_command"] == "tecnoempleo auth login"
    cli.login()
    assert cli.run("doctor")[1]["data"]["next_command"] == "tecnoempleo doctor --live"
    code, out = cli.run("search", "angular", "--limit", "5")
    assert (code, out["error"]["next_step"]) == (2, "Did you mean `tecnoempleo buscar-ofertas angular --limit 5`?")
    code, out = cli.run("buscar-ofertas", "angular", "--filter", "remoto=1")
    assert code == 2 and "remoto=1" in out["error"]["message"] and cli.requests == []


def test_confirm_needs_fields_and_refuses_dry_run_and_never_goes_to_a_non_form_route(cli, tmp_path):
    cli.login()
    code, out = cli.run("guardar-cv-en-texto", "--cv", "7", "--confirm", http={CVTXT: cvtxt_page()})
    assert code == 2 and "--fields" in out["error"]["message"] and cli.sent() == []
    code, out = cli.run("guardar-cv-en-texto", "--cv", "7", "--confirm", "--dry-run")
    assert code == 2 and cli.requests == []
    for blocked in ("cerrar-cuenta", "guardar-contrasena", "gestionar-mensaje", "apply"):
        code, out = cli.run(blocked, "--confirm", http={})
        assert code == 2 and cli.sent() == []


def test_confirm_on_an_add_form_is_verified_by_the_list_text_when_the_form_comes_back_empty(cli, tmp_path):
    cli.login()
    fields = tmp_path / "f.json"
    fields.write_text(json.dumps({"titulo": "Synthetic letter", "contenido": "Synthetic body"}))
    path = "/profesionales/carta_de_presentacion.php"

    def page():
        form = {"method": "POST", "action": path, "fields": [{"name": "titulo", "type": "text", "value": ""}, {"name": "contenido", "type": "textarea", "value": ""}, {"name": "cmd_anadir", "type": "submit", "value": "Guardar"}]}
        lines = ["Mis Cartas de presentación", "Synthetic letter", "Synthetic body"] if cli.sent() else ["Mis Cartas de presentación"]
        return {"body": page_html(authenticated=True, forms=[form], main_lines=lines)}

    code, out = cli.run("guardar-carta-de-presentacion", "--confirm", "--fields", str(fields), http={path: page})
    assert code == 0 and out["data"]["verified"] is True and len(cli.sent()) == 1, out


def test_confirm_is_an_alias_of_send_and_marcar_notificaciones_leidas_sends_one_get(cli, tmp_path):
    cli.login()
    args, reference = apply_args(tmp_path, "--confirm")
    http = {"/profesionales/segui.php": lambda: listing(reference if cli.sent() else None),
            "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 302, "headers": {"location": "/profesionales/segui.php"}}}
    code, out = cli.run(*args, http=http)
    assert code == 0 and out["data"]["status"] == "sent" and len(cli.sent()) == 1, out
    page = "/profesionales/notificaciones.php"
    code, out = cli.run("marcar-notificaciones-leidas", http={page: {"status": 302, "headers": {"location": "notificaciones.php"}}})
    assert out["outcome"] == "preview" and cli.requests == []  # without --confirm nothing goes out
    code, out = cli.run("marcar-notificaciones-leidas", "--confirm", http={page: {"status": 302, "headers": {"location": "notificaciones.php"}}})
    assert code == 0 and out["data"]["transmitted"] is True and out["data"]["redirected_to"] == "notificaciones.php" and [r["path"] for r in cli.requests] == [page]


def test_every_request_is_in_the_count_of_the_site(cli):
    cli.login()
    cli.run("mi-cuenta", http={"/profesionales/candidatos-home.php": {"body": page_html(authenticated=True)}})
    assert cli.requests and len(json.loads((cli.tmp / "counts/tecnoempleo.json").read_text())) == len(cli.requests)


@pytest.mark.parametrize("command", [("mi-cuenta",), None], ids=["read", "write"])
def test_a_full_count_is_busy_not_a_block(cli, tmp_path, monkeypatch, command):
    """A caller stops for the day on a block and tries again later on «busy»: it reads error.reason."""
    import time

    from cli_session import Busy, pacing

    def full(count, *args, **kwargs):
        raise Busy(time.time() + 3600)

    cli.login()
    args = command or apply_args(tmp_path, "--send")[0]
    monkeypatch.setattr(pacing.Count, "take", full)
    code, out = cli.run(*args, http={})
    assert (code, out["error"]["reason"], out["error"]["code"], out["error"]["write_happened"]) == (5, "busy", "busy", False), out
    assert not cli.requests


def test_a_full_count_says_busy_by_itself_and_never_holds_the_proof_of_a_send(cli, tmp_path, monkeypatch):
    """The real count, with a cap of one request an hour: a wait over two minutes is «busy», not a sleep of an hour."""
    from cli_session import pacing

    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    http = {"/profesionales/segui.php": listing(), "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 302, "headers": {"location": "/profesionales/segui.php"}}}
    pacing.CAPS.write_text('{"tecnoempleo": {"hour": 1000}}')
    cli.run(*args, http=http)
    reads_before_the_send = next(i for i, r in enumerate(cli.requests) if r in cli.sent())
    sent_requests = len(cli.requests)
    (cli.tmp / "counts/tecnoempleo.json").unlink()
    pacing.CAPS.write_text(json.dumps({"tecnoempleo": {"hour": reads_before_the_send + 1}}))  # the send takes the last place
    code, out = cli.run(*args, http=http)
    assert (len(cli.requests), len(cli.sent())) == (sent_requests, 1), out  # the proof went although the hour was full
    code, out = cli.run("mi-cuenta", http={})
    assert (code, out["error"]["reason"], out["error"]["write_happened"]) == (5, "busy", False), out


def test_a_full_count_after_a_send_is_in_doubt_never_busy(cli, tmp_path, monkeypatch):
    """Who reads «busy, nothing sent» sends again: once a change has left, a full count can only mean that how it ended is unknown."""
    import time

    from cli_session import Busy, pacing

    take, refused = pacing.Count.take, []

    def full_once_sent(count, *args, **kwargs):
        if cli.sent():
            refused.append(args)
            raise Busy(time.time() + 3600)
        return take(count, *args, **kwargs)
    cli.login()
    args, reference = apply_args(tmp_path, "--send")
    http = {"/profesionales/segui.php": listing(), "/desarrollador/angular/rf-00000000000000000000": offer_page(reference), "/enviar.php": {"status": 302, "headers": {"location": "/profesionales/segui.php"}}}
    monkeypatch.setattr(pacing.Count, "take", full_once_sent)
    code, out = cli.run(*args, http=http)
    assert unconfirmed(code, out) and len(cli.sent()) == 1, out
    assert refused  # the read that proves the send did meet the full count

"""The HTML parser and the URL class against what the former jsdom/WHATWG implementation produced for the same synthetic input (golden files recorded from it)."""
import json
from pathlib import Path

import pytest

from pages import Url, form_encode, same_origin

FIXTURES = Path(__file__).parent / "fixtures"
PARSER = sorted((FIXTURES / "parser").glob("*.json"))


@pytest.mark.parametrize("golden", PARSER, ids=lambda p: p.stem)
def test_a_page_parses_to_exactly_what_jsdom_gave(cli, golden):
    expected = json.loads(golden.read_text())
    cli.login()
    code, out = cli.run(*expected["command"], cv="1", http={expected["path"]: {"body": golden.with_suffix(".html").read_text()}})
    assert code == 0, out
    assert out["data"] == expected["data"]
    assert out.get("warnings", []) == expected["warnings"]


def test_urls_resolve_like_the_whatwg_url_class():
    for value, expected in json.loads((FIXTURES / "urls.json").read_text()):
        try:
            u = Url(value, "https://www.tecnoempleo.com/")
            got = [u.origin, u.pathname, u.search, "#" + u.fragment if u.fragment else "", u.username, u.password]
        except ValueError:
            got = "ERR"
        assert got == expected, value


def test_search_params_follow_urlsearchparams():
    u = Url("/p?a=1&b=a+b&a=2&c=%7E")
    assert (u.get("a"), u.get_all("a"), u.get("b"), u.get("c"), u.has("z")) == ("1", ["1", "2"], "a b", "~", False)
    u.set("a", "x y")
    u.append("d", "~*")
    assert u.search == "?a=x+y&b=a+b&c=%7E&d=%7E*"
    assert form_encode([("k", "é ~")]) == "k=%C3%A9+%7E"


def test_a_link_to_another_origin_or_scheme_is_not_a_path():
    base = "https://www.tecnoempleo.com/a/b"
    assert [same_origin(v, base) for v in ("/x?y=1", "c", "../d", "//evil.com/x", "javascript:void(0)", "https://www.tecnoempleo.com/z#f", None)] == [
        "/x?y=1", "/a/c", "/d", None, None, "/z", "/a/b"]

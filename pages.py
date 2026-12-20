"""Tecnoempleo pages as data: URLs the way a browser reads them, and a page's forms, links, cards and text (what the jsdom transport's readDocument returned)."""
import copy
import re
from urllib.parse import parse_qsl, quote, quote_plus, urljoin, urlsplit

from bs4 import BeautifulSoup
from bs4.element import NavigableString, PreformattedString

ORIGIN = "https://www.tecnoempleo.com"
# JavaScript's whitespace (\s, trim), not Python's: it includes the no-break space and the byte-order mark.
JS_SPACE = "\t\n\v\f\r   " + "".join(map(chr, range(0x2000, 0x200B))) + "    　﻿"
SPACES = re.compile("[" + re.escape(JS_SPACE) + "]+")
PRINTABLE = "".join(map(chr, range(0x21, 0x7F)))
PATH_SAFE = "".join(c for c in PRINTABLE if c not in '"<>`{}^#?')  # the WHATWG path percent-encode set
QUERY_SAFE = "".join(c for c in PRINTABLE if c not in "\"#<>'")


def trim(text):
    return text.strip(JS_SPACE)


def squash(text):
    return trim(SPACES.sub(" ", text))


def form_encode(pairs):
    """application/x-www-form-urlencoded as URLSearchParams writes it."""
    return "&".join(f"{quote_plus(str(k), safe='*').replace('~', '%7E')}={quote_plus(str(v), safe='*').replace('~', '%7E')}" for k, v in pairs)


def form_parse(text):
    return parse_qsl(text, keep_blank_values=True)


def dot_segments(path):
    out, parts = [], path.split("/")[1:]
    for i, part in enumerate(parts):
        last = i == len(parts) - 1
        if re.fullmatch(r"(?:\.|%2e){2}", part, re.I):
            out and out.pop()
            last and out.append("")
        elif re.fullmatch(r"(?:\.|%2e)", part, re.I):
            last and out.append("")
        else:
            out.append(part)
    return "/" + "/".join(out)


class Url:
    """`new URL(value, base)`: ValueError when it is not a URL. `params` is URLSearchParams: set/append rewrite `search` the way it does."""

    def __init__(self, value, base=ORIGIN + "/"):
        parts = urlsplit(urljoin(base, re.sub(r"[\t\n\r]", "", value).strip("".join(map(chr, range(33))))))
        web = parts.scheme in ("http", "https") and bool(parts.hostname)
        port = parts.port
        self.origin = f"{parts.scheme}://{parts.hostname}" + (f":{port}" if port and port != {"http": 80, "https": 443}[parts.scheme] else "") if web else "null"
        self.username, self.password, self.fragment = parts.username or "", parts.password or "", parts.fragment
        self.pathname = quote(dot_segments(parts.path.replace("\\", "/") or "/"), safe=PATH_SAFE) if web else parts.path
        self.query = quote(parts.query, safe=QUERY_SAFE)

    @property
    def href(self):
        return self.origin + self.pathname + self.search

    @property
    def search(self):
        return "?" + self.query if self.query else ""

    @property
    def params(self):
        return form_parse(self.query)

    def get(self, name):
        return next((v for k, v in self.params if k == name), None)

    def get_all(self, name):
        return [v for k, v in self.params if k == name]

    def has(self, name):
        return any(k == name for k, _ in self.params)

    def set(self, name, value):
        done, pairs = False, []
        for k, v in self.params:
            if k == name:
                if not done:
                    pairs.append((k, value))
                done = True
            else:
                pairs.append((k, v))
        self.query = form_encode(pairs if done else pairs + [(name, value)])

    def append(self, name, value):
        self.query = form_encode(self.params + [(name, value)])


def same_origin(value, base):
    """Path and query of `value` (relative to `base`) when it points at Tecnoempleo, else None; an empty value is the page itself."""
    try:
        target = Url(value or base, base)
    except ValueError:
        return None
    return target.pathname + target.search if target.origin == ORIGIN else None


def text_of(node):
    """DOM textContent: comments and doctypes are not text; script and style contents are."""
    if isinstance(node, NavigableString):
        return "" if isinstance(node, PreformattedString) else str(node)
    return "".join(str(s) for s in node.descendants if isinstance(s, NavigableString) and not isinstance(s, PreformattedString))


def attr(tag, name):
    value = tag.get(name)
    return " ".join(value) if isinstance(value, list) else value  # `rel` and `class` come back as lists


INPUT_TYPES = {"hidden", "text", "search", "tel", "url", "email", "password", "date", "month", "week", "time", "datetime-local",
               "number", "range", "color", "checkbox", "radio", "file", "submit", "image", "reset", "button"}
LISTED = ["button", "fieldset", "input", "object", "output", "select", "textarea"]
LABELABLE = {"button", "input", "meter", "output", "progress", "select", "textarea"}


def control_type(el):
    kind = (attr(el, "type") or "").lower()
    if el.name == "input":
        return kind if kind in INPUT_TYPES else "text"
    if el.name == "button":
        return kind if kind in ("submit", "reset", "button") else "submit"
    if el.name == "select":
        return "select-multiple" if el.has_attr("multiple") else "select-one"
    return el.name if el.name != "object" else kind


def is_disabled(el):
    if el.name not in ("button", "fieldset", "input", "select", "textarea"):
        return False
    if el.has_attr("disabled"):
        return True
    for fieldset in el.find_parents("fieldset"):  # a disabled fieldset disables everything but its first legend's contents
        if fieldset.has_attr("disabled"):
            legend = fieldset.find("legend", recursive=False)
            if not (legend and any(p is legend for p in el.parents)):
                return True
    return False


def option_value(option):
    return attr(option, "value") if option.has_attr("value") else squash(text_of(option))


def selected_options(select, options):
    chosen = [o for o in options if o.has_attr("selected")]
    if select.has_attr("multiple"):
        return chosen
    size = re.match(r"\s*\+?(\d+)", attr(select, "size") or "")
    if len(chosen) > 1:
        return chosen[-1:]
    enabled = [o for o in options if not (o.has_attr("disabled") or o.parent.name == "optgroup" and o.parent.has_attr("disabled"))]
    return chosen or enabled[:1] if not size or int(size[1]) <= 1 else chosen


def control_value(el, options):
    if el.name == "select":
        return next(iter(option_value(o) for o in selected_options(el, options)), "")
    if el.name == "textarea":
        return re.sub(r"\r\n?", "\n", text_of(el))
    if el.name == "output":
        return text_of(el)
    kind = control_type(el)
    value = attr(el, "value")
    if el.name == "input":
        if kind in ("checkbox", "radio"):
            return "on" if value is None else value
        if kind == "file":
            return ""
        value = value or ""
        if kind in ("text", "search", "tel", "url", "password"):
            return re.sub(r"[\r\n]", "", value)
        if kind == "email":
            return trim(re.sub(r"[\r\n]", "", value))
        if kind == "number" and not re.fullmatch(r"-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?", value):
            return ""
    return value or ""


def max_length(el):
    match = re.match(r"\s*([-+]?\d+)", attr(el, "maxlength") or "") if el.name in ("input", "textarea") else None
    return int(match[1]) if match and int(match[1]) > 0 else None


def form_owner(el, root):
    named = attr(el, "form")
    if named is not None:
        form = root.find(id=named)
        return form if form is not None and form.name == "form" else None
    return el.find_parent("form")


def catalog_of(el):
    """An AJAX-filled select: the parameters of its option source (data-ajax-*)."""
    if el.name != "select" or attr(el, "data-ajax-method") != "GET":
        return None
    source = attr(el, "data-ajax-url-self-populate") or attr(el, "data-ajax-url")
    if not source or same_origin(source, ORIGIN) != "/_ajax/select_ajax.php":
        return None
    params = re.findall(r"\['([^']*)','([^']*)'\]", attr(el, "data-ajax-params") or "")
    return {"params": params, "target": attr(el, "data-ajax-target"), "self": bool(attr(el, "data-ajax-url-self-populate"))}


def labelable(el):
    return el.name in LABELABLE and not (el.name == "input" and control_type(el) == "hidden")


def label_map(root):
    """control -> its labels in tree order (the control `for` names, else the label's first labelable descendant)."""
    labels = {}
    for label in root.find_all("label"):
        wanted = attr(label, "for")
        control = root.find(id=wanted) if wanted else next((d for d in label.find_all(sorted(LABELABLE)) if labelable(d)), None) if wanted is None else None
        if control is not None and labelable(control):
            labels.setdefault(id(control), []).append(label)
    return labels


def parse_form(form, root, url, labels):
    controls = [el for el in root.find_all(LISTED) if form_owner(el, root) is form and not (el.name == "input" and control_type(el) == "image")]
    checked_radios = {}
    for el in controls:
        if el.name == "input" and control_type(el) == "radio" and el.has_attr("checked") and el.get("name"):
            checked_radios[el["name"]] = el  # one checked radio per group: the last one
    fields = []
    for el in controls:
        kind, name = control_type(el), attr(el, "name") or ""
        catalog = catalog_of(el)
        if not (name or kind == "submit") or (is_disabled(el) and not catalog):
            continue
        field = {"name": name, "type": kind}
        if attr(el, "id"):
            field["controlId"] = attr(el, "id")
        if catalog:
            field["catalog"] = catalog
        options = el.find_all("option") if el.name == "select" else []
        if el.name not in ("fieldset", "object"):
            field["value"] = control_value(el, options)
        if el.name == "input":
            field["checked"] = el.has_attr("checked") and (kind != "radio" or not name or checked_radios.get(name) is el)
        field["required"] = el.name in ("input", "select", "textarea") and el.has_attr("required")
        field["maximum"] = max_length(el)
        field["label"] = " ".join(trim(text_of(x)) for x in labels.get(id(el), [])) or (trim(text_of(el)) if el.name == "button" else "")
        if el.name == "select":
            picked = selected_options(el, options)
            field["options"] = [{"value": option_value(o), "label": trim(text_of(o)), "selected": any(o is p for p in picked)}
                                for o in options if not o.has_attr("disabled") and not o.find_parent("optgroup", attrs={"disabled": True})]
        if el.has_attr("formaction"):
            field["submitAction"] = same_origin(attr(el, "formaction"), url)
        if el.has_attr("formmethod"):
            field["submitMethod"] = attr(el, "formmethod").upper()
        if attr(el, "formenctype"):
            field["submitEncoding"] = attr(el, "formenctype")
        fields.append(field)
    method = (attr(form, "method") or "").lower()
    enctype = (attr(form, "enctype") or "").lower()
    return {"id": attr(form, "id") or None, "action": same_origin(attr(form, "action"), url), "method": (method if method in ("post", "dialog") else "get").upper(),
            "encoding": enctype if enctype in ("multipart/form-data", "text/plain") else "application/x-www-form-urlencoded", "fields": fields}


def parse_cards(root, url):
    """Search result cards: an <a name="rf-REF"> anchor followed by the card."""
    cards = []
    for anchor in root.find_all("a", attrs={"name": re.compile("^rf-")}):
        card = anchor.find_next_sibling()
        side = copy.copy(card.select_one(".text-right")) if card and card.select_one(".text-right") else None  # a copy: the page keeps its divs
        if not card or not side:
            continue
        alert = side.select_one(".alert")
        applied = bool(re.search("inscrit", text_of(alert) if alert else "", re.I))
        for div in side.select("div"):
            if not div.decomposed:
                div.decompose()
        parts, current = [], []
        for node in side.descendants:  # the text between <br>s, as the markup order gives it
            if getattr(node, "name", None) == "br":
                parts.append(current)
                current = []
            elif isinstance(node, NavigableString) and not isinstance(node, PreformattedString):
                current.append(str(node))
        parts = [p for p in (squash("".join(part)) for part in parts + [current]) if p]
        date, place, role, *rest = parts + [None] * (3 - len(parts))
        company = card.select_one("a.link-muted")
        title_link = card.select_one("h3 a")
        company_path = company and same_origin(attr(company, "href"), url)
        cards.append({"reference": anchor["name"][3:], "title": trim(text_of(title_link)) or None if title_link else None,
                      "path": (same_origin(attr(title_link, "href") if title_link else None, url) or "").split("?")[0] or None,
                      "company": trim(text_of(company)) or None if company else None,
                      **({"company_url": ORIGIN + company_path} if company_path and re.search(r"/re-\d+/?$", company_path) else {}),
                      "date": date, "location": place, "role": role, "salary": next((p for p in rest if p and "€" in p), None), "applied": applied})
    return cards


def parse_page(html, url):
    """The page the former readDocument built: title, forms, links, cards, facets, text, headings, authenticated, login, activePage (plus whether the page is a Cloudflare challenge form)."""
    root = BeautifulSoup(html, "html5lib")
    authenticated = bool(root.select_one('a[href*="sessionabandon.php"]'))
    login = bool(root.select_one('input[name="cmd_acceso"], input[type="password"]'))
    challenge = bool(root.select_one("#challenge-form, #cf-challenge-running"))
    title = trim(text_of(root.title)) if root.title else ""
    labels = label_map(root)
    forms = [parse_form(f, root, url, labels) for f in root.find_all("form") if not f.select_one("input[type=password]")]
    facets = []
    for field in root.select("input[type=checkbox][onclick]"):
        match = re.fullmatch(r"location\.href=['\"]([^'\"]+)['\"];?", attr(field, "onclick"))
        target = match and same_origin(match[1], url)
        if target and target.startswith("/ofertas-trabajo/?") and field.get("name"):
            facets.append({"name": field["name"], "value": control_value(field, []), "checked": field.has_attr("checked"), "label": squash(text_of(field.parent))})
    cards = parse_cards(root, url)
    active = root.select_one(".pagination .page-item.active")
    active = trim(text_of(active)) if active else ""
    links = [{"label": squash(text_of(a)) or attr(a, "title") or "", "path": same_origin(a["href"], url), "rel": attr(a, "rel")} for a in root.select("a[href]")]
    links = [link for link in links if link["path"]]
    for el in root.select("script, style, noscript, nav, header, footer"):
        if not el.decomposed:
            el.decompose()
    for el in root.select("br"):
        el.replace_with("\n")
    for el in root.select("p, div, li, tr, section, h1, h2, h3, h4, h5, h6"):
        el.append("\n")
    lines = (squash(line) for line in text_of(root.select_one("main, [role=main]") or root).split("\n"))
    return {"title": title, "authenticated": authenticated, "login": login, "challenge_form": challenge,
            "headings": [h for h in (trim(text_of(el)) for el in root.select("h1, h2, h3, h4")) if h], "links": links, "forms": forms,
            "text": "\n".join(line for line in lines if line), "facets": facets, "cards": cards,
            "activePage": int(active) if re.fullmatch(r"\+?\d+", active) and int(active) else None}

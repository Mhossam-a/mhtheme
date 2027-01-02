import csv
import hashlib
from pathlib import Path

import frappe
from frappe import _
from frappe.translate import get_all_translations
from frappe.utils import cint
from werkzeug.wrappers import Response

from mhtheme import __version__, accounts, assets, buying, check, company, login_art, making, modules, palette, pay, people, projects, quality, selling, stock, support

DEFAULT_PREFS = {"density": "", "all_fields": [], "off": 0, "tabs": "", "motion": "", "scheme": "", "font": ""}
# With the version, so an update never shows the colours that an older one left in the cache.
CACHE_KEY = f"mhtheme_stylesheet:{__version__}"
STATUSES = {
	"Draft", "Submitted", "Cancelled", "Completed", "Closed", "On Hold", "Overdue", "Paid", "Unpaid", "Partly Paid", "Partially Paid", "Return",
	"To Bill", "To Deliver", "To Deliver and Bill", "To Receive", "To Receive and Bill", "To Pay", "Ordered", "Partially Ordered",
	"Partially Received", "Received", "Expired", "Lost", "Open", "Pending", "Stopped", "In Progress",
}  # fmt: skip
# The names on the settings page, and the families in css/_fonts.scss. The first choice needs nothing.
PLEX = "IBM Plex Sans Arabic"
FONTS = {"Cairo": "Mh Cairo", "Tajawal": "Mh Tajawal", "Readex Pro": "Mh Readex"}
# The pages follow the sidebar and the dock that came with version 16.
SUPPORTED = 16


def major_version():
	return cint(frappe.__version__.split(".")[0])


def get_settings():
	"""The settings as a plain dict. Safe during install, when the doctype has no values yet."""
	try:
		return frappe.get_cached_doc("Mhtheme Settings").as_dict()
	except Exception:
		return frappe._dict(enabled=1, scheme=palette.DEFAULT_SCHEME)


def _css_text(value):
	"""A string that cannot leave the quotes it is put in."""
	return "".join(c if c.isalnum() or c == " " else f"\\{ord(c):x} " for c in (value or ""))


def get_system_language():
	"""The login page has no user yet, so it speaks the language of the site."""
	return frappe.db.get_single_value("System Settings", "language") or "en"


def choices(settings):
	"""What a person can pick for their own screen, with the colours to show it in."""
	return {
		"schemes": [{"name": name, "brand": brand, "ground": palette.GROUNDS[name]} for name, brand in palette.SCHEMES.items()],
		"fonts": [{"name": PLEX, "family": "Mhtheme"}, *({"name": name, "family": family} for name, family in FONTS.items())],
		"scheme": "" if palette.is_hex(settings.custom_brand_color) else settings.scheme if settings.scheme in palette.SCHEMES else palette.DEFAULT_SCHEME,
		"brand": settings.custom_brand_color or "",
		"font": settings.font if settings.font in FONTS else PLEX,
	}


def _own_choices(colors, block):
	"""The other colours and fonts, for who picks one that is not the site's."""
	out = []
	for name in palette.SCHEMES:
		own = palette.build(name, None, major_version())
		page = f'html.mh[data-mh-scheme="{name}"]'
		changed = {k for mode in own for k, v in own[mode].items() if colors[mode].get(k) != v}
		if changed:
			out.append(block(f'{page},{page} [data-theme="light"]', {k: v for k, v in own["light"].items() if k in changed}))
			out.append(block(f'{page}[data-theme="dark"],{page} [data-theme="dark"]', {k: v for k, v in own["dark"].items() if k in changed}))
	for name, family in {PLEX: "Mhtheme", **FONTS}.items():
		out.append(block(f'html.mh[data-mh-font="{name}"]', {"--mh-font": f'"{family}"'}))
	return out


def build_stylesheet():
	settings = get_settings()
	if not cint(settings.enabled):
		return "/* Mhtheme is turned off in Mhtheme Settings */"

	colors = palette.build(settings.scheme, settings.custom_brand_color, major_version())

	def block(selector, values):
		return selector + "{" + "".join(f"{k}:{v};" for k, v in values.items()) + "}"

	login = {
		"--mh-login-title": f'"{_css_text(settings.login_title or _("Welcome back", lang=get_system_language(), context="Mhtheme"))}"',
		"--mh-login-text": f'"{_css_text(settings.login_text or _("Sales, purchases, stock and accounts in one place.", lang=get_system_language(), context="Mhtheme"))}"',
		"--mh-login-art": login_art.picture(modules.login_colors(settings, colors["light"]["--mh-brand"])),
	}
	font = FONTS.get(settings.font)
	# The `mh` class is only there while the theme is on for this user, so turning it off gives back
	# the original look. The login page has no user yet.
	login_page = 'body[data-path="login"],body[data-path="update-password"]'
	return "\n".join(
		[
			block(f'html.mh,html.mh [data-theme="light"],{login_page}', colors["light"]),
			block(login_page, login),
			block(f"html.mh,{login_page}", {"--mh-font": f'"{font}"'}) if font else "",
			block('html.mh[data-theme="dark"],html.mh [data-theme="dark"]', colors["dark"]),
			*_own_choices(colors, block),
			modules.stylesheet(settings),
		]
	)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def stylesheet():
	css = frappe.cache.get_value(CACHE_KEY)
	if css is None:
		css = build_stylesheet()
		frappe.cache.set_value(CACHE_KEY, css)
	response = Response(css, mimetype="text/css")
	response.set_etag(hashlib.sha1(css.encode()).hexdigest())
	response.headers["Cache-Control"] = "no-cache"
	return response.make_conditional(frappe.request)


def extend_bootinfo(bootinfo):
	settings = get_settings()
	bootinfo.mhtheme = {
		"enabled": cint(settings.enabled) and major_version() >= SUPPORTED,
		"version": major_version(),
		"density": (settings.default_density or "Comfortable").lower(),
		"tabs": cint(settings.show_tabs),
		"motion": cint(settings.use_motion),
		"show_peek": cint(settings.show_quick_look),
		"check": check.available(settings),
		"start": (settings.start_page or "Today").lower(),
		"all_fields": settings.default_view == "All fields",
		"kept": modules.kept_fields(settings),
		"dimensions": modules.dimensions() if cint(settings.show_dimensions) else [],
		"owned": company.owned(),
		"prefs": get_prefs(),
		"looks": choices(settings),
		"buying": bool(cint(settings.enabled) and buying.available()),
		"selling": bool(cint(settings.enabled) and selling.available()),
		"accounts": bool(cint(settings.enabled) and accounts.available()),
		"stock": bool(cint(settings.enabled) and stock.available()),
		"making": bool(cint(settings.enabled) and making.available()),
		"projects": bool(cint(settings.enabled) and projects.available()),
		"assets": bool(cint(settings.enabled) and assets.available()),
		"support": bool(cint(settings.enabled) and support.available()),
		"quality": bool(cint(settings.enabled) and quality.available()),
		"people": bool(cint(settings.enabled) and people.available()),
		"attendance": bool(cint(settings.enabled) and people.available() and people.can("Attendance")),
		"me": bool(cint(settings.enabled) and people.available() and people.own_employee()),
		"expenses": bool(cint(settings.enabled) and pay.claims_available()),
		"payroll": bool(cint(settings.enabled) and pay.payroll_available()),
	}
	if bootinfo.mhtheme["enabled"]:
		if bootinfo.mhtheme["support"]:
			_show_support(bootinfo)
		if not bootinfo.mhtheme["prefs"].get("off"):
			bootinfo.mhtheme["terms"] = _better_terms(bootinfo)


def _better_terms(bootinfo):
	"""Names of ERPNext whose own translation is wrong or missing. They change on the screen of whoever uses the
	theme, never in print or in the data, and a translation that the site wrote itself always stays."""
	terms = get_terms(frappe.local.lang)
	if not terms:
		return {}
	own = {f"{t.source_text}:{t.context}" if t.context else t.source_text for t in frappe.get_all("Translation", {"language": frappe.local.lang}, ["source_text", "context"], limit=0)}
	terms = {k: v for k, v in terms.items() if k not in own and k.split(":")[0] not in own}
	# ERPNext translates a status once for each document, and not always with the same word: a draft of a stock
	# entry was a "project". The same status reads the same everywhere.
	for key in get_all_translations(frappe.local.lang):
		word, _colon, context = key.partition(":")
		if context and word in STATUSES and word in terms and context != "Mhtheme" and key not in own:
			terms.setdefault(key, terms[word])
	# The names on the rail arrive translated. One that somebody gave themselves is left alone.
	for entries in (bootinfo.get("dock") or {}).values():
		for entry in entries:
			name = entry.get("link_to")
			if name in terms and entry.get("title") in (name, _(name)):
				entry["title"] = terms[name]
	_rename_sidebars(bootinfo, terms)
	return terms


def _rename_sidebars(bootinfo, terms):
	"""The names in the sidebars arrive translated too. What a site named itself is left alone."""
	rows = frappe.get_all("Sidebar Item", {"label": ["is", "set"]}, ["label", "parenttype"], distinct=True, limit=0)
	named = {row.label for row in rows if row.parenttype != "Sidebar"}
	# A list is named in the plural there, and the same word on a form is one of them.
	better = {}
	for row in rows:
		name = terms.get(f"{row.label}:sidebar") or terms.get(row.label)
		if name and row.parenttype == "Sidebar":
			better[_(row.label)] = name

	def rename(items):
		for item in items or []:
			if item.get("label") in better and item["label"] not in named:
				item["label"] = better[item["label"]]
			rename(item.get("nested_items"))

	for name, sidebar in (bootinfo.get("module_sidebars") or {}).items():
		if name in terms and sidebar.get("label") in (name, _(name)):
			sidebar["label"] = terms[name]
		rename(sidebar.get("items"))


def get_terms(lang):
	path = Path(frappe.get_app_path("mhtheme", "terms", f"{lang}.csv")) if lang and lang.isalpha() else None
	if not path or not path.exists():
		return {}
	with path.open(encoding="utf-8", newline="") as f:
		return {":".join((row[0], *row[2:])): row[1] for row in csv.reader(f)}


def _show_support(bootinfo):
	"""ERPNext ships Support off its rail. It comes on, unless someone arranged the rail their own way."""
	entry = next((e for e in (bootinfo.get("dock") or {}).get("erpnext") or [] if e.get("link_to") == "Support" and e.get("hidden")), None)
	if entry and not frappe.db.exists("Dock", {"app": "erpnext", "standard": 0, "user": ["in", ["", frappe.session.user]]}):
		entry["hidden"] = 0


def get_prefs():
	stored = frappe.parse_json(frappe.defaults.get_user_default("mhtheme_prefs") or "{}") or {}
	return {**DEFAULT_PREFS, **{k: v for k, v in stored.items() if k in DEFAULT_PREFS}}


def website_context(context):
	settings = get_settings()
	if cint(settings.enabled) and settings.logo and frappe.local.request and frappe.request.path.strip("/") == "login":
		context["logo"] = settings.logo
	return context

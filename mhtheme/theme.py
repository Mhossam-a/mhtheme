import hashlib

import frappe
from frappe import _
from frappe.utils import cint
from werkzeug.wrappers import Response

from mhtheme import accounts, assets, buying, making, palette, pay, people, projects, quality, selling, stock, support

DEFAULT_PREFS = {"density": "", "all_fields": [], "off": 0}
CACHE_KEY = "mhtheme_stylesheet"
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


def build_stylesheet():
	settings = get_settings()
	if not cint(settings.enabled):
		return "/* Mhtheme is turned off in Mhtheme Settings */"

	colors = palette.build(settings.scheme, settings.custom_brand_color, major_version())

	def block(selector, values):
		return selector + "{" + "".join(f"{k}:{v};" for k, v in values.items()) + "}"

	login = {
		"--mh-login-title": f'"{_css_text(settings.login_title or _("Welcome back", lang=get_system_language(), context="Mhtheme"))}"',
		"--mh-login-text": f'"{_css_text(settings.login_text)}"',
	}
	# The `mh` class is only there while the theme is on for this user, so turning it off gives back
	# the original look. The login page has no user yet.
	login_page = 'body[data-path="login"],body[data-path="update-password"]'
	return "\n".join(
		[
			block(f'html.mh,html.mh [data-theme="light"],{login_page}', {**colors["light"], **login}),
			block('html.mh[data-theme="dark"],html.mh [data-theme="dark"]', colors["dark"]),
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
		"show_peek": cint(settings.show_quick_look),
		"prefs": get_prefs(),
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
		"expenses": bool(cint(settings.enabled) and pay.claims_available()),
		"payroll": bool(cint(settings.enabled) and pay.payroll_available()),
	}
	if bootinfo.mhtheme["enabled"] and bootinfo.mhtheme["support"]:
		_show_support(bootinfo)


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

"""What a site chooses for each module and each document: its colour, and the fields that always show."""

import json

import frappe
from frappe import _

from mhtheme import palette

# Every module has one colour, and wears it on its pictures and marks only: the frame and the buttons are the same
# everywhere, so people press the same thing in every module. All of them carry white drawings.
COLORS = {
	"buying": "#c22f6b",
	"selling": "#1769e0",
	"stock": "#9a6300",
	"accounts": "#7442b8",
	"manufacturing": "#4a6580",
	"projects": "#0b7a9b",
	"assets": "#a04b3c",
	"crm": "#a53a96",
	"support": "#4257c9",
	"quality": "#6a5a99",
	"people": "#cf3e4f",
}
# What Mhtheme Settings calls the two looks of the pictures.
FAMILY, EACH = "One family", "A color for each module"

# Frappe HR is nine modules, and people know it as one.
PARTS = {"people": ["hr_setup", "recruitment", "tenure", "performance", "leaves", "shift_&_attendance", "expenses", "payroll", "tax_&_benefits"]}

# Modules that other apps bring. Each keeps the same one of these, so it is never mistaken for a module of ERPNext.
OTHERS = {"other_0": "#0b6a86", "other_1": "#8a4a34", "other_2": "#4d4a80", "other_3": "#7b2e4a"}

# ERPNext keeps the remarks on another tab, and people write them on every one of these.
KEPT = {
	"Journal Entry": ["remark"],
	"Sales Invoice": ["remarks"],
	"Purchase Invoice": ["remarks"],
	"Stock Entry": ["remarks"],
	"Expense Claim": ["remark"],
}


def read(value):
	try:
		found = json.loads(value or "{}")
	except ValueError:
		found = {}
	return found if isinstance(found, dict) else {}


def colors(settings):
	"""The colour of each module. One that is too light for white words is made darker."""
	own = {k: palette.readable(v) for k, v in read(settings.module_colors).items() if k in COLORS and palette.is_hex(v)}
	return {**COLORS, **own}


def each_its_own(settings):
	"""Whether every module wears its own colour. Pictures are one family of blue unless the site asks for more, or
	chose colours before there was anything to ask."""
	return settings.module_look == EACH or (not settings.module_look and bool(read(settings.module_colors)))


def login_colors(settings, brand):
	"""The colours of the picture on the login page."""
	if each_its_own(settings):
		return colors(settings)
	_, chroma, hue = palette.hex_to_oklch(brand)
	shades = {"selling": 0.64, "stock": 0.6, "buying": 0.58, "people": 0.66, "manufacturing": 0.62, "quality": 0.66, "projects": 0.61, "accounts": 0.57, "assets": 0.65, "support": 0.63}
	return {**COLORS, **{k: palette.oklch_to_hex(v, min(chroma, 0.05 + v * 0.22), hue) for k, v in shades.items()}}


def kept_fields(settings):
	return read(settings.kept_fields) if settings.kept_fields else KEPT


def dimensions():
	"""The fields by which this site splits its accounts: the two of ERPNext, and those the site added itself."""
	own = frappe.get_all("Accounting Dimension", {"disabled": 0}, pluck="fieldname", order_by="creation") if frappe.db.table_exists("Accounting Dimension") else []
	return list(dict.fromkeys(["cost_center", "project", *filter(None, own)]))


def check(settings):
	chosen = read(settings.module_colors)
	for key, color in chosen.items():
		if key not in COLORS or not palette.is_hex(color):
			frappe.throw(_("Write the color of a module as six digits, for example #1746A2.", context="Mhtheme"))
	settings.module_colors = json.dumps({k: v for k, v in chosen.items() if v.lower() != COLORS[k]}) if chosen else ""
	if not settings.kept_fields:
		return
	kept = {}
	for doctype, fields in read(settings.kept_fields).items():
		if not frappe.db.exists("DocType", doctype) or not isinstance(fields, list):
			continue
		meta = frappe.get_meta(doctype)
		kept[doctype] = [f for f in dict.fromkeys(map(str, fields)) if meta.has_field(f)]
	settings.kept_fields = "" if kept == KEPT else json.dumps(kept)


def stylesheet(settings):
	if not each_its_own(settings):
		return ""

	def rule(selector, values):
		return selector + "{" + "".join(f"{k}:{v};" for k, v in values.items()) + "}"

	def light(color):
		return {
			"--mh-hue": color,
			"--mh-on-hue": "#fff",
			"--mh-hue-ink": color,
			"--mh-tint": f"color-mix(in srgb,{color} 11%,#fff)",
		}

	def dark(color):
		return {
			"--mh-hue": f"color-mix(in oklab,#fff 30%,{color})",
			"--mh-on-hue": f"color-mix(in srgb,#000 78%,{color})",
			"--mh-hue-ink": f"color-mix(in oklab,#fff 60%,{color})",
			"--mh-tint": f"color-mix(in srgb,{color} 34%,var(--mh-sheet))",
		}

	rules = []
	for key, color in {**colors(settings), **OTHERS}.items():
		for name in PARTS.get(key, [key]):
			page = f'html.mh[data-mh-module="{name}"]'
			part = f'[data-mh-part="{name}"]'
			rules += [
				# The page of the module, and anything of it on another page.
				rule(f'{page},{page} [data-theme="light"],html.mh {part}', light(color)),
				rule(f'{page}[data-theme="dark"],{page} [data-theme="dark"],html.mh[data-theme="dark"] {part}', dark(color)),
				# The rail is dark in both looks, so its pictures are lighter.
				rule(f"html.mh .dock {part}", {"--mh-rail-hue": f"color-mix(in oklab,#fff 50%,{color})"}),
			]
	return "\n".join(rules)

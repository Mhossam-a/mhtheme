"""What a site chooses for each module and each document: its colour, and the fields that always show."""

import json

import frappe
from frappe import _

from mhtheme import palette

# Every module has one colour, so people know where they are before they read a word. They share one depth,
# so the desk stays calm when the module changes. Orange is only for what is late.
COLORS = {
	"buying": "#9b1f58",
	"selling": "#1746a2",
	"stock": "#7a4a12",
	"accounts": "#50327a",
	"manufacturing": "#3a5166",
	"projects": "#14558a",
	"assets": "#76393a",
	"crm": "#7f2f7d",
	"support": "#3b4f9b",
	"quality": "#494a8f",
	"people": "#a02c38",
}
# Frappe HR is nine modules, and people know it as one.
PARTS = {"people": ["hr_setup", "recruitment", "tenure", "performance", "leaves", "shift_&_attendance", "expenses", "payroll", "tax_&_benefits"]}

# Modules that other apps bring. Each keeps the same one of these, so it is never mistaken for a module of ERPNext.
OTHERS = {"other_0": "#0b5a73", "other_1": "#6b3a2c", "other_2": "#4d4a80", "other_3": "#7b2e4a"}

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
	def rule(selector, values):
		return selector + "{" + "".join(f"{k}:{v};" for k, v in values.items()) + "}"

	def light(color):
		return {
			"--mh-brand": color,
			"--mh-brand-hover": f"color-mix(in srgb,#000 18%,{color})",
			"--mh-brand-press": f"color-mix(in srgb,#000 32%,{color})",
			"--mh-on-brand": "#fff",
			"--mh-brand-ink": color,
			"--mh-brand-soft": f"color-mix(in srgb,{color} 8%,#fff)",
			"--mh-brand-line": f"color-mix(in srgb,{color} 34%,#fff)",
		}

	def dark(color):
		return {
			"--mh-brand": f"color-mix(in oklab,#fff 52%,{color})",
			"--mh-brand-hover": f"color-mix(in oklab,#fff 62%,{color})",
			"--mh-brand-press": f"color-mix(in oklab,#fff 44%,{color})",
			"--mh-on-brand": f"color-mix(in srgb,#000 72%,{color})",
			"--mh-brand-ink": f"color-mix(in oklab,#fff 60%,{color})",
			"--mh-brand-soft": f"color-mix(in srgb,{color} 34%,var(--mh-sheet))",
			"--mh-brand-line": f"color-mix(in srgb,{color} 60%,#888)",
		}

	rules = []
	for key, color in {**colors(settings), **OTHERS}.items():
		for name in PARTS.get(key, [key]):
			page = f'html.mh[data-mh-module="{name}"]'
			part = f'[data-mh-part="{name}"]'
			# On the page of a module everything has its colour, the rail too.
			rules += [
				rule(
					f'{page},{page} [data-theme="light"]',
					{**light(color), "--mh-rail": color, "--mh-rail-press": f"color-mix(in srgb,#000 20%,{color})", "--mh-wash": f"color-mix(in srgb,{color} 3.5%,#f8f8fa)"},
				),
				rule(
					f'{page}[data-theme="dark"],{page} [data-theme="dark"]',
					{**dark(color), "--mh-rail": f"color-mix(in srgb,#000 32%,{color})", "--mh-rail-press": f"color-mix(in srgb,#000 48%,{color})", "--mh-wash": "color-mix(in srgb,#fff 5%,var(--mh-sheet))"},
				),
				# On the first page each part has the colour of its own module.
				rule(f"html.mh {part}", light(color)),
				rule(f'html.mh[data-theme="dark"] {part}', dark(color)),
			]
	return "\n".join(rules)

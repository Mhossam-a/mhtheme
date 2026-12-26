// The forms of buying, arranged around the task: what is bought first, the rest one press away, and a
// card at the side that says how much, what is missing and what comes next. The form stays ERPNext's
// own. Fields are only shown or folded, never moved, renamed or changed.
import { esc, money, number, prefs, save_prefs } from "../core";
import { hidden_fields, short_date } from "../words";
import { __ } from "../text";
import { in_buying } from "./doctypes";
import { fetch_lines, on_step, STEPS, steps_html, verb } from "./line";
import { act } from "./actions";

// What the person fills in. Everything else has a default, is calculated, or is rarely needed.
const TASK = {
	"Material Request": ["material_request_type", "customer", "schedule_date", "set_warehouse", "set_from_warehouse", "items"],
	"Request for Quotation": ["subject", "schedule_date", "suppliers", "items", "message_for_supplier", "send_attached_files"],
	"Supplier Quotation": ["supplier", "quotation_number", "valid_till", "items", "taxes_and_charges", "taxes"],
	"Purchase Order": ["supplier", "schedule_date", "set_warehouse", "items", "taxes_and_charges", "taxes"],
	"Purchase Receipt": ["supplier", "supplier_delivery_note", "set_warehouse", "scan_barcode", "items"],
	"Purchase Invoice": ["supplier", "bill_no", "bill_date", "due_date", "items", "taxes_and_charges", "taxes"],
};
const LAYOUT = ["Section Break", "Column Break", "Tab Break", "Fold", "Heading"];
const NUMBERS = ["Check", "Int", "Float", "Currency", "Percent"];

export function setup_buying_forms() {
	$(document).on("form-refresh", (e, frm) => {
		if (!in_buying(frm.doctype)) return;
		prepare(frm);
		frm.mh_approve = false;
		fold(frm);
		card(frm);
		path(frm);
		facts(frm);
	});
	// With an approval workflow the next step is in the Actions menu, for those who may take it.
	const States = frappe.ui.form.States;
	const setup_btn = States.prototype.setup_btn;
	States.prototype.setup_btn = function (added) {
		setup_btn.call(this, added);
		if (!this.frm.mh_card) return;
		this.frm.mh_approve = added;
		card(this.frm);
	};
	// A field that ERPNext points at must be visible, whatever was folded.
	const Form = frappe.ui.form.Form;
	const scroll_to_field = Form.prototype.scroll_to_field;
	Form.prototype.scroll_to_field = function (fieldname, ...rest) {
		if (this.mh_opened) {
			this.mh_opened.add(fieldname);
			fold(this);
		}
		return scroll_to_field.call(this, fieldname, ...rest);
	};
}

function prepare(frm) {
	if (frm.mh_opened) return;
	frm.mh_opened = new Set();
	const $wrapper = $(frm.wrapper).addClass("mh-form");
	frm.mh_card = $('<aside class="mh-card"></aside>');
	// ERPNext empties the side column after a save, which also drops the handlers of what was in it.
	// So the wrapper listens, and card() puts the card back.
	$wrapper
		.on("click", ".mh-card [data-field]", (e) => frm.scroll_to_field(e.currentTarget.dataset.field))
		.on("click", ".mh-card [data-main]", () => frm.page.btn_primary.trigger("click"))
		.on("click", ".mh-card [data-next]", () => act(next_step(frm).action))
		.on("click", ".mh-card [data-board]", () => frappe.set_route("mh-home", "buy"));
	frm.mh_path = $('<nav class="mh-path"></nav>').on("click", "[data-step]", (e) => on_step(frm.mh_line, e.currentTarget.dataset.step));
	$(frm.layout.wrapper).prepend(frm.mh_path);
	frm.mh_more = $('<button type="button" class="mh-unfold"></button>').on("click", () => {
		const all = prefs.all_fields.includes(frm.doctype)
			? prefs.all_fields.filter((d) => d !== frm.doctype)
			: [...prefs.all_fields, frm.doctype];
		save_prefs({ all_fields: all });
		fold(frm);
	});
	// The button of the card is the one in the header, which ERPNext may change a moment later.
	const { toolbar } = frm;
	const set_page_actions = toolbar.set_page_actions;
	toolbar.set_page_actions = function (...args) {
		const out = set_page_actions.apply(this, args);
		card(frm);
		return out;
	};
	// ERPNext shows and hides fields while the person types. The folds and the card follow.
	const follow = frappe.utils.debounce(() => {
		if (!frm.doc || frm.docname !== frm.doc.name) return;
		fold(frm);
		card(frm);
	}, 250);
	$wrapper.on("dirty change", follow);
	$wrapper.on("grid-row-render", (e, row) => hint(frm, row));
	const refresh_grids = frappe.utils.debounce(() => facts(frm), 400);
	$wrapper.on("change", ".form-grid", refresh_grids);
	place_card(frm);
	window.matchMedia("(min-width: 992px)").addEventListener("change", () => place_card(frm));
}

// Beside the form where there is room, and after it on a phone.
function place_card(frm) {
	if (window.matchMedia("(min-width: 992px)").matches) frm.mh_card.prependTo(frm.page.sidebar);
	else frm.mh_card.insertAfter(frm.layout.wrapper);
}

const value_of = (frm, df) => {
	const value = frm.doc[df.fieldname];
	if (Array.isArray(value)) return value.length > 0;
	return NUMBERS.includes(df.fieldtype) ? !!flt(value) : value !== undefined && value !== null && value !== "";
};
const missing = (frm, df) => {
	if (df.reqd !== 1 && df.reqd !== true) return false;
	// A new grid starts with one empty row, which is not an item yet.
	if (df.fieldname === "items") return !frm.doc.items?.some((r) => r.item_code || r.item_name);
	if (df.fieldname === "suppliers") return !frm.doc.suppliers?.some((r) => r.supplier);
	return !value_of(frm, df);
};
const many_companies = () => Object.keys(locals[":Company"] || {}).length > 1;

function needed(frm, field) {
	const df = field.df;
	// The tax template fills this table. Without one, an empty table is only in the way.
	if (df.fieldname === "taxes") return value_of(frm, df) || frm.mh_opened.has("taxes");
	if (TASK[frm.doctype].includes(df.fieldname) || frm.mh_opened.has(df.fieldname)) return true;
	if (missing(frm, df) || field.$wrapper.hasClass("has-error")) return true;
	if (df.fieldname === "company") return many_companies();
	// A bill that did not come from a receipt can also bring the goods into stock, and that is a choice.
	if (df.fieldname === "update_stock") return !frm.doc.items?.some((r) => r.purchase_receipt);
	// Fields that the site or another app added are there for a reason, so a filled one stays in view.
	return !!df.is_custom_field && value_of(frm, df);
}

function fold(frm) {
	const $pane = $(frm.layout.wrapper).find(".tab-pane").first();
	const $scope = $pane.length ? $pane : $(frm.layout.wrapper).find(".form-page");
	$scope.find(".mh-folded").removeClass("mh-folded");
	const all = prefs.all_fields.includes(frm.doctype);
	let hidden = 0;
	for (const field of frm.fields) {
		if (!field.$wrapper || LAYOUT.includes(field.df.fieldtype) || !$scope[0]?.contains(field.$wrapper[0])) continue;
		if (needed(frm, field) || field.$wrapper[0].contains(document.activeElement)) continue;
		if (!field.$wrapper.hasClass("hide-control")) hidden++;
		if (!all) field.$wrapper.addClass("mh-folded");
	}
	if (!all) {
		const shown = (c) => !c.classList.contains("mh-folded") && !c.classList.contains("hide-control");
		$scope.find(".form-column").each((i, column) => {
			const controls = [...column.querySelectorAll(".frappe-control[data-fieldname]")];
			if (!controls.some(shown)) column.classList.add("mh-folded");
		});
		$scope.find(".form-section").each((i, section) => {
			const controls = [...section.querySelectorAll(".frappe-control[data-fieldname]")];
			if (controls.length && !controls.some(shown)) section.classList.add("mh-folded");
		});
	}
	frm.mh_more
		.toggle(all || hidden > 0)
		.attr("aria-expanded", all)
		.text(all ? __("Show only what is needed") : hidden_fields(hidden))
		.appendTo($scope);
}

// ---- the card

const SUBMIT = {
	"Material Request": () => __("Submit the request"),
	"Request for Quotation": () => __("Submit the question"),
	"Supplier Quotation": () => __("Submit the quotation"),
	"Purchase Order": () => __("Submit the order"),
	"Purchase Receipt": () => __("Confirm the receipt"),
	"Purchase Invoice": () => __("Submit the bill"),
};
const AFTER = {
	"Material Request": () => __("Then you can ask suppliers for a price."),
	"Request for Quotation": () => __("Then you can email it to the suppliers and enter their prices."),
	"Supplier Quotation": () => __("Then it can be compared with the other quotations."),
	"Purchase Order": () => __("The order then waits for the goods."),
	"Purchase Receipt": () => __("The quantities go into stock."),
	"Purchase Invoice": () => __("The amount is then owed to the supplier."),
};

function main_button(frm) {
	const $button = frm.page.btn_primary;
	// With an approval workflow, or without permission, ERPNext shows no such button and neither do we.
	if (!$button?.length || $button.hasClass("hide") || $button.hasClass("hidden")) return "";
	const { current_status } = frm.toolbar;
	const label = current_status === "Submit" ? SUBMIT[frm.doctype]() : current_status === "Save" ? __("Save draft") : null;
	return label ? `<button type="button" class="btn btn-primary" data-main>${label}</button>` : "";
}

function card(frm) {
	const { doc } = frm;
	if (!frm.mh_card[0].isConnected) place_card(frm);
	const items = (doc.items || []).filter((r) => r.item_code || r.item_name);
	const total = flt(doc.rounded_total) || flt(doc.grand_total);
	const has_money = "grand_total" in doc || ["Purchase Order", "Purchase Receipt", "Purchase Invoice", "Supplier Quotation"].includes(frm.doctype);
	const rows = [];
	const units = new Set(items.map((r) => r.uom));
	rows.push([__("Items"), number(items.length)]);
	if (units.size === 1 && [...units][0]) rows.push([__("Quantity"), `${number(items.reduce((s, r) => s + flt(r.qty), 0))} ${esc(__([...units][0]))}`]);
	if (flt(doc.total_taxes_and_charges)) rows.push([__("Before tax"), money(doc.net_total, doc.currency)], [__("Tax"), money(doc.total_taxes_and_charges, doc.currency)]);
	if (flt(doc.discount_amount)) rows.push([__("Discount"), money(doc.discount_amount, doc.currency)]);
	if (doc.docstatus === 1 && flt(doc.outstanding_amount)) rows.push([__("Still to pay"), money(doc.outstanding_amount, doc.party_account_currency || doc.currency)]);
	const head = has_money ? `<span>${__("Total")}</span><strong>${money(total, doc.currency)}</strong>` : `<span>${__("Items")}</span><strong>${number(items.length)}</strong>`;

	let foot = "";
	if (doc.docstatus === 0) {
		const gaps = frm.fields.filter((f) => f.df.fieldname && !f.df.hidden && !f.df.hidden_due_to_dependency && missing(frm, f.df));
		foot = gaps.length
			? `<div class="mh-gaps"><span>${__("Still needed")}</span>${gaps
					.slice(0, 5)
					.map((f) => `<button type="button" data-field="${esc(f.df.fieldname)}">${esc(window.__(f.df.label, null, frm.doctype))}</button>`)
					.join("")}</div>`
			: "";
		const button = main_button(frm);
		if (!button && frm.mh_approve) foot += `<p>${__("This needs an approval. Choose it from Actions at the top.")}</p>`;
		foot += button + (!gaps.length && !frm.is_dirty() && button ? `<p>${AFTER[frm.doctype]()}</p>` : "");
	} else if (doc.docstatus === 1 && frm.mh_line) {
		const step = next_step(frm);
		const words = step && verb(step);
		foot = words
			? `<button type="button" class="btn btn-primary" data-next>${esc(words[1])}</button>`
			: step ? "" : `<p>${__("This purchase is finished. Nothing is left to do.")}</p>`;
	}
	frm.mh_card.html(`${head}<dl>${rows
		.slice(has_money ? 0 : 1)
		.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
		.join("")}</dl>${foot}<button type="button" class="mh-back" data-board>${__("Back to open work")}</button>`);
}

// ---- the six steps at the top

const SOURCE = [
	["purchase_order", "Purchase Order"],
	["purchase_receipt", "Purchase Receipt"],
	["material_request", "Material Request"],
	["request_for_quotation", "Request for Quotation"],
];

const STEP_OF = {
	"Material Request": "request",
	"Request for Quotation": "quote",
	"Supplier Quotation": "quote",
	"Purchase Order": "order",
	"Purchase Receipt": "receipt",
	"Purchase Invoice": "bill",
};

// After a receipt people think of its bill, even while the rest of the order is still on the way.
function next_step({ doctype, mh_line }) {
	const after = STEPS.slice(STEPS.indexOf(STEP_OF[doctype]) + 1).find((s) => mh_line.steps[s].state === "now" && mh_line.steps[s].action);
	return mh_line.steps[after || mh_line.current];
}

async function path(frm) {
	const name = frm.docname;
	let from = [frm.doctype, name];
	if (frm.is_new()) {
		const found = SOURCE.map(([field, doctype]) => [doctype, frm.doc.items?.find((r) => r[field])?.[field]]).find(([doctype, n]) => n && doctype !== frm.doctype);
		if (!found) {
			frm.mh_line = null;
			return frm.mh_path.empty();
		}
		from = found;
	}
	const lines = await fetch_lines(...from).catch(() => []);
	if (frm.docname !== name) return;
	const line = lines[0];
	frm.mh_line = line || null;
	if (line) {
		// The step this document is for has no button: the person is already there.
		const own = line.steps[STEP_OF[frm.doctype]];
		if (frm.is_new() || (own.action?.name === name && ["review", "finish"].includes(own.action.kind))) own.action = null;
	}
	frm.mh_path.attr("aria-label", __("Steps of this purchase")).html(line ? `<div class="mh-six">${steps_html(line, true)}</div>${more(lines)}` : "");
	card(frm);
}

function more(lines) {
	if (lines.length < 2) return "";
	const links = lines.slice(1, 6).map((l) => `<a href="${frappe.utils.get_form_link(l.doctype, l.name)}">${esc(l.name)}</a>`);
	return `<p class="mh-dim">${__("Also part of:")} ${links.join(" ")}${lines.length > 6 ? ` +${lines.length - 6}` : ""}</p>`;
}

// ---- what the person would otherwise look up, beside each item

async function facts(frm) {
	if (!["Purchase Receipt", "Purchase Order", "Supplier Quotation"].includes(frm.doctype) || frm.doc.docstatus !== 0) return;
	const receipt = frm.doctype === "Purchase Receipt";
	const rows = (frm.doc.items || []).filter((r) => (receipt ? r.purchase_order_item : r.item_code));
	const key = rows.map((r) => (receipt ? r.purchase_order_item : r.item_code)).join("|");
	if (!key || key === frm.mh_facts_key) return hint_all(frm);
	frm.mh_facts_key = key;
	const asked = rows.map((r) => (receipt ? { purchase_order_item: r.purchase_order_item } : { item_code: r.item_code }));
	frm.mh_facts = await frappe.xcall("mhtheme.buying.facts", { doctype: frm.doctype, rows: JSON.stringify(asked) }).catch(() => ({}));
	hint_all(frm);
}

const hint_all = (frm) => (frm.fields_dict.items?.grid?.grid_rows || []).forEach((row) => hint(frm, row));

function hint(frm, row) {
	const doc = row.doc;
	if (!doc || doc.parentfield !== "items" || !frm.mh_facts || frm.doc.docstatus !== 0) return;
	const receipt = frm.doctype === "Purchase Receipt";
	const fact = frm.mh_facts[receipt ? doc.purchase_order_item : doc.item_code];
	const $cell = row.row?.find(`.grid-static-col[data-fieldname="${receipt ? "qty" : "rate"}"]`);
	$cell?.find(".mh-hint").remove();
	if (!fact || !$cell?.length) return;
	let text, title = "", late = false;
	if (receipt) {
		text = fact.received
			? __("{0} ordered, {1} came before", [number(fact.ordered), number(fact.received)])
			: __("{0} ordered", [number(fact.ordered)]);
	} else {
		const last = (fact.price * (flt(doc.conversion_factor) || 1)) / (flt(frm.doc.conversion_rate) || 1);
		const same = Math.abs(flt(doc.rate) - last) < 0.005 * Math.max(last, 1);
		late = flt(doc.rate) > last && !same;
		text = same ? __("Same as last price") : __("Last price {0}", [money(last, frm.doc.currency)]);
		title = `${fact.supplier}, ${short_date(fact.date)}`;
	}
	$cell.append(`<small class="mh-hint ${late ? "is-late" : ""}" title="${esc(title)}">${text}</small>`);
}

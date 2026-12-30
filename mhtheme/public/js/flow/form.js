// The forms of a module, arranged around the task: the items first, the rest one press away, and a
// card at the side that says how much, what is missing and what comes next. The form stays ERPNext's
// own. Fields are only shown or folded, never moved, renamed or changed.
import { boot, esc, many_companies, money, number, prefs, save_prefs } from "../core";
import { hidden_fields } from "../words";
import { status_pill } from "../status";
import { __ } from "../text";
import { rise } from "../motion";
import { setup_past } from "./past";
import { flow_of_form, flow_of_module } from "./registry";
import { fetch_lines, on_step, steps_box, verb } from "./line";
import { act } from "./actions";
import { is_kept, keep, reach, release, say_empty } from "./kept";
import { offer_bigger, leave_big, setup_entry, sum_up } from "./entry";
import { even_rows, gather, is_essential } from "./essentials";
import { against, return_of, start_return } from "./returns";

const own = (frm) => {
	const flow = flow_of_form(frm);
	return frm.doctype === "Payment Entry" ? flow.payment : flow.doctypes[frm.doctype];
};
const LAYOUT = ["Section Break", "Column Break", "Tab Break", "Fold", "Heading"];
const NUMBERS = ["Check", "Int", "Float", "Currency", "Percent"];

export function setup_forms() {
	$(document).on("form-refresh", (e, frm) => {
		// An Arabic name on an English page, or the other way round, is cut at its end and not at its beginning.
		frm.page.wrapper.find(".page-head .title-text, .es-breadcrumbs__label, .form-sidebar .form-title-text .ellipsis").attr("dir", "auto");
		if (!flow_of_form(frm)) return plain(frm);
		prepare(frm);
		if (frm.mh_shown !== frm.docname) leave_big(frm);
		frm.mh_shown = frm.docname;
		$(frm.wrapper).addClass("mh-form").toggleClass("mh-writing", frm.doc.docstatus === 0);
		frm.mh_approve = null;
		fold(frm);
		card(frm);
		path(frm);
		facts(frm);
	});
	// With an approval workflow the next step is in the Actions menu, for those who may take it. The card shows
	// the same steps, and its buttons press the ones in the menu.
	const steps = {};
	const { get_transitions } = frappe.workflow;
	frappe.workflow.get_transitions = function (doc, ...args) {
		return get_transitions.call(this, doc, ...args).then((found) => {
			steps[`${doc.doctype}/${doc.name}`] = found || [];
			return found;
		});
	};
	const States = frappe.ui.form.States;
	const setup_btn = States.prototype.setup_btn;
	States.prototype.setup_btn = function (added) {
		setup_btn.call(this, added);
		if (!this.frm.mh_card || !flow_of_form(this.frm)) return;
		const names = (steps[`${this.frm.doctype}/${this.frm.docname}`] || []).map((d) => window.__(d.action));
		this.frm.mh_approve = added ? in_menu(this.frm).filter((el) => names.includes(el.textContent.trim())).map((el) => el.textContent.trim()) : [];
		card(this.frm);
	};
	// A new form starts in its first field, and the steps above it are not one.
	const { focus_on_first_input } = frappe.ui.form.Form.prototype;
	frappe.ui.form.Form.prototype.focus_on_first_input = function (...args) {
		this.mh_path?.hide();
		this.mh_paper?.hide();
		focus_on_first_input.apply(this, args);
		this.mh_path?.show();
		this.mh_paper?.css("display", "");
	};
	// The card says what submitting does, so ERPNext's blue line over the form would say it again.
	const { show_submit_message } = frappe.ui.form.Form.prototype;
	frappe.ui.form.Form.prototype.show_submit_message = function (...args) {
		if (!flow_of_form(this)) return show_submit_message.apply(this, args);
	};
	// A field that ERPNext points at must be visible, whatever was folded.
	const Form = frappe.ui.form.Form;
	const scroll_to_field = Form.prototype.scroll_to_field;
	Form.prototype.scroll_to_field = function (fieldname, ...rest) {
		if (reach(this, fieldname)) return true;
		if (this.mh_opened && flow_of_form(this)) {
			this.mh_opened.add(fieldname);
			fold(this);
		}
		return scroll_to_field.call(this, fieldname, ...rest);
	};
}

const in_menu = (frm) => frm.page.actions.find(".dropdown-item").get();

// ERPNext uses one form for every document of a kind. A payment between two of our own accounts can
// come after a customer's payment, and it is shown as ERPNext made it.
function plain(frm) {
	if (!frm.mh_opened) return;
	$(frm.wrapper).removeClass("mh-form mh-answers").find(".mh-folded").removeClass("mh-folded");
	release(frm);
	leave_big(frm);
	frm.mh_card.detach();
	frm.mh_more.detach();
	frm.mh_path.empty();
	frm.mh_line = null;
}

function prepare(frm) {
	if (frm.mh_opened) return;
	frm.mh_opened = new Set();
	const $wrapper = $(frm.wrapper);
	frm.mh_card = $('<aside class="mh-card"></aside>');
	// ERPNext empties the side column after a save, which also drops the handlers of what was in it.
	// So the wrapper listens, and card() puts the card back.
	$wrapper
		.on("click", ".mh-card [data-field]", (e) => frm.scroll_to_field(e.currentTarget.dataset.field))
		.on("click", ".mh-card [data-main]", () => frm.page.btn_primary.trigger("click"))
		.on("click", ".mh-card [data-approve]", (e) => in_menu(frm).find((el) => el.textContent.trim() === frm.mh_approve[e.currentTarget.dataset.approve])?.click())
		.on("click", ".mh-card [data-next]", () => act(next_step(frm).action))
		.on("click", ".mh-card [data-board]", () => frappe.set_route("mh-home", (flow_of_module(frappe.app.sidebar?.current_module) || flow_of_form(frm)).key))
		.on("click", ".mh-card [data-side]", (e) => frm.mh_side[e.currentTarget.dataset.side].run());
	frm.mh_path = $('<nav class="mh-path"></nav>').on("click", "[data-step]", (e) => on_step(frm.mh_line, e.currentTarget.dataset.step));
	$(frm.layout.wrapper).prepend(frm.mh_path);
	frm.mh_more = $('<button type="button" class="mh-unfold"></button>').on("click", () => {
		const all = prefs.all_fields.includes(frm.doctype)
			? prefs.all_fields.filter((d) => d !== frm.doctype)
			: [...prefs.all_fields, frm.doctype];
		const before = [...frm.$wrapper[0].querySelectorAll(".mh-folded")];
		save_prefs({ all_fields: all });
		fold(frm);
		rise(before.filter((el) => !el.classList.contains("mh-folded")), { step: 12 });
	});
	// The card speaks of the button in the header, which ERPNext may change a moment later.
	const { toolbar } = frm;
	const set_page_actions = toolbar.set_page_actions;
	toolbar.set_page_actions = function (...args) {
		const out = set_page_actions.apply(this, args);
		if (flow_of_form(frm)) card(frm);
		return out;
	};
	// ERPNext shows and hides fields while the person types. The folds and the card follow.
	const follow = frappe.utils.debounce(() => {
		if (!frm.doc || frm.docname !== frm.doc.name || !flow_of_form(frm)) return;
		fold(frm);
		card(frm);
		facts(frm);
	}, 250);
	$wrapper.on("dirty change", follow);
	$wrapper.on("grid-row-render", (e, row) => hint(frm, row));
	setup_past(frm, flow_of_form);
	const refresh_grids = frappe.utils.debounce(() => flow_of_form(frm) && facts(frm), 400);
	$wrapper.on("change", ".form-grid", refresh_grids);
	if (own(frm).follows_buttons) {
		const { add_custom_button } = frm;
		const recard = frappe.utils.debounce(() => flow_of_form(frm) && card(frm), 50);
		frm.add_custom_button = function (...args) {
			recard();
			return add_custom_button.apply(this, args);
		};
	}
	setup_entry(frm);
	open_sections(frm);
	place_card(frm);
	window.matchMedia("(min-width: 992px)").addEventListener("change", () => place_card(frm));
}

// ERPNext starts some sections closed, and a closed one can hold what the person came to fill in.
function open_sections(frm) {
	const task = own(frm).task;
	for (const section of frm.layout.sections) {
		if (section.df.collapsible && section.fields_list.some((f) => task.includes(f.df.fieldname))) {
			section.expanded_by_user = true;
			section.collapse(false);
		}
	}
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
// ERPNext works these out itself, from what the person chooses. They only count when nothing else is left to do.
const FOLLOWS = ["debit_to", "credit_to", "grand_total", "conversion_rate", "plc_conversion_rate"];
const follows = (df) => FOLLOWS.includes(df.fieldname) || df.fieldname.startsWith("base_");

const missing = (frm, df) => {
	if (df.reqd !== 1 && df.reqd !== true && !own(frm).needs?.(frm).includes(df.fieldname)) return false;
	// A new grid starts with one empty row, which is not an item yet.
	if (df.fieldname === "items") return !frm.doc.items?.some((r) => r.item_code || r.item_name);
	if (df.fieldname === "accounts" && df.fieldtype === "Table") return !frm.doc.accounts?.some((r) => r.account);
	if (df.fieldname === "expenses") return !frm.doc.expenses?.some((r) => r.expense_type && flt(r.amount));
	if (df.fieldname === "suppliers") return !frm.doc.suppliers?.some((r) => r.supplier);
	return !value_of(frm, df);
};

function needed(frm, field) {
	const df = field.df;
	// The tax template fills this table. Without one, an empty table is only in the way.
	if (df.fieldname === "taxes") return value_of(frm, df) || frm.mh_opened.has("taxes");
	if (is_kept(frm, df.fieldname) || is_essential(frm, df.fieldname) || own(frm).task.includes(df.fieldname) || own(frm).shows?.(frm).includes(df.fieldname) || frm.mh_opened.has(df.fieldname)) return true;
	if (missing(frm, df) || field.$wrapper.hasClass("has-error")) return true;
	if (df.fieldname === "company") return many_companies();
	// A bill or an invoice without a receipt or a delivery can also move the goods, and that is a choice.
	if (df.fieldname === "update_stock") return !frm.doc.items?.some((r) => r[own(frm).moved_by]);
	// Fields that the site or another app added are there for a reason, so a filled one stays in view.
	return !!df.is_custom_field && value_of(frm, df);
}

function fold(frm) {
	// The task is on the first tab, except on forms that put an overview before it.
	const { tab } = own(frm);
	const $pane = tab ? frm.fields_dict[tab].$wrapper.closest(".tab-pane") : $(frm.layout.wrapper).find(".tab-pane").first();
	const $scope = $pane.length ? $pane : $(frm.layout.wrapper).find(".form-page");
	$(frm.layout.wrapper).find(".mh-folded").removeClass("mh-folded");
	gather(frm, $scope);
	keep(frm, $scope, own(frm).table || own(frm).task);
	say_empty(frm);
	// The site chooses how a document opens, and each person can turn that around for a kind of document.
	const all = prefs.all_fields.includes(frm.doctype) !== !!boot.all_fields;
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
	// A section or a column whose fields now stand at the top has nothing left to say.
	for (const el of frm.layout.wrapper[0].querySelectorAll(".form-column:has(.mh-place), .form-section:has(.mh-place)")) {
		if (!el.querySelector(".frappe-control[data-fieldname]:not(.hide-control)")) el.classList.add("mh-folded");
	}
	say_once(frm);
	even_rows($scope);
	offer_bigger(frm);
	sum_up(frm);
	frm.mh_more
		.toggle(all || hidden > 0)
		.attr("aria-expanded", all)
		.text(all ? __("Show only what is needed") : hidden_fields(hidden))
		.appendTo($scope);
}

// A table under a section of the same name does not need that name again.
function say_once(frm) {
	const words = (el) => (el?.textContent || "").replace("*", "").trim();
	const seen = (el) => !el.classList.contains("mh-folded") && !el.classList.contains("hide-control") && !el.classList.contains("empty-section");
	let title = "";
	for (const section of frm.layout.wrapper[0].querySelectorAll(".form-section")) {
		if (!seen(section)) continue;
		const head = [...section.children].find((el) => el.classList.contains("section-head") && !el.classList.contains("hidden"));
		if (head && words(head)) title = words(head);
		for (const table of section.querySelectorAll('.frappe-control[data-fieldtype="Table"]')) {
			table.classList.toggle("mh-said", !!title && words(table.querySelector(".control-label")) === title);
		}
	}
}

// ---- the card

// The button itself is in the header, always in sight, so the card says what it does and does not repeat it.
// Only a request keeps its own button, because "Save" does not say that it is sent.
function main_step(frm) {
	const $button = frm.page.btn_primary;
	// With an approval workflow, or without permission, ERPNext shows no such button and neither do we.
	if (!$button?.length || $button.hasClass("hide") || $button.hasClass("hidden")) return null;
	const { current_status } = frm.toolbar;
	// A request is answered with yes or no, and its answer confirms it.
	if (own(frm).answered && !frm.is_new() && !frm.is_dirty()) return null;
	// What is never confirmed needs no button while there is nothing to save.
	if (!frm.meta.is_submittable && !frm.is_new() && !frm.is_dirty()) return null;
	const save = own(frm).answered && frm.is_new() ? __("Send the request") : frm.meta.is_submittable ? __("Save draft") : __("Save");
	const label = current_status === "Submit" ? (return_of(frm) || own(frm)).submit(frm) : current_status === "Save" ? save : null;
	if (!label) return null;
	if (label === save && own(frm).answered && frm.is_new()) return { button: `<button type="button" class="btn btn-primary" data-main>${label}</button>` };
	return { label: current_status === "Submit" ? label : "" };
}

function approval(frm) {
	const state = frm.states?.state_fieldname && frm.doc[frm.states.state_fieldname];
	const buttons = frm.mh_approve.map((name, i) => `<button type="button" class="btn ${frm.mh_approve.length === 1 ? "btn-primary" : "btn-default"}" data-approve="${i}">${esc(name)}</button>`);
	return `${state ? `<div class="mh-stage-now"><span>${__("Approval")}</span>${status_pill(frm.doc, frm.doctype, true)}</div>` : ""}${buttons.join("") || `<p>${__("The next step is for someone else.")}</p>`}`;
}

// The figure on top of the card, and the rows under it.
function of_items(frm) {
	const { doc } = frm;
	const back = return_of(frm);
	const sign = back ? -1 : 1;
	const items = (doc.items || []).filter((r) => r.item_code || r.item_name);
	const total = sign * (flt(doc.rounded_total) || flt(doc.grand_total));
	const has_money = "grand_total" in doc || own(frm).money;
	const rows = [];
	const units = new Set(items.map((r) => r.uom));
	rows.push([__("Items"), number(items.length)]);
	if (units.size === 1 && [...units][0]) rows.push([__("Quantity"), `${number(sign * items.reduce((s, r) => s + flt(r.qty), 0))} ${esc(__([...units][0]))}`]);
	if (flt(doc.total_taxes_and_charges)) rows.push([__("Before tax"), money(sign * doc.net_total, doc.currency)], [__("Tax"), money(sign * doc.total_taxes_and_charges, doc.currency)]);
	if (flt(doc.discount_amount)) rows.push([__("Discount"), money(sign * doc.discount_amount, doc.currency)]);
	if (doc.docstatus === 1 && flt(doc.outstanding_amount)) rows.push([back ? __("Not settled yet") : __("Still to pay"), money(sign * doc.outstanding_amount, doc.party_account_currency || doc.currency)]);
	rows.push(...(own(frm).more?.(frm) || []));
	if (back) rows.push(...against(frm));
	if (!has_money) return [rows[0], rows.slice(1)];
	return [[back ? back.total() : __("Total"), money(total, doc.currency)], rows];
}

function card(frm) {
	const { doc } = frm;
	if (!frm.mh_card[0].isConnected) place_card(frm);
	const { total, rows } = own(frm);
	const [head, lines] = total ? [total(frm), rows(frm)] : of_items(frm);

	let foot = "";
	if (doc.docstatus === 0) {
		const asked = frm.fields.filter((f) => f.df.fieldname && !f.df.hidden && !f.df.hidden_due_to_dependency && !f.df.read_only && (f.df.reqd || missing(frm, f.df)));
		const open = asked.filter((f) => missing(frm, f.df));
		const own_gaps = open.filter((f) => !follows(f.df));
		const gaps = own_gaps.length ? own_gaps : open;
		const count = asked.filter((f) => !follows(f.df)).length;
		foot = gaps.length
			? `<div class="mh-gaps"><span>${__("Still needed")}<b>${number(gaps.length)}</b></span><progress max="${count || 1}" value="${Math.max(0, count - own_gaps.length)}" aria-hidden="true"></progress>${gaps
					.slice(0, 5)
					.map((f) => `<button type="button" data-field="${esc(f.df.fieldname)}"${f.$wrapper?.hasClass("has-error") ? ' class="is-asked"' : ""}><i></i>${esc(window.__(f.df.label, null, frm.doctype))}</button>`)
					.join("")}</div>`
			: "";
		const step = main_step(frm);
		if (!step && frm.mh_approve && !frm.is_dirty()) foot += approval(frm);
		const status = !step && own(frm).status?.(frm);
		if (status) foot += `<p>${status}</p>`;
		foot += step?.button || "";
		const after = !gaps.length && !frm.is_dirty() && step?.label && (return_of(frm) || own(frm)).after;
		if (after) foot += `<p class="mh-then"><b>${step.label}</b> ${after(frm)}</p>`;
	} else if (doc.docstatus === 1 && frm.mh_line) {
		const step = next_step(frm);
		const words = step && verb(step);
		foot = words
			? `<button type="button" class="btn btn-primary" data-next>${esc(words[1])}</button>`
			: step ? "" : `<p>${flow_of_form(frm).finished()}</p>`;
		if (own(frm).status) foot += `<p>${own(frm).status(frm)}</p>`;
	}
	frm.mh_side = frm.is_new() ? [] : [...(own(frm).side?.(frm) || []), ...start_return(frm)];
	foot += frm.mh_side.map((s, i) => `<button type="button" class="btn ${s.main ? "btn-primary" : "btn-default"}" data-side="${i}">${s.label}</button>`).join("");
	// Submitting without an answer is refused, so while there is one to give, the answer is the only way on.
	$(frm.wrapper).toggleClass("mh-answers", !!own(frm).answered && doc.docstatus === 0 && frm.mh_side.length > 0);
	const html = `<span>${head[0]}</span><strong>${head[1]}</strong><dl>${lines
		.map(([k, v, late]) => `<div><dt>${k}</dt><dd class="${late ? "is-late" : ""}">${v}</dd></div>`)
		.join("")}</dl>${foot}<button type="button" class="mh-back" data-board>${__("Back to open work")}</button>`;
	// Drawing the same card again under a finger that is pressing its button would lose the press.
	if (html !== frm.mh_card_html || !frm.mh_card.children().length) frm.mh_card.html(html);
	frm.mh_card_html = html;
}

// ---- the steps at the top

// After a receipt people think of its bill, even while the rest of the order is still on the way.
function next_step(frm) {
	const { steps } = flow_of_form(frm);
	const { mh_line } = frm;
	const after = steps.slice(steps.indexOf(own(frm).step) + 1).find((s) => mh_line.steps[s].state === "now" && mh_line.steps[s].action);
	return mh_line.steps[after || mh_line.current];
}

// A new document is part of the work it was made from.
const source = (frm) =>
	flow_of_form(frm)
		.sources.map(([field, doctype]) => [doctype, frm.doc.items?.find((r) => r[field])?.[field]])
		.find(([doctype, name]) => name && doctype !== frm.doctype);

async function path(frm) {
	const name = frm.docname;
	if (!flow_of_form(frm).lines) return;
	const from = own(frm).source ? own(frm).source(frm, flow_of_form(frm).doctypes) : frm.is_new() ? source(frm) : [frm.doctype, name];
	if (!from) {
		frm.mh_line = null;
		return frm.mh_path.empty();
	}
	const lines = await fetch_lines(...from).catch(() => []);
	if (frm.docname !== name || !flow_of_form(frm)) return;
	const line = lines[0];
	frm.mh_line = line || null;
	if (line) {
		// The step this document is for has no button: the person is already there.
		const here = line.steps[own(frm).step];
		if (frm.is_new()) here.action = null;
		for (const step of Object.values(line.steps)) if (step.action?.name === name && !step.action.method) step.action = null;
	}
	frm.mh_path.attr("aria-label", flow_of_form(frm).path_label()).html(line ? `${steps_box(line)}${more(lines)}` : "");
	card(frm);
}

function more(lines) {
	if (lines.length < 2) return "";
	const links = lines.slice(1, 6).map((l) => `<a href="${frappe.utils.get_form_link(l.doctype, l.name)}">${esc(l.name)}</a>`);
	return `<p class="mh-dim">${__("Also part of:")} ${links.join(" ")}${lines.length > 6 ? ` +${lines.length - 6}` : ""}</p>`;
}

// ---- what the person would otherwise look up, beside each item

// The module says what to ask (`facts.key`, `facts.ask`) and what to write under a cell (`facts.hints`).
async function facts(frm) {
	const { facts } = own(frm);
	// What was ordered, left or last paid says nothing about goods that go back.
	if (!facts || frm.doc.is_return) return;
	if (frm.doc.docstatus !== 0) return hint_all(frm);
	const key = facts.key(frm);
	if (!key || key === frm.mh_facts_key) return hint_all(frm);
	frm.mh_facts_key = key;
	const found = await facts.ask(frm).catch(() => null);
	if (frm.mh_facts_key !== key) return;
	frm.mh_facts = found;
	hint_all(frm);
	card(frm);
}

// The rows that get hints. Most documents have items, an entry of the books has accounts.
const table_of = (frm) => own(frm).table || "items";
const hint_all = (frm) => (frm.fields_dict[table_of(frm)]?.grid?.grid_rows || []).forEach((row) => hint(frm, row));

function hint(frm, row) {
	const doc = row.doc;
	if (!doc || !flow_of_form(frm) || doc.parentfield !== table_of(frm)) return;
	row.row?.find(".mh-hint").remove();
	if (!frm.mh_facts || !own(frm).facts || frm.doc.docstatus !== 0) return;
	for (const { field, text, title = "", late, past } of own(frm).facts.hints(frm, doc)) {
		row.row
			?.find(`.grid-static-col[data-fieldname="${field}"]`)
			.append(past
				? `<button type="button" tabindex="-1" class="mh-hint ${late ? "is-late" : ""}" data-past title="${esc([title, __("Previous prices and stock (F9)")].filter(Boolean).join(". "))}">${text}</button>`
				: `<small class="mh-hint ${late ? "is-late" : ""}" title="${esc(title)}">${text}</small>`);
	}
}

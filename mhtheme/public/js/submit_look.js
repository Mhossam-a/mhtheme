// The last look before a document is submitted. ERPNext asks "are you sure?" and says nothing about what it is sure
// of. The same question now shows who it is for and how much, and what looks unusual about it (check.py). It is only
// told: ERPNext's own question, its checks and its way of submitting stay as they are, and so does an approval.
import { boot, esc, money, number } from "./core";
import { picture } from "./icons";
import { EASE, moves, rise } from "./motion";
import { __ } from "./text";
import { days, in_days, open_invoices, pick, short_date } from "./words";

const GOODS = ["Quotation", "Sales Order", "Sales Invoice", "Purchase Order", "Purchase Invoice"];
const KINDS = [...GOODS, "Delivery Note", "Purchase Receipt", "Journal Entry", "Payment Entry", "Stock Entry", "Expense Claim"];
// Nobody waits longer than this for a hint.
const LONGEST = 2500;

export function setup_submit_look() {
	const Form = frappe.ui.form.Form;
	const { savesubmit } = Form.prototype;
	Form.prototype.savesubmit = function (...args) {
		// The point of sale submits through a form that nobody sees.
		if (frappe.get_route()?.[0] !== "Form") return savesubmit.apply(this, args);
		const { confirm } = frappe;
		let dialog;
		frappe.confirm = (...asked) => (dialog = confirm.apply(frappe, asked));
		try {
			return savesubmit.apply(this, args);
		} finally {
			frappe.confirm = confirm;
			if (dialog) dress(this, dialog);
		}
	};
	frappe.ui.form.on("*", { before_workflow_action: at_approval });
}

const looks = (frm) => !!boot.check && KINDS.includes(frm.doctype);

// Without a word when it fails or takes long: a hint never stands in the way.
function ask(frm) {
	const { doctype, docname: name } = frm;
	const answer = new Promise((resolve) => frappe.call({ method: "mhtheme.check.look", type: "POST", args: { doctype, name }, silent: true, callback: (r) => resolve(r.message?.notes || []), error: () => resolve(null) }));
	return Promise.race([answer, new Promise((resolve) => setTimeout(resolve, LONGEST, null))]);
}

// ---- ERPNext's question

function dress(frm, dialog) {
	dialog.$wrapper.addClass("mh-asks");
	dialog.set_title(__("Submit {0}", [window.__(frm.doctype)]));
	dialog.get_primary_btn().text(__("Submit"));
	dialog.get_secondary_btn().text(__("Back to editing"));
	const $question = dialog.$body.find(".frappe-confirm-message");
	$question.before(about(frm));
	if (!looks(frm)) return;
	const $notes = $(`<div class="mh-notes" aria-live="polite"><p class="mh-notes-wait">${__("Looking for anything unusual")}…</p></div>`).insertAfter($question);
	const $go = dialog.get_primary_btn().prop("disabled", true);
	ask(frm).then((notes) => {
		$go.prop("disabled", false);
		if (!notes) return $notes.remove();
		show(frm, dialog, $notes, notes);
		if (notes.length) careful(dialog);
	});
}

// Enter says yes to ERPNext's question. Where there is something to read, somebody has to press the button.
function careful(dialog) {
	dialog.confirm_dialog = false;
}

function about(frm) {
	const { doc } = frm;
	const who = doc.customer_name || doc.supplier_name || doc.party_name || doc.employee_name || (doc.doctype === "Journal Entry" && doc.voucher_type && window.__(doc.voucher_type)) || (doc.doctype === "Stock Entry" && window.__(doc.stock_entry_type)) || "";
	const paid = doc.payment_type === "Receive" ? [doc.received_amount, doc.paid_to_account_currency] : [doc.paid_amount, doc.paid_from_account_currency];
	const [total, currency] = doc.doctype === "Payment Entry" ? paid : doc.doctype === "Journal Entry" ? [doc.total_debit, doc.total_amount_currency || company_money(doc)] : doc.doctype === "Expense Claim" ? [doc.grand_total || doc.total_claimed_amount, doc.currency || company_money(doc)] : [flt(doc.rounded_total) || doc.grand_total, doc.currency];
	const date = doc.posting_date || doc.transaction_date;
	if (!who && !flt(total)) return "";
	return `<div class="mh-asks-about"><div><strong dir="auto">${esc(who || frm.docname)}</strong><span>${date ? esc(frappe.datetime.str_to_user(date)) : ""}</span></div>${flt(total) ? `<b>${esc(money(total, currency))}</b>` : ""}</div>`;
}
const company_money = (doc) => frappe.get_doc(":Company", doc.company)?.default_currency || frappe.boot.sysdefaults.currency;

// ---- a step of an approval that submits. It asks nothing unless there is something to say.

async function at_approval(frm) {
	if (!looks(frm) || frm.doc.docstatus !== 0 || !submits(frm)) return;
	const notes = await ask(frm);
	if (!notes?.length) return;
	frappe.dom.unfreeze();
	const go_on = await new Promise((resolve) => {
		const dialog = new frappe.ui.Dialog({
			title: window.__(frm.selected_workflow_action),
			primary_action_label: window.__(frm.selected_workflow_action),
			primary_action: () => (resolve(true), dialog.hide()),
			secondary_action_label: __("Back to the document"),
			secondary_action: () => dialog.hide(),
		});
		dialog.$wrapper.addClass("mh-asks");
		dialog.onhide = () => resolve(false);
		dialog.$body.append(about(frm), '<div class="mh-notes"></div>');
		show(frm, dialog, dialog.$body.find(".mh-notes"), notes);
		dialog.show();
		careful(dialog);
	});
	frappe.dom.freeze();
	// The way ERPNext gives a form to stop a step.
	if (!go_on) return Promise.reject();
}

function submits(frm) {
	const flow = frappe.workflow?.workflows?.[frm.doctype];
	const state = frm.doc[frm.states?.state_fieldname];
	const next = flow?.transitions?.find((t) => t.state === state && t.action === frm.selected_workflow_action)?.next_state;
	return String(flow?.states?.find((s) => s.state === next)?.doc_status) === "1";
}

// ---- the notes

const how_many = (n) => pick(n, () => __("One thing to look at"), () => __("Two things to look at"), () => __("{0} things to look at", [n]), () => __("{0} things to look at", [n], "many"));

function show(frm, dialog, $notes, notes) {
	const from = $notes[0].offsetHeight;
	if (!notes.length) $notes.html(`<p class="mh-notes-none">${picture("tick")}<span><b>${__("Nothing unusual")}</b>${esc(looked_at(frm.doctype))}</span></p>`);
	else
		$notes.html(`<h3>${how_many(notes.length)}</h3><ul>${notes.map((n) => line(frm, n)).join("")}</ul><p class="mh-notes-end">${__("These are only hints. You can still submit.")}</p>`);
	$notes.on("click", "[data-go]", (e) => {
		const { go, row } = e.currentTarget.dataset;
		dialog.$wrapper.one("hidden.bs.modal", () => go_to(frm, go, row));
		dialog.hide();
	});
	// The window grows to its new height, and what it says comes in after it.
	const to = $notes[0].offsetHeight;
	if (from && moves() && Math.abs(to - from) > 4) {
		$notes[0].animate([{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }], { duration: 240, easing: EASE });
		rise($notes.children().get().concat($notes.find("li").get()).filter((el) => el.tagName !== "UL"), { step: 35, by: 6 });
	}
}

function looked_at(doctype) {
	if (["Sales Invoice", "Purchase Invoice"].includes(doctype)) return __("Repeats, prices, tax and date were looked at.");
	if (GOODS.includes(doctype)) return __("Repeats, prices and date were looked at.");
	if (["Delivery Note", "Stock Entry"].includes(doctype)) return __("The stock and the date were looked at.");
	return __("Repeats and the date were looked at.");
}

const link = (d) => `<a href="${frappe.utils.get_form_link(d.doctype, d.name)}" target="_blank" rel="noopener" dir="ltr">${esc(d.name)}</a>`;
const list = (parts) => parts.filter(Boolean).join(frappe.utils.is_rtl() ? "، " : ", ");
const documents = (n) => list(n.docs.map((d) => `${link(d)} ${d.draft ? `<small>${__("Draft")}</small>` : `<small>${esc(short_date(d.date))}</small>`}`)) + rest(n, n.docs);
const rest = (n, shown) => (n.count > shown.length ? ` <small>${__("and {0} more", [n.count - shown.length])}</small>` : "");
const name_of = (r) => `<bdi>${esc(r.item)}</bdi>`;

// What it says, what it rests on, and where to put it right.
const SAYS = {
	same_number: (n) => [__("Supplier bill {0} is already recorded", [`<bdi>${esc(n.number)}</bdi>`]), documents(n), "bill_no"],
	twin: (n, frm) => [__("The same document was recorded a few days apart"), `${documents(n)}<br>${esc(GOODS.includes(frm.doctype) ? __("Same party, same items and same total.") : frm.doctype === "Journal Entry" ? __("Same accounts and same amounts.") : __("Same party, same account and same amount."))}`],
	claimed_before: (n) => [__("An expense here is on another claim"), documents(n), "expenses"],
	tax: (n) => [__("There is no tax on this invoice"), esc(n.party ? __("The last invoice of the same party had tax.") : __("The last invoices of the company had tax.")), "taxes"],
	prices: (n) => [
		n.rows.every((r) => r.below) ? __("Selling below the last purchase price") : __("A price far from the last one"),
		n.rows.map((r) => `<span class="mh-notes-row">${name_of(r)}: <b>${esc(money(r.now, r.currency))}</b> ${esc(r.below ? __("bought for {0} on {1}", [money(r.was, r.currency), short_date(r.date)]) : r.change > 0 ? __("last {0} on {2}, {1}% higher", [money(r.was, r.currency), number(r.change), short_date(r.date)]) : __("last {0} on {2}, {1}% lower", [money(r.was, r.currency), number(-r.change), short_date(r.date)]))}</span>`).join("") + rest(n, n.rows),
		"items", n.rows[0].row,
	],
	no_price: (n) => [__("An item has no price"), list(n.rows.map(name_of)) + rest(n, n.rows), "items", n.rows[0].row],
	twice_inside: (n) => [__("The same line is there twice"), n.rows.map((r) => `<span class="mh-notes-row">${name_of(r)}: ${esc(__("in lines {0} and {1}", r.lines))}</span>`).join("") + rest(n, n.rows), "items", n.rows[0].row],
	shelf: (n) => [
		__("The stock does not cover the quantity"),
		n.rows.map((r) => `<span class="mh-notes-row">${name_of(r)}: ${esc(__("{0} needed, {1} in {2}", [number(r.wanted), number(r.there), r.warehouse]))}</span>`).join("") + rest(n, n.rows) + `<span class="mh-notes-row">${esc(n.allowed ? __("The balance will go below zero.") : __("ERPNext may refuse to submit it."))}</span>`,
		"items", n.rows[0].row,
	],
	date: (n, frm) => [n.days < 0 ? __("The date has not come yet") : __("The date is old"), esc(list([frappe.datetime.str_to_user(n.date), n.days < 0 ? in_days(-n.days) : __("{0} ago", [days(n.days)])])), frm.fields_dict.posting_date ? "posting_date" : "transaction_date"],
	owes: (n) => [__("This customer has late invoices"), esc(__("{0} on {1}, the oldest {2} late", [money(n.total, n.currency), open_invoices(n.count), days(n.days)]))],
	unlinked: (n) => [__("{0} is not matched to an invoice", [esc(money(n.total, n.currency))]), esc(__("Open invoices of the same party: {0}", [n.count])), "references"],
	number_missing: (n) => [__("The supplier's bill number is missing"), __("The last one was {0}", [`<bdi>${esc(n.last)}</bdi>`]), "bill_no"],
	remark: () => [__("The entry has no remark"), "", "user_remark"],
	receipt: () => [__("No receipt is attached"), ""],
};

function line(frm, note) {
	const said = SAYS[note.kind]?.(note, frm);
	if (!said) return "";
	const [title, more, field, row] = said;
	const there = field && frm.fields_dict[field] && !frm.fields_dict[field].df.hidden;
	return `<li class="is-${note.kind}">${picture("notice")}<div><b>${title}</b>${more ? `<p>${more}</p>` : ""}</div>${there ? `<button type="button" class="mh-notes-go" data-go="${field}" data-row="${esc(row || "")}">${__("Go to it")}</button>` : ""}</li>`;
}

function go_to(frm, field, row) {
	frm.scroll_to_field(field, !row);
	const el = (row && frm.fields_dict[field].grid?.grid_rows_by_docname?.[row]?.wrapper?.[0]) || frm.fields_dict[field].$wrapper[0];
	if (row) el.scrollIntoView({ block: "center" });
	// Where to look, for as long as it takes to find it.
	el.animate([{ background: "var(--mh-st-orange)" }, { background: "var(--mh-st-orange)", offset: 0.6 }, { background: "transparent" }], { duration: 1800, easing: "ease-out" });
}

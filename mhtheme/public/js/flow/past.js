// Beside the rate of a line: what the item was sold or bought at last. A press on it, or F9 in the line, shows the
// times before and where the item is. It only shows; the line changes when the person writes in it.
import { esc, money, number } from "../core";
import { short_date } from "../words";
import { __ } from "../text";

const factor = (row) => flt(row.conversion_factor) || 1;

// In the money and the unit of the line. Where that was the money then too, it is told as it was.
const as_here = (frm, row, was) => (was.currency === frm.doc.currency ? was.own : was.price / (flt(frm.doc.conversion_rate) || 1)) * factor(row);

export function price_hint(frm, row, fact) {
	if (!fact?.price) return null;
	const last = as_here(frm, row, fact);
	const same = Math.abs(flt(row.rate) - last) < 0.005 * Math.max(last, 1);
	return {
		field: "rate",
		text: same ? __("Same as last price") : __("Last price {0}", [money(last, frm.doc.currency)]),
		title: short_date(fact.date),
		above: !same && flt(row.rate) > last,
		past: true,
	};
}

const WAYS = { sell: "customer", buy: "supplier" };

export function setup_past(frm, flow_of_form) {
	if (frm.mh_past) return;
	frm.mh_past = true;
	const show = (el) => {
		const way = flow_of_form(frm)?.key;
		const row = (frm.fields_dict.items?.grid?.grid_rows || []).find((r) => r.wrapper?.[0].contains(el));
		if (!WAYS[way] || !row?.doc.item_code || frm.doc.docstatus !== 0) return false;
		const beside = row.row.find('.grid-static-col[data-fieldname="rate"]:visible, .grid-static-col[data-fieldname="qty"]:visible').last()[0] || row.row[0];
		open(frm, way, row.doc, beside, el);
		return true;
	};
	// Before the table takes the press as a wish to write in the line.
	frm.wrapper.addEventListener("click", (e) => {
		const hint = e.target.closest?.("[data-past]");
		if (!hint) return;
		e.preventDefault();
		e.stopPropagation();
		show(hint);
	}, true);
	frm.wrapper.addEventListener("keydown", (e) => {
		if (e.key === "F9" && !e.ctrlKey && !e.altKey && !e.metaKey && e.target.closest?.(".grid-row") && show(e.target)) e.preventDefault();
	});
}

let $box, back;
export function close_past() {
	if (!$box) return;
	$box.remove();
	$box = null;
	$(document).off(".mh-past");
	window.removeEventListener("scroll", on_scroll, true);
	document.removeEventListener("keydown", on_key, true);
	// To where the person was writing.
	if (back?.isConnected && back.matches("input")) back.focus({ preventScroll: true });
}
const on_scroll = (e) => $box && !$box[0].contains(e.target) && close_past();
const on_key = (e) => {
	if (e.key !== "Escape") return;
	e.preventDefault();
	e.stopPropagation();
	close_past();
};

async function open(frm, way, row, beside, from) {
	close_past();
	back = document.activeElement?.matches("input") ? document.activeElement : from;
	const $mine = ($box = $(`<div class="mh-past" role="dialog" aria-label="${__("Previous prices and stock")}" tabindex="-1"><p class="mh-dim">${__("Loading")}…</p></div>`).appendTo(document.body));
	place(beside);
	$box[0].focus({ preventScroll: true });
	document.addEventListener("keydown", on_key, true);
	$(document).on("mousedown.mh-past", (e) => $box && !$box[0].contains(e.target) && close_past()).on("page-change.mh-past", close_past);
	const party = way === "sell" ? (frm.doctype === "Quotation" ? (frm.doc.quotation_to === "Customer" ? frm.doc.party_name : null) : frm.doc.customer) : null;
	let data;
	try {
		data = await frappe.xcall("mhtheme.prices.past", { way, item: row.item_code, party, company: frm.doc.company });
	} catch {
		if ($box === $mine) close_past();
		return;
	}
	if ($box !== $mine) return;
	$box.html(draw(frm, way, row, data));
	place(beside);
	// The list would stand in the air when the page moves under it.
	window.addEventListener("scroll", on_scroll, true);
}

function draw(frm, way, row, data) {
	const uom = row.uom || data.stock_uom;
	const unit = (qty) => number(qty / factor(row));
	const who = way === "buy" || data.others;
	const title = way === "buy" ? __("Bought before") : data.others ? __("This customer has not bought it. Others paid") : __("This customer paid");
	const prices = data.rows.length
		? `<table><tbody>${data.rows.map((r) => `<tr><td><b>${money(as_here(frm, row, r), frm.doc.currency)}</b></td><td>${number(r.qty)} ${esc(window.__(r.uom))}</td>
			<td>${who ? `<span dir="auto">${esc(r.who)}</span>` : ""}<a href="${frappe.utils.get_form_link(r.doctype, r.name)}" target="_blank" rel="noopener" title="${esc(window.__(r.doctype))}">${esc(r.name)}</a></td><td>${short_date(r.date)}</td></tr>`).join("")}</tbody></table>`
		: `<p class="mh-dim">${way === "buy" ? __("No earlier purchase of this item.") : __("No earlier sale of this item.")}</p>`;
	const stock = !data.kept ? "" : `<h3>${__("In the warehouses")} <b>${unit(data.total)} ${esc(window.__(uom))}</b></h3>${
		data.shelves.length ? `<ul>${data.shelves.map((s) => `<li class="${s.warehouse === row.warehouse ? "is-here" : ""}"><span dir="auto">${esc(s.label)}</span><b class="${s.qty < 0 ? "is-late" : ""}">${unit(s.qty)}</b></li>`).join("")}</ul>` : `<p class="mh-dim">${__("Not in stock")}</p>`}`;
	return `<header dir="auto">${esc(data.name)}</header><h3>${title}${data.rows.length ? ` <small>${__("for one {0}", [esc(window.__(uom))])}</small>` : ""}</h3>${prices}${stock}`;
}

function place(beside) {
	const el = $box[0];
	const r = beside.getBoundingClientRect();
	const { offsetWidth: w, offsetHeight: h } = el;
	if (window.innerWidth < 768) return;
	const x = Math.min(Math.max(8, frappe.utils.is_rtl() ? r.left : r.right - w), window.innerWidth - w - 8);
	const under = r.bottom + 6;
	const y = under + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : Math.max(8, Math.min(under, window.innerHeight - h - 8));
	Object.assign(el.style, { left: `${x}px`, top: `${y}px` });
}

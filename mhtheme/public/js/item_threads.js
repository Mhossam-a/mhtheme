import { boot, esc } from "./core";
import { lanes, strip, THINNEST } from "./threads";
import { satin } from "./satin";
import { short } from "./words";
import { __ } from "./text";

// How far each line of a submitted document went. The numbers are ERPNext's own fields on the row.
const billed = (row) => (flt(row.rate) ? flt(row.billed_amt) / flt(row.rate) : 0);
const STAGES = {
	"Sales Order": [
		[() => __("Ordered"), (r) => r.qty],
		[() => __("Picked"), (r) => Math.max(flt(r.picked_qty) / (flt(r.conversion_factor) || 1), flt(r.delivered_qty)), (rows) => rows.some((r) => flt(r.picked_qty))],
		[() => __("Delivered"), (r) => r.delivered_qty],
		[() => __("Billed"), billed],
	],
	"Purchase Order": [
		[() => __("Ordered"), (r) => r.qty],
		[() => __("Arrived"), (r) => r.received_qty],
		[() => __("Billed"), billed],
	],
	"Delivery Note": [
		[() => __("Delivered"), (r) => r.qty],
		[() => __("Billed"), billed],
	],
	"Purchase Receipt": [
		[() => __("Arrived"), (r) => r.qty],
		[() => __("Billed"), billed],
	],
	"Material Request": [
		[() => __("Requested"), (r) => r.stock_qty],
		[() => __("Ordered"), (r) => r.ordered_qty],
		[() => __("Arrived"), (r) => r.received_qty],
	],
};
// Once an item reaches this stage there is nothing more to bring or to hand over, so its ribbon turns silver.
const GOAL = { "Sales Order": "Delivered", "Purchase Order": "Arrived", "Delivery Note": "Billed", "Purchase Receipt": "Billed", "Material Request": "Arrived" };
const MOST = 12;
const ROW = 72;
const number = (n) => format_number(n, null, Math.abs(n % 1) > 0.001 ? 2 : 0);

export function setup_item_threads() {
	if (!boot.show_items) return;
	$(document).on("form-refresh", (e, frm) => add(frm));
}

function add(frm) {
	const $layout = $(frm.layout.wrapper);
	$layout.children(".mh-items").remove();
	const rows = (frm.doc.items || []).filter((r) => flt(r.qty) > 0);
	if (!STAGES[frm.doctype] || frm.doc.docstatus !== 1 || frm.doc.is_return || !rows.length) return;
	const stages = STAGES[frm.doctype].filter(([, , when]) => !when || when(rows));
	const $box = $(`<section class="mh-items" aria-label="${__("How far each item went")}"></section>`);
	const $path = $layout.children(".mh-path");
	$path.length ? $box.insertAfter($path) : $box.prependTo($layout);
	// The form gets its width after it is drawn, and again when a side panel opens.
	let last = 0;
	new ResizeObserver(([{ contentRect }]) => {
		const width = Math.round(contentRect.width);
		if (width && width !== last) draw($box.empty(), (last = width), frm, rows, stages);
	}).observe($box[0]);
}

function draw($box, width, frm, rows, stages) {
	const narrow = width < 640;
	const start = narrow ? width - 4 : width * 0.62;
	const xs = stages.map((s, i) => {
		const first = start - (narrow ? 34 : 70);
		return first - ((first - 44) * i) / Math.max(stages.length - 1, 1);
	});
	// Amounts set the thickness. A request has no prices, so its quantities do.
	const worth = (r) => flt(r.base_amount || r.amount) || 0;
	const priced = rows.some(worth);
	const size = (r) => (priced ? worth(r) : flt(r.stock_qty || r.qty));
	const largest = Math.max(...rows.map(size));
	const height = narrow ? ROW + 26 : ROW;
	const shown = rows.slice(0, MOST);
	const total = shown.length * height;

	const $heads = $('<div class="mh-items-head"></div>').appendTo($box);
	stages.forEach(([label], i) => $(`<span>${esc(label())}</span>`).css("inset-inline-start", width - xs[i]).appendTo($heads));
	const { defs, ribbon } = satin(width);
	const goal = stages.findIndex(([label]) => label() === __(GOAL[frm.doctype]));
	const paths = [];
	const $rows = $(`<div class="mh-items-rows" style="height: ${total}px"></div>`).appendTo($box);
	shown.forEach((row, i) => {
		const thick = Math.max((size(row) / largest) * 34, THINNEST);
		const all = flt(stages[0][1](row));
		const steps = stages.map(([, value]) => Math.min(Math.max(flt(value(row)), 0), all));
		const y = i * height + (narrow ? 48 : 26);
		for (const lane of lanes({ steps, thick, top: y - thick / 2 })) {
			paths.push(ribbon({ ...strip({ from: start, to: xs[lane.stage], y: lane.y, t: lane.t }), t: lane.t, colour: lane.stage < goal }));
		}
		const $row = $(`<div class="mh-item" style="top: ${i * height}px; height: ${height}px">
			<div><b><bdi>${esc(row.item_name || row.item_code)}</bdi></b><span>${esc(`${number(all)} ${short(row.uom || row.stock_uom || "")}`)}${
			priced && worth(row) ? ` <i>${esc(strip_html(format_currency(row.amount, frm.doc.currency, 0)))}</i>` : ""
		}</span></div></div>`).appendTo($rows);
		steps.forEach((q, j) => {
			if (!j) return;
			$(`<em>${esc(__("{0} of {1}", [number(q), number(all)]))}</em>`)
				.css({ "inset-inline-start": width - xs[j], top: narrow ? 70 : 48 })
				.appendTo($row);
		});
	});
	const guides = xs.map((x) => `<path class="mh-guide" d="M${x} 0V${total}"/>`).join("");
	$rows.prepend(`<svg aria-hidden="true" viewBox="0 0 ${width} ${total}" height="${total}">${defs}${guides}${paths.join("")}</svg>`);
	const more = rows.length - shown.length;
	if (more > 0) $box.append(`<p>${esc(__("{0} more items in the table below", [more]))}</p>`);
}

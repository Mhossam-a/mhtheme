import { boot, esc, money } from "./core";
import { picture as icon } from "./icons";
import { fetch_lines, on_step, steps_box } from "./flow/line";
import { status_pill } from "./status";
import { __ } from "./text";

// Always filled in, and rarely what someone opens a quick look for.
const NOISE = /currency|conversion_rate|exchange_rate|price_list|naming_series|grand_total|rounded_total/;
const SKIP = ["Section Break", "Column Break", "Tab Break", "HTML", "Button", "Fold", "Heading", "Image", "Password", "Table MultiSelect", "Code", "JSON", "Geolocation", "Signature"];
const MOST = 20;
let $panel, list, position, shown, request = 0;

export function setup_quick_look() {
	if (!boot.show_peek || frappe.is_mobile()) return;
	const button = `<button type="button" class="mh-look" tabindex="-1" title="${__("Quick look")} (Q)" aria-label="${__("Quick look")}">${icon("look")}</button>`;

	$(document).on("mouseenter focusin", ".frappe-list .list-row-container", function () {
		const $row = $(this);
		if ($row.find(".list-row-head").length || $row.find(".mh-look").length) return;
		$row.find(".list-row > .level-right").first().prepend(button);
	});
	// Captured on the way down, because the row opens the form as soon as the click reaches it.
	document.addEventListener("click", (e) => {
		const $look = $(e.target).closest(".mh-look");
		if ($look.length) stop(e, () => show_row($look.closest(".list-row-container")));
	}, true);
	document.addEventListener("keydown", on_key, true);
	$(document).on("page-change", close);
}

function rows() {
	return $(frappe.container.page).find(".frappe-list .list-row-container").filter((i, r) => $(r).find(".list-row-checkbox").length && !$(r).find(".list-row-head").length);
}

function show_row($row) {
	list = window.cur_list;
	const name = $row.find(".list-row-checkbox").attr("data-name");
	if (!list || !name) return;
	position = rows().index($row);
	rows().removeClass("mh-looking");
	$row.addClass("mh-looking");
	show(list.doctype, decodeURIComponent(name));
}

function on_key(e) {
	const typing = $(e.target).is("input:not([type=checkbox]), textarea, select, [contenteditable=true]");
	if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
	if ($panel) {
		if (e.key === "Escape") return stop(e, close);
		if (e.key === "ArrowDown") return stop(e, () => move(1));
		if (e.key === "ArrowUp") return stop(e, () => move(-1));
	}
	// The physical key, so it works with an Arabic keyboard layout too.
	if (e.code === "KeyQ" && !e.shiftKey) {
		if ($panel) return stop(e, close);
		const $row = $(e.target).closest(".list-row-container");
		const $hovered = $row.length ? $row : rows().filter((i, row) => row.matches(":hover"));
		if ($hovered.length) stop(e, () => show_row($hovered.first()));
	}
}

function stop(e, action) {
	e.preventDefault();
	e.stopPropagation();
	action();
}

function move(by) {
	const $next = rows().eq(Math.max(0, position + by));
	if (!$next.length) return;
	$next[0].scrollIntoView({ block: "nearest" });
	show_row($next);
}

function close() {
	if (!$panel) return;
	request++;
	$panel.remove();
	$panel = null;
	document.documentElement.classList.remove("mh-beside");
	$(".mh-looking").removeClass("mh-looking");
}

async function show(doctype, name) {
	const mine = ++request;
	if (!$panel) {
		$panel = $(`<aside class="mh-panel" role="dialog" aria-label="${__("Quick look")}">
			<div class="mh-panel-bar">
				<button type="button" data-do="up" aria-label="${__("Previous")}">${icon("up")}</button>
				<button type="button" data-do="down" aria-label="${__("Next")}">${icon("down")}</button>
				<span></span>
				<button type="button" class="btn btn-primary btn-sm" data-do="open">${__("Open")}</button>
				<button type="button" data-do="close" aria-label="${__("Close")}">${icon("close")}</button>
			</div><div class="mh-panel-body"></div></aside>`)
			.on("click", "[data-do]", (e) => {
				({ up: () => move(-1), down: () => move(1), open: () => frappe.set_route("Form", ...shown), close })[e.currentTarget.dataset.do]();
			})
			.appendTo(document.body);
		document.documentElement.classList.add("mh-beside");
	}
	shown = [doctype, name];
	let found;
	try {
		found = await read_document(doctype, name);
	} catch {
		if (mine === request) close();
		return;
	}
	if (mine !== request || !$panel) return;
	draw_document($panel.find(".mh-panel-body"), doctype, ...found);
}

// The document and where it stands on its way. Quiet, when nobody pressed anything to see it.
export async function read_document(doctype, name, silent) {
	await new Promise((resolve) => frappe.model.with_doctype(doctype, resolve));
	const [doc, lines] = await Promise.all([
		silent ? frappe.xcall("frappe.client.get", { doctype, name }, "POST", { silent: true }) : frappe.db.get_doc(doctype, name),
		fetch_lines(doctype, name).catch(() => []),
	]);
	return [doc, lines[0]];
}

export function draw_document($body, doctype, doc, line) {
	const meta = frappe.get_meta(doctype);
	const title = doc[meta.title_field] || doc.name;
	const entry = doctype === "Journal Entry";
	const total = entry ? money(doc.total_debit, books(doc)) : doc.grand_total ? money(doc.grand_total, doc.currency) : "";
	const kept = boot.kept?.[doctype] || [];
	const fields = meta.fields.filter(
		(df) =>
			!SKIP.includes(df.fieldtype) &&
			df.fieldtype !== "Table" &&
			!df.hidden &&
			df.fieldname !== meta.title_field &&
			!NOISE.test(df.fieldname) &&
			// The pill beside the number says it already.
			df.fieldname !== "status" &&
			!(entry && /^total_/.test(df.fieldname)) &&
			(kept.includes(df.fieldname) || boot.dimensions?.includes(df.fieldname) || df.fieldname === "posting_date" || df.in_list_view || df.reqd || df.bold || df.in_standard_filter) &&
			has(doc[df.fieldname]) &&
			frappe.perm.has_perm(doctype, df.permlevel || 0, "read")
	);
	const table = meta.fields.find((df) => df.fieldtype === "Table" && doc[df.fieldname]?.length && !df.hidden);

	$body.empty();
	$body.append(`<header><h2 dir="auto">${esc(title)}</h2>
		<p><bdi>${esc(doc.name)}</bdi>${status_pill(doc, doctype)}</p>
		${total ? `<strong class="mh-panel-total">${esc(total)}</strong>` : ""}</header>`);
	if (line) $(steps_box(line, true)).on("click", "[data-step]", (e) => on_step(line, e.currentTarget.dataset.step)).appendTo($body);
	$body.append(
		`<dl>${fields
			.slice(0, 12)
			.map((df) => `<div><dt>${esc(window.__(df.label, null, doctype))}</dt><dd dir="auto">${show_value(df, doc)}</dd></div>`)
			.join("")}</dl>`
	);
	if (table) $body.append(entry ? draw_entry(doc) : draw_table(table, doc));
}

const has = (value) => value !== null && value !== undefined && value !== "" && value !== 0;

// Text from the document is escaped before the formatter sees it, because formatters return HTML.
function show_value(df, doc) {
	const value = doc[df.fieldname];
	if (df.fieldtype === "Text Editor" || df.fieldtype === "HTML Editor") return esc(strip_html(value));
	if (typeof value !== "string") return frappe.format(value, df, { inline: true }, doc);
	if (["Date", "Datetime", "Time", "Duration"].includes(df.fieldtype)) return frappe.format(value, df, { inline: true }, doc);
	return esc(df.fieldtype === "Select" ? window.__(value) : value);
}

const books = (doc) => locals[":Company"]?.[doc.company]?.default_currency || frappe.boot.sysdefaults.currency;

// An entry is read by its two sides, so both are always there, with their sums. The amounts are in the
// currency of the books, because only those add up when an account has another one.
function draw_entry(doc) {
	const rows = doc.accounts;
	const amount = (value) => (flt(value) ? esc(format_number(value, null, 2)) : "");
	const sum = (side) => rows.reduce((all, r) => all + flt(r[side]), 0);
	const gap = flt(sum("debit") - sum("credit"), 2);
	// A cost centre only tells the lines apart when there is more than one.
	const centres = new Set(rows.map((r) => r.cost_center)).size > 1;
	const about = (r) => {
		const said = [r.party || r.reference_name, centres && r.cost_center, r.project, r.branch].filter(Boolean);
		return said.map((text) => `<small><bdi>${esc(text)}</bdi></small>`).join("");
	};
	return `<table class="mh-entry"><thead><tr><th>${__("Account")}</th><th class="num">${__("Debit")}</th><th class="num">${__("Credit")}</th></tr></thead>
		<tbody>${rows.slice(0, MOST).map((r) => `<tr><td><bdi>${esc(r.account)}</bdi>${about(r)}</td><td class="num">${amount(r.debit)}</td><td class="num">${amount(r.credit)}</td></tr>`).join("")}</tbody>
		<tfoot><tr><th>${__("Total")}</th><td class="num">${amount(sum("debit"))}</td><td class="num">${amount(sum("credit"))}</td></tr>
		${gap ? `<tr class="is-late"><th colspan="2">${__("Difference")}</th><td class="num">${amount(Math.abs(gap))}</td></tr>` : ""}</tfoot></table>
		${rows.length > MOST ? `<p class="mh-more">${__("{0} more rows", [rows.length - MOST])}</p>` : ""}`;
}

function draw_table(df, doc) {
	const rows = doc[df.fieldname];
	const columns = frappe
		.get_meta(df.options)
		?.fields.filter((c) => c.in_list_view && !c.hidden && !SKIP.includes(c.fieldtype));
	if (!columns?.length) return "";
	const number = (c) => ["Int", "Float", "Currency", "Percent"].includes(c.fieldtype);
	const pick = [columns.find((c) => !number(c)), columns.find((c) => c.fieldname === "qty"), columns.filter(number).pop()];
	const shown = [...new Set(pick.filter(Boolean))];
	const cell = (c, row) =>
		c.fieldname === "item_code" && row.item_name ? esc(row.item_name) : has(row[c.fieldname]) ? show_value(c, row) : "";
	return `<table><thead><tr>${shown.map((c) => `<th class="${number(c) ? "num" : ""}">${esc(window.__(c.label, null, df.options))}</th>`).join("")}</tr></thead>
		<tbody>${rows.slice(0, MOST).map((r) => `<tr>${shown.map((c) => `<td class="${number(c) ? "num" : ""}">${cell(c, r)}</td>`).join("")}</tr>`).join("")}</tbody></table>
		${rows.length > MOST ? `<p class="mh-more">${__("{0} more rows", [rows.length - MOST])}</p>` : ""}`;
}

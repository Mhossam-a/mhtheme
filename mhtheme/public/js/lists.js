// The rows of a list. ERPNext draws them; this adds what it leaves out.
import { esc } from "./core";
import { setup_ways } from "./list_ways";

// What kind of document it is, under its name, when it is not the usual kind.
const KIND = {
	"Journal Entry": (doc) => (doc.voucher_type !== "Journal Entry" ? doc.voucher_type : ""),
};

// Columns that are read at a glance keep their whole value. The others may be cut when there is no room.
const EXACT = ["Currency", "Float", "Int", "Percent", "Date", "Datetime", "Time", "Duration", "Check", "Select"];
const GAP = 14;
const NARROW = 56;
const LONG = 240;
const NAME = 170;
const SAMPLE = 100;

const field_of = (list, col) => (col.type === "Tag" ? null : list.get_column_fieldname?.(col) || col.df?.fieldname);

// A document that is named by its title has the same words in two columns. The second one tells nothing.
function hide_repeated(list) {
	const subject = list.columns.find((c) => c.type === "Subject")?.df?.fieldname;
	const { data } = list;
	const same = !subject ? [] : list.columns
		.filter((c) => c.type !== "Subject" && c.df?.fieldname && c.df.fieldname !== subject)
		.map((c) => c.df.fieldname)
		.filter((f) => data.length && data.every((doc) => doc[f] && String(doc[f]) === String(doc[subject] || doc.name)));
	const box = list.$result.parent()[0];
	const rule = box.querySelector(":scope > style") || box.appendChild(document.createElement("style"));
	box.dataset.mhList ||= ++count;
	rule.textContent = same.map((f) => `[data-mh-list="${box.dataset.mhList}"] .list-row-col[data-fieldname="${CSS.escape(f)}"]:not(.list-subject) { display: none !important; }`).join("\n");
}
let count = 0;

// ERPNext gives every column the same width, so a figure of one digit takes the room that a name needs. Here each
// one gets what is in it, the name comes first with what is left, and the rest is spread between them.
function share(list) {
	const result = list.$result[0];
	const head = result.querySelector(".list-row-head");
	if (!head?.offsetWidth) return;
	const rows = [...result.querySelectorAll(".list-row-container .list-row")].slice(0, SAMPLE);
	const cells = {};
	result.classList.add("mh-measure");
	for (const row of [head, ...rows]) {
		for (const cell of row.querySelectorAll(":scope > .level-left:not(.checkbox-actions) > .list-row-col[data-fieldname]")) {
			const width = cell.offsetWidth;
			if (width) (cells[cell.dataset.fieldname] ||= { head: 0, body: 0 })[row === head ? "head" : "body"] = Math.max(cells[cell.dataset.fieldname]?.[row === head ? "head" : "body"] || 0, width);
		}
	}
	result.classList.remove("mh-measure");
	const columns = [];
	for (const col of list.columns) {
		const name = field_of(list, col);
		const seen = cells[name];
		if (!seen) continue;
		const { df = {}, type } = col;
		const title = Math.min(seen.head, 130);
		const full = Math.ceil(Math.max(seen.body, title, NARROW)) + 1;
		if (type !== "Subject" && typeof df.width === "number" && df.width) columns.push({ name, least: Math.min(full, df.width), want: df.width, fixed: true });
		else if (type === "Subject") columns.push({ name, least: Math.min(full, NAME), want: full, subject: true });
		else if (type === "Status" || EXACT.includes(df.fieldtype) || df.fieldname === "name") columns.push({ name, least: Math.min(full, LONG), want: Math.min(full, LONG) });
		else columns.push({ name, least: Math.min(full, 96), want: Math.min(full, LONG) });
	}
	const subject = columns.find((c) => c.subject);
	if (!subject) return;
	const pad = getComputedStyle(head);
	const side = head.querySelector(":scope > .level-right")?.offsetWidth || 0;
	const sheet = getComputedStyle(result.parentElement);
	const room = result.parentElement.clientWidth - parseFloat(sheet.paddingLeft) - parseFloat(sheet.paddingRight) - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight) - side - columns.length * GAP;
	const sum = (key) => columns.reduce((all, c) => all + c[key], 0);
	for (const c of columns) c.width = c.least;
	let spare = room - sum("width");
	const give = (c, much) => {
		const part = Math.max(0, Math.min(Math.floor(much), spare));
		c.width += part;
		spare -= part;
	};
	if (spare > 0) {
		// The name first, up to all of it. Two lines hold what is longer.
		give(subject, Math.min(subject.want - subject.width, spare * 0.6));
		const short = columns.filter((c) => c.want > c.width && !c.subject);
		const lack = short.reduce((all, c) => all + c.want - c.width, 0);
		const now = spare;
		for (const c of short) give(c, (c.want - c.width) * Math.min(1, now / lack));
		give(subject, subject.want - subject.width);
		const open = columns.filter((c) => !c.fixed);
		const each = spare / (open.length + 1);
		for (const c of open) give(c, c.subject ? each * 2 : each);
	}
	// ERPNext does not make a column wider than 400, so what is beyond stays at the end of the row.
	for (const c of columns) list.column_max_widths[c.name] = c.width;
}

function fit_columns(List) {
	const { apply_column_widths } = List.prototype;
	if (!apply_column_widths) return;
	const sizes = new ResizeObserver((entries) => {
		for (const { target, contentRect } of entries) {
			const list = lists.get(target);
			if (!list || !contentRect.width || Math.abs((list.mh_width || 0) - contentRect.width) < 2) continue;
			list.mh_width = contentRect.width;
			list.apply_column_widths();
		}
	});
	List.prototype.apply_column_widths = function () {
		const box = this.$result?.parent()[0];
		if (box && !frappe.is_mobile() && this.view === "List") {
			if (!lists.has(box)) {
				lists.set(box, this);
				sizes.observe(box);
			}
			try {
				hide_repeated(this);
				if (!this.list_view_settings?.disable_scrolling) share(this);
			} catch (e) {
				console.error(e); // ERPNext's own widths are still there.
			}
		}
		return apply_column_widths.call(this);
	};
}
const lists = new WeakMap();

export function setup_lists() {
	const List = frappe.views.ListView;
	if (!List) return;
	fit_columns(List);
	setup_ways(List);
	const { render_list } = List.prototype;
	List.prototype.render_list = function (...args) {
		const out = render_list.apply(this, args);
		// A name in the other language is cut at its end and not at its beginning.
		this.$result.find(".list-row .list-subject .level-item.ellipsis, .list-row-col > .ellipsis").attr("dir", "auto");
		const kind = KIND[this.doctype];
		if (kind) {
			const docs = new Map(this.data.map((doc) => [doc.name, doc]));
			this.$result.find(".list-row-container .list-row-checkbox").each((i, box) => {
				const doc = docs.get(decodeURIComponent(box.dataset.name || ""));
				const text = doc && kind(doc);
				if (text) $(box).closest(".list-subject").find(".level-item.ellipsis").addClass("mh-two").append(`<small class="mh-kind">${esc(window.__(text, null, this.doctype))}</small>`);
			});
		}
		return out;
	};
}

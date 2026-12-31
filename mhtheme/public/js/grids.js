import { boot } from "./core";

// ERPNext gives each column of a table a width by its kind, whatever is in it: amounts are cut or run into the
// next column, while a quantity of 5 has room for a sentence. Here a figure and a date get what they need in full,
// and the names share the rest. One set of widths counts for the heading and for every row, so they always line up.
// Where even the least does not fit, the table scrolls sideways in its own place.
const LEAST = 60;
const LONGEST = 340;
const NAMED = 160; // A name still to be chosen needs a place to type it in.
const FIGURE = 104; // A figure alone reads better with some air, where there is enough.
const ROOM = 18; // The space at both sides of the text, and its lines.
const FIGURES = ["Currency", "Float", "Int", "Percent"];
const EXACT = [...FIGURES, "Date", "Datetime", "Time", "Duration"];
const grids = new WeakMap();
let count = 0;

export function setup_grids() {
	split_entries();
	const seen = new WeakSet();
	const sizes = new ResizeObserver((entries) => entries.forEach((e) => fit(e.target)));
	// A table is drawn a moment after its form, and again when its columns are chosen anew.
	const look = frappe.utils.debounce(() => {
		for (const box of document.querySelectorAll(".form-grid-container")) {
			if (seen.has(box)) fit(box);
			else {
				seen.add(box);
				sizes.observe(box);
			}
		}
	}, 60);
	$(document)
		.on("form-refresh grid-row-render", look)
		// A figure that outgrows its column while it is typed.
		.on("input", ".form-grid .editable-row input", (e) => e.target.scrollWidth > e.target.clientWidth + 1 && look())
		// ERPNext moves the column under the pointer, so its width is let go until the button is.
		.on("mousedown", ".form-grid .grid-col-resize-handle", (e) => {
			const box = e.target.closest(".form-grid-container");
			fit(box, e.target.closest("[data-fieldname]").dataset.fieldname);
			$(document).one("mouseup", () => setTimeout(() => fit(box)));
		});
	document.fonts?.ready.then(() => (known.clear(), look()));
}

// Measured as the browser writes it, with its own font, weight and figures.
const known = new Map();
const pen = document.createElement("span");
pen.style.cssText = "position: absolute; visibility: hidden; white-space: nowrap; inset: 0 auto auto 0;";
const wide = (text, font) => {
	if (!text) return 0;
	const key = `${font}|${text}`;
	if (!known.has(key)) {
		if (known.size > 5000) known.clear();
		Object.assign(pen.style, font && Object.fromEntries(["fontWeight", "fontSize", "fontFamily", "fontVariantNumeric"].map((k, n) => [k, font.split("/")[n]])));
		pen.textContent = text;
		document.body.appendChild(pen);
		known.set(key, Math.ceil(pen.getBoundingClientRect().width));
		pen.remove();
	}
	return known.get(key);
};
const font_of = (el) => {
	const s = getComputedStyle(el);
	return [s.fontWeight, s.fontSize, s.fontFamily, s.fontVariantNumeric].join("/");
};
const longest = (text, font) => Math.max(0, ...text.split(/\s+/).map((word) => wide(word, font)));
// The least width at which a text takes two lines.
const in_two = (text, font) => {
	const words = text.split(/\s+/);
	return Math.min(wide(text, font), ...words.map((w, n) => Math.max(wide(words.slice(0, n).join(" "), font), wide(words.slice(n).join(" "), font))));
};

// The least a column can do with, and what it would like to have.
function need(box, head, df) {
	const name = head.querySelector(".static-area") || head;
	const called = name.textContent.trim();
	const star = ROOM + (df.reqd ? 8 : 0);
	const title = longest(called, font_of(name)) + star;
	// A long heading over a small figure would stand on five lines, so it gets two wherever there is room.
	const head_width = Math.max(title, in_two(called, font_of(name)) + star + 1);
	const cells = [...box.querySelectorAll(`.grid-body .rows > .grid-row > .data-row > [data-fieldname="${df.fieldname}"]`)];
	const texts = [], hints = [];
	let font;
	for (const cell of cells) {
		const area = cell.querySelector(".static-area");
		if (area) {
			font ||= font_of(area);
			texts.push(area.textContent.trim());
		}
		const hint = cell.querySelector(".mh-hint");
		if (hint) hints.push((getComputedStyle(hint).whiteSpace === "nowrap" ? wide : longest)(hint.textContent.trim(), font_of(hint)));
	}
	const text = Math.max(0, ...[...new Set(texts)].map((t) => wide(t, font)));
	const least = Math.max(LEAST, title, ...hints.map((h) => h + ROOM));
	if (df.fieldtype === "Check") return { least, headed: Math.max(least, head_width), want: least, exact: true };
	// A date with its time, and an amount with its symbol, are a little wider while they are being typed.
	const exact = Math.max(least, text + ROOM + ({ Datetime: 5, Currency: 6 }[df.fieldtype] || 0));
	if (EXACT.includes(df.fieldtype)) return { least: exact, headed: Math.max(exact, head_width), want: exact, exact: true };
	const word = Math.max(0, ...[...new Set(texts)].map((t) => longest(t, font)));
	const want = Math.min(Math.max(head_width, text + ROOM, NAMED), LONGEST);
	// Two lines hold a long name. A short one stays on one.
	const name_least = Math.max(least, Math.min(want, Math.max(word + ROOM, text / 2 + ROOM + 12, 84), 170));
	return { least: name_least, headed: Math.max(name_least, head_width), want: Math.max(want, name_least) };
}

// Somebody dragged this column to a width, and it stays. ERPNext keeps the widths of all columns when one is
// dragged, and its own ones all end in a zero, so the dragged one never does.
const by_hand = (width) => typeof width === "number" && width % 10 !== 0;

function fit(box, held) {
	const rule = box.querySelector(":scope > style");
	const row = box.querySelector(".grid-heading-row .data-row");
	const grid = grids.get(box.querySelector(".form-grid"));
	if (!box.offsetWidth || !row || !grid?.visible_columns?.length || frappe.is_mobile()) return rule?.remove();
	// The form of one row is open in the table.
	if (box.querySelector(".grid-row-open")) return;
	const heads = [...row.children].filter((c) => c.offsetWidth);
	const columns = heads.filter((c) => c.dataset.fieldname).map((head) => {
		const df = grid.visible_columns.find(([d]) => d.fieldname === head.dataset.fieldname)?.[0];
		if (!df) return null;
		return { name: df.fieldname, sticky: df.sticky, ...(by_hand(df.width) ? { least: df.width, headed: df.width, want: df.width, exact: true, held: true } : need(box, head, df)) };
	});
	if (!columns.length || columns.includes(null)) return rule?.remove();
	const sum = (key) => columns.reduce((all, c) => all + c[key], 0);
	const beside = heads.filter((c) => !c.dataset.fieldname).reduce((all, c) => all + c.offsetWidth, 0);
	const room = Math.floor(box.clientWidth - 2 - beside);
	for (const c of columns) c.width = c.least;
	// The room goes first to the headings, then to the names, then to some air around the figures.
	const grow = (group, target) => {
		const spare = room - sum("width");
		const wish = group.reduce((all, c) => all + Math.max(0, target(c) - c.width), 0);
		if (spare > 0 && wish) for (const c of group) c.width += Math.floor(Math.max(0, target(c) - c.width) * Math.min(1, spare / wish));
	};
	const names = columns.filter((c) => !c.exact);
	const figures = columns.filter((c) => c.exact && !c.held);
	grow(columns, (c) => c.headed);
	grow(names, (c) => c.want);
	grow(figures, (c) => Math.max(c.width, FIGURE));
	// What is still left is shared, and a name takes three times what a figure takes.
	const takers = names.length || figures.length ? [...names, ...figures] : columns;
	const part = (c) => c.width * (c.exact && names.length ? 1 : 3);
	const left = room - sum("width");
	if (left > 0) {
		const whole = takers.reduce((all, c) => all + part(c), 0);
		for (const [c, more] of takers.map((c) => [c, Math.floor((left * part(c)) / whole)])) c.width += more;
		takers[0].width += room - sum("width");
	}
	box.dataset.mhGrid ||= ++count;
	const cell = (name) => `html.mh [data-mh-grid="${box.dataset.mhGrid}"] .form-grid:not(:has(.grid-row-open)) .grid-static-col.col[data-fieldname="${CSS.escape(name)}"]`;
	let start = 71;
	const css = columns.map((c) => {
		const stay = c.sticky ? ` inset-inline-start: ${start}px !important; inset-inline-end: auto !important;` : "";
		if (c.sticky) start += c.width;
		return c.name === held ? "" : `${cell(c.name)} { flex: 0 0 ${c.width}px !important; width: ${c.width}px !important; min-width: 0 !important; max-width: none !important;${stay} }`;
	}).join("\n");
	if (rule?.textContent === css) return;
	(rule || box.appendChild(document.createElement("style"))).textContent = css;
}

// An entry of the books has its cost centre, its project and its branch on every line and not above them.
// ERPNext shows none of these until each user adds the column. Whoever chose their own columns keeps them.
function split_entries() {
	const { make } = frappe.ui.form.ControlTable?.prototype || {};
	if (!make) return;
	let done = false;
	// ERPNext does not hand out the table itself, only the field that holds one.
	frappe.ui.form.ControlTable.prototype.make = function (...args) {
		const out = make.apply(this, args);
		const table = this.grid && Object.getPrototypeOf(this.grid);
		if (!done && table?.setup_visible_columns) {
			done = true;
			choose_columns(table);
		}
		return out;
	};
}

function choose_columns(table) {
	const { setup_visible_columns, save_column_width } = table;
	if (save_column_width) {
		table.save_column_width = function (name, width) {
			return save_column_width.call(this, name, by_hand(width) ? width : width - 1);
		};
	}
	table.setup_visible_columns = function (...args) {
		const form = $(this.wrapper).find(".form-grid")[0];
		if (form) grids.set(form, this);
		if (this.doctype === "Journal Entry Account" && !this.visible_columns?.length && !frappe.is_mobile()) {
			const names = [...(boot.dimensions || []), ...(boot.dimensions?.length ? ["branch"] : [])];
			// A laptop has room for one of them. The others come when a line uses them.
			const used = (name) => this.frm?.doc[this.df.fieldname]?.some((r) => r[name]);
			for (const df of this.docfields || []) {
				if (names.includes(df.fieldname) && (df.fieldname === "cost_center" || window.innerWidth >= 1700 || used(df.fieldname))) df.in_list_view = 1;
			}
		}
		return setup_visible_columns.apply(this, args);
	};
}

// Filling in a document from the keyboard, the way people who enter many of them a day are used to: Enter goes to
// the next field, and through the table line by line; F8 takes the value of the line above. Nothing here saves or
// submits. A value goes in the way ERPNext takes it when it is typed.
import { __ } from "../text";
import { picture } from "../icons";

const TYPED = 'input:not([type="checkbox"], [type="file"], [type="radio"]), select';
const seen = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
const usable = (el) => !el.disabled && !el.readOnly && seen(el);

export function setup_entry(frm) {
	// ERPNext marks the first of its suggestions, so Enter in a field that nobody touched would choose it. It only
	// chooses for who typed something or went down the list. This has to come before the list gets the key.
	const wrapper = frm.wrapper;
	const touch = (e) => e.target.matches?.(TYPED) && (e.target.mh_touched = e.type === "input" || ["ArrowDown", "ArrowUp"].includes(e.key) || (e.type !== "focusin" && e.target.mh_touched));
	wrapper.addEventListener("focusin", (e) => e.target.matches?.(TYPED) && (e.target.mh_touched = false));
	wrapper.addEventListener("input", touch, true);
	wrapper.addEventListener("keydown", (e) => {
		touch(e);
		if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || e.target.mh_touched) return;
		if (!e.target.closest?.(".std-form-layout .awesomplete") || !may_step(e.target)) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		go(frm, e.target, e.shiftKey);
	}, true);
	$(frm.wrapper)
		.on("focusout", ".form-grid", (e) => {
			const grid = grid_of(frm, e.target);
			const added = grid?.mh_added;
			if (!added) return;
			setTimeout(() => {
				// Enter at the end of a line adds the next one in the same moment, and that one is still to be written.
				if (grid.mh_added !== added) return;
				const row = grid.grid_rows[grid.grid_rows.length - 1]?.wrapper?.[0];
				if (row && !row.contains(document.activeElement) && !row.matches(":hover")) drop_blank(grid);
			}, 0);
		})
		.on("keydown", ".std-form-layout input, .std-form-layout select", (e) => {
			if (e.isDefaultPrevented() || e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === "Enter") on_enter(frm, e);
			else if (e.key === "F8") copy_above(frm, e);
		})
		.on("click", ".mh-bigger", (e) => bigger(frm, e.currentTarget.closest('.frappe-control[data-fieldtype="Table"]')));
}

const grid_of = (frm, el) => frm.fields_dict[el.closest('.frappe-control[data-fieldtype="Table"]')?.dataset.fieldname]?.grid;

// A scanner ends every code with Enter, and the calendar and the form of one line have their own use for it.
const may_step = (el) => el.matches(TYPED) && !el.closest(".grid-row-open, .datepicker") && !/barcode/.test(el.dataset.fieldname || "");

function on_enter(frm, e) {
	const el = e.currentTarget;
	if (e.target !== el || !may_step(el)) return;
	// The list that is open took Enter as the choice.
	const list = el.closest(".awesomplete")?.querySelector("ul");
	if (list && !list.hidden && list.querySelector('[aria-selected="true"]')) return;
	e.preventDefault();
	go(frm, el, e.shiftKey);
}

function go(frm, el, back) {
	const row = el.closest(".grid-row");
	if (row) in_table(frm, el, row, back);
	else step(frm, el, back ? -1 : 1);
}

// Every place to type on the page that shows, in the order in which it reads. A table counts as one place.
function places(frm) {
	const page = frm.layout.wrapper.find(".tab-pane.active")[0] || frm.layout.wrapper[0];
	return [...page.querySelectorAll(".frappe-control[data-fieldname]")].filter((c) => {
		if (c.closest('.mh-folded, .hide-control, .form-section .form-grid') || c.dataset.fieldtype === "Check") return false;
		if (c.dataset.fieldtype === "Table") return seen(c) && !!c.querySelector(".grid-add-row, .grid-row .data-row");
		const input = c.querySelector(`${TYPED}, textarea`);
		return !!input && usable(input);
	});
}

function step(frm, from, by) {
	const all = places(frm);
	const at = all.findIndex((c) => c.contains(from));
	const next = all[at + by];
	if (at < 0 || !next) return from.blur();
	// ERPNext takes what was typed when the field is left.
	if (next.dataset.fieldtype !== "Table") {
		const input = next.querySelector(`${TYPED}, textarea`);
		input.focus();
		return input.select?.();
	}
	const { grid } = frm.fields_dict[next.dataset.fieldname] || {};
	if (!grid?.grid_rows) return from.blur();
	from.blur();
	if (!grid.grid_rows.length) grid.add_new_row(null, null, true);
	setTimeout(() => open_row(grid, by > 0 ? 0 : grid.grid_rows.length - 1), 60);
}

function open_row(grid, n) {
	const row = grid.grid_rows[n];
	if (!row) return;
	row.toggle_editable_row(true);
	setTimeout(() => {
		const inputs = [...row.row[0].querySelectorAll(TYPED)].filter(usable);
		// A new line may come with a warehouse in it already, so the writing starts after that.
		const input = (is_blank(grid, row) && inputs.find((el) => !el.value)) || inputs[0];
		input?.focus();
		input?.select?.();
	}, 30);
}

// What a line is about: its item, its account. Without that it is a line that nobody wrote.
const subject = (grid) => (grid.docfields || []).find((df) => df.reqd && ["Link", "Dynamic Link"].includes(df.fieldtype))?.fieldname;
const is_blank = (grid, row) => !!subject(grid) && !row.doc[subject(grid)];

// The line that Enter added goes away again when it stays empty, or ERPNext would ask for its values at saving.
function drop_blank(grid) {
	const row = grid.grid_rows[grid.grid_rows.length - 1];
	if (!row || row.doc.name !== grid.mh_added || !is_blank(grid, row) || grid.grid_rows.length < 2) return;
	grid.mh_added = null;
	row.remove();
}

function in_table(frm, el, row_el, back) {
	const grid = grid_of(frm, el);
	const row = grid?.grid_rows.find((r) => r.wrapper?.[0] === row_el);
	if (!row) return;
	const inputs = [...row.row[0].querySelectorAll(TYPED)].filter(usable);
	const at = inputs.indexOf(el);
	const n = grid.grid_rows.indexOf(row);
	const last = n === grid.grid_rows.length - 1;
	// An empty line at the end says that there are no more, so Enter goes on to what is under the table.
	if (!back && last && !el.value && (at === 0 || el.dataset.fieldname === subject(grid))) {
		step(frm, el, 1);
		return drop_blank(grid);
	}
	const next = inputs[at + (back ? -1 : 1)];
	if (next) {
		next.focus();
		return next.select?.();
	}
	el.blur();
	if (back) return n > 0 ? open_row(grid, n - 1) : step(frm, el, -1);
	// The line is taken first, because a price or a tax that follows from it draws the table again.
	frappe.after_ajax(() => {
		if (last) grid.mh_added = grid.add_new_row(null, null, true)?.name;
		setTimeout(() => open_row(grid, n + 1), 60);
	});
}

function copy_above(frm, e) {
	const el = e.currentTarget;
	const name = el.dataset.fieldname;
	const grid = grid_of(frm, el);
	const row = grid?.grid_rows.find((r) => r.wrapper?.[0].contains(el));
	if (!row || !name) return;
	e.preventDefault();
	const above = grid.grid_rows[grid.grid_rows.indexOf(row) - 1]?.doc[name];
	if (above !== undefined && above !== null && above !== "") frappe.model.set_value(row.doc.doctype, row.doc.name, name, above);
}

// ---- a table that gets the whole page

// Long documents are written in the table, so it can have all the room for a while.
export function offer_bigger(frm) {
	for (const control of frm.layout.wrapper[0].querySelectorAll('.frappe-control[data-fieldtype="Table"]')) {
		const foot = control.querySelector(".grid-footer");
		if (!foot || foot.querySelector(".mh-bigger") || control.closest(".form-grid .form-grid")) continue;
		const place = foot.querySelector(".grid-bulk-actions") || foot;
		$(`<button type="button" class="es-button btn btn-xs btn-default mh-bigger"></button>`).prependTo(place);
		say(control, false);
	}
}
const say = (control, on) => {
	const button = control.querySelector(".mh-bigger");
	if (button) button.innerHTML = `${picture(on ? "smaller" : "bigger")}<span>${on ? __("Back to the document") : __("Enlarge the table")}</span>`;
	button?.setAttribute("aria-pressed", on);
};

function bigger(frm, control) {
	const on = !frm.wrapper.classList.contains("mh-big");
	leave_big(frm);
	if (!on) return control.scrollIntoView({ block: "center" });
	frm.wrapper.classList.add("mh-big");
	for (let el = control; el && el !== frm.wrapper; el = el.parentElement) el.classList.add("mh-big-way");
	say(control, true);
	document.querySelector(".main-section")?.scrollTo(0, 0);
}
export function leave_big(frm) {
	if (!frm.wrapper.classList.contains("mh-big")) return;
	frm.wrapper.classList.remove("mh-big");
	for (const el of frm.wrapper.querySelectorAll(".mh-big-way")) el.classList.remove("mh-big-way");
	for (const el of frm.wrapper.querySelectorAll('.frappe-control[data-fieldtype="Table"]')) say(el, false);
}

// ---- what a closed section holds

// A figure or a number alone says nothing without its name, so only names, choices and dates count.
const PLAIN = ["Link", "Dynamic Link", "Select", "Date"];
// Nobody has to open a section to see what is in it: its line says the first few values.
export function sum_up(frm) {
	for (const section of frm.layout.sections) {
		if (!section.head || !section.df.collapsible) continue;
		const said = new Map();
		for (const { df } of section.fields_list) {
			if (said.size === 3) break;
			if (!PLAIN.includes(df.fieldtype) || df.hidden || df.hidden_due_to_dependency) continue;
			const value = frm.doc[df.fieldname];
			if (value === undefined || value === null || value === "" || value === 0) continue;
			const shown = $("<div>").html(frappe.format(value, df, { only_value: true, inline: true }, frm.doc)).text().trim();
			if (shown && shown.length < 40) said.set(shown, window.__(df.label, null, frm.doctype));
		}
		let line = section.head.find(".mh-sum");
		if (!line.length) line = $('<span class="mh-sum"></span>').appendTo(section.head);
		line.empty().append([...said].map(([text, label]) => $("<bdi></bdi>").text(text).attr("title", label)));
	}
}

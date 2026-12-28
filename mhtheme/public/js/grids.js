import { boot } from "./core";

// ERPNext gives each column of a table a width of its own, and on a laptop the last ones end up behind the edge.
// Where the columns can all be read in the room there is, they share it. Where they cannot, because somebody
// chose many of them, the table scrolls sideways as ERPNext made it.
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
	$(document).on("form-refresh grid-row-render", look);
}

function fit(box) {
	if (!box.offsetWidth || frappe.is_mobile()) return box.classList.remove("mh-fit");
	const row = box.querySelector(".grid-heading-row .data-row");
	if (!row) return;
	const over = () => Math.max(row.offsetWidth, row.scrollWidth) > box.clientWidth + 1;
	box.classList.remove("mh-fit");
	if (!over()) return;
	box.classList.add("mh-fit");
	if (over()) box.classList.remove("mh-fit");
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
	const { setup_visible_columns } = table;
	table.setup_visible_columns = function (...args) {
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

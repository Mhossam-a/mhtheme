// ERPNext gives each column of a table a width of its own, and on a laptop the last ones end up behind the edge.
// Where the columns can all be read in the room there is, they share it. Where they cannot, because somebody
// chose many of them, the table scrolls sideways as ERPNext made it.
export function setup_grids() {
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

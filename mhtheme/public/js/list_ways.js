// Over a list, the states its documents are in and how many there are of each. One press shows only those. ERPNext
// has the same filter in its form of filters, but there nobody sees that three invoices are late.
import { esc, number } from "./core";
import { __ } from "./text";

const MOST = 6;
// What needs somebody comes first. The rest goes by how many there are.
const FIRST = ["Overdue", "Overdue and Discounted", "Draft", "Open", "Unpaid", "Partly Paid"];
const place = (state) => (FIRST.indexOf(state) + 1 || FIRST.length + 1);

const has_states = (list) => list.view === "List" && !list.meta.is_virtual && list.meta.fields.some((f) => f.fieldname === "status" && f.fieldtype === "Select" && !f.hidden_in_list);
const is_state = (f) => f[1] === "status";

export function setup_ways(List) {
	const { after_render } = List.prototype;
	List.prototype.after_render = function (...args) {
		const out = after_render.apply(this, args);
		try {
			if (has_states(this)) show(this);
		} catch (e) {
			console.error(e); // The list itself is there.
		}
		return out;
	};
}

async function show(list) {
	const filters = list.get_filters_for_args();
	const chosen = filters.filter(is_state);
	const others = filters.filter((f) => !is_state(f));
	const asked = (list.mh_ways_asked = {});
	const counts = await frappe.xcall("frappe.desk.listview.get_group_by_count", { doctype: list.doctype, current_filters: JSON.stringify(others), field: "status" }, "GET", { silent: true }).catch(() => null);
	if (asked !== list.mh_ways_asked) return;
	const states = (counts || []).filter((c) => c.name && c.count);
	const one = chosen.length === 1 && chosen[0][2] === "=" ? chosen[0][3] : null;
	if (states.length < 2 && !one) return list.$mh_ways?.remove();
	const all = states.reduce((sum, c) => sum + c.count, 0);
	states.sort((a, b) => place(a.name) - place(b.name) || b.count - a.count);
	let shown = states.slice(0, MOST);
	const here = states.find((c) => c.name === one);
	if (here && !shown.includes(here)) shown = [...shown.slice(0, MOST - 1), here];
	if (!list.$mh_ways?.[0].isConnected) {
		list.$mh_ways = $(`<div class="mh-ways" role="group" aria-label="${__("Show only")}"></div>`).insertBefore(list.page.page_form);
		list.$mh_ways.on("click", "button", (e) => choose(list, e.currentTarget.dataset.state));
	}
	const button = (state, label, count) => `<button type="button" data-state="${esc(state)}" aria-pressed="${state ? state === one : !chosen.length}"><span>${esc(label)}</span><b>${number(count)}</b></button>`;
	const focused = list.$mh_ways[0].contains(document.activeElement) && document.activeElement.dataset.state;
	list.$mh_ways.html(button("", __("All"), all) + shown.map((c) => button(c.name, window.__(c.name, null, list.doctype), c.count)).join(""));
	if (typeof focused === "string") [...list.$mh_ways[0].children].find((el) => el.dataset.state === focused)?.focus();
}

async function choose(list, state) {
	const { filter_area } = list;
	// Both changes at once, or the list would be read twice.
	filter_area.trigger_refresh = false;
	try {
		await filter_area.remove("status");
		if (state) await filter_area.add([[list.doctype, "status", "=", state]], false);
	} finally {
		filter_area.trigger_refresh = true;
	}
	list.start = 0;
	list.refresh();
	list.on_filter_change();
}

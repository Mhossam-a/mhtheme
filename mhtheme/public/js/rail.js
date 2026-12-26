import { boot, esc, icon } from "./core";
import { shape } from "./shapes";
import { area_label } from "./words";
import { area_of, last_area, set_area } from "./area";
import { __ } from "./text";

const SHAPES = { sell: "order", buy: "po", stock: "warehouse", people: "employee", money: "payment" };

export function setup_rail() {
	mount();
	$(document).on("page-change", follow);
	follow();
}

// Version 16 has a dock on the side of every page, so the areas go inside it and take the place of the
// module buttons. Those stay one step away, in "Everything". Version 15 has no dock.
function mount() {
	const button = (key, picture, label) =>
		`<button type="button" data-key="${key}">${picture}<span>${esc(label)}</span></button>`;
	const $rail = $(`<nav class="mh-rail" aria-label="${__("Areas")}">
		${boot.areas.map((a) => button(a.key, shape(SHAPES[a.key]), area_label(a.key))).join("")}
		${button("mine", shape("attendance"), __("My day"))}
		${button("all", icon("search"), __("Find"))}</nav>`).on("click", "button", (e) =>
		frappe.set_route("mh-home", e.currentTarget.dataset.key)
	);
	$rail.appendTo("body");
	if (boot.version < 16) return;
	const wide = window.matchMedia("(min-width: 768px)");
	const place = () => {
		const modules = wide.matches && document.querySelector(".dock .dock-items");
		if (modules) return modules.previousElementSibling === $rail[0] || $rail.insertBefore(modules);
		if ($rail[0].parentElement !== document.body) $rail.appendTo("body");
	};
	place();
	wide.addEventListener("change", place);
	// The dock is drawn a moment after the desk starts, and again when the user changes it.
	new MutationObserver(place).observe(document.body, { childList: true, subtree: true });
}

// Lists, forms and reports take the colour of the area they belong to.
function follow() {
	const [view, screen] = frappe.get_route() || [];
	if (view === "mh-home") return;
	const area = ["List", "Form", "query-report"].includes(view) && area_of(view === "query-report" ? `*${screen}` : screen);
	const key = area ? area.key : last_area() || boot.areas[0]?.key;
	set_area(key || "mine");
	if (!area) $(".mh-rail [data-key]").attr("aria-pressed", false);
}

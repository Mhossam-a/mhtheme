import { boot, esc } from "./core";
import { doctype_icon } from "./shapes";
import { area_label, short } from "./words";
import { area_of } from "./area";
import { __ } from "./text";

// The document types of the area sit above each list, so the next kind of document is one click away.
export function setup_line_on_lists() {
	if (!boot.show_line) return;
	$(document).on("page-change", draw);
	draw();
}

function draw() {
	const [view, doctype] = frappe.get_route() || [];
	if (view !== "List") return;
	const $page = $(frappe.container.page);
	$page.find(".mh-line").remove();
	const area = area_of(doctype);
	if (!area) return;
	const $line = area_line(area, doctype);
	const station = area.stations.find((s) => s.doctypes.includes(doctype));
	if (station) {
		$(`<button type="button">${__("See the flow")}</button>`)
			.on("click", () => frappe.set_route("mh-home", area.key, station.key))
			.appendTo($line);
	}
	$line.prependTo($page.find(".layout-main-section").first());
	$line.find('[aria-current="page"]')[0]?.scrollIntoView({ block: "nearest", inline: "center" });
}

export function area_line(area, doctype) {
	const types = [...new Set([...area.stations.flatMap((s) => s.doctypes), ...area.screens])].filter((d) => !d.startsWith("*"));
	const $line = $(`<nav class="mh-line" aria-label="${esc(area_label(area.key))}"></nav>`);
	for (const type of types) {
		$(`<a href="${esc(frappe.router.make_url(["List", type, "List"]))}" title="${esc(__(type))}" ${type === doctype ? 'aria-current="page"' : ""}>
			${doctype_icon(type)}${esc(short(type))}</a>`)
			.on("click", (e) => {
				if (e.ctrlKey || e.metaKey) return;
				e.preventDefault();
				frappe.set_route("List", type, "List");
			})
			.appendTo($line);
	}
	return $line;
}

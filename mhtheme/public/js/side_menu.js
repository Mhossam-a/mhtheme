// The arrow that closes the side menu and brings it back. It is ERPNext's own, which only shows under the
// pointer, at the foot of the menu. Here it is always in view, on the edge of the menu itself.
import { __ } from "./text";

export function setup_side_menu() {
	const name = () => {
		const { wrapper, sidebar_expanded: open } = frappe.app?.sidebar || {};
		const words = open ? __("Close the menu") : __("Open the menu");
		wrapper?.find(".sidebar-collapse-arrow").attr({ "aria-expanded": String(!!open), "aria-label": words, title: `${words} (Ctrl+/)` });
	};
	$(document).on("sidebar-expand page-change", () => setTimeout(name));
	name();
}

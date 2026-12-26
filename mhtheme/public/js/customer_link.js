import { esc } from "./core";
import { __ } from "./text";

// A link the customer can open without an account, to see how far their order went.
export function setup_customer_link() {
	$(document).on("form-refresh", (e, frm) => {
		if (!may_link(frm)) return;
		frm.page.add_menu_item(__("Follow-up link for the customer"), () => make_link(frm.docname));
	});
}

export const may_link = (frm) => frm.doctype === "Sales Order" && frm.doc.docstatus === 1 && frappe.model.can_email("Sales Order");

export function make_link(name) {
	frappe.confirm(
		__("Anyone who has this link can see the items, quantities and dates of order {0}, without signing in. Create it?", [esc(name)]),
		async () => {
			const { url, days } = await frappe.xcall("mhtheme.order_page.link", { name }, "POST");
			const dialog = new frappe.ui.Dialog({
				title: __("Follow-up link for the customer"),
				fields: [{ fieldtype: "Data", fieldname: "url", label: __("Link"), default: url, read_only: 0 }],
				primary_action_label: __("Copy the link"),
				primary_action: () => {
					frappe.utils.copy_to_clipboard(url);
					dialog.hide();
				},
				secondary_action_label: __("See what they see"),
				secondary_action: () => window.open(url, "_blank", "noopener"),
			});
			dialog.set_df_property("url", "description", __("Works for {0} days.", [days]));
			dialog.show();
		}
	);
}

// Materials rarely move and work rarely ends all at once, so the quantity is asked before the draft is made.
import { number } from "../core";
import { __ } from "../text";
import { open_draft } from "../flow/actions";

const draft = ({ source, purpose }, qty) => open_draft("mhtheme.making.stock_draft", { work_order: source, purpose, qty });

export function ask_quantity(action) {
	const making = action.purpose !== "Manufacture";
	if (action.qty <= 1) return draft(action, action.qty);
	const dialog = new frappe.ui.Dialog({
		title: making ? __("Materials for how many?") : __("How many were made?"),
		size: "small",
		fields: [{ fieldtype: "Float", fieldname: "qty", label: __("Quantity"), default: action.qty, reqd: 1, description: __("Up to {0}", [number(action.qty)]) }],
		primary_action_label: making ? __("Prepare the move") : __("Prepare the record"),
		primary_action({ qty }) {
			if (!(qty > 0)) return;
			dialog.hide();
			draft(action, qty);
		},
	});
	dialog.show();
}

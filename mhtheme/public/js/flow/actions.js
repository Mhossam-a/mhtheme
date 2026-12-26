// What a button on a line does. Each one opens ERPNext's own draft of the next document, so every
// rule, field and script of the site still applies, and nothing is recorded until the person saves it.
import { esc } from "../core";
import { __ } from "../text";
import { open_request } from "../people/request";
import { ask_quantity } from "../making/quantity";

let busy = false;

export async function act(action) {
	if (busy) return;
	busy = true;
	try {
		await run(action);
	} finally {
		busy = false;
	}
}

async function run(action) {
	const { kind } = action;
	if (kind === "review" || kind === "finish") return frappe.set_route("Form", action.doctype, action.name);
	if (kind === "compare") return frappe.set_route("mh-home", "buy", "compare", action.source, action.name);
	if (["slips", "confirm", "payout"].includes(kind)) return frappe.set_route("Form", action.doctype, action.name);
	if (kind === "look") return open_request(action, () => $(document).trigger("mh-changed"));
	if (kind === "look_order") return frappe.set_route("Form", action.doctype, action.name);
	if (kind === "jobs") return frappe.set_route("mh-home", "make", "floor", action.name);
	if (kind === "start_making" || kind === "finish_made") return ask_quantity(action);
	if (kind === "repay") return open_draft(action.method, action.args);
	if (kind === "price") return enter_price(action);
	if (kind === "pay" || kind === "collect") return pay(action);
	return frappe.model.open_mapped_doc({ method: action.method, source_name: action.source });
}

function enter_price({ method, choices }) {
	const open = (choice) => open_draft(method, { source_name: choice.name, for_supplier: choice.supplier });
	if (choices.length === 1) return open(choices[0]);
	const dialog = new frappe.ui.Dialog({ title: __("Which supplier answered?") });
	const $list = $('<div class="mh-choices"></div>').appendTo(dialog.$body);
	for (const choice of choices) {
		$(`<button type="button">${esc(choice.label)}</button>`)
			.on("click", () => {
				dialog.hide();
				open(choice);
			})
			.appendTo($list);
	}
	dialog.show();
}

const pay = ({ doctype, name }) =>
	open_draft("erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry", { dt: doctype, dn: name });

export async function open_draft(method, args) {
	const { message } = await frappe.call({ method, args, freeze: true });
	if (!message) return false;
	const [doc] = frappe.model.sync(message);
	frappe.set_route("Form", doc.doctype, doc.name);
	return true;
}

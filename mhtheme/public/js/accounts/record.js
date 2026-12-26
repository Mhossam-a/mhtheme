// Something happened with money. The person says what, and the entry comes out with its two sides.
import { money } from "../core";
import { picture } from "../icons";
import { __ } from "../text";
import { open_draft } from "../flow/actions";
import { crumb } from "../flow/parts";
import { settle } from "./settle";

const amount = () => ({ fieldname: "amount", fieldtype: "Currency", label: __("Amount"), reqd: 1 });
const date = () => ({ fieldname: "date", fieldtype: "Date", label: __("Date"), reqd: 1, default: frappe.datetime.get_today() });

export class Record {
	constructor($el, flow) {
		Object.assign(this, { $el, flow, title: __("Record money") });
		$el.on("click", "[data-home]", () => frappe.set_route("mh-home", flow.key)).on("click", "[data-kind]", (e) => this[e.currentTarget.dataset.kind]());
	}

	open() {
		const pay = frappe.model.can_create("Payment Entry");
		const journal = frappe.model.can_create("Journal Entry");
		const kinds = [
			pay && ["from_customer", "pay", __("A customer paid us"), __("Choose the customer, then the invoices.")],
			pay && ["to_supplier", "sup", __("We pay a supplier"), __("Choose the supplier, then the invoices.")],
			journal && ["expense", "pi", __("We paid an expense"), __("Rent, fuel, fees or anything without a purchase invoice.")],
			pay && ["transfer", "move", __("We moved money between our accounts"), __("From the cash box to the bank, or from one bank to another.")],
			journal && ["entry", "book", __("Something else"), __("An empty journal entry, for people who know both sides.")],
		].filter(Boolean);
		this.$el.html(`${crumb(this.flow, __("Record money"))}<header class="mh-head"><div><h1>${__("What happened?")}</h1>
			<p>${kinds.length ? __("You get a draft to review. Nothing is recorded until you confirm it.") : __("You do not have permission to record money.")}</p></div></header>
			<div class="mh-kinds">${kinds
				.map(([kind, name, title, text]) => `<button type="button" data-kind="${kind}">${picture(name)}<span><b>${title}</b><span>${text}</span></span></button>`)
				.join("")}</div>`);
	}

	from_customer() {
		this.party("in", "Customer", __("Who paid?"));
	}
	to_supplier() {
		this.party("out", "Supplier", __("Whom do we pay?"));
	}
	party(way, doctype, title) {
		const dialog = new frappe.ui.Dialog({
			title,
			fields: [{ fieldname: "party", fieldtype: "Link", options: doctype, label: window.__(doctype), reqd: 1 }],
			primary_action_label: __("Continue"),
			primary_action: ({ party }) => {
				dialog.hide();
				settle(way, party);
			},
		});
		dialog.show();
	}

	async expense() {
		const places = await this.places();
		if (!places) return;
		this.ask(__("Which expense?"), "mhtheme.accounts.expense_draft", [
			{ fieldname: "account", fieldtype: "Link", options: "Account", label: __("What was it for?"), reqd: 1, get_query: () => ({ filters: { company: places.company, root_type: "Expense", is_group: 0, disabled: 0 } }) },
			amount(),
			{ fieldtype: "Column Break" },
			{ ...places.field, fieldname: "paid_from", label: __("Paid from"), default: places.usual },
			date(),
			{ fieldtype: "Section Break" },
			{ fieldname: "note", fieldtype: "Data", label: __("Note") },
		]);
	}

	async transfer() {
		const places = await this.places();
		if (!places) return;
		if (places.field.options.length < 3) return frappe.show_alert({ message: __("There is only one cash or bank account."), indicator: "gray" });
		this.ask(__("Which accounts?"), "mhtheme.accounts.transfer_draft", [
			{ ...places.field, fieldname: "paid_from", label: __("From", null, "stock"), default: places.usual },
			amount(),
			{ fieldtype: "Column Break" },
			{ ...places.field, fieldname: "paid_to", label: __("To", null, "stock") },
			date(),
		]);
	}

	// There are only a few places where money is kept, so they are all shown, each with what is in it.
	async places() {
		const { company, accounts, usual, currency } = await frappe.xcall("mhtheme.accounts.places");
		if (!accounts.length) {
			frappe.msgprint({ title: __("No cash or bank account yet"), message: __("Add one in the chart of accounts, with the type Cash or Bank.") });
			return null;
		}
		const options = accounts.map((a) => ({ value: a.name, label: `${a.label} (${money(a.own, a.currency || currency)})` }));
		// Nothing is chosen for the person unless it is the only one or the company's usual one.
		options.unshift({ value: "", label: "" });
		return { company, usual: accounts.length === 1 ? accounts[0].name : usual, field: { fieldtype: "Select", options, reqd: 1 } };
	}

	entry() {
		frappe.new_doc("Journal Entry");
	}

	ask(title, method, fields) {
		const dialog = new frappe.ui.Dialog({
			title,
			fields,
			primary_action_label: __("Continue"),
			primary_action: async (values) => {
				// The dialog stays when the server says what is wrong, so nothing has to be typed twice.
				if (await open_draft(method, values).catch(() => false)) dialog.hide();
			},
		});
		dialog.show();
	}
}

// Money looks the same wherever it stands. ERPNext shows the symbol beside an amount that is only read, leaves it out
// where the amount is written, and puts the letters of the currency in every name instead. Here the symbol stands in
// the box as well, and the names stay short while the whole document is in the money of the company.
const FROM = ["currency", "paid_from_account_currency", "paid_to_account_currency", "party_account_currency", "price_list_currency", "account_currency"];

const own_currency = (doc) => frappe.get_doc(":Company", doc?.company)?.default_currency;
const symbol_of = (currency) => (frappe.boot.sysdefaults?.hide_currency_symbol === "Yes" ? "" : frappe.model.get_value(":Currency", currency, "symbol") || currency || "");

export function setup_money() {
	names();
	boxes();
}

function names() {
	const Form = frappe.ui.form.Form;
	const { set_currency_labels } = Form.prototype;
	Form.prototype.set_currency_labels = function (fields, currency, table) {
		const own = own_currency(this.doc);
		// Two currencies in one document have to be told apart by name.
		const one = own && currency === own && symbol_of(own) && FROM.every((f) => !this.doc[f] || this.doc[f] === own) && !(this.doc.accounts || []).some((r) => r.account_currency && r.account_currency !== own);
		return set_currency_labels.call(this, fields, one ? "" : currency, table);
	};
}

function boxes() {
	const Currency = frappe.ui.form.ControlCurrency;
	const { format_for_input } = Currency.prototype;
	Currency.prototype.format_for_input = function (value) {
		const out = format_for_input.call(this, value);
		// The box is drawn from the value; the symbol is only painted on it and is never part of what is written.
		const box = this.$input?.[0]?.parentElement;
		if (box) {
			const symbol = this.df.fieldtype === "Currency" && (!this.grid || out !== "") ? symbol_of(frappe.meta.get_field_currency(this.df, this.get_doc())) : "";
			if (symbol) box.setAttribute("data-mh-money", symbol);
			else box.removeAttribute("data-mh-money");
			// On the side where the same amount has it when it is only read.
			box.classList.toggle("mh-money-after", !!frappe.model.get_value(":Currency", frappe.meta.get_field_currency(this.df, this.get_doc()), "symbol_on_right"));
		}
		return out;
	};
}

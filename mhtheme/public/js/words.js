// Arabic counts in four ways: one, two, a few and many. The "many" context lets a translation tell the
// last two apart. English reads the same in both.
import { __ } from "./text";

const pick = (n, one, two, few, many) => (n === 1 ? one() : n === 2 ? two() : n <= 10 ? few() : many());

export const late_by = (n) =>
	pick(
		n,
		() => __("One day late"),
		() => __("Two days late"),
		() => __("{0} days late", [n]),
		() => __("{0} days late", [n], "many")
	);

export const requests = (n) =>
	pick(
		n,
		() => __("One request"),
		() => __("Two requests"),
		() => __("{0} requests", [n]),
		() => __("{0} requests", [n], "many")
	);

export const documents = (n) =>
	pick(
		n,
		() => __("One document"),
		() => __("Two documents"),
		() => __("{0} documents", [n]),
		() => __("{0} documents", [n], "many")
	);

export const others = (n) => n === 2 ? __("Two others") : (n <= 10 ? __("{0} others", [n]) : __("{0} others", [n], "many"));

// A short name for a station or a document type. "Payment Entry" is not what people call a payment.
export const short = (name) => __(name);

const LABELS = {
	sell: () => __("Selling"),
	buy: () => __("Buying"),
	stock: () => __("Stock"),
	people: () => __("People"),
	money: () => __("Money"),
};
export const area_label = (key) => LABELS[key]();

// What a button does, named after the document it makes.
const STEPS = {
	Quotation: () => __("Make the quotation"),
	"Sales Order": () => __("Turn into an order"),
	"Delivery Note": () => __("Prepare the delivery"),
	"Sales Invoice": () => __("Make the invoice"),
	"Purchase Order": () => __("Make the order"),
	"Purchase Receipt": () => __("Record the arrival"),
	"Purchase Invoice": () => __("Record the bill"),
	"Bank Reconciliation Tool": () => __("Match with the bank"),
};
export function next_label({ doctype, next }) {
	if (next.doctype === "Stock Entry") return doctype === "Stock Entry" ? __("Record the arrival") : __("Start preparing");
	if (next.doctype !== "Payment Entry") return STEPS[next.doctype]();
	return doctype === "Sales Invoice" ? __("Record the payment") : __("Pay the supplier");
}

// Written out in the language of the user, with the digits ERPNext uses everywhere else.
export function date_text(utc, format) {
	const lang = (frappe.boot.lang || "en").split("-")[0];
	return new Intl.DateTimeFormat(`${lang}-u-nu-latn-ca-gregory`, { ...format, timeZone: "UTC" }).format(new Date(utc));
}

// Opens ERPNext's own draft of the next document. Nothing is recorded until the user saves it.
export async function do_next({ doctype, name, next }) {
	if (!next) return frappe.set_route("Form", doctype, name);
	if (next.method) return frappe.model.open_mapped_doc({ method: next.method, source_name: name });
	if (next.doctype !== "Payment Entry") return frappe.set_route("Form", next.doctype);
	const { message } = await frappe.call({
		method: "erpnext.accounts.doctype.payment_entry.payment_entry.get_payment_entry",
		args: { dt: doctype, dn: name },
		freeze: true,
	});
	const [doc] = frappe.model.sync(message);
	frappe.set_route("Form", doc.doctype, doc.name);
}

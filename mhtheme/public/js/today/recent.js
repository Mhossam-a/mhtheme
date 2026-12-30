// The documents this person opened last. They are kept in this browser, under the user's name, because
// ERPNext remembers them only until the page is loaded again.
const MOST = 8;
const key = () => `mhtheme-recent:${frappe.boot.sitename}:${frappe.session.user}`;

export function recent() {
	try {
		return JSON.parse(localStorage.getItem(key()) || "[]").filter((r) => r.doctype && r.name && frappe.model.can_read(r.doctype));
	} catch {
		return [];
	}
}

const keep = (rows) => {
	try {
		localStorage.setItem(key(), JSON.stringify(rows.slice(0, MOST)));
	} catch {
		// A browser that keeps nothing only loses this list.
	}
};

export function remember_opened() {
	$(document).on("form-refresh", (e, frm) => {
		if (!frm?.doc || frm.is_new() || frm.meta.issingle || frm.meta.istable) return;
		const { doctype, doc } = frm;
		const title = strip_html(String(doc[frm.meta.title_field] || doc.name));
		keep([{ doctype, name: doc.name, title, at: Date.now() }, ...recent().filter((r) => r.doctype !== doctype || r.name !== doc.name)]);
	});
}

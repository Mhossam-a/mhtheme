// The modules that have pages of their own. Each one describes itself in its folder (buying/, selling/, stock/, accounts/, people/),
// and everything in this folder works from that description.
//
//   key       the part of the address: mh-home/<key>, and what a line says it belongs to
//   module    ERPNext's name of the module
//   workspace ERPNext's own first page of it, when that has another name
//   api       the Python file that reads it
//   on        whether this user has any part in it
//   steps     the way a piece of work goes, first to last
//   lines     what reads the steps of one document. Without it, forms have no steps at the top.
//   reports_from  what lists the permitted reports, when that is not <api>.reports
//   starts    documents that start from a page here instead of an empty form
//   doctypes  the documents of those steps, with what a person fills in on each
const flows = [];

export const add_flow = (flow) => flows.push(flow);
export const flow_of_key = (key) => flows.find((f) => f.key === key && f.on);
export const flow_of_module = (module) => flows.find((f) => f.module === module && f.on);
export const flow_of_doctype = (doctype) => flows.find((f) => doctype in f.doctypes && f.on);
// A payment belongs to selling or to buying by who it is from or to. Any other payment is one of accounts.
export const flow_of_form = (frm) =>
	frm.doctype === "Payment Entry" ? flows.find((f) => f.on && f.party_type && f.party_type === frm.doc.party_type) || flow_of_doctype(frm.doctype) : flow_of_doctype(frm.doctype);
export const all_doctypes = () => [...new Set(flows.filter((f) => f.on).flatMap((f) => Object.keys(f.doctypes)))];
export const any_flow = () => flows.some((f) => f.on);
export const start_page = (doctype) => {
	const flow = flows.find((f) => f.on && f.starts?.[doctype]);
	return flow && ["mh-home", flow.key, flow.starts[doctype]];
};

// Where someone starts whose first module is only one of the framework: in the app that has most of their work.
export function home_module() {
	const mine = flows.filter((f) => f.on && frappe.boot.module_sidebars?.[f.module]);
	const app = (f) => frappe.boot.module_sidebars[f.module].app;
	const share = (f) => mine.filter((m) => app(m) === app(f)).length;
	return [...mine].sort((a, b) => share(b) - share(a))[0]?.module;
}

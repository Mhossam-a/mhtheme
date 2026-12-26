// The modules that have pages of their own. Each one describes itself in its folder (buying/, selling/),
// and everything in this folder works from that description.
//
//   key       the part of the address: mh-home/<key>, and what a line says it belongs to
//   module    ERPNext's name of the module
//   api       the Python file that reads it
//   on        whether this user has any part in it
//   steps     the way a piece of work goes, first to last
//   doctypes  the documents of those steps, with what a person fills in on each
const flows = [];

export const add_flow = (flow) => flows.push(flow);
export const flow_of_key = (key) => flows.find((f) => f.key === key && f.on);
export const flow_of_module = (module) => flows.find((f) => f.module === module && f.on);
export const flow_of_doctype = (doctype) => flows.find((f) => doctype in f.doctypes && f.on);
// A payment belongs to selling or to buying by who it is from or to. Any other payment is neither.
export const flow_of_form = (frm) =>
	frm.doctype === "Payment Entry" ? flows.find((f) => f.on && f.party_type === frm.doc.party_type) : flow_of_doctype(frm.doctype);
export const first_flow = () => flows.find((f) => f.on);
export const starts_with = (doctype) => flows.find((f) => f.on && f.goods.doctype === doctype);

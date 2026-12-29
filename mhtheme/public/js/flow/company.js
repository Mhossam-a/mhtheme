// A draft that goes to another company. ERPNext then leaves the accounts, warehouses and cost centers of the
// first company on it, and only refuses them when it is submitted. Here they leave with the company: each one
// becomes what the new company has in its place, or is emptied, and the form says which. Nothing else is
// touched, and nothing on a document that is submitted.
import { boot, esc, many_companies } from "../core";
import { __ } from "../text";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const is_draft = (frm) => frm.doc?.docstatus === 0 && !!frm.doc.company && !!frm.fields_dict.company;

export function setup_company() {
	if (!many_companies()) return;
	const { trigger } = frappe.ui.form.ScriptManager.prototype;
	frappe.ui.form.ScriptManager.prototype.trigger = function (event, doctype, name) {
		const { frm } = this;
		const of_document = !doctype || doctype === frm.doctype;
		if (event === "company" && of_document) look(frm);
		const out = trigger.apply(this, arguments);
		// Saving waits until the draft belongs to one company.
		if (event === "validate" && of_document && frm.mh_moving) return Promise.resolve(out).then(() => frm.mh_moving);
		return out;
	};
	$(document).on("form-refresh", (e, frm) => {
		if (frm.mh_moved && frm.mh_moved.name !== frm.docname) clear(frm);
		if (!is_draft(frm)) return;
		// Another app may change the company without telling the form.
		const { name, company } = frm.mh_company || {};
		if (name === frm.docname ? company !== frm.doc.company : frm.is_new()) look(frm);
		frm.mh_company = { name: frm.docname, company: frm.doc.company };
	});
	follow_default();
}

function look(frm) {
	if (!is_draft(frm)) return;
	const asked = (frm.mh_look = {});
	// Before ERPNext changes it.
	frm.mh_money ??= frm.doc.currency || "";
	frm.mh_moving ||= move(frm).catch(() => {}).finally(() => {
		frm.mh_moving = frm.mh_money = null;
		// It changed once more just as the last look ended.
		if (frm.mh_seen !== frm.mh_look && asked !== frm.mh_look) look(frm);
	});
}

// ERPNext answers a change of company with changes of its own, one after the other.
async function settle() {
	for (let quiet = 0, i = 0; quiet < 2 && i < 60; i++) {
		await wait(120);
		quiet = frappe.request.ajax_count ? 0 : quiet + 1;
	}
}

async function move(frm) {
	const { docname } = frm;
	const done = new Map();
	// What it sets can bring in one more, such as the warehouse of the document that goes to every row.
	for (let i = 0, last; i < 4; i++) {
		const asked = (frm.mh_seen = frm.mh_look);
		await settle();
		if (frm.docname !== docname || !is_draft(frm)) return;
		if (asked !== frm.mh_look) {
			i--;
			continue;
		}
		const { company } = frm.doc;
		frm.mh_company = { name: docname, company };
		const values = values_of(frm);
		const names = {};
		for (const v of values) (names[v.doctype] ||= new Set()).add(v.value);
		const key = `${company}|${values.map((v) => `${v.row.name}.${v.df.fieldname}=${v.value}`).join("|")}`;
		if (!values.length || key === last) break;
		last = key;
		const { found, cost_center } = await frappe.xcall("mhtheme.company.strangers", { company, values: Object.fromEntries(Object.entries(names).map(([k, v]) => [k, [...v]])) });
		if (frm.docname !== docname || frm.doc.company !== company || !found) break;
		for (const { row, df, doctype, value } of values) {
			if (!(value in (found[doctype] || {})) || row[df.fieldname] !== value) continue;
			// ERPNext puts the company's own cost center on every row as well.
			const instead = found[doctype][value] || (doctype === "Cost Center" && row !== frm.doc && cost_center) || "";
			await frappe.model.set_value(row.doctype, row.name, df.fieldname, instead);
			const label = window.__(df.label, null, row.doctype);
			const place = `${row === frm.doc ? "" : row.parentfield}.${df.fieldname}.${value}`;
			if (!done.has(place)) done.set(place, { label, value, instead });
		}
	}
	// ERPNext keeps the figures of the prices as they are, whatever the money.
	const money = frm.mh_money && frm.doc.currency && frm.mh_money !== frm.doc.currency && (frm.doc.items || []).some((r) => flt(r.rate));
	if (done.size || money) tell(frm, [...done.values()], money && frm.mh_money);
}

function values_of(frm) {
	const out = [];
	const read = (row) => {
		for (const df of frappe.meta.get_docfields(row.doctype, row.name)) {
			if (df.fieldtype === "Link" && boot.owned.includes(df.options) && row[df.fieldname]) out.push({ row, df, doctype: df.options, value: row[df.fieldname] });
			else if (frappe.model.table_fields.includes(df.fieldtype) && row === frm.doc) (row[df.fieldname] || []).forEach(read);
		}
	};
	read(frm.doc);
	return out;
}

function clear(frm) {
	frm.mh_moved?.$el.remove();
	frm.mh_moved = null;
}

function tell(frm, changes, money) {
	clear(frm);
	// The same change in the document and in its rows is one thing to read.
	const lines = [...new Map(changes.map((c) => [`${c.label}|${c.value}|${c.instead}`, c])).values()];
	const name = (value) => `<bdi>${esc(value)}</bdi>`;
	const $el = $(`<section class="mh-moved" role="status">
		<header><b>${__("The company is now {0}", [name(frm.doc.company)])}</b><button type="button" class="btn btn-default btn-xs">${__("Got it")}</button></header>
		${money ? `<p class="is-money">${__("The currency was {0} and is now {1}. The prices kept the same figures, so check them.", [name(money), name(frm.doc.currency)])}</p>` : ""}
		${lines.length ? `<p>${__("These belonged to the other company, so they were replaced. Check them before you save.")}</p>` : ""}
		${lines.length ? `<ul>${lines.map((c) => `<li><span>${esc(c.label)}</span><strong class="${c.instead ? "" : "is-empty"}">${c.instead ? name(c.instead) : __("Emptied")}</strong><small>${__("It was {0}", [name(c.value)])}</small></li>`).join("")}</ul>` : ""}
	</section>`);
	$el.find("button").on("click", () => clear(frm));
	$el.prependTo(frm.layout.wrapper);
	frm.mh_moved = { $el, name: frm.docname };
}

// The boards and "Today" show the company the user works in. When that changes, here or in another window,
// what they show is read again.
function follow_default() {
	let company = frappe.defaults.get_user_default("Company");
	const set = (now) => {
		if (!now || now === company) return;
		company = now;
		$(document).trigger("mh-company");
		$(document).trigger("mh-changed");
	};
	const { set_user_default_local } = frappe.defaults;
	frappe.defaults.set_user_default_local = function (key, value) {
		set_user_default_local.apply(this, arguments);
		if (["company", "Company"].includes(key)) set(value);
	};
	let asked = 0;
	const ask = async () => {
		if (document.hidden || Date.now() - asked < 5000) return;
		asked = Date.now();
		const now = await frappe.xcall("mhtheme.company.now").catch(() => null);
		if (now && now !== company) frappe.defaults.set_user_default_local("company", now);
	};
	window.addEventListener("focus", ask);
}

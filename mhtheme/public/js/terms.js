import { boot } from "./core";

// Some words reach the page already translated, such as the heads of a report. They are matched by the
// Arabic that ERPNext gave them. A word that stands for two different things is left as it came.
const known = new Map();
const plural = new Set();

export function use_better_terms() {
	const words = (frappe._messages ||= {});
	for (const [word, ours] of Object.entries(boot.terms || {})) {
		const theirs = words[word];
		if (!theirs || theirs === ours) continue;
		if (!known.has(theirs)) known.set(theirs, []);
		known.get(theirs).push([word, ours]);
	}
	// ERPNext's Arabic has one word for "Asset" and "Assets". The head of a column names one of them.
	for (const [word, theirs] of Object.entries(words)) {
		if (known.get(theirs)?.some(([listed]) => word === `${listed}s`)) plural.add(theirs);
	}
	Object.assign(words, boot.terms);
	translate_steps();
}

// The first steps of a module reach the page in the words the server had for them, or in English.
function translate_steps() {
	const { onboarding } = frappe.widget?.widget_factory || {};
	const set_title = onboarding?.prototype.set_title;
	if (!set_title) return;
	onboarding.prototype.set_title = function (...args) {
		if (this.title) this.title = better(this.title);
		for (const step of this.steps || []) {
			for (const part of ["title", "description", "action_label"]) if (step[part]) step[part] = better(step[part].trim());
		}
		return set_title.apply(this, args);
	};
}

// ERPNext calls both "Amount" and "Quantity" the same in Arabic. What kind of number it is decides.
const KIND = { Currency: /amount|total|price|value/i, Float: /qty|quantity/i, Int: /qty|quantity/i };

export function better(text, fieldtype) {
	const [, name, code] = /^(.+?)(\s\([A-Z]{3}\))$/.exec(text || "") || [];
	if (name) return better(name, fieldtype) + code;
	if (!fieldtype && plural.has(text)) return text;
	const found = known.get(text);
	if (!found) return boot.terms?.[text] || text;
	const fitting = fieldtype && KIND[fieldtype] ? found.filter(([word]) => KIND[fieldtype].test(word)) : [];
	const ours = new Set((fitting.length ? fitting : found).map(([, word]) => word));
	return ours.size === 1 ? [...ours][0] : text;
}

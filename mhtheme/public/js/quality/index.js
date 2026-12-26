// Quality: inspections of goods, and what is done about what went wrong.
import { boot, esc, number } from "../core";
import { short_date } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { QualityHome } from "./home";

const inspection = {
	table: "readings",
	task: ["inspection_type", "reference_type", "reference_name", "item_code", "sample_size", "quality_inspection_template", "readings", "status", "remarks"],
	total: ({ doc }) => [esc(doc.item_name || doc.item_code || "") || __("Inspection"), doc.docstatus === 1 || !doc.__islocal ? esc(window.__(doc.status || "")) : __("Not checked yet")],
	rows: ({ doc }) => {
		const bad = (doc.readings || []).filter((r) => r.status === "Rejected").length;
		return [[__("To check"), number((doc.readings || []).filter((r) => r.specification).length)], ...(bad ? [[__("Did not pass"), number(bad), true]] : []), ...(doc.reference_name ? [[__("Checked for"), `<span class="mh-code">${esc(doc.reference_name)}</span>`]] : [])];
	},
	submit: () => __("Confirm the inspection"),
	after: ({ doc }) => (doc.status === "Rejected" ? __("The goods did not pass. Their document says so when someone confirms it.") : __("The goods can then be received or sent.")),
	facts: {
		key: (frm) => frm.docname,
		ask: async () => ({}),
		hints: (frm, row) => {
			if (!row.specification) return [];
			if (cint(row.numeric) && (flt(row.min_value) || flt(row.max_value))) return [{ field: "specification", text: __("{0} to {1}", [number(row.min_value), number(row.max_value)]) }];
			return row.value ? [{ field: "specification", text: __("Should be: {0}", [esc(row.value)]) }] : [];
		},
	},
};

const problem = {
	task: ["subject", "procedure", "status", "details", "corrective_action", "preventive_action"],
	total: ({ doc }) => [__("Problem"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [...(doc.procedure ? [[__("Procedure"), esc(doc.procedure)]] : []), ...(doc.full_name ? [[__("In charge"), esc(doc.full_name)]] : [])],
};

const action = {
	table: "resolutions",
	task: ["corrective_preventive", "date", "goal", "procedure", "resolutions"],
	total: ({ doc }) => [__("Action"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [[__("Steps"), number((doc.resolutions || []).length)], ...(doc.date ? [[__("Since"), short_date(doc.date)]] : [])],
};

const review = {
	table: "reviews",
	task: ["goal", "date", "reviews", "additional_information"],
	total: ({ doc }) => [__("Review"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [[__("Targets"), number((doc.reviews || []).length)], ...(doc.date ? [[__("When"), short_date(doc.date)]] : [])],
};

add_flow({
	key: "quality",
	module: "Quality",
	api: "mhtheme.quality",
	on: !!boot.quality,
	title: () => __("Quality"),
	steps: [],
	sources: [],
	views: { "": QualityHome, reports: Reports },
	doctypes: { "Quality Inspection": inspection, "Non Conformance": problem, "Quality Action": action, "Quality Review": review },
	reports_title: () => __("Quality reports"),
	reports: () => [[__("Inspections"), { "Quality Inspection Summary": __("What passed the inspection, and what did not?") }], [__("Goals"), { Review: __("Do we reach our quality goals?") }]],
});

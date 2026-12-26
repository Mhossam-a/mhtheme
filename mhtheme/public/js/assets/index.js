// Assets: where each thing is, who has it, and whether it works.
import { boot, esc, money, number } from "../core";
import { short_date, days_to } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { AssetsHome } from "./home";

const currency = (frm) => frappe.get_doc(":Company", frm.doc.company)?.default_currency;
const cash = (frm, value) => money(flt(value), currency(frm));

const asset = {
	task: ["item_code", "asset_name", "asset_category", "location", "custodian", "purchase_date", "available_for_use_date", "net_purchase_amount", "asset_quantity", "asset_type", "calculate_depreciation"],
	shows: ({ doc }) => ["purchase_receipt", "purchase_invoice"].filter((f) => doc[f]),
	total: (frm) => [frm.doc.docstatus === 1 ? __("Worth now") : __("Price"), cash(frm, frm.doc.docstatus === 1 && flt(frm.doc.value_after_depreciation) ? frm.doc.value_after_depreciation : frm.doc.net_purchase_amount)],
	rows: (frm) => [
		...(frm.doc.location ? [[__("Location"), esc(frm.doc.location)]] : []),
		...(frm.doc.docstatus === 1 && flt(frm.doc.value_after_depreciation) && flt(frm.doc.value_after_depreciation) < flt(frm.doc.net_purchase_amount) ? [[__("Price"), cash(frm, frm.doc.net_purchase_amount)]] : []),
		...(frm.doc.available_for_use_date ? [[__("Used since"), short_date(frm.doc.available_for_use_date)]] : []),
	],
	submit: () => __("Confirm the asset"),
	after: ({ doc }) => (doc.calculate_depreciation ? __("Its depreciation is then posted on time.") : __("It then shows with the company's assets.")),
};

const movement = {
	table: "assets",
	task: ["purpose", "transaction_date", "assets"],
	total: ({ doc }) => [__("To move"), number((doc.assets || []).filter((r) => r.asset).length)],
	rows: ({ doc }) => {
		const [r] = doc.assets || [];
		if (!r) return [];
		return [r.source_location && [__("From"), esc(r.source_location)], r.target_location && [__("To"), esc(r.target_location)]].filter(Boolean);
	},
	submit: () => __("Confirm the move"),
	after: () => __("The place and the person then change on the asset."),
};

const repair = {
	task: ["asset", "failure_date", "repair_status", "completion_date", "description", "actions_performed"],
	shows: ({ doc }) => (doc.repair_status === "Completed" ? ["invoices", "stock_items", "capitalize_repair_cost"] : []),
	total: ({ doc }) => [esc(doc.asset_name || __("Repair")), esc(window.__(doc.repair_status || "Pending"))],
	rows: (frm) => [
		...(frm.doc.failure_date ? [[__("Broken since"), short_date(frm.doc.failure_date)]] : []),
		...(flt(frm.doc.total_repair_cost) ? [[__("Cost"), cash(frm, frm.doc.total_repair_cost)]] : []),
	],
	submit: () => __("Confirm the repair"),
	after: ({ doc }) => (doc.repair_status === "Completed" ? __("The asset is then back in use.") : __("When it is fixed, change the status and confirm.")),
};

const plan = {
	table: "asset_maintenance_tasks",
	task: ["asset_name", "maintenance_team", "asset_maintenance_tasks"],
	total: ({ doc }) => [__("Services"), number((doc.asset_maintenance_tasks || []).filter((r) => r.maintenance_task).length)],
	rows: ({ doc }) => {
		const next = (doc.asset_maintenance_tasks || []).map((r) => r.next_due_date).filter(Boolean).sort()[0];
		return next ? [[__("Next one"), short_date(next), days_to(next) < 0]] : [];
	},
};

const log = {
	task: ["asset_maintenance", "task", "due_date", "maintenance_status", "completion_date", "actions_performed"],
	total: ({ doc }) => [esc(doc.task_name || __("Service")), esc(window.__(doc.maintenance_status || "Planned"))],
	rows: ({ doc }) => (doc.due_date ? [[__("Due"), short_date(doc.due_date), doc.docstatus === 0 && days_to(doc.due_date) < 0]] : []),
	submit: () => __("Confirm the service"),
	after: () => __("The next one is then planned."),
};

add_flow({
	key: "assets",
	module: "Assets",
	api: "mhtheme.assets",
	on: !!boot.assets,
	title: () => __("Assets"),
	steps: [],
	sources: [],
	views: { "": AssetsHome, reports: Reports },
	doctypes: { Asset: asset, "Asset Movement": movement, "Asset Repair": repair, "Asset Maintenance": plan, "Asset Maintenance Log": log },
	reports_title: () => __("Asset reports"),
	reports: () => [
		[__("What we own"), { "Fixed Asset Register": __("What do we own, and what is it worth?"), "Asset Activity": __("What happened to each asset?"), "Asset Maintenance": __("What was serviced, and what is next?") }],
		[__("Depreciation"), { "Asset Depreciations and Balances": __("How did the value of each kind change?"), "Asset Depreciation Ledger": __("What was posted for each asset?") }],
	],
});

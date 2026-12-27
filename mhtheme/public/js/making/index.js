// Manufacturing: from the work order to what comes out of the workshop. How it works on the screen is in flow/.
import { boot, esc, money, number } from "../core";
import { late_orders, ready_orders, short_date } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { Floor } from "./floor";
import { MakeHome } from "./home";

const units = (qty, uom) => `${number(qty)} ${esc(__(uom || ""))}`;
const materials = (frm) => (frm.doc.required_items || []).filter((r) => r.item_code);
const left_to_take = (r) => Math.max(flt(r.required_qty) - flt(r.transferred_qty) + flt(r.returned_qty), 0);
const lacking = (frm) => (frm.doc.docstatus < 2 ? materials(frm).filter((r) => r.source_warehouse && left_to_take(r) > flt(r.available_qty_at_source_warehouse) + 0.001) : []);

const work_order = {
	step: "plan",
	table: "required_items",
	task: ["production_item", "bom_no", "qty", "planned_start_date", "expected_delivery_date", "source_warehouse", "wip_warehouse", "fg_warehouse", "required_items", "operations"],
	shows: ({ doc }) => ["sales_order", "project"].filter((f) => doc[f]),
	needs: ({ doc }) => ["fg_warehouse", ...(doc.skip_transfer ? [] : ["wip_warehouse"])],
	total: ({ doc }) => [doc.item_name || doc.production_item ? esc(doc.item_name || doc.production_item) : __("Work order"), units(doc.qty, doc.stock_uom)],
	rows(frm) {
		const { doc } = frm;
		const short = lacking(frm).length;
		return [
			[__("Materials"), number(materials(frm).length)],
			...(short ? [[__("Not enough in stock"), number(short), true]] : []),
			...(doc.operations?.length ? [[__("Operations"), number(doc.operations.length)]] : []),
			...(doc.docstatus === 1 ? [[__("Made so far"), number(doc.produced_qty)]] : []),
			...(flt(doc.process_loss_qty) ? [[__("Spoiled"), number(doc.process_loss_qty)]] : []),
			...(doc.planned_start_date ? [[__("Starts"), short_date(doc.planned_start_date)]] : []),
			...(doc.expected_delivery_date ? [[__("Needed by"), short_date(doc.expected_delivery_date)]] : []),
		];
	},
	submit: () => __("Confirm the work order"),
	after: ({ doc }) => (doc.operations?.length ? __("Its jobs then show in the workshop.") : __("Then the materials can move to the workshop.")),
	facts: {
		key: (frm) => frm.docname,
		ask: async () => ({}),
		hints(frm, row) {
			if (!row.item_code || !row.source_warehouse) return [];
			const have = flt(row.available_qty_at_source_warehouse);
			return [{ field: "required_qty", text: have > 0 ? __("{0} in stock", [number(have)]) : __("Not in stock"), late: have < left_to_take(row) - 0.001 }];
		},
	},
};

const job_card = {
	step: "work",
	task: ["job_card_dashboard", "work_order", "operation", "workstation", "for_quantity", "employee", "time_logs", "items", "quality_inspection"],
	total: ({ doc }) => [esc(window.__(doc.operation || __("Job"))), units(doc.for_quantity, doc.stock_uom)],
	rows: ({ doc }) => [
		...(doc.item_name || doc.production_item ? [[__("For"), esc(doc.item_name || doc.production_item)]] : []),
		...(doc.workstation ? [[__("Place"), esc(doc.workstation)]] : []),
		[__("Good"), number(doc.total_completed_qty)],
		...(flt(doc.process_loss_qty) ? [[__("Spoiled"), number(doc.process_loss_qty), true]] : []),
		...(flt(doc.total_time_in_mins) ? [[__("Time"), __("{0} minutes", [number(doc.total_time_in_mins)])]] : []),
	],
	submit: () => __("Confirm the job"),
	after: () => __("The next job of the order can then start."),
	side: ({ doc }) => (doc.docstatus === 0 ? [{ label: __("Open it in the workshop"), run: () => frappe.set_route("mh-home", "make", "floor", doc.work_order) }] : []),
};

const bom = {
	task: ["item", "quantity", "items", "with_operations"],
	shows: ({ doc }) => (doc.with_operations ? ["operations", "routing", "transfer_material_against"] : []),
	total: ({ doc }) => [__("Cost of one"), money(flt(doc.total_cost) / (flt(doc.quantity) || 1), doc.currency)],
	rows: ({ doc }) => [
		[__("Materials"), number((doc.items || []).filter((r) => r.item_code).length)],
		[__("Cost of the materials"), money(flt(doc.raw_material_cost), doc.currency)],
		...(doc.with_operations ? [[__("Cost of the work"), money(flt(doc.operating_cost), doc.currency)]] : []),
		[__("Quantity it makes"), units(doc.quantity, doc.uom)],
	],
	submit: () => __("Confirm the bill of materials"),
	after: () => __("Work orders can use it then. To change it later, ERPNext makes a new version."),
	side: ({ doc }) =>
		doc.docstatus === 1 && doc.is_active && frappe.model.can_create("Work Order")
			? [{ label: __("Make a work order"), main: true, run: () => frappe.new_doc("Work Order", { production_item: doc.item, bom_no: doc.name }) }]
			: [],
};

add_flow({
	key: "make",
	module: "Manufacturing",
	api: "mhtheme.making",
	lines: "mhtheme.making.lines",
	on: !!boot.making,
	title: () => __("Manufacturing"),
	steps: ["plan", "materials", "work", "output"],
	step_name: (step) => ({ plan: __("Work order"), materials: __("Materials"), work: __("Jobs"), output: __("Output") }[step]),
	path_label: () => __("Steps of this work order"),
	finished: () => __("This work order is finished."),
	part: (done, of, key) => (key === "materials" ? __("For {0} of {1}", [done, of]) : key === "work" ? __("{0} of {1} jobs", [done, of]) : __("{0} of {1} made", [done, of])),
	sources: [],
	views: { "": MakeHome, floor: Floor, reports: Reports },
	doctypes: { "Work Order": work_order, "Job Card": job_card, BOM: bom },
	board: {
		amount: (line) => units(line.qty, line.uom),
		words: {
			none: () => __("No open work orders"),
			late: late_orders,
			on_time: (lines) => {
				const ready = lines.filter((l) => l.current === "materials" && l.steps.materials.stock === "all").length;
				return ready ? ready_orders(ready) : __("Production is on time");
			},
			hint: () => __("Where each work order is, and what holds it."),
			empty_hint: () => __("Work orders show here from the start until the last piece is made."),
			where: () => __("First say what your product is made of. That is its bill of materials, and work orders are made from it."),
			find: () => __("Find a product, a customer or a number"),
			who_and_items: () => __("Product"),
			amount: () => __("Quantity"),
			nobody: () => __("No product yet"),
			no_match: () => __("No work order matches."),
		},
		start: () => ({ BOM: __("New bill of materials"), "Work Order": __("New work order") }),
		start_empty: () => ({ BOM: __("New bill of materials") }),
	},
	reports_title: () => __("Production reports"),
	reports: () => [
		[
			__("Before the work"),
			{
				"Production Planning Report": __("What does each open order need, and is it there?"),
				"BOM Stock Analysis": __("How many can we make from what is in stock?"),
				"Work Order Stock Report": __("Which work orders have their materials?"),
				"BOM Explorer": __("What is a product made of, down to the last part?"),
			},
		],
		[
			__("In the workshop"),
			{
				"Work Order Summary": __("How far is each work order?"),
				"Job Card Summary": __("What was done at each place?"),
				"Downtime Analysis": __("Which machines stopped, and why?"),
				"BOM Operations Time": __("How long should each operation take?"),
			},
		],
		[
			__("After the work"),
			{
				"Work Order Consumed Materials": __("Which materials were used?"),
				"BOM Variance Report": __("Did we use more than planned?"),
				"Process Loss Report": __("How much was spoiled?"),
				"Quality Inspection Summary": __("What passed the inspection, and what did not?"),
				"Production Analytics": __("How does production change over time?"),
			},
		],
	],
});

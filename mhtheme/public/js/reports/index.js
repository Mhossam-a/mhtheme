import { __ } from "../text";
import { fix_direction } from "./direction";
import { fold_filters, setup_filter_bar } from "./filters";
import { RowList } from "./list";
import { on_screen } from "./columns";
import { draw_totals } from "./totals";
import { better } from "../terms";
import { watch_slides } from "../slides";

// The page every report opens on. ERPNext still runs the report and still draws its table: the theme only
// labels the filters, puts the totals first, and changes how a column looks. What is printed or exported
// comes from ERPNext's own columns, which stay as they are.
const phone = () => window.matchMedia("(max-width: 767px)").matches;

export function setup_reports() {
	when_loaded("QueryReport", patch);
	when_loaded("ReportView", patch_builder);
}

// These classes load with the first report, so they are changed at the moment they arrive.
function when_loaded(name, change) {
	let kind = frappe.views[name];
	if (kind) return change(kind);
	Object.defineProperty(frappe.views, name, {
		configurable: true,
		enumerable: true,
		get: () => kind,
		set(value) {
			Object.defineProperty(frappe.views, name, { value: (kind = value), writable: true, configurable: true, enumerable: true });
			change(kind);
		},
	});
}

// A list shown as a report gives every column the same narrow place, which cuts names and numbers in
// half. A width that someone has set stays.
const WIDTHS = { Link: 190, "Dynamic Link": 190, Data: 180, Currency: 140, Datetime: 160, Date: 110 };
function patch_builder(ReportView) {
	const build = ReportView.prototype.build_column;
	if (!build) return;
	ReportView.prototype.build_column = function (...args) {
		const column = build.apply(this, args);
		if (column && !column.width) column.width = column.docfield?.fieldname === "name" ? 190 : WIDTHS[column.docfield?.fieldtype] || null;
		return column;
	};
}

function patch(QueryReport) {
	const own = QueryReport.prototype;
	const after = (name, then) => {
		const base = own[name];
		if (!base) return;
		own[name] = function (...args) {
			const result = base.apply(this, args);
			// A dashboard borrows this class for its filters only. It has no table and no page of its own.
			if (this.$report) guard(() => then.call(this, ...args));
			return result;
		};
	};

	after("setup_filters", function () {
		this.page.main.addClass("mh-report");
		setup_filter_bar(this);
	});

	const chart = own.render_chart;
	own.render_chart = function (options) {
		if (this.$report) guard(() => (options = for_module(options)));
		if (this.$report && options?.type === "percentage") options = { ...options, height: 84 };
		const result = chart.call(this, options);
		if (this.$report) guard(() => this.$chart.toggle(has_figures(options)));
		return result;
	};

	const render = own.render_datatable;
	own.render_datatable = function () {
		if (!this.$report) return render.call(this);
		const columns = this.columns;
		guard(() => {
			this.columns = on_screen(this);
			this.$report[0].style.setProperty("--mh-table-height", `${room(this)}px`);
		});
		try {
			render.call(this);
		} finally {
			this.columns = columns;
		}
		guard(() => fix_direction(this.datatable));
	};

	const refresh = own.refresh;
	own.refresh = function (...args) {
		if (this.$report) guard(() => fold_filters(this));
		const done = refresh.apply(this, args);
		if (!this.$report) return done;
		return Promise.resolve(done).then((result) => {
			guard(() => arrange(this));
			return result;
		});
	};

	after("toggle_report", function (shown) {
		if (!shown) this.page.main.find(".mh-rep-totals, .mh-rep-tools, .mh-rows").remove();
	});
}

// Nothing the theme adds may stand between a person and the report.
function guard(run) {
	try {
		run();
	} catch (error) {
		console.error("mhtheme: reports", error);
	}
}

// ERPNext names plain colours, or its old ones by number. These are the same roles in the theme's colours.
const slot = (n) => `var(--chart-categorical-${n})`;
const COLOURS = {
	red: slot(9), "#fc4f51": slot(9), "#ff5858": slot(9),
	green: slot(3), "#28a745": slot(3), "#5e64ff": slot(1), "#7575ff": slot(1), "#7cd6fd": slot(3), "#78d6ff": slot(3),
	blue: slot(7), orange: slot(2), yellow: slot(2), "#ffa00a": slot(2),
};

// How old a debt is runs from not due to very old, so it is one colour that gets darker, and not five that say nothing.
function ages({ type, data }) {
	const labels = data?.labels || [];
	if (type !== "percentage" || labels.length < 3 || !labels.every((label) => /^\s*(<\s*0|\d+\s*-\s*\S+)\s*$/.test(label))) return null;
	const from = (label) => (/</.test(label) ? -1 : parseInt(label, 10));
	const order = labels.map(from).sort((a, b) => a - b);
	return labels.map((label) => `var(--chart-sequential-${Math.max(1, 9 - Math.round((order.indexOf(from(label)) * 8) / (order.length - 1)))})`);
}

function for_module(options) {
	const named = (color) => COLOURS[String(color).toLowerCase()] || color;
	const data = options.data || {};
	const datasets = (data.datasets || []).map((set) => ({ ...set, name: set.name && better(set.name), ...(set.color ? { color: named(set.color) } : {}) }));
	return {
		...options,
		// A line through one point is no line. The balance sheet of a single year came out empty.
		type: options.type === "line" && data.labels?.length === 1 ? "bar" : options.type,
		data: { ...data, labels: data.labels?.map((label) => (typeof label === "string" ? better(label) : label)), datasets },
		...(ages(options) ? { colors: ages(options) } : options.colors ? { colors: options.colors.map(named) } : {}),
		height: 230,
	};
}

const has_figures = (options) => {
	const sets = options?.data?.datasets;
	return !sets || sets.some((set) => (set.values || []).some((value) => flt(value)));
};

// The table ends where the window ends, and stays tall enough to read when much stands above it.
function room(report) {
	const above = [report.$chart, report.$summary, report.$report_message, report.page.page_form].filter((part) => part?.is(":visible"));
	const top = Math.max(0, ...above.map((part) => part[0].getBoundingClientRect().bottom));
	return Math.max(440, window.innerHeight - top - 190);
}

function arrange(report) {
	const main = report.page.main;
	main.removeClass("mh-as-list").find(".mh-rep-totals, .mh-rep-tools, .mh-rows").remove();
	const has_rows = !!report.data?.length && !!report.raw_data?.result?.length && report.$report.is(":visible");
	report.$summary.find(".summary-label").each((i, label) => (label.textContent = better(label.textContent)));
	if (has_rows) draw_totals(report);
	const figures = report.$summary.is(":visible") || main.find(".mh-rep-totals").length;
	// Shares of one sum are one bar, which needs a line and not a square beside the figures.
	const slim = report.chart_options?.type === "percentage" && report.$chart.is(":visible");
	main.toggleClass("mh-rep-slim", slim).toggleClass("mh-rep-both", !slim && !!figures && report.$chart.is(":visible"));
	report.$message.find("div").first().toggleClass("mh-rep-empty", !has_rows);
	if (!has_rows) return;
	draw_tools(report);
	watch_slides(main[0]);
}

function draw_tools(report) {
	const hidden = report.mh_hidden || [];
	const as_list = phone() && report.mh_view !== "table";
	const count = report.data.length - (report.raw_data.add_total_row ? 1 : 0);
	const names = hidden.map((column) => column.mh_name || strip_html(column.name || column.label || "")).join(frappe.utils.is_rtl() ? "، " : ", ");
	const $tools = $(`<div class="mh-rep-tools">
		<span>${count === 1 ? __("One row") : count === 2 ? __("Two rows") : __("{0} rows", [count], count > 10 ? "many" : "")}</span>
		${hidden.length || report.mh_all ? `<button type="button" class="mh-link" data-columns aria-pressed="${!!report.mh_all}"></button>` : ""}
		<span class="mh-rep-view" role="group" aria-label="${__("How the rows are shown")}">
			<button type="button" data-view="list" aria-pressed="${as_list}">${__("List")}</button><button type="button" data-view="table" aria-pressed="${!as_list}">${__("Table")}</button>
		</span></div>`);
	const $columns = $tools.find("[data-columns]");
	if (report.mh_all) $columns.text(__("Show fewer columns"));
	else if (hidden.length) $columns.text(hidden.length === 1 ? __("Show one hidden column") : hidden.length === 2 ? __("Show two hidden columns") : __("Show {0} hidden columns", [hidden.length], hidden.length > 10 ? "many" : "")).attr("title", names);
	$columns.on("click", () => {
		report.mh_all = !report.mh_all;
		report.datatable?.destroy();
		report.datatable = null;
		report.render_datatable();
		arrange(report);
	});
	$tools.on("click", "[data-view]", (e) => {
		report.mh_view = e.currentTarget.dataset.view;
		arrange(report);
		// The table was drawn while it was hidden, without a width.
		if (report.mh_view === "table") report.datatable?.setDimensions();
	});
	$tools.insertBefore(report.$report);
	report.page.main.toggleClass("mh-as-list", as_list);
	if (as_list) new RowList(report).$el.insertBefore(report.$report);
}

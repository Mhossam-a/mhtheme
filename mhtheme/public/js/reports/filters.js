import { __ } from "../text";

// A report comes with up to 27 filters, and their names go away as soon as they hold a value. Here each one
// keeps its name, and only those that matter for the question stay in sight. The controls are ERPNext's own.
const AT_LEAST = 5;
const DATES = ["Date", "DateRange", "Datetime"];

const usable = (filter) => !filter.df.hidden && !filter.df.hidden_due_to_dependency;
const value_of = (filter) => {
	const value = filter.get_value?.();
	return Array.isArray(value) ? (value.length ? value : "") : value;
};
const changed = (filter) => {
	const value = value_of(filter);
	const first = filter.df.default;
	if (filter.df.fieldtype === "Check") return cint(value) !== cint(first);
	return !!value && String(value) !== String(first ?? "");
};

export function setup_filter_bar(report) {
	const $form = report.page.page_form;
	report.mh_open_filters = false;
	$form.find(".mh-fold-filters, .mh-period").remove();

	// The General Ledger folds its own filters, but in Arabic it counts them from the wrong side and shows one.
	if (report.$collapse_button) {
		report.$collapse_button.remove();
		report.$collapse_button = null;
		report.check_filter_area?.css("display", "");
		for (const filter of report.filters) $(filter.wrapper).removeClass("hidden").css({ display: "", alignItems: "", gap: "" });
	}

	for (const filter of report.filters) {
		if (filter.df.fieldtype === "Check" || !filter.df.label) continue;
		const label = window.__(filter.df.label, null, filter.df.parent);
		$(filter.wrapper).children(".mh-filter-name").remove();
		$(filter.wrapper).addClass("mh-filter").prepend(`<span class="mh-filter-name" aria-hidden="true">${frappe.utils.escape_html(label)}</span>`);
		filter.$input?.attr("aria-label", label);
		if (filter.$input?.is("input")) filter.$input.attr("placeholder", filter.df.reqd ? "" : __("All"));
	}
	period(report);
	$form.find(".multiselect-list .status-text .text-extra-muted").text(__("All"));

	$(`<button type="button" class="mh-fold-filters" aria-expanded="false"></button>`)
		.on("click", () => {
			report.mh_open_filters = !report.mh_open_filters;
			fold_filters(report);
		})
		.appendTo($form);
	fold_filters(report);
}

export function fold_filters(report) {
	const filters = (report.filters || []).filter(usable);
	const keep = new Set(filters.filter((f) => f.df.reqd || changed(f) || DATES.includes(f.df.fieldtype) || f.df.fieldname === "company"));
	for (const filter of filters) {
		// The choice of a period takes one place of its own.
		if (keep.size >= AT_LEAST - (pair(report) ? 1 : 0)) break;
		if (filter.df.fieldtype !== "Check") keep.add(filter);
	}
	const rest = filters.filter((f) => !keep.has(f));
	const open = report.mh_open_filters || rest.length < 2;
	for (const filter of report.filters || []) $(filter.wrapper).toggleClass("mh-folded", !open && rest.includes(filter));
	const $button = report.page.page_form.find(".mh-fold-filters");
	$button.toggle(rest.length > 1).attr("aria-expanded", open);
	$button.text(open ? __("Fewer filters") : __("More filters ({0})", [rest.length]));
	report.page.page_form.find(".mh-period select").val(current(report) || "");
}

// ---- the period in one choice
const PERIODS = {
	month: () => [frappe.datetime.month_start(), frappe.datetime.month_end()],
	last_month: () => {
		const start = frappe.datetime.add_months(frappe.datetime.month_start(), -1);
		return [start, frappe.datetime.add_days(frappe.datetime.month_start(), -1)];
	},
	quarter: () => [frappe.datetime.quarter_start(), frappe.datetime.quarter_end()],
	year: () => [frappe.datetime.year_start(), frappe.datetime.year_end()],
	last_year: () => {
		const year = cint(frappe.datetime.get_today().slice(0, 4)) - 1;
		return [`${year}-01-01`, `${year}-12-31`];
	},
};

const pair = (report) => {
	const [from, to] = ["from_date", "to_date"].map((name) => (report.filters || []).find((f) => f.df.fieldname === name && f.df.fieldtype === "Date"));
	return from && to && usable(from) && usable(to) ? [from, to] : null;
};

function current(report) {
	const dates = pair(report)?.map((filter) => filter.get_value());
	return dates && Object.keys(PERIODS).find((key) => PERIODS[key]().join() === dates.join());
}

function period(report) {
	const dates = pair(report);
	if (!dates) return;
	const names = {
		month: __("This month"),
		last_month: __("Last month"),
		quarter: __("This quarter"),
		year: __("This year"),
		last_year: __("Last year"),
	};
	const options = Object.entries(names).map(([key, name]) => `<option value="${key}">${name}</option>`);
	const $period = $(`<label class="mh-filter mh-period"><span class="mh-filter-name">${__("Period")}</span>
		<select class="form-control input-xs"><option value="" disabled hidden>${__("From and to dates")}</option>${options.join("")}</select></label>`);
	$period.find("select").on("change", (e) => {
		const [from, to] = PERIODS[e.target.value]();
		report.set_filter_value({ from_date: from, to_date: to });
	});
	$period.insertBefore(dates[0].wrapper);
}

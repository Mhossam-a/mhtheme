// The documents of people, arranged around what is asked and who answers it.
import { esc, money, number } from "../core";
import { short_date } from "../words";
import { __ } from "../text";
import { leave_days, send, span } from "./request";

// Whoever may answer gets both answers in the card. The rest read whom it waits for.
const asks = {
	key: (frm) => (frm.is_new() ? null : `${frm.docname}|${frm.doc.modified}`),
	ask: (frm) => frappe.xcall("mhtheme.people.look", { doctype: frm.doctype, name: frm.docname }),
	hints: () => [],
};
const look_of = (frm) => (frm.doc.docstatus === 0 && !frm.is_dirty() && frm.mh_facts?.name === frm.docname ? frm.mh_facts : null);

function answers(frm) {
	const r = look_of(frm);
	if (!r?.answer) return [];
	const reply = (agree) => async () => {
		await send(r, agree);
		frm.reload_doc();
	};
	return [{ label: __("Agree"), main: true, run: reply(true) }, ...(r.refuse ? [{ label: __("Refuse"), run: reply(false) }] : [])];
}
const waits_for = (field) => (frm) => {
	const r = look_of(frm);
	if (!r || r.answer) return "";
	const who = frm.doc[field] && (frappe.user_info(frm.doc[field]).fullname || frm.doc[field]);
	return who ? __("Waiting for {0} to answer.", [esc(who)]) : __("Waiting for an answer.");
};
const person = ({ doc }) => [__("Employee"), esc(doc.employee_name || doc.employee || "")];
const request = { facts: asks, side: answers, answered: true };

const leave = {
	...request,
	step: "leave",
	task: ["employee", "leave_type", "from_date", "to_date", "half_day", "half_day_date", "description", "leave_approver"],
	total: ({ doc }) => [__("How long"), doc.total_leave_days ? leave_days(flt(doc.total_leave_days)) : "–"],
	rows(frm) {
		const { doc } = frm;
		const r = look_of(frm);
		const rows = [person(frm)];
		if (doc.from_date) rows.push([__("When"), span(doc.from_date, doc.to_date || doc.from_date)]);
		const balance = r?.balance ? r.balance.left : doc.leave_type && doc.docstatus === 0 ? flt(doc.leave_balance) : null;
		if (balance !== null && doc.employee) {
			rows.push([__("Balance now"), number(balance)]);
			if (flt(doc.total_leave_days)) rows.push([__("Balance after it"), number(balance - doc.total_leave_days), balance < doc.total_leave_days]);
		}
		if (doc.docstatus === 1) rows.push([__("Answer"), doc.status === "Approved" ? __("Agreed") : __("Refused"), doc.status !== "Approved"]);
		if (r?.away) rows.push([__("Also away then"), r.away.length ? r.away.map((a) => esc(a.who)).join("<br>") : __("Nobody")]);
		return rows;
	},
	status: waits_for("leave_approver"),
};

const correction = {
	...request,
	task: ["employee", "from_date", "to_date", "half_day", "half_day_date", "reason", "explanation", "shift"],
	total: ({ doc }) => [__("Attendance correction"), doc.from_date ? span(doc.from_date, doc.to_date || doc.from_date) : "–"],
	rows: (frm) => [person(frm), ...(frm.doc.reason ? [[__("Reason"), esc(window.__(frm.doc.reason))]] : [])],
	status: waits_for(),
};

const shift = {
	...request,
	task: ["employee", "shift_type", "from_date", "to_date", "approver"],
	total: ({ doc }) => [__("Shift change"), esc(doc.shift_type || "–")],
	rows: (frm) => [person(frm), ...(frm.doc.from_date ? [[__("When"), span(frm.doc.from_date, frm.doc.to_date)]] : [])],
	status: waits_for("approver"),
};

const attendance = {
	task: ["employee", "status", "attendance_date", "leave_type", "shift", "late_entry", "early_exit"],
	total: ({ doc }) => [__("Attendance"), esc(window.__(doc.status || "–"))],
	rows: (frm) => [person(frm), ...(frm.doc.attendance_date ? [[__("Day"), short_date(frm.doc.attendance_date)]] : []), ...(flt(frm.doc.working_hours) ? [[__("Hours"), number(frm.doc.working_hours)]] : [])],
	submit: () => __("Confirm the attendance"),
	after: () => __("The day then shows as marked."),
};

const claim = {
	...request,
	step: "agree",
	task: ["employee", "expense_approver", "expenses", "advances", "is_paid", "payable_account"],
	shows: ({ doc }) => (doc.is_paid ? ["mode_of_payment", "bank_or_cash_account"] : []),
	total: ({ doc }) => [__("Total"), money(doc.docstatus === 1 ? flt(doc.grand_total) : flt(doc.total_claimed_amount), doc.currency)],
	rows(frm) {
		const { doc } = frm;
		const rows = [person(frm), [__("Expenses"), number((doc.expenses || []).filter((r) => r.expense_type).length)]];
		if (flt(doc.total_advance_amount)) rows.push([__("Taken from the advance"), money(doc.total_advance_amount, doc.currency)]);
		if (flt(doc.total_amount_reimbursed)) rows.push([__("Paid back"), money(doc.total_amount_reimbursed, doc.currency)]);
		if (doc.docstatus === 1 && doc.approval_status === "Rejected") rows.push([__("Answer"), __("Refused"), true]);
		return rows;
	},
	status: waits_for("expense_approver"),
};

const advance = {
	...request,
	step: "agree",
	task: ["employee", "purpose", "advance_amount", "mode_of_payment", "advance_account"],
	total: ({ doc }) => [__("Advance"), money(flt(doc.advance_amount), doc.currency)],
	rows(frm) {
		const { doc } = frm;
		const rows = [person(frm)];
		if (flt(doc.paid_amount)) {
			const left = flt(doc.paid_amount) - flt(doc.claimed_amount) - flt(doc.return_amount);
			rows.push([__("Paid"), money(doc.paid_amount, doc.currency)], [__("Not accounted for yet"), money(left, doc.currency)]);
		}
		if (doc.docstatus === 0 && flt(doc.pending_amount)) rows.push([__("Older advances still open"), money(doc.pending_amount, doc.currency), true]);
		return rows;
	},
	status: waits_for(),
};

export const leave_forms = { "Leave Application": leave };
export const attendance_forms = { Attendance: attendance, "Attendance Request": correction, "Shift Request": shift };
export const expense_forms = { "Expense Claim": claim, "Employee Advance": advance };

// ---- payroll

// Frappe HR puts the next step in a button of its own at the top. The card offers the same button in plain words.
const RUN = {
	"Get Employees": () => __("Get the employees"),
	"Create Overtime Slips": () => __("Make the overtime slips"),
	"Submit Overtime Slips": () => __("Confirm the overtime slips"),
	"Create Salary Slips": () => __("Make the salary slips"),
	"Submit Salary Slip": () => __("Confirm the salary slips"),
	"Make Bank Entry": () => __("Pay the salaries"),
	"Release Withheld Salaries": () => __("Pay the salaries that were held"),
};

const run = {
	step: "slips",
	follows_buttons: true,
	task: ["start_date", "end_date", "posting_date", "employees", "payroll_payable_account", "department"],
	shows: ({ doc }) => [...(doc.docstatus === 1 ? ["payment_account"] : []), ...(doc.error_message ? ["error_message"] : [])],
	total: ({ doc }) => [__("Payroll of"), doc.start_date ? short_date(doc.start_date, { month: "long" }) : "–"],
	rows(frm) {
		const { doc, mh_line } = frm;
		const rows = [[__("Employees"), number((doc.employees || []).filter((e) => e.employee).length)]];
		if (mh_line?.amount) rows.push([__("To be paid"), money(mh_line.amount, mh_line.currency)]);
		if (mh_line?.confirmed) rows.push([__("Slips confirmed"), __("{0} of {1}", [number(mh_line.confirmed), number(mh_line.people)])]);
		return rows;
	},
	status: ({ doc }) => (doc.status === "Queued" ? __("The slips are being made. This page updates by itself.") : ""),
	submit: () => RUN["Create Salary Slips"](),
	after: () => __("One draft slip for each employee. Nothing is paid yet."),
	side(frm) {
		const has_people = frm.doc.employees?.some((e) => e.employee);
		return Object.entries(RUN)
			.map(([name, label]) => ({ $button: frm.custom_buttons?.[window.__(name)], label: label(), name }))
			.filter(({ $button }) => $button?.length)
			.map(({ label, name }) => ({ label, main: name !== "Get Employees" || !has_people, run: () => frm.custom_buttons[window.__(name)]?.trigger("click") }));
	},
	// Slips are made in the background, so nothing on the document itself says that they are there.
	source: ({ doc }) => (doc.__islocal ? null : ["Payroll Entry", doc.name]),
};

const slip = {
	step: "confirm",
	task: ["employee", "start_date", "end_date", "payment_days", "leave_without_pay", "absent_days", "earnings", "deductions"],
	total: ({ doc }) => [__("To be paid"), money(flt(doc.rounded_total) || flt(doc.net_pay), doc.currency)],
	rows(frm) {
		const { doc } = frm;
		const rows = [person(frm), [__("Earned"), money(flt(doc.gross_pay), doc.currency)]];
		if (flt(doc.total_deduction)) rows.push([__("Taken off"), money(doc.total_deduction, doc.currency)]);
		if (flt(doc.payment_days) < flt(doc.total_working_days)) rows.push([__("Paid days"), __("{0} of {1}", [number(doc.payment_days), number(doc.total_working_days)])]);
		return rows;
	},
	source: ({ doc }) => doc.payroll_entry && ["Payroll Entry", doc.payroll_entry],
	submit: () => __("Confirm the slip"),
	after: () => __("The employee can then see it."),
};

const salary = {
	task: ["employee", "salary_structure", "from_date", "base", "variable", "income_tax_slab"],
	total: ({ doc }) => [__("Base salary"), money(flt(doc.base), doc.currency)],
	rows: (frm) => [person(frm), ...(frm.doc.from_date ? [[__("Starts on"), short_date(frm.doc.from_date)]] : [])],
	source: () => null,
	submit: () => __("Confirm the salary"),
	after: () => __("The next payroll uses it."),
};

const extra = {
	task: ["employee", "salary_component", "amount", "payroll_date", "is_recurring", "from_date", "to_date", "overwrite_salary_structure_amount"],
	total: ({ doc }) => [doc.type === "Deduction" ? __("Taken off") : __("Amount"), money(flt(doc.amount), doc.currency)],
	rows: (frm) => [person(frm), ...(frm.doc.salary_component ? [[__("For what"), esc(window.__(frm.doc.salary_component))]] : [])],
	source: () => null,
	submit: () => __("Confirm the amount"),
	after: () => __("It then goes into the slip of that month."),
};

export const payroll_forms = { "Payroll Entry": run, "Salary Slip": slip, "Salary Structure Assignment": salary, "Additional Salary": extra };

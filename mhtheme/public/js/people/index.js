// People. Frappe HR splits its work over several modules, and five of them are used every week: the people
// themselves, leave, attendance, expenses and payroll. The others open as Frappe HR ships them.
import { boot, number } from "../core";
import { __ } from "../text";
import { Board } from "../flow/board";
import { money_back } from "../flow/payment";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { Attendance, Leaves } from "./calendar";
import { attendance_forms, expense_forms, leave_forms, payroll_forms } from "./forms";
import { PeopleHome } from "./home";
import { Me } from "./me";
import { Payroll } from "./payroll";

const LEAVE_REPORTS = () => ({
	"Employee Leave Balance": __("How many days does each one have left?"),
	"Employee Leave Balance Summary": __("How much of each kind of leave is left?"),
	"Leave Ledger": __("When was leave given, and when was it taken?"),
});
const ATTENDANCE_REPORTS = () => ({
	"Monthly Attendance Sheet": __("Who was here on each day of the month?"),
	"Shift Attendance": __("Who came late or left early?"),
	"Employees working on a holiday": __("Who worked on a day off?"),
	"Employee Hours Utilization Based On Timesheet": __("Where do the working hours go?"),
});

add_flow({
	key: "people",
	module: "HR Setup",
	api: "mhtheme.people",
	on: !!boot.people,
	title: () => __("People"),
	steps: [],
	views: { "": PeopleHome, me: Me, reports: Reports },
	doctypes: {},
	reports_title: () => __("Reports about people"),
	reports: () => [
		[
			__("The employees"),
			{
				"Employee Information": __("Who works here, and how do I reach them?"),
				"Employee Analytics": __("How many are we in each department?"),
				"Employee Birthday": __("Whose birthday is this month?"),
				"Employee Exits": __("Who left, and what is still open with them?"),
			},
		],
		[__("Leave"), LEAVE_REPORTS()],
		[__("Attendance"), ATTENDANCE_REPORTS()],
	],
});

add_flow({
	key: "leaves",
	module: "Leaves",
	api: "mhtheme.people",
	on: !!boot.people,
	title: () => __("Leave"),
	steps: [],
	views: { "": Leaves, reports: Reports },
	doctypes: leave_forms,
	reports_title: () => __("Leave reports"),
	reports: () => [[__("Leave"), LEAVE_REPORTS()]],
});

add_flow({
	key: "attendance",
	module: "Shift & Attendance",
	api: "mhtheme.people",
	on: !!boot.attendance,
	title: () => __("Attendance"),
	steps: [],
	views: { "": Attendance, reports: Reports },
	doctypes: attendance_forms,
	reports_title: () => __("Attendance reports"),
	reports: () => [[__("Attendance"), ATTENDANCE_REPORTS()]],
});

add_flow({
	key: "expenses",
	module: "Expenses",
	api: "mhtheme.pay",
	lines: "mhtheme.pay.claim_lines",
	on: !!boot.expenses,
	party_type: "Employee",
	payment: money_back,
	title: () => __("Expenses"),
	steps: ["claim", "agree", "pay"],
	step_name: (step) => ({ claim: __("Request"), agree: __("Answer"), pay: __("Payment to the employee") }[step]),
	path_label: () => __("Steps of this claim"),
	finished: () => __("Nothing is left to do here."),
	sources: [],
	views: { "": Board, reports: Reports },
	doctypes: expense_forms,
	board: {
		words: {
			none: () => __("No open claims"),
			on_time: (lines) => {
				const at = (step) => lines.filter((l) => l.current === step).length;
				return __("To answer: {0}. To pay: {1}.", [number(at("agree")), number(at("pay"))]);
			},
			hint: () => __("What employees paid for the company, and advances they asked for."),
			empty_hint: () => __("A claim shows here until its employee has the money back."),
			where: () => __("Did someone pay from their own pocket? Make a claim. Do they need money first? Ask for an advance."),
			find: () => __("Find an employee, an expense or a number"),
			who_and_items: () => __("Employee and expenses"),
			nobody: () => __("No employee yet"),
			no_match: () => __("No claim matches."),
		},
		start: () => ({ "Employee Advance": __("Ask for an advance"), "Expense Claim": __("Claim expenses") }),
		start_empty: () => ({ "Expense Claim": __("Claim expenses"), "Employee Advance": __("Ask for an advance") }),
	},
	reports_title: () => __("Expense reports"),
	reports: () => [
		[
			__("Expenses"),
			{
				"Unpaid Expense Claim": __("Which claims are not paid yet?"),
				"Employee Advance Summary": __("Who took an advance, and what is left of it?"),
				"Vehicle Expenses": __("What does each car cost us?"),
				"General Ledger": __("What happened on an account, entry by entry?"),
			},
		],
	],
});

add_flow({
	key: "payroll",
	module: "Payroll",
	api: "mhtheme.pay",
	reports_from: "mhtheme.pay.payroll_reports",
	lines: "mhtheme.pay.run_lines",
	on: !!boot.payroll,
	title: () => __("Payroll"),
	steps: ["slips", "confirm", "pay"],
	step_name: (step) => ({ slips: __("Make the slips"), confirm: __("Confirm them"), pay: __("Pay", null, "salaries") }[step]),
	path_label: () => __("Steps of this payroll"),
	finished: () => __("This payroll is finished."),
	sources: [],
	views: { "": Payroll, reports: Reports },
	doctypes: payroll_forms,
	reports_title: () => __("Payroll reports"),
	reports: () => [
		[
			__("Each month"),
			{
				"Salary Register": __("What did each one get, line by line?"),
				"Bank Remittance": __("What does the bank need to pay the salaries?"),
				"Salary Payments Based On Payment Mode": __("How much goes by bank, and how much in cash?"),
				"Income Tax Deductions": __("How much tax did we take off?"),
			},
		],
		[
			__("Each year"),
			{
				"Employee CTC Break-up": __("What does each one cost in a year?"),
				"Income Tax Computation": __("How is the tax of each one worked out?"),
				"General Ledger": __("What happened on an account, entry by entry?"),
			},
		],
	],
});

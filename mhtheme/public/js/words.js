// Arabic counts in four ways: one, two, a few and many. The "many" context lets a translation tell the
// last two apart. English reads the same in both.
import { number } from "./core";
import { __ } from "./text";

export const pick = (n, one, two, few, many) => (n === 1 ? one() : n === 2 ? two() : n <= 10 ? few() : many());

export const late_by = (n) =>
	pick(
		n,
		() => __("1 day late"),
		() => __("Two days late"),
		() => __("{0} days late", [n]),
		() => __("{0} days late", [n], "many")
	);

export const in_days = (n) =>
	n === 0
		? __("Today")
		: n === 1
		? __("Tomorrow")
		: pick(
				n,
				() => "",
				() => __("In two days"),
				() => __("In {0} days", [n]),
				() => __("In {0} days", [n], "many")
		  );

export const days = (n) =>
	pick(
		n,
		() => __("1 day"),
		() => __("Two days"),
		() => __("{0} days", [n]),
		() => __("{0} days", [n], "many")
	);

export const late_purchases = (n) =>
	pick(
		n,
		() => __("One purchase is late"),
		() => __("Two purchases are late"),
		() => __("{0} purchases are late", [n]),
		() => __("{0} purchases are late", [n], "many")
	);

export const late_sales = (n) =>
	pick(
		n,
		() => __("One sale is late"),
		() => __("Two sales are late"),
		() => __("{0} sales are late", [n]),
		() => __("{0} sales are late", [n], "many")
	);

export const late_moves = (n) =>
	pick(
		n,
		() => __("One movement is late"),
		() => __("Two movements are late"),
		() => __("{0} movements are late", [n]),
		() => __("{0} movements are late", [n], "many")
	);

export const late_orders = (n) =>
	pick(
		n,
		() => __("One work order is late"),
		() => __("Two work orders are late"),
		() => __("{0} work orders are late", [n]),
		() => __("{0} work orders are late", [n], "many")
	);

export const ready_orders = (n) =>
	pick(
		n,
		() => __("One work order can start now"),
		() => __("Two work orders can start now"),
		() => __("{0} work orders can start now", [n]),
		() => __("{0} work orders can start now", [n], "many")
	);

export const running_jobs = (n) =>
	pick(
		n,
		() => __("One job is running"),
		() => __("Two jobs are running"),
		() => __("{0} jobs are running", [n]),
		() => __("{0} jobs are running", [n], "many")
	);

export const missing_materials = (n) =>
	pick(
		n,
		() => __("1 material missing"),
		() => __("Two materials missing"),
		() => __("{0} materials missing", [n]),
		() => __("{0} materials missing", [n], "many")
	);

export const late_projects = (n) =>
	pick(
		n,
		() => __("One project is late"),
		() => __("Two projects are late"),
		() => __("{0} projects are late", [n]),
		() => __("{0} projects are late", [n], "many")
	);

export const late_tasks = (n) =>
	pick(
		n,
		() => __("One task is late"),
		() => __("Two tasks are late"),
		() => __("{0} tasks are late", [n]),
		() => __("{0} tasks are late", [n], "many")
	);

export const open_tasks = (n) =>
	pick(
		n,
		() => __("You have one task"),
		() => __("You have two tasks"),
		() => __("{0} tasks are yours", [n]),
		() => __("{0} tasks are yours", [n], "many")
	);

// Arabic says "1.5 hour", so parts of an hour count as many.
export const hours = (n) =>
	pick(
		n % 1 ? 11 : n,
		() => __("One hour"),
		() => __("Two hours"),
		() => __("{0} hours", [number(n)]),
		() => __("{0} hours", [number(n)], "many")
	);

export const assets_to_see = (n) =>
	pick(
		n,
		() => __("One thing needs a hand"),
		() => __("Two things need a hand"),
		() => __("{0} things need a hand", [n]),
		() => __("{0} things need a hand", [n], "many")
	);

export const things = (n) =>
	pick(
		n,
		() => __("One thing"),
		() => __("Two things"),
		() => __("{0} things", [n]),
		() => __("{0} things", [n], "many")
	);

export const waiting_customers = (n) =>
	pick(
		n,
		() => __("One customer waits for an answer"),
		() => __("Two customers wait for an answer"),
		() => __("{0} customers wait for an answer", [n]),
		() => __("{0} customers wait for an answer", [n], "many")
	);

export const inspections = (n) =>
	pick(
		n,
		() => __("One inspection to do"),
		() => __("Two inspections to do"),
		() => __("{0} inspections to do", [n]),
		() => __("{0} inspections to do", [n], "many")
	);

export const problems_open = (n) =>
	pick(
		n,
		() => __("One problem is open"),
		() => __("Two problems are open"),
		() => __("{0} problems are open", [n]),
		() => __("{0} problems are open", [n], "many")
	);

const minutes = (n) =>
	pick(
		n,
		() => __("One minute"),
		() => __("Two minutes"),
		() => __("{0} minutes", [n]),
		() => __("{0} minutes", [n], "many")
	);

// How long someone waits, in the one unit that says enough.
export const ago = (n) => (n < 1 ? __("Now") : n < 60 ? minutes(n) : n < 60 * 48 ? hours(Math.floor(n / 60)) : days(Math.floor(n / 1440)));

// "Two" has another form in Arabic after "since".
export const for_days = (n) => (n === 2 ? __("For two days") : __("For {0}", [days(n)], "time"));

export function time_ago(n) {
	if (n < 1) return __("Now");
	if (n === 2) return __("Two minutes ago");
	if (n >= 120 && n < 180) return __("Two hours ago");
	if (n >= 2880 && n < 4320) return __("Two days ago");
	return __("{0} ago", [ago(n)]);
}

export const items = (n) =>
	pick(
		n,
		() => __("1 item"),
		() => __("Two items"),
		() => __("{0} items", [n]),
		() => __("{0} items", [n], "many")
	);

export const open_invoices = (n) =>
	pick(
		n,
		() => __("One invoice"),
		() => __("Two invoices"),
		() => __("{0} invoices", [n]),
		() => __("{0} invoices", [n], "many")
	);

export const orders = (n) =>
	pick(
		n,
		() => __("Create the purchase order"),
		() => __("Create two purchase orders"),
		() => __("Create {0} purchase orders", [n]),
		() => __("Create {0} purchase orders", [n], "many")
	);

export const waiting = (n) =>
	pick(
		n,
		() => __("One supplier has not answered. Add the price"),
		() => __("Two suppliers have not answered. Add a price"),
		() => __("{0} suppliers have not answered. Add a price", [n]),
		() => __("{0} suppliers have not answered. Add a price", [n], "many")
	);

export const hidden_fields = (n) =>
	pick(
		n,
		() => __("One more field"),
		() => __("Two more fields"),
		() => __("{0} more fields", [n]),
		() => __("{0} more fields", [n], "many")
	);

export const waiting_work = (n) =>
	pick(
		n,
		() => __("One thing waits for you"),
		() => __("Two things wait for you"),
		() => __("{0} things wait for you", [n]),
		() => __("{0} things wait for you", [n], "many")
	);

export const late_of_them = (n) =>
	pick(
		n,
		() => __("one of them late"),
		() => __("two of them late"),
		() => __("{0} of them late", [n]),
		() => __("{0} of them late", [n])
	);

export const waiting_requests = (n) =>
	pick(
		n,
		() => __("One request waits for your answer"),
		() => __("Two requests wait for your answer"),
		() => __("{0} requests wait for your answer", [n]),
		() => __("{0} requests wait for your answer", [n], "many")
	);

export const away_today = (n) =>
	pick(
		n,
		() => __("One person is away today"),
		() => __("Two people are away today"),
		() => __("{0} people are away today", [n]),
		() => __("{0} people are away today", [n], "many")
	);

export const unmarked_people = (n) =>
	pick(
		n,
		() => __("One person is not marked today"),
		() => __("Two people are not marked today"),
		() => __("{0} people are not marked today", [n]),
		() => __("{0} people are not marked today", [n], "many")
	);

// Days from today to a date, in the calendar of the person reading.
export const days_to = (date) => frappe.datetime.get_day_diff(date, frappe.datetime.get_today());

export function when(date) {
	const n = days_to(date);
	if (n < 0) return late_by(-n);
	return n <= 14 ? in_days(n) : short_date(date);
}

// Written out in the language of the user, with the digits ERPNext uses everywhere else. The year is
// there only when the date is not this year and not close.
export function short_date(date, format = { day: "numeric", month: "short" }) {
	const [y, m, d] = String(date).slice(0, 10).split("-").map(Number);
	const lang = (frappe.boot.lang || "en").split("-")[0];
	const today = frappe.datetime.get_today();
	const other_year = y !== Number(today.slice(0, 4)) && Math.abs(frappe.datetime.get_day_diff(String(date).slice(0, 10), today)) > 90;
	return new Intl.DateTimeFormat(`${lang}-u-nu-latn-ca-gregory`, {
		...format,
		...(other_year ? { year: "numeric" } : {}),
		timeZone: "UTC",
	}).format(new Date(Date.UTC(y, m - 1, d)));
}

export function greeting() {
	const name = frappe.utils.escape_html((frappe.boot.user.first_name || frappe.session.user_fullname || "").split(" ")[0]);
	return {
		hello: new Date().getHours() < 12 ? __("Good morning, {0}", [name]) : __("Good evening, {0}", [name]),
		date: short_date(frappe.datetime.get_today(), { weekday: "long", day: "numeric", month: "long" }),
	};
}

// For looking a name up: the forms of a letter that people mix, and "ال", are left out.
export const plain = (text) => text.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/(^|\s)ال/g, "$1").trim();

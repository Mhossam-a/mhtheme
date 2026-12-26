// Arabic counts in four ways: one, two, a few and many. The "many" context lets a translation tell the
// last two apart. English reads the same in both.
import { __ } from "./text";

const pick = (n, one, two, few, many) => (n === 1 ? one() : n === 2 ? two() : n <= 10 ? few() : many());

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

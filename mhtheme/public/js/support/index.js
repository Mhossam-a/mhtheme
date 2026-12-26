// Support: customers who wait for an answer, warranty claims and planned visits.
import { boot, esc, number } from "../core";
import { days_to, short_date } from "../words";
import { __ } from "../text";
import { Reports } from "../flow/reports";
import { add_flow } from "../flow/registry";
import { SupportHome } from "./home";

const issue = {
	task: ["subject", "customer", "raised_by", "status", "priority", "issue_type", "description"],
	shows: ({ doc }) => (["Resolved", "Closed"].includes(doc.status) || doc.resolution_details ? ["resolution_details"] : []),
	total: ({ doc }) => [__("Customer issue"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [
		...(doc.customer_name || doc.customer ? [[__("Customer"), esc(doc.customer_name || doc.customer)]] : []),
		...(doc.opening_date ? [[__("Since"), short_date(doc.opening_date)]] : []),
	],
};

const claim = {
	task: ["status", "complaint_date", "customer", "serial_no", "item_code", "complaint", "warranty_amc_status", "warranty_expiry_date"],
	shows: ({ doc }) => (doc.status === "Closed" || doc.resolution_details ? ["resolution_date", "resolved_by", "resolution_details"] : []),
	total: ({ doc }) => [__("Warranty claim"), esc(window.__(doc.status || "Open"))],
	rows: ({ doc }) => [
		...(doc.customer_name ? [[__("Customer"), esc(doc.customer_name)]] : []),
		...(doc.warranty_amc_status ? [[__("Warranty"), esc(window.__(doc.warranty_amc_status)), doc.warranty_amc_status.startsWith("Out")]] : []),
		...(doc.warranty_expiry_date ? [[__("Ends"), short_date(doc.warranty_expiry_date), days_to(doc.warranty_expiry_date) < 0]] : []),
	],
};

const visit = {
	table: "purposes",
	task: ["customer", "mntc_date", "completion_status", "maintenance_type", "purposes", "customer_feedback"],
	total: ({ doc }) => [__("Visit"), doc.mntc_date ? short_date(doc.mntc_date) : "–"],
	rows: ({ doc }) => (doc.customer_name ? [[__("Customer"), esc(doc.customer_name)]] : []),
	submit: () => __("Confirm the visit"),
	after: () => __("The claim or the plan it belongs to is then updated."),
};

const schedule = {
	table: "items",
	task: ["customer", "transaction_date", "items", "schedules"],
	total: ({ doc }) => [__("Visits"), number((doc.schedules || []).length)],
	rows: ({ doc }) => {
		const next = (doc.schedules || []).filter((r) => r.completion_status !== "Fully Completed").map((r) => r.scheduled_date).filter(Boolean).sort()[0];
		return [...(doc.customer_name ? [[__("Customer"), esc(doc.customer_name)]] : []), ...(next ? [[__("Next one"), short_date(next), days_to(next) < 0]] : [])];
	},
	submit: () => __("Confirm the plan"),
	after: () => __("Its visits then show on the support page."),
};

add_flow({
	key: "support",
	module: "Support",
	api: "mhtheme.support",
	on: !!boot.support,
	title: () => __("Support"),
	steps: [],
	sources: [],
	views: { "": SupportHome, reports: Reports },
	doctypes: { Issue: issue, "Warranty Claim": claim, "Maintenance Visit": visit, "Maintenance Schedule": schedule },
	reports_title: () => __("Support reports"),
	reports: () => [
		[__("Issues"), { "Issue Summary": __("How many issues are open, and with whom?"), "Issue Analytics": __("Do issues grow or shrink over time?") }],
		[__("Speed"), { "First Response Time for Issues": __("How long do customers wait for a first answer?"), "Support Hour Distribution": __("At which hours do issues come in?") }],
	],
});

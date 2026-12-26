import { __ } from "../text";

export const skeleton = (rows) =>
	`<div class="mh-wait" role="status" aria-label="${__("Loading")}">${"<div><i></i><i></i><i></i></div>".repeat(rows)}</div>`;

export const failed = (retry) =>
	$(`<div class="mh-empty"><h2>${__("This page did not load")}</h2>
		<p>${__("Check the connection, then try again. Nothing was changed.")}</p>
		<button type="button" class="btn btn-primary">${__("Try again")}</button></div>`).on("click", "button", retry);

export const crumb = (flow, label) =>
	`<nav class="mh-crumb"><button type="button" data-home>${flow.title()}</button> / ${label}</nav>`;

export const comma = () => (frappe.utils.is_rtl() ? "، " : ", ");

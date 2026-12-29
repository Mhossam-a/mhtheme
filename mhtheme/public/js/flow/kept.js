// Fields that a site always wants in view, such as the remarks. ERPNext has some of them on another tab.
// Those are shown under the table on the first page. The field stays the same field: only its place on
// the screen changes.
import { boot } from "../core";
import { __ } from "../text";

export const is_kept = (frm, fieldname) => !!boot.kept?.[frm.doctype]?.includes(fieldname);

export function keep(frm, $scope, near) {
	const names = boot.kept?.[frm.doctype] || [];
	const away = names.map((n) => frm.fields_dict[n]).filter((f) => f?.$wrapper && !f.mh_place && !$scope[0]?.contains(f.$wrapper[0]));
	if (!away.length) return;
	if (!frm.mh_kept) {
		frm.mh_kept = $('<div class="mh-kept"></div>');
		const after = [near].flat().map((n) => frm.fields_dict[n]).find((f) => f?.df.fieldtype === "Table" && $scope[0].contains(f.$wrapper[0]));
		if (after) frm.mh_kept.insertAfter(after.$wrapper.closest(".form-section"));
		else frm.mh_kept.appendTo($scope);
	}
	for (const field of away) {
		field.mh_place = $('<span class="mh-place" hidden></span>').insertBefore(field.$wrapper);
		frm.mh_kept.append(field.$wrapper);
	}
}

// On a finished document a field without words would be a name over nothing.
export function say_empty(frm) {
	for (const el of frm.mh_kept?.[0].querySelectorAll(".like-disabled-input") || []) {
		el.textContent.trim() ? el.removeAttribute("data-mh-none") : el.setAttribute("data-mh-none", __("Nothing written"));
	}
}

export function release(frm) {
	for (const field of frm.fields) {
		if (!field.mh_place) continue;
		field.mh_place.replaceWith(field.$wrapper);
		field.mh_place = null;
	}
	frm.mh_kept?.remove();
	frm.mh_kept = null;
}

// ERPNext would open the tab where the field used to be.
export function reach(frm, fieldname) {
	const field = frm.fields_dict[fieldname];
	if (!field?.mh_place) return false;
	const pane = field.$wrapper.closest(".tab-pane")[0];
	frm.layout.tabs?.find((tab) => tab.wrapper?.[0] === pane)?.set_active();
	frappe.utils.scroll_to(field.$wrapper, true, 200, $(".main-section"), null, true);
	field.set_focus?.();
	return true;
}

// ERPNext writes the remark of an entry itself, and locks it until "Custom Remark" is ticked. Whoever
// types one wants to keep it, so typing ticks the box, as ERPNext's own window for an entry does.
export function open_remark() {
	// ERPNext shows the two warehouses of a line by the kind of movement, but only once the page is drawn again.
	// Its own function runs as soon as the kind is chosen, so a transfer has its target column from the start.
	frappe.ui.form.on("Stock Entry", { purpose: (frm) => frm.trigger("toggle_warehouse_fields") });
	frappe.ui.form.on("Journal Entry", {
		onload: unlock,
		refresh: unlock,
		remark(frm) {
			if (frm.doc.docstatus === 0 && is_kept(frm, "remark")) frm.set_value("custom_remark", frm.doc.remark ? 1 : 0);
		},
	});
}
function unlock(frm) {
	const field = frm.fields_dict.remark;
	if (!field || !is_kept(frm, "remark") || !field.df.read_only_depends_on) return;
	field.df.read_only_depends_on = "";
	frm.set_df_property("remark", "read_only", 0);
}

frappe.pages["mh-today"].on_page_load = (wrapper) => {
	const page = frappe.ui.make_app_page({ parent: wrapper, title: __("Today", null, "Mhtheme"), single_column: true, hide_sidebar: true });
	// Someone who turned the look off can still have this address in a bookmark.
	if (!mhtheme.boot.enabled || mhtheme.prefs.off) return frappe.set_route("desktop");
	wrapper.mh_today = new mhtheme.Today(page);
};
frappe.pages["mh-today"].on_page_show = (wrapper) => wrapper.mh_today?.open();

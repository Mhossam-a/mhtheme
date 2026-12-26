frappe.pages["mh-home"].on_page_load = (wrapper) => {
	const page = frappe.ui.make_app_page({ parent: wrapper, title: __("Home", null, "Mhtheme"), single_column: true });
	// Someone who turned the look off can still have this address in a bookmark.
	if (!mhtheme.boot.enabled || mhtheme.prefs.off) {
		$(`<p style="padding: 30px">${__("The look of the theme is off. Turn it on from Switch Theme.", null, "Mhtheme")}</p>`).appendTo(page.main);
		return;
	}
	wrapper.mh_home = new mhtheme.Home(page);
};
frappe.pages["mh-home"].on_page_show = (wrapper) => wrapper.mh_home?.show();

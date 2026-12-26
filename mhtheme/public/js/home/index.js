import { boot } from "../core";
import { last_area, set_area } from "../area";
import { AreaView } from "./area_view";
import { TimeView } from "./time_view";
import { AllView } from "./all_view";
import { DayView } from "./day_view";
import { __ } from "../text";

// The address says which view is open: mh-home/sell, mh-home/sell/invoice, mh-home/all, mh-home/mine.
export class Home {
	constructor(page) {
		this.$root = $('<div class="mh-home"></div>').appendTo(page.main);
		this.views = {};
		// Version 16 keeps these two in its phone bar, where the areas are now.
		if (boot.version >= 16 && frappe.is_mobile()) {
			page.add_action_icon("bell", () => frappe.set_route("notifications"), "", __("Notifications"));
			page.add_action_icon("user", () => frappe.set_route("profile"), "", __("Profile"));
			page.icon_group.removeClass("hidden-xs hidden-sm");
		}
		frappe.router.on("change", () => frappe.get_route()[0] === "mh-home" && this.show());
		let timer;
		$(window).on("resize", () => {
			clearTimeout(timer);
			timer = setTimeout(() => this.$root.is(":visible") && this.view?.resize?.(), 120);
		});
	}

	show() {
		const [, asked, station] = frappe.get_route();
		const known = (key) => boot.areas.some((a) => a.key === key && a.stations.length);
		const first = known(last_area()) ? last_area() : boot.areas.find((a) => a.stations.length)?.key || "mine";
		const key = asked === "all" || asked === "mine" || known(asked) ? asked : boot.areas.some((a) => a.key === asked) ? "all" : first;
		set_area(asked && key === "all" ? asked : key);
		// Reading the same address twice, which the router does on the first load, must not draw twice.
		const place = [key, station].join("/");
		const again = this.place === place;
		this.place = place;
		const View = key === "all" ? AllView : key === "mine" ? DayView : station ? TimeView : AreaView;
		if (!again || !(this.view instanceof View)) {
			this.view?.close?.();
			this.view = this.views[View.name] ||= new View($("<div>").appendTo(this.$root));
			this.$root.children().prop("hidden", true);
			this.view.$el.prop("hidden", false);
		}
		this.view.open({ key, station, again });
	}
}

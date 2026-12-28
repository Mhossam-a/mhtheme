// The groups of the side menu (reports, setup, …). With all of them open the menu is longer than the screen
// and the page you are on is lost in it, so one is open at a time: the one of this page, or the one just opened.
import { flow_of_module } from "./flow/registry";
import { EASE, moves } from "./motion";

export function setup_groups() {
	const Group = frappe.ui.sidebar_item.TypeSectionBreak;
	const Sidebar = frappe.ui.Sidebar;
	if (!Group || !Sidebar) return;

	const { toggle, setup_event_listner } = Group.prototype;
	Group.prototype.toggle = function (...args) {
		const box = this.$nested_items?.[0];
		const was = !!box && !box.classList.contains("hidden");
		const out = toggle.apply(this, args);
		this.$drop_icon?.attr("aria-expanded", String(!this.collapsed));
		if (box?.isConnected && was === !!this.collapsed) slide(box, !this.collapsed);
		return out;
	};
	Group.prototype.setup_event_listner = function (...args) {
		const out = setup_event_listner.apply(this, args);
		this.wrapper.find(".standard-sidebar-item").first().on("click", () => {
			if (!this.collapsed) close_others(frappe.app.sidebar, this);
		});
		return out;
	};

	const { expand_parent_section } = Sidebar.prototype;
	Sidebar.prototype.expand_parent_section = function (...args) {
		const out = expand_parent_section.apply(this, args);
		const group = groups(this).find((g) => g.wrapper?.[0]?.contains(this.active_item?.[0]));
		if (group) close_others(this, group);
		return out;
	};
	const { make_sidebar } = Sidebar.prototype;
	Sidebar.prototype.make_sidebar = function (...args) {
		making = true;
		const out = make_sidebar.apply(this, args);
		// ERPNext remembers every group that was ever opened. The menu starts with the one of this page.
		const open = groups(this).filter((g) => !g.collapsed);
		if (open.length > 1) close_others(this, open.find((g) => g.wrapper[0].contains(this.active_item?.[0])));
		making = false;
		return out;
	};
}

// A menu that is only now being drawn is drawn as it is. What moves is what a person opens.
let making = false;

const groups = (sidebar) => (sidebar?.items || []).filter((g) => g.$nested_items && g.$drop_icon);

// The narrow menu shows only pictures and has no groups to open. Another app's menu stays as that app made it.
function close_others(sidebar, open) {
	if (!sidebar?.sidebar_expanded || !flow_of_module(sidebar.current_module)) return;
	for (const group of groups(sidebar)) if (group !== open && !group.collapsed) group.close();
}

function slide(box, opening) {
	if (box.mh_slide) {
		box.mh_slide.onfinish = null;
		box.mh_slide.cancel();
		box.mh_slide = null;
		box.style.overflow = "";
		box.classList.toggle("hidden", !opening);
	}
	if (making || !moves()) return;
	box.classList.remove("hidden");
	const full = { height: `${box.scrollHeight}px`, opacity: 1 };
	const none = { height: "0px", opacity: 0 };
	box.style.overflow = "hidden";
	const move = (box.mh_slide = box.animate(opening ? [none, full] : [full, none], { duration: 220, easing: EASE }));
	move.onfinish = () => {
		box.mh_slide = null;
		box.style.overflow = "";
		box.classList.toggle("hidden", !opening);
	};
}

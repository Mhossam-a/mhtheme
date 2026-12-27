import { boot, prefs, setup_prefs } from "./core";
import { patch_shell, setup_modules } from "./modules";
import "./buying";
import "./selling";
import "./stock";
import "./accounts";
import "./making";
import "./people";
import "./projects";
import "./assets";
import "./support";
import "./quality";
import { setup_forms } from "./flow/form";
import { setup_customer_link } from "./customer_link";
import { setup_quick_look } from "./quick_look";
import { setup_appearance } from "./appearance";
import { Home } from "./flow/home";
import { any_flow } from "./flow/registry";
import { Today } from "./today";
import { remember_opened } from "./today/recent";

Object.assign(mhtheme, { Home, Today });

if (boot.enabled) setup_appearance();

if (boot.enabled && !prefs.off) {
	document.documentElement.classList.add("mh");
	setup_prefs();
	// Better names for what ERPNext translates badly, before anything is drawn.
	Object.assign((frappe._messages ||= {}), boot.terms);
	// Before the desk starts, so its first sidebar is already ours.
	patch_shell();
	$(document).on("app_ready", () => {
		setup_modules();
		setup_quick_look();
		setup_customer_link();
		remember_opened();
		if (any_flow()) setup_forms();
	});
}

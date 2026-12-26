import { boot, prefs, setup_prefs } from "./core";
import { patch_shell, setup_modules } from "./modules";
import { setup_buying_forms } from "./buying/form";
import { setup_customer_link } from "./customer_link";
import { setup_quick_look } from "./quick_look";
import { setup_appearance } from "./appearance";
import { Home } from "./buying";

Object.assign(mhtheme, { Home });

if (boot.enabled) setup_appearance();

if (boot.enabled && !prefs.off) {
	document.documentElement.classList.add("mh");
	setup_prefs();
	// Before the desk starts, so its first sidebar is already ours.
	patch_shell();
	$(document).on("app_ready", () => {
		setup_modules();
		setup_quick_look();
		setup_customer_link();
		if (boot.buying) setup_buying_forms();
	});
}

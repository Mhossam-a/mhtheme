import { boot, prefs, setup_prefs } from "./core";
import { open_home_first, setup_navigation } from "./navigation";
import { setup_rail } from "./rail";
import { setup_line_on_lists } from "./line";
import { setup_document_path } from "./document_path";
import { setup_item_threads } from "./item_threads";
import { setup_customer_link } from "./customer_link";
import { setup_essentials } from "./essentials";
import { setup_quick_look } from "./quick_look";
import { setup_appearance } from "./appearance";
import { Home } from "./home";

Object.assign(mhtheme, { Home });

if (boot.enabled) setup_appearance();

if (boot.enabled && !prefs.off) {
	document.documentElement.classList.add("mh", `mh-v${boot.version}`);
	open_home_first();
	setup_prefs();
	$(document).on("app_ready", () => {
		setup_navigation();
		setup_rail();
		setup_line_on_lists();
		setup_quick_look();
		setup_document_path();
		setup_item_threads();
		setup_customer_link();
		setup_essentials();
	});
}

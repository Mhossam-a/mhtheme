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
import { setup_grids } from "./grids";
import { setup_groups } from "./groups";
import { setup_forms } from "./flow/form";
import { setup_company } from "./flow/company";
import { setup_original } from "./flow/original";
import { open_remark } from "./flow/kept";
import { setup_settings } from "./settings";
import { setup_customer_link } from "./customer_link";
import { setup_quick_look } from "./quick_look";
import { setup_appearance, setup_look_button } from "./appearance";
import { Home } from "./flow/home";
import { any_flow } from "./flow/registry";
import { setup_charts } from "./charts";
import { setup_reports } from "./reports";
import { setup_slides } from "./slides";
import { use_better_terms } from "./terms";
import { Today } from "./today";
import { remember_opened } from "./today/recent";
import { setup_lists } from "./lists";
import { setup_motion } from "./motion";
import { setup_side_menu } from "./side_menu";
import { setup_tabs } from "./tabs";
import { setup_desktop } from "./desktop";
import { setup_home_heads } from "./home_head";
import { setup_guests } from "./guests";
import { setup_submit_look } from "./submit_look";
import { setup_money } from "./money";

Object.assign(mhtheme, { Home, Today });

setup_settings();
if (boot.enabled) setup_appearance();

if (boot.enabled && !prefs.off) {
	document.documentElement.classList.add("mh");
	setup_prefs();
	// Better names for what ERPNext translates badly, before anything is drawn.
	use_better_terms();
	// Before the desk starts, so its first sidebar is already ours.
	patch_shell();
	setup_groups();
	setup_reports();
	setup_charts();
	open_remark();
	$(document).on("app_ready", () => {
		setup_modules();
		setup_quick_look();
		setup_customer_link();
		remember_opened();
		setup_slides();
		setup_home_heads();
		setup_desktop();
		setup_money();
		if (any_flow()) {
			setup_forms();
			setup_original();
		}
		setup_company();
		setup_grids();
		setup_lists();
		// After the forms, so a document moves in as it was arranged.
		setup_motion();
		setup_tabs();
		setup_look_button();
		setup_side_menu();
		setup_guests();
		setup_submit_look();
	});
}

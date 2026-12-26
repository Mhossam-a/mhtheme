app_name = "mhtheme"
app_title = "Mhtheme"
app_publisher = "Mhossam-a"
app_description = "A complete desk theme for ERPNext, Arabic first"
app_license = "mit"

# The first file is the brand palette, built from Mhtheme Settings. The bundle reads its variables.
THEME_CSS = "/api/method/mhtheme.theme.stylesheet"

app_include_css = [THEME_CSS, "mhtheme.bundle.css"]
app_include_js = ["mhtheme.bundle.js"]
web_include_css = [THEME_CSS, "mhtheme_login.bundle.css"]

extend_bootinfo = "mhtheme.theme.extend_bootinfo"
update_website_context = "mhtheme.theme.website_context"
before_uninstall = "mhtheme.prefs.forget_everyone"

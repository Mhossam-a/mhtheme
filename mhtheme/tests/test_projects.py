import frappe
from frappe.desk.form.assign_to import add as assign
from frappe.utils import add_days, flt, nowdate

from mhtheme import projects
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase

WORKER = "mh-worker@example.com"


class TestProjects(TradeCase):
	"""Projects on time and late, tasks that are ticked off, and a week of hours."""

	def setUp(self):
		super().setUp()
		if not frappe.db.exists("User", WORKER):
			frappe.get_doc({"doctype": "User", "email": WORKER, "first_name": "Worker", "send_welcome_email": 0, "roles": [{"role": "Employee"}]}).insert()
		if not frappe.db.exists("Employee", {"user_id": WORKER}):
			frappe.get_doc({"doctype": "Employee", "first_name": "Worker", "company": self.company, "user_id": WORKER, "gender": "Female", "date_of_birth": "1990-01-01",
			                "date_of_joining": add_days(nowdate(), -300), "status": "Active"}).insert()
		self.activity = self._make("Activity Type", {"activity_type": "Mh Work"}, "activity_type")
		self.project = frappe.get_doc({"doctype": "Project", "project_name": f"Mh {frappe.generate_hash(length=6)}", "company": self.company, "expected_end_date": add_days(nowdate(), -2)}).insert().name

	def _task(self, subject, **more):
		return frappe.get_doc({"doctype": "Task", "project": self.project, "subject": subject, **more}).insert().name

	def _row(self):
		return next((p for p in projects.board()["projects"] if p["name"] == self.project), None)

	def _cell(self, hours, day=None, **more):
		return {"project": self.project, "task": None, "activity": self.activity, "bill": 0, "hours": {day or nowdate(): hours}, **more}

	def test_a_project_is_as_far_as_its_tasks(self):
		heading = self._task("Heading", is_group=1)
		first, second = self._task("First", parent_task=heading), self._task("Second", parent_task=heading, exp_end_date=add_days(nowdate(), -1))
		self.assertEqual((self._row()["late"], self._row()["late_tasks"], self._row()["tasks"]), (2, 1, 2))
		projects.finish(first)
		self.assertEqual((self._row()["progress"], self._row()["done"]), (50, 1))
		projects.finish(second)
		# ERPNext still counts the heading, but there is no work left, so it is not late.
		self.assertEqual((self._row()["progress"], self._row()["late"]), (100, 0))
		projects.finish(second, 0)
		self.assertEqual(self._row()["progress"], 50)

	def test_a_task_waits_for_the_one_before(self):
		first = self._task("First")
		second = self._task("Second", depends_on=[{"task": first}])
		self.assertEqual(next(t for t in projects.plan(self.project)["tasks"] if t["name"] == second)["after"], ["First"])
		self.assertRaises(frappe.ValidationError, projects.finish, second)
		projects.finish(first)
		projects.finish(second)

	def test_a_task_by_its_name(self):
		name = projects.add_task(self.project, "  Call the printer ")
		self.assertEqual(frappe.db.get_value("Task", name, ["subject", "project"]), ("Call the printer", self.project))
		self.assertIn(name, [t["name"] for t in projects.board()["nobody"]])
		self.assertRaises(frappe.ValidationError, projects.add_task, self.project, " ")

	def test_an_employee_sees_the_own_tasks_only(self):
		mine, other = self._task("Mine", exp_end_date=add_days(nowdate(), 3)), self._task("Other")
		assign({"doctype": "Task", "name": mine, "assign_to": [WORKER]})
		frappe.set_user(WORKER)
		board = projects.board()
		names = [t["name"] for t in board["mine"]]
		self.assertIn(mine, names)
		self.assertNotIn(other, names)
		self.assertEqual((board["projects"], board["late"], board["nobody"], board["sees"]), ([], [], [], False))
		task = next(t for t in board["mine"] if t["name"] == mine)
		self.assertEqual(str(task["to"]), add_days(nowdate(), 3))
		self.assertTrue(task["project_name"])
		self.assertRaises(frappe.PermissionError, projects.plan, self.project)

	def test_a_week_is_one_draft(self):
		frappe.set_user(WORKER)
		days = projects.week()["days"]
		name = projects.save_week(days[0], [self._cell(3, days[0]), self._cell(2.5, days[1])])
		self.assertEqual(projects.save_week(days[0], [self._cell(4, days[0]), self._cell(2.5, days[1])]), name)
		doc = frappe.get_doc("Timesheet", name)
		self.assertEqual((flt(doc.total_hours), len(doc.time_logs), doc.docstatus), (6.5, 2, 0))
		self.assertEqual(projects.week(days[0])["rows"][0]["hours"], {days[0]: 4, days[1]: 2.5})
		# The next week starts with the same work and no hours.
		after = projects.week(add_days(days[0], 7))["rows"]
		self.assertEqual([(r["project"], r["hours"]) for r in after], [(self.project, {})])
		self.assertRaises(frappe.ValidationError, projects.save_week, days[0], [self._cell(25, days[0])])
		self.assertRaises(frappe.PermissionError, projects.confirm_week, name)
		# Employees may not delete a timesheet, so the last hours stay and the page says why.
		self.assertRaises(frappe.ValidationError, projects.save_week, days[0], [])
		frappe.get_doc({"doctype": "Has Role", "parent": WORKER, "parenttype": "User", "parentfield": "roles", "role": "Projects User"}).insert(ignore_permissions=True)
		frappe.clear_cache(user=WORKER)
		self.addCleanup(frappe.clear_cache, user=WORKER)
		self.addCleanup(frappe.db.delete, "Has Role", {"parent": WORKER, "role": "Projects User"})
		self.assertIsNone(projects.save_week(days[0], []))
		self.assertFalse(frappe.db.exists("Timesheet", name))

	def test_confirmed_hours_stay_as_they_are(self):
		frappe.set_user(WORKER)
		days = projects.week()["days"]
		first = projects.save_week(days[0], [self._cell(3, days[0])])
		frappe.set_user("Administrator")
		projects.confirm_week(first)
		frappe.set_user(WORKER)
		second = projects.save_week(days[0], [self._cell(2, days[0])])
		self.assertNotEqual(first, second)
		row = projects.week(days[0])["rows"][0]
		self.assertEqual((row["fixed"], row["hours"]), ({days[0]: 3}, {days[0]: 2}))

	def test_others_see_nothing(self):
		frappe.set_user(NEW_USER)
		self.assertFalse(projects.available())
		self.assertRaises(frappe.PermissionError, projects.board)

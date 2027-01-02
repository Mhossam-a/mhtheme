import frappe
from frappe.utils import add_days, flt, get_first_day, get_last_day, nowdate

from mhtheme import pay, people
from mhtheme.tests.test_mhtheme import NEW_USER, TestCase

HAS_HR = "hrms" in frappe.get_installed_apps() if getattr(frappe.local, "site", None) else False
STAFF, BOSS = "mh-staff@example.com", "mh-boss@example.com"


class TestPeople(TestCase):
	"""Requests and their answers, what each person may see, and the steps of a payroll."""

	def setUp(self):
		if not HAS_HR:
			self.skipTest("Frappe HR is not installed")
		frappe.set_user("Administrator")
		frappe.flags.mute_emails = True
		# A company of its own, so what the site holds does not change the figures.
		self.company = self._company("Mh People", "MHP")
		frappe.defaults.set_user_default("company", self.company)
		self.leave_type = frappe.get_doc({"doctype": "Leave Type", "leave_type_name": "Mh Leave"}).insert().name
		self.holidays = frappe.get_doc({"doctype": "Holiday List", "holiday_list_name": "Mh Days", "from_date": add_days(nowdate(), -40), "to_date": add_days(nowdate(), 90),
		                                "holidays": [{"holiday_date": add_days(nowdate(), 20), "description": "Feast"}]}).insert().name
		frappe.get_doc({"doctype": "Holiday List Assignment", "applicable_for": "Company", "assigned_to": self.company, "holiday_list": self.holidays, "from_date": add_days(nowdate(), -40)}).insert().submit()
		self.boss = self._employee("Boss", BOSS, ["Leave Approver", "Expense Approver"])
		self.staff = self._employee("Staff", STAFF, [], leave_approver=BOSS, expense_approver=BOSS)
		for employee in (self.boss, self.staff):
			frappe.get_doc({"doctype": "Leave Allocation", "employee": employee, "leave_type": self.leave_type, "from_date": add_days(nowdate(), -40), "to_date": add_days(nowdate(), 90), "new_leaves_allocated": 10}).insert().submit()

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def _company(self, name, abbr):
		# Making a company commits, so the next test finds it. Everything else is rolled back.
		found = frappe.db.exists("Company", name)
		return found or frappe.get_doc({"doctype": "Company", "company_name": name, "abbr": abbr, "default_currency": "USD", "country": "United States"}).insert().name

	def _employee(self, name, user, roles, **more):
		if not frappe.db.exists("User", user):
			frappe.get_doc({"doctype": "User", "email": user, "first_name": name, "send_welcome_email": 0, "roles": [{"role": r} for r in ["Employee", *roles]]}).insert()
		return frappe.get_doc({"doctype": "Employee", "first_name": name, "company": self.company, "user_id": user, "create_user_permission": 1, "gender": "Female", "date_of_birth": "1990-01-01",
		                       "date_of_joining": add_days(nowdate(), -300), "status": "Active", **more}).insert().name

	def _leave(self, employee=None, start=5, days=3, **more):
		return frappe.get_doc({"doctype": "Leave Application", "employee": employee or self.staff, "leave_type": self.leave_type, "from_date": add_days(nowdate(), start), "to_date": add_days(nowdate(), start + days - 1),
		                       "company": self.company, "status": "Open", "leave_approver": BOSS, **more}).insert()

	def _names(self):
		return [r["name"] for r in people.board()["requests"]]

	def _cells(self, employee, start=0, days=14):
		grid = people.grid(add_days(nowdate(), start), days)
		return next(p for p in grid["people"] if p["name"] == employee)["cells"]

	def test_a_request_is_answered_by_the_one_it_was_sent_to(self):
		leave = self._leave()
		frappe.set_user(STAFF)
		self.assertEqual(self._names(), [])
		self.assertFalse(people.look("Leave Application", leave.name)["answer"])
		self.assertRaises(frappe.PermissionError, people.answer, "Leave Application", leave.name, True, str(leave.modified))
		frappe.set_user(BOSS)
		self.assertEqual(self._names(), [leave.name])
		seen = people.look("Leave Application", leave.name)
		self.assertTrue(seen["answer"])
		self.assertEqual((seen["balance"]["left"], seen["days"]), (10, 3))
		people.answer("Leave Application", leave.name, True, seen["modified"])
		leave.reload()
		self.assertEqual((leave.docstatus, leave.status), (1, "Approved"))
		self.assertEqual(self._names(), [])
		frappe.set_user(STAFF)
		self.assertEqual(people.me()["balances"][0]["left"], 7)

	def test_a_refused_leave_takes_no_days(self):
		leave = self._leave()
		people.answer("Leave Application", leave.name, False, str(leave.modified))
		self.assertEqual(frappe.db.get_value("Leave Application", leave.name, ["docstatus", "status"]), (1, "Rejected"))
		self.assertNotIn(add_days(nowdate(), 5), self._cells(self.staff))
		self.assertEqual(people.balances(self.staff)[0]["left"], 10)

	def test_a_request_that_changed_is_looked_at_again(self):
		leave = self._leave()
		seen = str(leave.modified)
		leave.description = "Longer"
		leave.save()
		self.assertRaises(frappe.ValidationError, people.answer, "Leave Application", leave.name, True, seen)
		self.assertEqual(frappe.db.get_value("Leave Application", leave.name, "docstatus"), 0)

	def test_an_answer_that_was_not_confirmed_still_waits(self):
		leave = self._leave(status="Approved")
		self.assertIn(leave.name, self._names())

	def test_nobody_answers_their_own_where_the_company_forbids_it(self):
		leave = self._leave(self.boss)
		frappe.set_user(BOSS)
		self.assertIn(leave.name, self._names())
		frappe.set_user("Administrator")
		frappe.db.set_single_value("HR Settings", "prevent_self_leave_approval", 1)
		frappe.set_user(BOSS)
		self.assertNotIn(leave.name, self._names())
		self.assertRaises(frappe.PermissionError, people.answer, "Leave Application", leave.name, True, str(leave.modified))

	def test_only_requests_can_be_answered(self):
		self.assertRaises(frappe.PermissionError, people.look, "Salary Slip", "x")
		advance = frappe.get_doc({"doctype": "Attendance Request", "employee": self.staff, "company": self.company, "from_date": add_days(nowdate(), -3), "to_date": add_days(nowdate(), -3), "reason": "On Duty"}).insert()
		self.assertIn(advance.name, self._names())
		# It has no answer field, so there is nothing to write a refusal in.
		self.assertRaises(frappe.PermissionError, people.answer, "Attendance Request", advance.name, False, str(advance.modified))
		people.answer("Attendance Request", advance.name, True, str(advance.modified))
		self.assertEqual(self._cells(self.staff, -5)[add_days(nowdate(), -3)]["k"], "in")

	def test_the_days_say_what_happened(self):
		leave = self._leave()
		cells = self._cells(self.staff, 0, 28)
		self.assertEqual([cells[add_days(nowdate(), n)]["k"] for n in (5, 6, 7, 20)], ["asked"] * 3 + ["holiday"])
		people.answer("Leave Application", leave.name, True, str(leave.modified))
		self.assertEqual(self._cells(self.staff)[add_days(nowdate(), 5)]["k"], "leave")
		from hrms.hr.doctype.employee_attendance_tool.employee_attendance_tool import mark_employee_attendance

		mark_employee_attendance([self.staff], "Absent", nowdate(), company=self.company)
		self.assertEqual(self._cells(self.staff)[nowdate()]["k"], "absent")

	def test_an_employee_sees_only_themselves(self):
		self._leave(self.boss)
		frappe.set_user(STAFF)
		self.assertEqual([p["name"] for p in people.grid(nowdate(), 14)["people"]], [self.staff])
		self.assertEqual(people.board()["coming"], [])
		self.assertFalse(pay.payroll_available())
		self.assertRaises(frappe.PermissionError, pay.payroll)
		self.assertRaises(frappe.PermissionError, people.balances, self.boss)
		frappe.set_user(BOSS)
		self.assertEqual({p["name"] for p in people.grid(nowdate(), 14)["people"]}, {self.staff, self.boss})

	def test_nobody_sees_without_permission(self):
		frappe.set_user("Administrator")
		if not frappe.db.exists("User", NEW_USER):
			frappe.get_doc({"doctype": "User", "email": NEW_USER, "first_name": "New", "send_welcome_email": 0}).insert()
		frappe.set_user(NEW_USER)
		for ask in (people.board, people.me, pay.board, pay.payroll):
			self.assertRaises(frappe.PermissionError, ask)

	def test_a_claim_is_agreed_and_then_paid(self):
		cash = self._account("Cash", "Asset")
		payable = frappe.db.get_value("Account", {"company": self.company, "account_type": "Payable", "is_group": 0})
		cost = frappe.db.get_value("Account", {"company": self.company, "root_type": "Expense", "is_group": 0, "account_type": ""})
		frappe.get_doc({"doctype": "Expense Claim Type", "expense_type": "Mh Taxi", "accounts": [{"company": self.company, "default_account": cost}]}).insert()
		claim = frappe.get_doc({"doctype": "Expense Claim", "employee": self.staff, "company": self.company, "expense_approver": BOSS, "payable_account": payable, "currency": "USD", "exchange_rate": 1,
		                        "expenses": [{"expense_type": "Mh Taxi", "expense_date": nowdate(), "amount": 40, "sanctioned_amount": 40, "cost_center": frappe.db.get_value("Cost Center", {"company": self.company, "is_group": 0})}]}).insert()
		line = lambda: pay.claim_lines("Expense Claim", claim.name)[0]
		self.assertEqual((line()["current"], line()["amount"]), ("agree", 40))
		people.answer("Expense Claim", claim.name, True, str(claim.modified))
		self.assertEqual(line()["current"], "pay")
		action = line()["steps"]["pay"]["action"]
		frappe.db.set_value("Company", self.company, "default_cash_account", cash)
		payment = frappe.get_doc(frappe.get_attr(action["method"])(**action["args"]))
		payment.update({"paid_from": cash, "reference_no": "1", "reference_date": nowdate()})
		payment.insert()
		self.assertEqual(line()["steps"]["pay"]["text"], "draft")
		payment.submit()
		self.assertIsNone(line()["current"])

	def _account(self, kind, root):
		found = frappe.db.get_value("Account", {"company": self.company, "account_type": kind, "is_group": 0})
		group = frappe.db.get_value("Account", {"company": self.company, "root_type": root, "is_group": 1, "parent_account": ["is", "set"]})
		return found or frappe.get_doc({"doctype": "Account", "company": self.company, "account_name": f"Mh {kind}", "parent_account": group, "account_type": kind}).insert().name

	def test_a_payroll_goes_from_slips_to_payment(self):
		month = get_first_day(nowdate())
		start = pay.payroll()
		self.assertFalse(start["month"]["started"])
		self.assertEqual(len(start["without"]), 2)
		cost = frappe.db.get_value("Account", {"company": self.company, "root_type": "Expense", "is_group": 0, "account_type": ""})
		payable = self._account("Payable", "Liability")
		frappe.db.set_value("Company", self.company, "default_payroll_payable_account", payable)
		frappe.clear_document_cache("Company", self.company)
		self.assertIsNone(pay.payroll()["account"])
		frappe.get_doc({"doctype": "Salary Component", "salary_component": "Mh Basic", "salary_component_abbr": "MHB", "type": "Earning", "accounts": [{"company": self.company, "account": cost}]}).insert()
		structure = frappe.get_doc({"doctype": "Salary Structure", "name": "Mh Monthly", "__newname": "Mh Monthly", "company": self.company, "currency": "USD", "payroll_frequency": "Monthly", "is_active": "Yes",
		                            "earnings": [{"salary_component": "Mh Basic", "amount_based_on_formula": 1, "formula": "base"}]}).insert()
		structure.submit()
		frappe.get_doc({"doctype": "Salary Structure Assignment", "employee": self.staff, "salary_structure": structure.name, "from_date": month, "company": self.company, "currency": "USD", "base": 1000}).insert().submit()
		self.assertEqual([e["name"] for e in pay.payroll()["without"]], [self.boss])

		draft = pay.payroll_draft(str(month))
		self.assertEqual([e["employee"] for e in draft["employees"]], [self.staff])
		self.assertEqual(str(draft["end_date"]), str(get_last_day(nowdate())))
		run = frappe.get_doc(draft).insert()
		current = lambda: pay.run_lines("Payroll Entry", run.name)[0]
		self.assertEqual(current()["current"], "slips")
		run.submit()
		self.assertEqual((current()["current"], current()["people"], flt(current()["amount"])), ("confirm", 1, 1000))
		# In the first days of a month the page still asks for the month before, so the run is looked for by its own month.
		self.assertIn(str(month), [str(get_first_day(r["from"])) for r in pay.payroll()["runs"]])
		run.reload()
		run.submit_salary_slips()
		self.assertEqual(current()["current"], "pay")
		run.reload()
		run.db_set("payment_account", self._account("Cash", "Asset"))
		entry = run.make_bank_entry()
		self.assertEqual(current()["steps"]["pay"]["text"], "draft")
		entry = frappe.get_doc("Journal Entry", entry.name)
		entry.update({"cheque_no": "1", "cheque_date": nowdate()})
		entry.submit()
		self.assertIsNone(current()["current"])

		entry.cancel()
		run.reload()
		run.cancel()
		again = pay.payroll()
		self.assertEqual((again["runs"], again["month"]["started"]), ([], False))

	def test_an_empty_company_is_not_an_error(self):
		empty = self._company("Mh Nobody", "MHN")
		frappe.defaults.set_user_default("company", empty)
		self.assertEqual((people.board()["people"], people.board()["requests"]), (0, []))
		self.assertEqual(people.grid(nowdate(), 28)["people"], [])
		self.assertEqual(pay.payroll()["runs"], [])
		self.assertEqual(pay.board()["lines"], [])

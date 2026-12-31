import json

import frappe
from frappe.utils import add_days, flt, getdate, nowdate

from mhtheme import accounts
from mhtheme.tests.test_mhtheme import NEW_USER
from mhtheme.tests.test_selling import TradeCase


class TestAccounts(TradeCase):
	"""What there is, what is owed, and the entries that are made from a plain answer."""

	def setUp(self):
		super().setUp()
		self.cash = self._account("Cash", "Test Cash")
		self.bank = self._account("Bank", "Test Bank")
		self._stock(20)

	def _account(self, kind, name):
		found = frappe.db.get_value("Account", {"company": self.company, "account_name": name})
		group = frappe.db.get_value("Account", {"company": self.company, "account_type": kind, "is_group": 1})
		return found or frappe.get_doc({"doctype": "Account", "company": self.company, "account_name": name, "parent_account": group, "account_type": kind}).insert().name

	def _party(self, way="in"):
		return next((p for p in accounts.board()["owed"][way]["parties"] if p["party"] == self.customer), None)

	def _own(self, name):
		return next(a for a in accounts.board()["cash"] if a["name"] == name)["balance"]

	def test_an_invoice_shows_in_the_week_it_is_due(self):
		before = accounts.board()
		self._invoice(due=10)
		self._invoice(due=-3)
		self._invoice(due=60)
		after = accounts.board()
		change = lambda place: flt(place(after["ahead"])["in"] - place(before["ahead"])["in"], 2)
		self.assertEqual(change(lambda a: a["weeks"][1]), 50)
		self.assertEqual(change(lambda a: a["weeks"][0]), 0)
		self.assertEqual(change(lambda a: a["late"]), 50)
		self.assertEqual(change(lambda a: a["later"]), 50)
		# What a customer is late with is not counted as money.
		self.assertEqual(flt(after["ahead"]["weeks"][-1]["left"] - before["ahead"]["weeks"][-1]["left"], 2), 50)

	def test_the_two_weeks_name_who_pays_on_which_day(self):
		mine = lambda: {r["day"]: r["amount"] for r in accounts.board()["soon"] if r["party"] == self.customer}
		before = mine()
		self._invoice(due=10)
		self._invoice(due=-3)
		self._invoice(due=60)
		after = mine()
		change = {day: flt(after[day] - before.get(day, 0), 2) for day in after if after[day] != before.get(day, 0)}
		self.assertEqual(change, {-1: 50, 10: 50})
		# The days and the weeks are two views of the same money.
		board = accounts.board()
		self.assertAlmostEqual(sum(r["amount"] for r in board["soon"] if r["way"] == "in" and r["day"] < 0), board["ahead"]["late"]["in"], 2)

	def test_the_figures_agree_with_the_ledger(self):
		self._invoice(due=10)
		board = accounts.board()
		account = frappe.get_cached_value("Company", self.company, "default_receivable_account")
		owed = frappe.db.sql("select sum(debit - credit) from `tabGL Entry` where account = %s and is_cancelled = 0", account)[0][0]
		loose = frappe.db.sql("""select sum(left_over) from (select sum(amount) left_over from `tabPayment Ledger Entry` where account = %s and delinked = 0
			group by party, against_voucher_no having left_over < 0) t""", account)[0][0]
		self.assertAlmostEqual(board["owed"]["in"]["amount"], flt(owed) - flt(loose), 2)

	def test_an_invoice_in_parts_is_due_in_parts(self):
		schedule = [{"due_date": add_days(nowdate(), 2), "invoice_portion": 40}, {"due_date": add_days(nowdate(), 16), "invoice_portion": 60}]
		before = accounts.board()["ahead"]["weeks"]
		invoice = self._invoice(due=16, payment_schedule=schedule)
		after = accounts.board()["ahead"]["weeks"]
		self.assertEqual([flt(a["in"] - b["in"], 2) for a, b in zip(after, before, strict=True)], [20, 0, 30, 0])
		self.assertTrue(accounts.invoices("in", self.customer)["invoices"][0]["alone"])
		self.assertEqual(accounts.pay_draft("in", json.dumps([invoice.name]))["party"], self.customer)

	def test_one_payment_for_several_invoices(self):
		names = [self._invoice(due=d).name for d in (-3, 4, 9)]
		found = accounts.invoices("in", self.customer)
		self.assertEqual([i["name"] for i in found["invoices"]], names)
		draft = frappe.get_doc(accounts.pay_draft("in", json.dumps(names[:2])))
		draft.update({"paid_to": self.cash, "reference_no": "1", "reference_date": nowdate()})
		draft.insert().submit()
		self.assertEqual(draft.paid_amount, 100)
		self.assertEqual(draft.unallocated_amount, 0)
		self.assertEqual([frappe.db.get_value("Sales Invoice", n, "outstanding_amount") for n in names], [0, 0, 50])
		self.assertEqual(self._party()["amount"], 50)

	def test_invoices_of_two_customers_are_not_mixed(self):
		mine = self._invoice(due=4).name
		self.customer = self._make("Customer", {"customer_name": f"Other {frappe.generate_hash(length=6)}", "customer_type": "Company",
			"customer_group": frappe.db.get_value("Customer Group", {"is_group": 0}), "territory": frappe.db.get_value("Territory", {"is_group": 0})}, "customer_name")
		self.assertRaises(frappe.ValidationError, accounts.pay_draft, "in", json.dumps([mine, self._invoice(due=4).name]))

	def test_an_expense_and_a_transfer(self):
		spent = frappe.db.get_value("Account", {"company": self.company, "root_type": "Expense", "is_group": 0, "account_type": ["in", ["", None]]})
		cash, bank = self._own(self.cash), self._own(self.bank)
		entry = frappe.get_doc(accounts.expense_draft(spent, 75, self.cash, nowdate(), "Rent"))
		self.assertFalse(entry.get("name") and frappe.db.exists("Journal Entry", entry.name))
		entry.insert().submit()
		self.assertEqual((entry.voucher_type, entry.difference), ("Cash Entry", 0))
		self.assertEqual(self._own(self.cash), cash - 75)

		move = frappe.get_doc(accounts.transfer_draft(self.cash, self.bank, 40, nowdate()))
		move.reference_no = "1"
		move.insert().submit()
		self.assertEqual((self._own(self.cash), self._own(self.bank)), (cash - 115, bank + 40))
		self.assertEqual(accounts.facts(json.dumps([self.bank]))[self.bank], {"root": "Asset", "balance": bank + 40, "currency": "SAR"})

		self.assertRaises(frappe.ValidationError, accounts.transfer_draft, self.cash, self.cash, 5, nowdate())
		self.assertRaises(frappe.ValidationError, accounts.transfer_draft, self.cash, spent, 5, nowdate())
		self.assertRaises(frappe.ValidationError, accounts.expense_draft, self.bank, 5, self.cash, nowdate())

	def test_a_draft_waits_until_it_is_finished(self):
		spent = frappe.db.get_value("Account", {"company": self.company, "root_type": "Expense", "is_group": 0, "account_type": ["in", ["", None]]})
		entry = frappe.get_doc(accounts.expense_draft(spent, 5, self.cash, add_days(nowdate(), -400), "Old fuel")).insert()
		self.assertIn(entry.name, [d["name"] for d in accounts.board()["unfinished"]])
		self.assertEqual(getdate(entry.posting_date), getdate(add_days(nowdate(), -400)))

	def test_only_people_who_keep_the_books(self):
		frappe.set_user(NEW_USER)
		self.assertFalse(accounts.available())
		for call in (accounts.board, accounts.places, accounts.reports, lambda: accounts.invoices("in", self.customer), lambda: accounts.facts("[]"),
		             lambda: accounts.pay_draft("in", "[]"), lambda: accounts.transfer_draft(self.cash, self.bank, 1, nowdate())):
			self.assertRaises(frappe.PermissionError, call)

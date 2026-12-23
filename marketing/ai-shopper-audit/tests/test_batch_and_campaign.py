"""Run: python3 tests/test_batch_and_campaign.py   (offline; made-up stores and stand-in mailboxes)"""
import http.client
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import make_msgid
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import batch  # noqa: E402
import campaign as cp  # noqa: E402
import desk  # noqa: E402
import probe  # noqa: E402
import scout  # noqa: E402
import store_io as io  # noqa: E402

FIX = json.loads((ROOT / "assets/fixture/brightwell.json").read_text())
MON = datetime(2027, 1, 4, 15, 0, tzinfo=timezone.utc)             # Monday, 10:00 in New York
BOX = "ines@fennmoor-mail.test"
CFG = {"sender": {"name": "Ines", "agency": "Fennmoor", "website": "fennmoor.test", "address": "1 High Street, Springfield"},
       "per_day": 1000, "follow_up_days": [3, 5], "timezone": "America/New_York", "hours": [8, 17],
       "mailboxes": [{"email": BOX, "smtp": "x", "imap": "y"}], "notify": {"email": "me@fennmoor.test"}}


def silent_store(known=()):
    """The made-up store, whose tool knows nothing about its products except the facts in `known`."""
    fx = json.loads(json.dumps(FIX))
    fx["pages"]["https://brightwell.example/"] = fx["pages"]["https://brightwell.example/"].replace("<head>", '<head><meta name="theme-color" content="#2f6b3a">')
    fx["pages"]["https://brightwell.example/meta.json"] = {"name": "Brightwell", "country": "US"}
    fx["pages"]["https://brightwell.example/products.json?limit=250&page=1"]["products"] = [
        {**p, "variants": p["variants"][:1]} for p in fx["pages"]["https://brightwell.example/products.json?limit=250&page=1"]["products"]]   # no odd pack prices
    fx["answers"] = {"What is your return policy?": "Returns are accepted within 30 days."}
    for p in fx["pages"]["https://brightwell.example/products.json?limit=250&page=1"]["products"]:
        for name, _, ask, _ in scout.FACTS:
            for q in ask:
                yes = {"protein": "Each pouch has 18g of protein.", "calories": "Calories: 210.", "allergens": "It contains: milk, almonds.", "gluten free": "Yes, gluten free."}
                fx["answers"][q.format(p=scout.short_name(p["title"]))] = yes[name] if name in known else f"The store’s information does not specify the {name}."
    return fx


class Scout(unittest.TestCase):
    def scan(self, fx):
        with tempfile.TemporaryDirectory() as t:
            p = Path(t) / "f.json"
            p.write_text(json.dumps(fx))
            return scout.scan("https://brightwell.example", date(2026, 12, 22), str(p), 0)

    def test_gap_is_found_and_good_store_is_skipped(self):
        r = self.scan(silent_store())
        self.assertEqual((r["verdict"], r["leads"][0]["what"]), ("audit", "can't say: protein"))
        r = self.scan(silent_store(("protein", "calories", "allergens", "gluten free")))
        self.assertEqual(r["verdict"], "skip")
        self.assertGreaterEqual(r["asked"], 3)

    def test_too_little_to_test_is_not_called_good(self):
        fx = silent_store()
        for u in list(fx["pages"]):
            if "/products/" in u:
                fx["pages"][u] = "<p>A nice thing.</p>"
        self.assertEqual(self.scan(fx)["verdict"], "look")

    def test_a_hedged_answer_with_the_fact_is_an_answer(self):
        self.assertTrue(scout.gives("protein", "It has 18g of protein. The store does not specify the source."))
        self.assertFalse(scout.gives("protein", "The store does not specify whether it has 18g of protein."))

    def test_menus_and_related_products_are_ignored(self):
        t = scout.main_text("<header>40g protein</header><p>Oats</p><product-recommendations><b>30g protein</b></product-recommendations><footer>vegan</footer>")
        self.assertEqual(t, "Oats")

    def test_ship_notice(self):
        self.assertEqual(scout.ship_notice("Orders ship on Jan 4", date(2026, 12, 22))[1][0], "january 4")
        self.assertIsNone(scout.ship_notice("Orders ship on Jun 4", date(2026, 12, 22)))

    def test_lists(self):
        with tempfile.TemporaryDirectory() as t:
            a, b = Path(t) / "a.txt", Path(t) / "b.csv"
            a.write_text("# mine\none.test\n\ntwo.test\nONE.test\n")
            b.write_text("Website,First Name,Email\none.test,Jo,jo@one.test\n")
            self.assertEqual([r["store"].lower() for r in io.read_list(a)], ["one.test", "two.test"])
            self.assertEqual(io.read_list(b)[0]["first_name"], "Jo")


class Batch(unittest.TestCase):
    def go(self, fx, cfg=None, extra=()):
        t = Path(self.enterContext(tempfile.TemporaryDirectory()))
        (t / "f.json").write_text(json.dumps(fx))
        (t / "s.txt").write_text("https://brightwell.example\n")
        (t / "c.json").write_text(json.dumps(cfg or CFG))
        r = subprocess.run([sys.executable, str(ROOT / "scripts/batch.py"), "--list", t / "s.txt", "--out", t / "out", "--config", t / "c.json", "--fixture", t / "f.json",
                            "--delay", "0", "--today", "2026-12-22", *extra], capture_output=True, text=True, timeout=90)
        return r, t / "out", io.rj(t / "out/batch.json")[0]

    def test_list_in_ready_folder_out(self):
        r, out, row = self.go(silent_store())
        if "Chrome is missing" in row["why"]:
            self.skipTest("no Chrome")
        self.assertEqual((r.returncode, row["status"], row["email"]), (0, "ready", "hello@brightwell.example"), row["why"] + r.stderr)
        d = out / "brightwell.example"
        mail = (d / "email.md").read_text()
        self.assertTrue((d / row["pdf"]).stat().st_size > 5000)
        self.assertIn("does not specify the protein", mail)
        self.assertIn("won't write again", (d / "followup1.md").read_text())
        self.assertIn("last note", (d / "followup2.md").read_text())
        for f in io.rj(d / "findings.json")["findings"]:
            self.assertFalse(f["include"] and f["needs_review"])
        self.assertIn("Brightwell", (out / "desk/index.html").read_text())

    def test_searches_show_who_came_up(self):
        fx = silent_store()
        for p in fx["pages"]["https://brightwell.example/products.json?limit=250&page=1"]["products"]:
            p["product_type"] = "Oat Pouch"
        qs = ["best oat pouches with 18g of protein", "best oat pouches", "where to buy oat pouches online"]
        hits = [{"title": f"Rival {n}", "url": f"https://www.rival{n}.test/x", "text": ""} for n in range(6)]
        fx["searches"] = {q: hits for q in qs}
        _, out, row = self.go(fx, extra=("--today", date.today().isoformat()))
        facts = io.rj(out / "brightwell.example/facts.json")
        self.assertEqual([x["q"] for x in facts["searches"]], qs, row)
        html = (out / "brightwell.example/report.html").read_text()
        self.assertIn("Buyers’ searches don’t bring up Brightwell", html)
        self.assertIn("rival0.test", html)
        fx["searches"][qs[1]] = hits[:5] + [{"title": "I tried Brightwell oats", "url": "https://blog.test", "text": ""}]
        self.assertNotIn("don’t bring up", (self.go(fx)[1] / "brightwell.example/report.html").read_text())     # one mention is enough
        fx["searches"] = {}
        self.assertIn("too few results", self.go(fx)[2]["note"])

    def test_category_is_never_guessed(self):
        p = {"handle": "a", "title": "The Creatine Protein Bar", "type": ""}
        self.assertEqual(probe.category({"products": [p, {"handle": "b", "title": "x", "type": "Protein Bar"}]}, "a"), "protein bar")
        self.assertEqual(probe.category({"products": [p, {"handle": "b", "title": "x", "type": "Socks"}]}, "a"), "")
        self.assertEqual(probe.buyer_searches("protein bar", "protein", "20g protein")[0], "top rated protein bars")
        self.assertEqual(probe.buyer_searches("face cream", "vegan")[0], "best vegan face creams")

    def test_good_store_is_left_out_and_remembered(self):
        r, out, row = self.go(silent_store(("protein", "calories", "allergens", "gluten free")))
        self.assertEqual((r.returncode, row["status"], row["why"]), (3, "left out", "already does well"))
        self.assertFalse((out / "brightwell.example/email.md").exists())

    def test_other_country_or_missing_details_need_a_person(self):
        fx = silent_store()
        fx["pages"]["https://brightwell.example/meta.json"]["country"] = "DE"
        self.assertIn("is in DE", self.go(fx)[2]["why"])
        self.assertEqual(self.go(silent_store(), {**CFG, "sender": {}})[2]["status"], "review")

    def test_automatic_cuts_what_it_cannot_confirm_and_still_goes(self):
        fx, auto = silent_store(), {**CFG, "approval": "auto"}
        fx["pages"]["https://brightwell.example/"] = fx["pages"]["https://brightwell.example/"].replace('<meta name="theme-color" content="#2f6b3a">', "<style>a{color:#c02020}b{color:#2030c0}</style>")
        self.assertEqual(self.go(fx)[2]["status"], "review")      # unclear colours wait for a person
        _, out, row = self.go(fx, auto)
        if "Chrome is missing" in row["why"]:
            self.skipTest("no Chrome")
        self.assertEqual(row["status"], "ready", row["why"])
        self.assertIn("plain black and white", row["cut"][0])
        d = out / "brightwell.example"
        self.assertEqual(io.rj(d / "evidence.json")["style"]["guess"]["dark"], "#1a1a1a")
        for f in io.rj(d / "findings.json")["findings"]:
            self.assertFalse(f["include"] and f["needs_review"])
        fx["pages"]["https://brightwell.example/meta.json"]["country"] = "DE"
        self.assertEqual(self.go(fx, auto)[2]["status"], "left out")     # the law is not a section that can be cut
        self.assertEqual(self.go(silent_store(), {**auto, "sender": {}})[2]["status"], "review")

    def test_next_confirmed_fact_leads_when_the_first_cannot_be_judged(self):
        def f(name, weight, loud=False, handle="a"):
            return {"name": name, "missed": True, "weight": weight, "loud": loud, "handle": handle}
        got = [x[0]["name"] for x in batch.leads([f("ship", 9), f("calories", 2), f("protein", 3, True), f("protein", 3, True)])]
        self.assertEqual(got, ["protein", "calories"])
        self.assertEqual(batch.leads([f("ship", 9)]), [])

    def test_a_changed_section_is_cut_but_a_lost_main_point_is_not_saved(self):
        d = Path(self.enterContext(tempfile.TemporaryDirectory()))
        fs = [{"type": t, "title": t, "include": True} for t in ("agent_silent", "leftover")]
        for n in ("report.html", "email.md", "followup1.md", "followup2.md", "mail.json"):
            (d / n).write_text("{}")
        io.jw(d / "findings.json", {"hook": "agent_silent", "findings": fs})
        with mock.patch.object(batch, "write_all", return_value=True) as w:
            self.assertFalse(batch.cut(d, [{"finding": "agent_silent"}, {"finding": "leftover"}]))
            self.assertFalse(batch.cut(d, [{"finding": ""}, {"finding": "leftover"}]))
            w.return_value = False                                # no new PDF: the old one still has the section, so nothing changes
            self.assertFalse(batch.cut(d, [{"finding": "leftover"}]))
            self.assertTrue(all(f["include"] for f in io.rj(d / "findings.json")["findings"]))
            w.return_value = True
            self.assertTrue(batch.cut(d, [{"finding": "leftover"}]))
        self.assertEqual([f["include"] for f in io.rj(d / "findings.json")["findings"]], [True, False])


class FakeBox:
    def __init__(self, addr=BOX, result="sent"):
        self.addr, self.out, self.mail, self.result, self.down = addr, [], [], result, False

    def send(self, m):
        if self.result == "sent":
            self.out.append(m)
        return self.result

    def inbox(self, after, validity):
        if self.down:
            raise OSError("down")
        return [(n, m) for n, m in enumerate(self.mail, 1) if n > after], "1"


def reply(to, text, frm="hello@shop0.test", subject="Re: hi", **head):
    m = EmailMessage()
    m["From"], m["Subject"], m["Message-ID"] = frm, subject, make_msgid()
    if to is not None:
        m["In-Reply-To"] = to["Message-ID"]
    for k, v in head.items():
        m[k.replace("_", "-")] = v
    m.set_content(text)
    return m


class Sending(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        rows = []
        for n in range(3):
            h = f"shop{n}.test"
            d = self.root / h
            d.mkdir()
            foot = "Warmly,\nInes\nFennmoor, fennmoor.test\n1 High Street, Springfield\n\nP.S. If this isn't for you, just let me know and I won't write again.\n"
            (d / "email.md").write_text(f"**To:** hello@{h}\n**Subject:** I asked your store's AI\n**Attach:** a{n}.pdf\n\nHi,\n\n**quote**\n\n{foot}")
            for k in (1, 2):
                (d / f"followup{k}.md").write_text(f"Follow {k}\n\n{foot}")
            (d / f"a{n}.pdf").write_bytes(b"%PDF-" + h.encode())
            rows.append({"host": h, "status": "review" if n == 2 else "ready", "why": "look" if n == 2 else "", "brand": f"Shop {n}", "email": f"hello@{h}", "pdf": f"a{n}.pdf",
                         "score": 90 - n, "attach": True})
        io.jw(self.root / "batch.json", rows)
        self.box, self.told, self.bad = FakeBox(), [], []
        mock.patch("builtins.print").start()
        self.addCleanup(mock.patch.stopall)

    def c(self, at=MON, **cfg):
        c = cp.Campaign({**CFG, **cfg}, self.root, {BOX: self.box}, at, lambda d, touch: list(self.bad), lambda s, b: self.told.append((s, b)) or True)
        self.addCleanup(c.db.close)
        return c

    def one_out(self):
        c = self.c()
        c.load()
        c.approve(["shop0.test"], False)
        c.tick(True)
        return c

    def lead(self, h="shop0.test"):
        return dict(self.c().q("select * from lead where host=?", h)[0])

    def test_nothing_goes_without_a_yes(self):
        self.c().tick(True)
        self.assertEqual(self.box.out, [])

    def test_dry_run_sends_nothing(self):
        c = self.c()
        c.load()
        c.approve([], True)
        self.assertEqual(c.tick(False), 1)
        self.assertEqual((self.box.out, len(list((self.root / "outbox").glob("*.eml")))), ([], 1))
        self.assertEqual(self.lead()["touch"], 0)

    def test_auto_only_takes_ready_ones(self):
        c = self.c(approval="auto")
        c.load()
        self.assertEqual([r["host"] for r in c.q("select host from lead where status='approved'")], ["shop0.test", "shop1.test"])

    def test_switching_to_automatic_frees_the_ready_ones_that_were_waiting(self):
        self.c().load()
        c = self.c(approval="auto")
        c.load()
        self.assertEqual([r["status"] for r in c.q("select status from lead order by host")], ["approved", "approved", "waiting"])

    def test_desk_follows_the_campaign(self):
        rows = io.rj(self.root / "batch.json")
        for r in rows:
            r["checked"] = "2027-01-01"
        io.jw(self.root / "batch.json", rows)
        self.one_out()
        self.box.mail.append(reply(self.box.out[0], "Yes! </script><script>alert(1)</script> how much?"))
        self.c(MON + timedelta(minutes=5)).tick(True)
        page = (self.root / "desk/index.html").read_text()
        self.assertNotIn("<script>alert(1)", page)
        d = desk.collect(self.root, CFG, MON + timedelta(minutes=6))
        self.assertEqual((d["n"]["sent"], d["n"]["today"], d["n"]["warm"], d["stores"][0]["host"], d["stores"][0]["state"]), (1, 1, 1, "shop0.test", "warm"))

    def test_desk_lists_services_only_when_there_are_some(self):
        io.jw(self.root / "batch.json", [{**r, "checked": "2027-01-01"} for r in io.rj(self.root / "batch.json")])
        now = desk.datetime.now(desk.timezone.utc)
        self.assertEqual(desk.collect(self.root, {**CFG, "services": []}, now)["services"], [])
        got = desk.collect(self.root, {**CFG, "services": [{"name": "Truth watch", "what": "Checks AI answers"}, {"what": "no name"}]}, now)["services"]
        self.assertEqual(got, [{"name": "Truth watch", "what": "Checks AI answers", "get": ""}])

    def test_desk_link_is_private_and_follows_along(self):
        rows = [{**r, "checked": "2027-01-01"} for r in io.rj(self.root / "batch.json")]
        io.jw(self.root / "batch.json", rows)
        with mock.patch.dict("os.environ", {"DESK_PASSWORD": "short"}), self.assertRaises(SystemExit):
            desk.serve(self.root, CFG, 0)
        with mock.patch.dict("os.environ", {"DESK_PASSWORD": "a long enough one"}):
            s = desk.serve(self.root, CFG, 0)
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)

        def ask(path, body=None, cookie=""):
            c = http.client.HTTPConnection("127.0.0.1", s.server_port, timeout=10)
            c.request("POST" if body else "GET", path, body, {"Cookie": cookie})
            r = c.getresponse()
            return r.status, r.read().decode(), r.getheader("Set-Cookie") or ""
        (self.root / "desk/reports").mkdir(parents=True)
        (self.root / "desk/reports/shop0.test.html").write_text("report")
        for path in ("/data.json", "/reports/shop0.test.html", "/x"):
            self.assertEqual(ask(path)[0], 401)
        self.assertNotIn("Shop 0", ask("/")[1])
        self.assertEqual((ask("/health")[1], ask("/login", "p=wrong")[0]), ("ok", 401))
        code, _, cookie = ask("/login", "p=a+long+enough+one")
        self.assertEqual(code, 303)
        self.assertTrue(all(x in cookie for x in ("HttpOnly", "Secure", "SameSite=Strict")))
        me = cookie.split(";")[0]
        self.assertIn("Shop 0", ask("/", cookie=me)[1])
        self.assertEqual(ask("/reports/shop0.test.html", cookie=me)[1], "report")
        self.assertEqual([ask(p, cookie=me)[0] for p in ("/reports/../../batch.json", "/reports/..%2f..%2fbatch.json", "/campaign.db")], [404] * 3)
        self.assertEqual(ask("/data.json", cookie="desk=" + str(int(me[5:].split(".")[0]) + 9) + "." + me.split(".")[1])[0], 401)      # a stretched date breaks the seal
        io.jw(self.root / "batch.json", rows[:1])
        with mock.patch.object(desk.time, "monotonic", return_value=desk.time.monotonic() + 60):
            self.assertEqual(json.loads(ask("/data.json", cookie=me)[1])["n"]["checked"], 1)

    def test_first_email_has_its_own_pdf_and_the_essentials(self):
        self.one_out()
        m = self.box.out[0]
        self.assertEqual((m["To"], [a.get_filename() for a in m.iter_attachments()]), ("hello@shop0.test", ["a0.pdf"]))
        self.assertIn(b"shop0.test", next(m.iter_attachments()).get_content())
        body = m.get_body().get_content()
        self.assertIn("1 High Street", body)
        self.assertNotIn("**", body)
        self.assertIn("unsubscribe", m["List-Unsubscribe"])

    def test_two_followups_in_the_thread_then_stop(self):
        self.one_out()
        self.c(MON + timedelta(days=2)).tick(True)
        self.assertEqual(len(self.box.out), 1)
        for d in (3, 8, 13, 20, 28):
            self.c(MON + timedelta(days=d)).tick(True)
        self.assertEqual(len(self.box.out), 3)
        a, b, z = self.box.out
        self.assertEqual((b["In-Reply-To"], b["Subject"], z["References"].split()), (a["Message-ID"], "Re: I asked your store's AI", [a["Message-ID"], b["Message-ID"]]))
        self.assertEqual(list(b.iter_attachments()), [])
        self.assertEqual(self.lead()["status"], "finished")

    def test_warm_reply_alerts_once_and_ends_followups(self):
        self.one_out()
        self.box.mail.append(reply(self.box.out[0], "Interesting! Can we do a call?\n\nOn Mon, Ines wrote:\n> just let me know and I won't write again\n> unsubscribe me", "owner@else.test"))
        for d in (1, 3, 8):
            self.c(MON + timedelta(days=d)).tick(True)
        self.assertEqual((len(self.told), len(self.box.out), self.lead()["status"]), (1, 1, "replied"))
        self.assertIn("Warm lead: Shop 0", self.told[0][0])
        self.assertIn("Can we do a call?", self.told[0][1])
        self.assertNotIn("unsubscribe me", self.told[0][1])

    def test_failed_alert_is_tried_again(self):
        self.one_out()
        self.box.mail.append(reply(self.box.out[0], "Yes please"))
        c = self.c(MON + timedelta(days=1))
        c.tell = lambda s, b: False
        c.tick(True)
        self.c(MON + timedelta(days=1, minutes=5)).tick(True)
        self.assertEqual(len(self.told), 1)

    def test_no_and_stop_end_it_for_good_without_bothering_you(self):
        self.one_out()
        self.box.mail.append(reply(self.box.out[0], "No thanks."))
        self.c(MON + timedelta(days=3)).tick(True)
        self.assertEqual((self.told, len(self.box.out), self.lead()["status"]), ([], 1, "closed"))
        c = self.c()
        c.do("update lead set status='approved', touch=0")
        c.do("delete from mail")
        c.do("update lead set status='closed' where host!='shop0.test'")
        self.c(MON + timedelta(days=9)).tick(True)
        self.assertEqual(len(self.box.out), 1)

    def test_out_of_office_does_not_stop_followups(self):
        self.one_out()
        self.box.mail.append(reply(self.box.out[0], "I am away.", subject="Automatic reply: hi", Auto_Submitted="auto-replied"))
        self.c(MON + timedelta(days=3)).tick(True)
        self.assertEqual((self.told, len(self.box.out)), ([], 2))

    def test_no_followup_when_the_inbox_cannot_be_read(self):
        self.one_out()
        self.box.down = True
        self.c(MON + timedelta(days=3)).tick(True)
        self.assertEqual(len(self.box.out), 1)

    def test_bounce_closes_and_many_bounces_pause_the_mailbox(self):
        self.one_out()
        b = EmailMessage()
        b["From"], b["Subject"], b["Message-ID"] = "MAILER-DAEMON@mx.test", "Undelivered", make_msgid()
        b.set_content(f"550 5.1.1 no such user\nMessage-ID: {self.box.out[0]['Message-ID']}")
        self.box.mail.append(b)
        c = self.c(MON + timedelta(hours=2))
        c.tick(True)
        self.assertEqual(self.lead()["why"], "address bounced")
        for n in range(2):
            c.do("insert into mail(host,touch,mailbox,message_id,state,at) values(?,1,?,?,'failed',?)", f"x{n}", BOX, f"<{n}>", MON.isoformat())
        c.health(BOX)
        c.tell_all()
        self.assertIn("Paused", self.told[-1][0])
        self.assertEqual(c.pick({BOX}), [])

    def test_crash_or_dropped_line_never_sends_twice(self):
        self.box.result = "unsure"
        self.one_out()
        self.box.result = "sent"
        for d in (1, 3, 8):
            self.c(MON + timedelta(days=d)).tick(True)
        self.assertEqual(self.box.out, [])
        with self.assertRaises(sqlite3.IntegrityError):
            self.c().do("insert into mail(host,touch,mailbox,message_id,state,at) values('shop0.test',1,'x','<z>','sent','')")

    def test_not_sent_yet_is_tried_again(self):
        self.box.result = "later"
        self.one_out()
        self.box.result = "sent"
        self.c(MON + timedelta(minutes=5)).tick(True)
        self.assertEqual(len(self.box.out), 1)

    def test_store_that_fixed_it_is_not_written_to_but_a_bad_minute_waits(self):
        self.bad = ["the store's tool still gives no answer: the tool gave no reply; try again later"]
        self.one_out()
        self.assertEqual(self.lead()["status"], "approved")
        self.bad = ["the store's tool still gives no answer: it now says: '18g'"]
        self.c(MON + timedelta(days=1)).tick(True)
        self.assertEqual((self.lead()["status"], self.box.out), ("changed", []))

    def test_spread_over_the_day_with_a_growing_limit_and_quiet_weekends(self):
        c = self.one_out()
        c.approve([], True)
        c.now = MON + timedelta(minutes=5)
        c.tick(True)
        self.assertEqual(len(self.box.out), 1)
        c.now = MON + timedelta(minutes=60)
        c.tick(True)
        self.assertEqual(len(self.box.out), 2)
        self.assertEqual(c.cap(BOX), 10)
        for n in range(1, 6):
            c.do("insert into mail(host,touch,mailbox,message_id,state,at) values(?,1,?,?,'sent',?)", f"y{n}", BOX, f"<y{n}>", (MON - timedelta(days=n)).isoformat())
        self.assertEqual(c.cap(BOX), 20)
        c.now = MON + timedelta(days=5)
        self.assertFalse(c.open_now())

    def test_daily_target_is_a_ceiling(self):
        c = self.c(per_day=1)
        c.load()
        c.approve([], True)
        c.tick(True)
        c.now = MON + timedelta(hours=3)
        c.tick(True)
        self.assertEqual(len(self.box.out), 1)

    def test_naming_a_store_clears_its_review_flag(self):
        io.jw(self.root / "shop2.test/findings.json", {"findings": [{"include": True, "needs_review": True}, {"include": False, "needs_review": True}]})
        c = self.c()
        c.load()
        self.assertEqual(c.approve([], True), 2)
        self.assertEqual(c.approve(["shop2.test"], False), 1)
        self.assertEqual([f["needs_review"] for f in io.rj(self.root / "shop2.test/findings.json")["findings"]], [False, True])


class Replies(unittest.TestCase):
    def test_kinds(self):
        for text, want in {"Sounds great, how about Tuesday?": "hot", "Who is this?": "reply", "Please remove me from your list": "stop", "STOP": "stop", "unsubscribe": "stop",
                           "Not interested, thanks": "no", "No thanks, but how much is it?": "reply", "We'll pass this along to our developer. Thanks!": "reply",
                           "Hi! We have received your message and will reply within 24 hours.": "auto", "Your request (#1234) has been received": "auto",
                           "Thanks for reaching out, I'd love to see the report": "reply", "Yes": "hot"}.items():
            self.assertEqual(cp.kind_of(reply(None, text))[0], want, text)
        self.assertEqual(cp.kind_of(reply(None, "", subject="unsubscribe"))[0], "stop")

    def test_html_reply(self):
        m = EmailMessage()
        m["From"], m["Subject"] = "a@b.test", "Re: hi"
        m.set_content('<div>Let&#39;s talk</div><div class="gmail_quote">unsubscribe me</div>', subtype="html")
        self.assertEqual(cp.kind_of(m)[0], "hot")


class Plan(unittest.TestCase):
    def test_a_thousand_a_day(self):
        p = cp.plan({**CFG, "per_day": 1000})
        self.assertEqual((p["new stores needed each working day"], p["mailboxes needed"]), (334, 25))

    def test_live_sending_is_refused_until_set_up(self):
        r = subprocess.run([sys.executable, str(ROOT / "scripts/campaign.py"), "tick", "--live", "--config", ROOT / "assets/campaign.example.json", "--audits", tempfile.mkdtemp()],
                           capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 1)
        self.assertIn("not sending", r.stderr)
        google = {**CFG, "mailboxes": [{"email": "a@b.test", "smtp": "smtp.gmail.com"}]}
        self.assertTrue(any("ban unsolicited" in x for x in cp.setup_problems(google, online=False)))


if __name__ == "__main__":
    unittest.main()

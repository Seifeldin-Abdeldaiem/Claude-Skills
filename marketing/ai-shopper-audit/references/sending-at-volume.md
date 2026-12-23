# Sending to a list

How `scout.py`, `batch.py` and `campaign.py` fit together, and what a daily target really costs.

## The path of one store

| Step | What happens | What stops it |
|---|---|---|
| Quick scan | Up to three best sellers are read; the facts on those pages are put to the store's AI tool | The store does well: left out and remembered for 90 days |
| Audit | The strongest gap is asked again in three wordings; report, PDF and three emails are built | One wording gets the right answer: no hook, left out |
| Strict check | Quote on the page, answer word for word, no placeholders, right country, a published address | `auto`: the unsure part is cut and the next sure one leads; nothing sure, or another country, means left out. `batch`: marked `review` |
| Your yes | `auto`: you switch on `--live` once. `batch`: you approve each list | Nothing is sent without it |
| First email | Every claim is checked against the live store again, then it goes with that store's PDF. In `auto`, a side point that changed is cut and the PDF rebuilt | The main point was fixed: held back |
| Follow-ups | Day 3 and five days later, in the same thread, each checked again | Any reply from a person, or an inbox that can't be read |
| Reply | Yes, a question, or anything unclear: you get an alert with their words | "No thanks" and "unsubscribe" close it for good |

Wrong ship dates and pack prices need a person's eye, because a sale or a holiday notice can explain them. In `auto` they never lead an email;
a ship date is listed under Skipped on the desk page, and those stores are worth writing to by hand.

## The arithmetic of 1,000 a day

`campaign.py plan` works this out for your settings. With three emails a store:

- **About 334 new stores a day.** The rest of the day is follow-ups. Many more must be scanned to find them.
- **25 mailboxes at 40 a day**, on about 9 domains. Guides from cold-email vendors mostly say 20 to 50 a day for each mailbox;
  none of them publish independent data, so watch your own bounces. [EXPERIMENTAL]
- **Weeks to build up.** Each mailbox starts at 10 a day and adds 10 a week.

Start at 50 to 100 a day. If fewer than 1 in 100 replies, more volume will not fix it. Change the list or the hook first.

Web searches add three requests a store: about 1,000 a day at this volume, or roughly $5 a day at $5 per 1,000.

## Rules that decide whether this works

- **Provider terms.** Google Workspace's acceptable use policy bans unsolicited bulk commercial email. `campaign.py` refuses to run
  above 100 a day on Google or Microsoft servers. Choose a provider whose terms allow business outreach, and read them.
- **Real identity.** Every mailbox carries your real name, agency and postal address. Don't use look-alike domains that hide who is writing.
- **US law (CAN-SPAM)** covers business email too: true headers and subject, a postal address, and opt-outs honoured within
  10 business days. This tool honours them on the next pass.
- **Other countries.** Canada and much of Europe are stricter about cold email. `countries` starts as `["US"]`; get advice before adding one.
- **Attachments.** Many senders say a PDF in a first email lands in spam more often; none show solid data. `"attach": "test"` attaches it for
  about half the stores and offers it to the rest, and `status` shows which half replies more.

## Where it runs

`campaign.py run --live` must stay on, so use a small server or an always-on computer. It needs Python, outgoing mail ports, and a disk
that is kept (`campaign.db` remembers who was written to). `batch.py` also needs Chrome for the PDFs. `services` in the settings file is optional: list what you offer (`name`, `what`, `get`) and the desk page shows it on its own tab.

Back up the audits folder.

`deploy/Dockerfile` puts all of it in one container: it audits the stores in `STORES`, serves the desk page on `PORT` behind `DESK_PASSWORD`, and sends
only when `SEND_LIVE=yes`. Settings go in `CAMPAIGN_JSON`, mailbox passwords in their own variables. It needs a kept disk at `/data`, a host that adds https,
and one that leaves the mail ports (587 or 465, and 993) open. Run one copy only.

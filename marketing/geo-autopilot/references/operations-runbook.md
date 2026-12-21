# GEO Swarm — Operations Runbook

How to run GEO Swarm for real clients: install, onboard a client, go live, the operator routine,
incidents, backups and key rotation. Everything here is stdlib Python plus cron or systemd;
there is nothing to `pip install`.

| Tool | What it does |
|------|--------------|
| `scripts/ops/preflight.py` | Go-live checklist: READY / NEEDS ACCOUNT / NEEDS CLIENT / NEEDS FIX / OPTIONAL. Exit 0 only when everything required is in place |
| `scripts/ops/client_config.py` | Validates `clients/<name>/client.json` (and refuses secrets in it) |
| `scripts/ops/geo_ops.py` | Operator CLI: `tick` (hourly), `status`, `backup`, `restore`, `notify` |
| `scripts/ops/google_oauth.py` | One-time Google consent per client; geo_ops refreshes access tokens before every run |
| `scripts/ops/envspec.py` | The registry of every environment variable (`--example` prints `geo.env.example`) |
| `deploy/` | `Dockerfile`, `systemd/geo-ops.{service,timer}`, `cron.example`, `geo.env.example` |

---

## 1. Install

**Server:** any small Linux VM (1 vCPU, 1 GB RAM, 10 GB disk is plenty) with Python ≥ 3.10.

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin geo
sudo mkdir -p /opt/geo-autopilot /srv/geo /etc/geo/clients
sudo cp -r marketing/geo-autopilot/* /opt/geo-autopilot/
sudo cp /opt/geo-autopilot/deploy/geo.env.example /etc/geo/geo.env
sudo chown -R geo:geo /srv/geo /etc/geo && sudo chmod 700 /etc/geo /etc/geo/clients && sudo chmod 600 /etc/geo/geo.env
sudo -u geo mkdir -p /srv/geo/clients
```

Then pick **one** scheduler:

- **systemd (recommended)**
  ```bash
  sudo cp /opt/geo-autopilot/deploy/systemd/geo-ops.* /etc/systemd/system/
  sudo systemctl daemon-reload && sudo systemctl enable --now geo-ops.timer
  systemctl list-timers geo-ops.timer       # next run
  journalctl -u geo-ops.service -n 100      # last ticks
  ```
- **cron** — install `deploy/cron.example` with `crontab -e` as the `geo` user.
- **Docker** — `docker build -f deploy/Dockerfile -t geo-swarm .` from the skill directory, then
  run hourly: `docker run --rm --env-file /etc/geo/geo.env -v /srv/geo:/data geo-swarm`
  (`/data/secrets/<client>.env` for per-client grants).

Paths: `GEO_HOME` (default: the skill directory) holds `clients/`, `runs/`, `backups/`, `outbox/`.
`GEO_SECRETS_DIR` (default `GEO_HOME/secrets`) holds one `<client>.env` per client, mode 600.

**Two layers of secrets — never mixed:**

| File | Holds | Who fills it |
|------|-------|--------------|
| `/etc/geo/geo.env` | operator accounts: AI-engine keys and model ids, Google OAuth app id/secret, IndexNow key, notification SMTP | operator |
| `$GEO_SECRETS_DIR/<client>.env` | that client's grants: store token, Google refresh token, GA4/Merchant ids, mailbox, `SENDER_DOMAIN_VERIFIED` | operator, from what the client grants |
| `clients/<client>/client.json` | **no secrets** — what to run and when | operator |

`client.json` is rejected if a field name or value looks like a credential.

---

## 2. Onboard a client

```bash
cd /srv/geo
cp -r /opt/geo-autopilot/clients/_template clients/acme
$EDITOR clients/acme/client.json                     # store_url, brand, approver, caps, schedule ...
python3 /opt/geo-autopilot/scripts/ops/client_config.py clients/acme/client.json
install -m 600 /dev/null /etc/geo/clients/acme.env   # then add the client's grants (below)
python3 /opt/geo-autopilot/scripts/ops/preflight.py --client clients/acme/client.json --online
```

Key `client.json` fields: `engines` (list or `"auto"`), `runs_per_prompt` (≥ 3), `prompts` (≥ 150),
`cap_usd.per_run` / `cap_usd.per_month`, `schedule.monthly_run_day` (1–28),
`schedule.weekly_remeasure_weekday`, `schedule.hour` (client-local, via `timezone`), `approver`,
`operator_email`, `outreach.enabled` / `outreach.max_recipients`, `integrations`,
`execute_after_approval`, `research` (the agent's `research.json`), `portal_base_url`.
`fixture` is for tests only; preflight flags it as NEEDS FIX.

### Client grants (what to ask the client for)

| Grant | How | Variables (client `.env`) |
|-------|-----|---------------------------|
| Shopify | Client creates a custom app (Settings → Apps → Develop apps) with themes, products, content, online-store navigation scopes; sends the Admin API token | `SHOPIFY_SHOP`, `SHOPIFY_ADMIN_TOKEN` |
| Google (Search Console, GA4, Merchant) | Client adds your Google account to Search Console (Full), GA4 (Editor), Merchant Center (Admin); then consents once: `google_oauth.py url --client acme` → client opens link → sends back the address bar → `google_oauth.py exchange --client acme --code '<url>'` | `GOOGLE_OAUTH_REFRESH_TOKEN` (written for you), `GA4_PROPERTY_ID`, `MERCHANT_ACCOUNT_ID`, `MERCHANT_DATA_SOURCE` |
| Outreach mailbox | Gmail: `google_oauth.py url --client acme --gmail` (same flow). Other providers: SMTP + IMAP (app password) | `GMAIL_OAUTH_REFRESH_TOKEN` or `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `IMAP_HOST`; `GEO_SENDER_EMAIL` |
| Sender DNS | Client publishes SPF + DKIM (+ DMARC) for the sender domain; verify with a mail tester, then set the flag | `SENDER_DOMAIN_VERIFIED=1` |
| Bing Webmaster (optional) | API key from Bing Webmaster → Settings → API access | `BING_WEBMASTER_KEY` |
| Review flows (optional) | Klaviyo private key with flows read/write (or Judge.me / Okendo / Yotpo) | `KLAVIYO_API_KEY`, … |

Host the IndexNow key file: the changeset writes `<INDEXNOW_KEY>.txt` to the theme; nothing else to do.

---

## 3. Go-live checklist

**Accounts the operator buys / signs up for** (keys go in `/etc/geo/geo.env`):

- [ ] OpenAI API (billing credit) → `OPENAI_API_KEY`, `GEO_OPENAI_MODEL`
- [ ] Perplexity API (credit; Agent API model id such as `perplexity/sonar`) → `PERPLEXITY_API_KEY`, `GEO_PERPLEXITY_MODEL`
- [ ] Google AI Studio / Gemini API with billing (search grounding) → `GEMINI_API_KEY`, `GEO_GEMINI_MODEL`
- [ ] Anthropic API (web search enabled) → `ANTHROPIC_API_KEY`, `GEO_ANTHROPIC_MODEL`
- [ ] xAI API (Grok engine) → `XAI_API_KEY`, `GEO_XAI_MODEL`
- [ ] SerpApi plan (AI Overview / AI Mode / Copilot) → `SERPAPI_API_KEY`
- [ ] Google Cloud project with OAuth "Desktop app" client; enable Search Console, Analytics Admin, Merchant and Gmail APIs; publish the consent screen (or add clients as test users) → `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`
- [ ] IndexNow key (generate 32 hex chars; free) → `INDEXNOW_KEY`
- [ ] Recommended: close reading of articles, AI answers and drafts → `GEO_READER_MODEL` (uses `ANTHROPIC_API_KEY`)
- [ ] Optional: transactional SMTP for operator notifications → `GEO_NOTIFY_SMTP=1`, `GEO_NOTIFY_SMTP_*`
- [ ] A server (section 1) and an offsite copy target for `backups/`

**Client grants** — the table in section 2.

**Green light:**

```bash
python3 scripts/ops/preflight.py --client clients/acme/client.json --online   # must end "RESULT: READY", exit 0
python3 scripts/ops/geo_ops.py tick --client acme                              # first Click 1 runs now
```

Preflight lists every missing variable by name and who must act. It never prints values.
`--online` reports unreachable or proxy-blocked hosts without failing.

---

## 4. What runs automatically (`geo_ops.py tick`, hourly)

Per client, under a per-client lock (two ticks never overlap; a crashed tick never leaves a stale lock):

1. **Decisions** — a decision file from the approval app at `RUN_DIR/decision.json` is verified and
   accepted (`approval_app.py accept`, which runs Click 2). Rejected or "changes requested" → notification.
2. **Execution** — an approved run is applied **once** (`execute_after_approval`, default true):
   site changes on a draft theme, verified by re-crawl, published only if every check passes; emails
   filtered to `outreach.enabled` / `max_recipients`. Afterwards only emails whose `send_after` date
   has arrived and that were never sent go out. The sent log (`execution/email_sent.jsonl`) and the
   journal are the source of truth, so a re-tick or a lost ledger never sends twice; replies filed by
   `reply_triage.py` (`stopped_sequences.json`) and `suppression.json` are honoured.
3. **Monthly Click 1** — on `monthly_run_day` at/after `hour` (client time zone): `geo_autopilot.py run`
   with `--previous-run` (latest run), `--answers` (latest confirmed facts) and
   `--cap = min(per_run, what is left of per_month)`. Each run gets its own directory
   `runs/<client>/<run-id>/<host>-<date>/`, never overwritten.
4. **Weekly re-measure** — on `weekly_remeasure_weekday`: `weekly_loop.py RUN_DIR --cap … --format json`
   on the latest approved run; its spend counts against the monthly cap.

Notifications (`outbox/*.eml`; emailed when `GEO_NOTIFY_SMTP=1`): Click 1 ready for approval
(with links), gate blocked, run failed, spend cap hit, verify failed + rolled back, execution
stopped, changes applied, invalid config, decision rejected.

Every event is one JSON line in `runs/<client>/ops.log`.

---

## 5. Operator routine

**Daily (5 min)**
- `geo_ops.py status` — last run, gate, approval, applied, emails pending, month spend vs cap, next run.
- Read new `outbox/*.eml`. Anything other than *ready* / *applied* needs action (section 6).
- `journalctl -u geo-ops.service --since yesterday | grep -i error` (or `tick.log` with cron).

**On "Click 1 ready for approval"**
- Open `approval-app.html` and `APPROVAL.md`; check NEEDS-INPUT items, the emails verbatim, red-team warnings.
- Send `approval-app.html` (and `client.html`) to the approver. Their decision file goes to
  `RUN_DIR/decision.json`; the next tick applies it. To approve by hand instead:
  `geo_autopilot.py approve RUN_DIR --approver "Name"` (the next tick executes).

**Weekly (15 min)**
- Read `RUN_DIR/measurement/weekly.md` (what moved, which shipped work maps to it).
- File replies: `reply_triage.py RUN_DIR --gmail` (or `--mbox` / `--eml-dir`); hand `interested` /
  `question` replies to a person — nothing replies automatically.
- `preflight.py --client … --online` for every client (cron does this Mondays).

**Monthly**
- Strategy meeting from `meeting-pack-template.md` / `monthly_review.py`.
- Export GA4 + orders CSVs into `clients/<name>/` and point `revenue_inputs` at them before the run day.
- Check spend: `status` → month spend vs `cap_usd.per_month`; compare with provider invoices.
- Copy `backups/` offsite; test one restore per quarter.

---

## 6. Incidents

| Symptom | What happened | Do this |
|---------|---------------|---------|
| **"Verify failed, rolled back"** | A write did not read back as expected; the executor replayed that connector's journal (prior state restored) and refused the rest of that connector's ops. Emails / pings already sent are irreversible and listed as such | Read `RUN_DIR/execution/report.json` (`failed_connectors`, `rolled_back`). Fix the cause (scope missing, theme locked, API version). Re-apply only that connector: `executor.py RUN_DIR --apply --only shopify`. **Never re-run the full changeset** — it would resend emails |
| Need to undo everything | Client asks to revert | `python3 scripts/executor.py RUN_DIR --rollback` (newest-first; irreversible ops reported, not undone). Then republish the client's previous theme if `theme.publish` ran |
| **"Spend cap hit"** | The month's `cap_usd.per_month` is used (run not started) or a run/weekly pass stopped at its cap (partial data, packet still written) | Decide: raise `cap_usd` in `client.json`, or wait for next month. Spend is in `runs/<client>/state.json` and each `run.json` |
| **"Execution stopped"** (exit 3) | Email rate limit (20/hour) or spend cap | Nothing — unsent emails are retried next tick |
| **Gate blocked** | Click 1 could not produce an approvable plan | Fix the blockers listed in `APPROVAL.md` (usually research or facts), re-run: `geo_ops.py tick --client X --tasks monthly --force-monthly` (caps still apply; the new run gets its own directory) |
| **Email complaint / opt-out** | Someone asked to stop | Add the address to `RUN_DIR/suppression.json` (`["addr@x"]`) for every active run — sends to it are refused. Any reply already stops that sequence; opt-out replies are suppressed automatically. Answer the person by hand; log the complaint |
| **Reply from a journalist** | Their sequence stops automatically | `reply_triage.py RUN_DIR --gmail` files it; a person answers from the client mailbox. Record placements for the monthly report |
| **Refused: SPF/DKIM** | `SENDER_DOMAIN_VERIFIED` not 1 | Verify DNS with the client, then set the flag in their `.env` |
| `oauth_refresh_failed` in ops.log | Client revoked access, password change, or app in "testing" with a 7-day token | Redo `google_oauth.py url/exchange` for that client; publish the OAuth consent screen to stop 7-day expiry |
| `locked` events every hour | A tick is still running (long Click 1) or hung | `ps aux | grep geo_ops`; a dead process releases the lock automatically |
| `config_invalid` | `client.json` edited badly | `client_config.py clients/X/client.json` shows the errors |

---

## 7. Backups and restore

```bash
geo_ops.py backup --keep 14          # backups/geo-backup-<UTC>.tar.gz of clients/ + runs/ (no locks, no secrets)
geo_ops.py restore backups/geo-backup-20270101T031700Z.tar.gz --to /srv/geo-restore
```

Restore refuses archives with absolute paths, `..`, links or members outside `clients/` and `runs/`.
Secrets are **not** in the archive: back up `/etc/geo` separately and encrypted
(e.g. `tar -czf - /etc/geo | gpg -c > geo-secrets.tgz.gpg`). The run journals in the archive are what
`executor.py --rollback` needs, so keep at least one backup older than the last apply.

---

## 8. Key rotation

1. Create the new key at the provider (keep the old one active).
2. Replace the value in `/etc/geo/geo.env` (operator keys) or `$GEO_SECRETS_DIR/<client>.env` (client grants).
3. `preflight.py --client … --online` → READY.
4. Revoke the old key. Nothing to restart: every tick reads the files afresh.

Google: rotating `GOOGLE_OAUTH_CLIENT_SECRET` keeps refresh tokens valid; deleting the OAuth client
invalidates every client's consent (redo section 2). Rotate on a schedule (90 days for engine keys),
immediately if a key appears in a log, ticket or chat, and whenever a team member leaves.

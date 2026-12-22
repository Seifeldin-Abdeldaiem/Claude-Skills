#!/usr/bin/env python3
"""google_oauth.py - one-time Google consent per client, then automatic access-token refresh.

The connectors read GOOGLE_OAUTH_TOKEN (Search Console, GA4, Merchant) and GMAIL_OAUTH_TOKEN
(outreach mailbox). Google access tokens expire after about an hour, so a monthly or hourly
job cannot rely on a pasted token. Instead the client consents once; the refresh token is
written to the client's secrets file ($GEO_SECRETS_DIR/<client>.env, mode 600) and geo_ops
mints a fresh access token before every run. Token values are never printed.

    google_oauth.py url      --client acme [--gmail] [--port 8765]   # consent link to send the client
    google_oauth.py exchange --client acme --code 'CODE or full redirect URL' [--gmail] [--port 8765]
    google_oauth.py check    --client acme [--gmail]                 # refresh once, report ok / error

Needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET (a "Desktop app" OAuth client in the
operator's Google Cloud project, with the Search Console, Analytics Admin, Merchant and Gmail
APIs enabled). The redirect goes to http://127.0.0.1:<port>; the page will not load on the
client's machine - the client copies the address bar (it holds ?code=...) back to the operator.

Exit codes: 0 ok · 1 Google refused (bad code, revoked consent) · 2 bad input / missing client id.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import envspec  # noqa: E402

AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
SCOPES = {
    "google": ["https://www.googleapis.com/auth/webmasters", "https://www.googleapis.com/auth/analytics.edit",
               "https://www.googleapis.com/auth/content"],
    "gmail": ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"],
}
REFRESH_VAR = {"google": "GOOGLE_OAUTH_REFRESH_TOKEN", "gmail": "GMAIL_OAUTH_REFRESH_TOKEN"}
ACCESS_VAR = {"google": "GOOGLE_OAUTH_TOKEN", "gmail": "GMAIL_OAUTH_TOKEN"}


class OAuthError(Exception):
    pass


def _post(url: str, data: dict, timeout: float = 20.0) -> dict:
    body = urllib.parse.urlencode(data).encode()
    req = urllib.request.Request(url, data=body, method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # nosec - fixed Google endpoint
            return json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read().decode() or "{}")
        except ValueError:
            err = {}
        raise OAuthError(f"Google token endpoint HTTP {e.code}: {err.get('error', '')} "
                         f"{err.get('error_description', '')}".strip()) from e
    except (urllib.error.URLError, OSError) as e:
        raise OAuthError(f"cannot reach {url}: {e}") from e


def client_creds(env: dict) -> tuple[str, str]:
    cid, sec = env.get("GOOGLE_OAUTH_CLIENT_ID", "").strip(), env.get("GOOGLE_OAUTH_CLIENT_SECRET", "").strip()
    if not cid or not sec:
        raise OAuthError("set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET (operator's OAuth app)")
    return cid, sec


def consent_url(env: dict, which: str, port: int) -> str:
    cid = env.get("GOOGLE_OAUTH_CLIENT_ID", "").strip()
    if not cid:
        raise OAuthError("set GOOGLE_OAUTH_CLIENT_ID")
    q = {"client_id": cid, "redirect_uri": f"http://127.0.0.1:{port}", "response_type": "code",
         "scope": " ".join(SCOPES[which]), "access_type": "offline", "prompt": "consent"}
    return AUTH + "?" + urllib.parse.urlencode(q)


def refresh(env: dict, which: str, post=_post) -> str | None:
    """Mint an access token from the refresh token in env. None when no refresh token is set."""
    rt = env.get(REFRESH_VAR[which], "").strip()
    if not rt:
        return None
    cid, sec = client_creds(env)
    data = post(TOKEN, {"client_id": cid, "client_secret": sec, "refresh_token": rt, "grant_type": "refresh_token"})
    tok = data.get("access_token")
    if not tok:
        raise OAuthError(f"no access_token in refresh response ({data.get('error', 'unknown error')})")
    return tok


def refreshed_env(env: dict, post=_post) -> tuple[dict, list[str]]:
    """Return {ACCESS_VAR: token} for every refresh token present, plus error notes."""
    out, notes = {}, []
    for which in ("google", "gmail"):
        try:
            tok = refresh(env, which, post)
        except OAuthError as e:
            notes.append(f"{which} token refresh failed: {e}")
            continue
        if tok:
            out[ACCESS_VAR[which]] = tok
    return out, notes


def upsert_secret(path: Path, key: str, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    lines = [x for x in lines if not x.strip().startswith(f"{key}=")] + [f"{key}={value}"]
    fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    os.chmod(path, 0o600)


def main(argv=None, post=_post) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("url", "exchange", "check"))
    ap.add_argument("--client", required=True, help="client name (clients/<name>/)")
    ap.add_argument("--gmail", action="store_true", help="the outreach mailbox instead of Search Console/GA4/Merchant")
    ap.add_argument("--code", help="authorization code, or the full redirect URL the client copied")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--home", help="GEO_HOME")
    a = ap.parse_args(argv)
    home = Path(a.home or os.environ.get("GEO_HOME", "") or HERE.parents[1])
    which = "gmail" if a.gmail else "google"
    sf = envspec.client_secrets_file(home, a.client)
    env = dict(os.environ)
    extra, _ = envspec.load_client_env(home, a.client)
    env.update({k: v for k, v in extra.items() if v})
    try:
        if a.cmd == "url":
            print(consent_url(env, which, a.port))
            print("\nSend this link to the client's account owner. After they approve, the browser shows an "
                  "error page at 127.0.0.1 - they copy the whole address bar and send it back. Then run:\n"
                  f"  google_oauth.py exchange --client {a.client}{' --gmail' if a.gmail else ''} --code '<that URL>'",
                  file=sys.stderr)
            return 0
        if a.cmd == "exchange":
            if not a.code:
                print("error: --code is required", file=sys.stderr)
                return 2
            code = a.code
            if code.startswith("http"):
                code = (urllib.parse.parse_qs(urllib.parse.urlsplit(code).query).get("code") or [""])[0]
            cid, sec = client_creds(env)
            data = post(TOKEN, {"client_id": cid, "client_secret": sec, "code": code, "grant_type": "authorization_code",
                                "redirect_uri": f"http://127.0.0.1:{a.port}"})
            rt = data.get("refresh_token")
            if not rt:
                print("error: Google returned no refresh_token (consent must use prompt=consent; revoke the app at "
                      "myaccount.google.com/permissions and repeat)", file=sys.stderr)
                return 1
            upsert_secret(sf, REFRESH_VAR[which], rt)
            print(f"saved {REFRESH_VAR[which]} to {sf} (mode 600); scopes: {data.get('scope', '?')}")
            return 0
        tok = refresh(env, which, post)
        if tok is None:
            print(f"{REFRESH_VAR[which]} is not set for {a.client} ({sf})", file=sys.stderr)
            return 2
        print(f"ok: {which} access token refreshed for {a.client} (value not shown)")
        return 0
    except OAuthError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2 if "set GOOGLE_OAUTH" in str(e) else 1


if __name__ == "__main__":
    sys.exit(main())

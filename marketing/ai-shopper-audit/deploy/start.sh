#!/bin/sh
# Settings come from the host's environment: DESK_PASSWORD, CAMPAIGN_JSON, STORES, SEND_LIVE, mailbox passwords, BRAVE_SEARCH_KEY.
set -eu
umask 077
D=${DATA_DIR:-/data}
mkdir -p "$D/audits"
[ -z "${CAMPAIGN_JSON:-}" ] || printf '%s\n' "$CAMPAIGN_JSON" > "$D/campaign.json"
[ -f "$D/campaign.json" ] || cp "$(dirname "$0")/assets/campaign.example.json" "$D/campaign.json"
[ -z "${STORES:-}" ] || printf '%s\n' "$STORES" | tr ' ,' '\n\n' | sed '/^$/d' > "$D/stores.txt"
LIVE=
[ "${SEND_LIVE:-}" != yes ] || LIVE=--live
exec python3 "$(dirname "$0")/scripts/campaign.py" run --config "$D/campaign.json" --audits "$D/audits" --list "$D/stores.txt" --desk "${PORT:-8080}" $LIVE

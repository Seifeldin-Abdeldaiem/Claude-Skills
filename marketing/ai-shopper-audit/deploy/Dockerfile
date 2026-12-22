# Audits a list, sends (only with SEND_LIVE=yes), reads replies and serves the desk page. Build from the skill directory:
#   docker build -f deploy/Dockerfile -t shopper-desk .
#   docker run -p 8080:8080 -v desk:/data -e DESK_PASSWORD=... -e CAMPAIGN_JSON="$(cat campaign.json)" -e STORES="one.com two.com" shopper-desk
# /data must be a disk that is kept: it remembers who was written to. Put https in front of the port.
FROM python:3.12-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-inter tzdata ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/ai-shopper-audit
COPY scripts ./scripts
COPY assets ./assets
COPY deploy/start.sh ./start.sh
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
VOLUME ["/data"]
CMD ["sh", "/opt/ai-shopper-audit/start.sh"]

# GEO Swarm ops runner. Build from the skill directory:
#   docker build -f deploy/Dockerfile -t geo-swarm .
# Run one tick (cron / a scheduler calls this hourly):
#   docker run --rm --env-file /etc/geo/geo.env -v /srv/geo:/data geo-swarm
# /data holds clients/, runs/, backups/, outbox/ and secrets/<client>.env (mode 600).
FROM python:3.12-slim

# tzdata: client schedules use IANA time zones. ca-certificates: TLS to every API.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin geo \
 && mkdir -p /data && chown geo:geo /data

WORKDIR /opt/geo-autopilot
COPY --chown=root:root SKILL.md ./
COPY --chown=root:root scripts ./scripts
COPY --chown=root:root assets ./assets
COPY --chown=root:root references ./references
COPY --chown=root:root clients/_template ./clients/_template

ENV GEO_HOME=/data \
    GEO_SECRETS_DIR=/data/secrets \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER geo
VOLUME ["/data"]
# Stdlib only: nothing to pip install.
ENTRYPOINT ["python3", "/opt/geo-autopilot/scripts/ops/geo_ops.py"]
CMD ["tick"]

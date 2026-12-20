#!/usr/bin/env python3
"""Build a MockTransport for a fixture store: every connector the swarm uses
answers from files under ``assets/fixtures/<name>/`` and nothing reaches the
real network. Executor mocks (Shopify, Merchant, GSC ...) register themselves
here as they are added."""
from __future__ import annotations

import json
from pathlib import Path

from .base import MockTransport
from .engines import mock_engines
from .web import mock_web


def fixture_transport(fixture_dir: str | Path) -> MockTransport:
    fdir = Path(fixture_dir)
    t = MockTransport()
    ans = fdir / "engine_answers.json"
    mock_engines(t, json.loads(ans.read_text()) if ans.exists() else {"rules": []})
    mock_web(t, fdir / "web")
    try:  # executor mocks are optional at import time
        from . import executors_mock
        executors_mock.register(t, fdir)
    except ImportError:
        pass
    return t

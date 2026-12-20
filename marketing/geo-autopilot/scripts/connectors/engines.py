#!/usr/bin/env python3
"""AI answer-engine clients for the Visibility Runner (stdlib only).

Engines (name -> provider):
  chatgpt             OpenAI Responses API with the web_search tool
  perplexity          Perplexity Sonar chat completions
  gemini              Gemini generateContent with Google Search grounding
  claude              Anthropic Messages API with the server-side web search tool
  google-ai-overview  SERP provider (SerpApi engine=google, ai_overview block)
  google-ai-mode      SERP provider (SerpApi engine=google_ai_mode)
  copilot             SERP provider (SerpApi engine=bing_copilot)

Each engine returns one normalised record:
  {engine, prompt, run, text, citations:[{url,title}], usage:{...}, cost_usd, raw, status}

Model ids are configuration, never hard-coded: set GEO_OPENAI_MODEL,
GEO_PERPLEXITY_MODEL, GEO_GEMINI_MODEL, GEO_ANTHROPIC_MODEL (or pass
models={...}). Keys come only from the environment: OPENAI_API_KEY,
PERPLEXITY_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, SERPAPI_API_KEY.

``mock_engines(transport, answers)`` registers handlers that answer in each
provider's real wire format from a fixture's engine_answers.json, so the
parsers below run unchanged in dry-run and tests.
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.parse
from typing import Any

from .base import (Budget, BudgetExceeded, Connector, ConnectorError, MockTransport, Response, Transport,
                   assert_no_pii, cred)

ENGINES = ["chatgpt", "perplexity", "gemini", "claude", "google-ai-overview", "google-ai-mode", "copilot"]

# Rough per-call cost estimates in USD (tokens + search fees). Override in run.json "engine_costs".
EST_COST = {"chatgpt": 0.03, "perplexity": 0.01, "gemini": 0.04, "claude": 0.04,
            "google-ai-overview": 0.015, "google-ai-mode": 0.015, "copilot": 0.015}

MODEL_ENV = {"chatgpt": "GEO_OPENAI_MODEL", "perplexity": "GEO_PERPLEXITY_MODEL",
             "gemini": "GEO_GEMINI_MODEL", "claude": "GEO_ANTHROPIC_MODEL"}


class EngineClient(Connector):
    def __init__(self, engine: str, transport: Transport | None = None, audit_dir=None,
                 budget: Budget | None = None, models: dict | None = None, costs: dict | None = None):
        super().__init__(mode="dry-run", transport=transport, audit_dir=audit_dir, budget=budget)
        if engine not in ENGINES:
            raise ValueError(f"unknown engine {engine}; choose from {ENGINES}")
        self.engine = engine
        self.name = f"engine:{engine}"
        self.models = models or {}
        self.cost = (costs or {}).get(engine, EST_COST[engine])

    def model(self) -> str:
        if self.engine in self.models:
            return self.models[self.engine]
        if isinstance(self.transport, MockTransport):
            return "mock-model"
        env = MODEL_ENV[self.engine]
        val = os.environ.get(env, "").strip()
        if not val:
            raise ConnectorError(f"set {env} to the model id to query for {self.engine}")
        return val

    # ------------------------------------------------------------------ ask
    def ask(self, prompt: str, run: int = 0) -> dict:
        assert_no_pii(prompt)
        fn = getattr(self, "_" + self.engine.replace("-", "_"))
        try:
            rec = fn(prompt)
        except BudgetExceeded:
            raise
        except ConnectorError as e:
            rec = {"text": "", "citations": [], "usage": {}, "raw": None, "status": f"error: {e}"}
        rec.update({"engine": self.engine, "prompt": prompt, "run": run, "cost_usd": self.cost})
        rec.setdefault("status", "ok")
        return rec

    def _post(self, url, headers, body, op):
        res = self.call("POST", url, headers, body, mutating=False, cost=self.cost, op=op)
        return self._json(res)

    def _get(self, url, op):
        res = self.call("GET", url, mutating=False, cost=self.cost, op=op)
        return self._json(res)

    @staticmethod
    def _json(res: Response | None) -> dict:
        if res is None:
            raise ConnectorError("no response")
        if res.status >= 400:
            raise ConnectorError(f"HTTP {res.status}: {res.text[:200]}")
        return res.json()

    # ------------------------------------------------------------------ OpenAI
    def _chatgpt(self, prompt):
        key = cred("OPENAI_API_KEY", self.transport)
        raw = self._post("https://api.openai.com/v1/responses",
                         {"Authorization": f"Bearer {key}"},
                         {"model": self.model(), "input": prompt, "tools": [{"type": "web_search"}]},
                         "responses.create")
        return parse_openai(raw)

    # ------------------------------------------------------------------ Perplexity
    def _perplexity(self, prompt):
        key = cred("PERPLEXITY_API_KEY", self.transport)
        raw = self._post("https://api.perplexity.ai/chat/completions",
                         {"Authorization": f"Bearer {key}"},
                         {"model": self.model(), "messages": [{"role": "user", "content": prompt}]},
                         "chat.completions")
        return parse_perplexity(raw)

    # ------------------------------------------------------------------ Gemini
    def _gemini(self, prompt):
        key = cred("GEMINI_API_KEY", self.transport)
        model = urllib.parse.quote(self.model(), safe="")
        raw = self._post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                         {"x-goog-api-key": key},
                         {"contents": [{"parts": [{"text": prompt}]}], "tools": [{"google_search": {}}]},
                         "generateContent")
        return parse_gemini(raw)

    # ------------------------------------------------------------------ Anthropic
    def _claude(self, prompt):
        key = cred("ANTHROPIC_API_KEY", self.transport)
        body = {"model": self.model(), "max_tokens": 4096,
                "messages": [{"role": "user", "content": prompt}],
                "tools": [{"type": "web_search_20260318", "name": "web_search", "max_uses": 5}],
                # Server-side refusal fallback: a declined request is re-run on a fallback model.
                "fallbacks": "default"}
        raw = self._post("https://api.anthropic.com/v1/messages",
                         {"x-api-key": key, "anthropic-version": "2023-06-01",
                          "anthropic-beta": "server-side-fallback-2026-07-01"}, body, "messages.create")
        return parse_anthropic(raw)

    # ------------------------------------------------------------------ SERP provider
    def _serp(self, engine: str, prompt: str):
        key = cred("SERPAPI_API_KEY", self.transport)
        q = urllib.parse.urlencode({"engine": engine, "q": prompt, "api_key": key})
        raw = self._get(f"https://serpapi.com/search.json?{q}", f"serp:{engine}")
        block = raw.get("ai_overview") if engine == "google" else raw
        if engine == "google" and block and block.get("page_token") and not block.get("text_blocks"):
            q2 = urllib.parse.urlencode({"engine": "google_ai_overview", "page_token": block["page_token"],
                                         "api_key": key})
            block = self._get(f"https://serpapi.com/search.json?{q2}", "serp:google_ai_overview").get(
                "ai_overview", {})
        return parse_serp(block or {}, raw)

    def _google_ai_overview(self, prompt):
        return self._serp("google", prompt)

    def _google_ai_mode(self, prompt):
        return self._serp("google_ai_mode", prompt)

    def _copilot(self, prompt):
        return self._serp("bing_copilot", prompt)


# ====================================================================== parsers
def _dedupe(cites: list[dict]) -> list[dict]:
    seen, out = set(), []
    for c in cites:
        u = (c.get("url") or "").strip()
        if u and u not in seen:
            seen.add(u)
            out.append({"url": u, "title": c.get("title") or ""})
    return out


def parse_openai(raw: dict) -> dict:
    texts, cites = [], []
    for item in raw.get("output", []) or []:
        if item.get("type") != "message":
            continue
        for part in item.get("content", []) or []:
            if part.get("type") == "output_text":
                texts.append(part.get("text", ""))
                for a in part.get("annotations", []) or []:
                    if a.get("type") == "url_citation":
                        cites.append({"url": a.get("url"), "title": a.get("title")})
    u = raw.get("usage") or {}
    return {"text": "\n".join(texts), "citations": _dedupe(cites), "raw": raw,
            "usage": {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens")}}


def parse_perplexity(raw: dict) -> dict:
    ch = (raw.get("choices") or [{}])[0]
    text = ((ch.get("message") or {}).get("content")) or ""
    cites = [{"url": r.get("url"), "title": r.get("title")} for r in raw.get("search_results") or []]
    cites += [{"url": u} for u in raw.get("citations") or [] if isinstance(u, str)]
    u = raw.get("usage") or {}
    return {"text": text, "citations": _dedupe(cites), "raw": raw,
            "usage": {"input_tokens": u.get("prompt_tokens"), "output_tokens": u.get("completion_tokens")}}


def parse_gemini(raw: dict) -> dict:
    cand = (raw.get("candidates") or [{}])[0]
    parts = ((cand.get("content") or {}).get("parts")) or []
    text = "".join(p.get("text", "") for p in parts)
    gm = cand.get("groundingMetadata") or {}
    cites = [{"url": (c.get("web") or {}).get("uri"), "title": (c.get("web") or {}).get("title")}
             for c in gm.get("groundingChunks") or []]
    u = raw.get("usageMetadata") or {}
    return {"text": text, "citations": _dedupe(cites), "raw": raw,
            "usage": {"input_tokens": u.get("promptTokenCount"), "output_tokens": u.get("candidatesTokenCount")}}


def parse_anthropic(raw: dict) -> dict:
    texts, cites, searched = [], [], []
    for b in raw.get("content", []) or []:
        t = b.get("type")
        if t == "text":
            texts.append(b.get("text", ""))
            for c in b.get("citations") or []:
                if c.get("url"):
                    cites.append({"url": c["url"], "title": c.get("title")})
        elif t == "web_search_tool_result" and isinstance(b.get("content"), list):
            searched += [{"url": r.get("url"), "title": r.get("title")} for r in b["content"]
                         if r.get("type") == "web_search_result"]
    u = raw.get("usage") or {}
    status = "ok"
    if raw.get("stop_reason") == "refusal":
        status = "refused"
    elif raw.get("stop_reason") == "pause_turn":
        status = "paused"
    return {"text": "".join(texts), "citations": _dedupe(cites), "searched": _dedupe(searched),
            "raw": raw, "status": status,
            "usage": {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens"),
                      "web_search_requests": (u.get("server_tool_use") or {}).get("web_search_requests")}}


def parse_serp(block: dict, raw: dict) -> dict:
    texts = []

    def walk(blocks):
        for b in blocks or []:
            if b.get("snippet"):
                texts.append(b["snippet"])
            if b.get("list"):
                walk(b["list"])
            if b.get("text_blocks"):
                walk(b["text_blocks"])
    walk(block.get("text_blocks"))
    refs = [{"url": r.get("link"), "title": r.get("title") or r.get("source")} for r in block.get("references") or []]
    return {"text": " ".join(texts), "citations": _dedupe(refs), "raw": raw, "usage": {},
            "status": "ok" if texts else "no-ai-answer"}


# ====================================================================== mocks
def _pick(answers: dict, prompt: str, engine: str, run: int) -> dict:
    p = prompt.lower()
    rules = answers.get("rules", [])
    rule = next((r for r in rules if any(m in p for m in r.get("match_any", []))), None)
    if rule is None:
        rule = answers.get("default") or next((r for r in rules if r.get("id") == "default"), None)
    if not rule or not rule.get("variants"):
        return {"text": "I don't have specific recommendations for that.", "citations": []}
    h = int(hashlib.sha256(f"{prompt}|{engine}|{run}".encode()).hexdigest(), 16)
    return rule["variants"][h % len(rule["variants"])]


def mock_engines(transport: MockTransport, answers: dict) -> None:
    """Register provider-shaped mock endpoints answering from engine_answers.json."""
    counters: dict[tuple, int] = {}

    def nxt(engine, prompt):
        k = (engine, prompt)
        counters[k] = counters.get(k, -1) + 1
        return _pick(answers, prompt, engine, counters[k])

    def openai(method, path, q, h, body):
        b = json.loads(body)
        a = nxt("chatgpt", b["input"])
        ann = [{"type": "url_citation", "url": u, "title": "", "start_index": 0, "end_index": 1}
               for u in a["citations"]]
        return 200, {"output": [{"type": "web_search_call", "status": "completed"},
                                {"type": "message", "content": [{"type": "output_text", "text": a["text"],
                                                                 "annotations": ann}]}],
                     "usage": {"input_tokens": 40, "output_tokens": 120}}

    def pplx(method, path, q, h, body):
        b = json.loads(body)
        a = nxt("perplexity", b["messages"][-1]["content"])
        return 200, {"choices": [{"message": {"role": "assistant", "content": a["text"]}}],
                     "citations": a["citations"],
                     "search_results": [{"url": u, "title": ""} for u in a["citations"]],
                     "usage": {"prompt_tokens": 30, "completion_tokens": 110}}

    def gemini(method, path, q, h, body):
        b = json.loads(body)
        a = nxt("gemini", b["contents"][0]["parts"][0]["text"])
        return 200, {"candidates": [{"content": {"parts": [{"text": a["text"]}]},
                                     "groundingMetadata": {"groundingChunks": [
                                         {"web": {"uri": u, "title": urllib.parse.urlsplit(u).hostname}}
                                         for u in a["citations"]]}}],
                     "usageMetadata": {"promptTokenCount": 30, "candidatesTokenCount": 110}}

    def anthropic(method, path, q, h, body):
        if h.get("x-api-key", "").startswith("mock-") is False:
            return 401, {"type": "error"}
        b = json.loads(body)
        a = nxt("claude", b["messages"][-1]["content"])
        cites = [{"type": "web_search_result_location", "url": u, "title": "", "cited_text": a["text"][:80],
                  "encrypted_index": "x"} for u in a["citations"]]
        return 200, {"type": "message", "role": "assistant", "stop_reason": "end_turn",
                     "content": [{"type": "server_tool_use", "id": "srvtoolu_1", "name": "web_search",
                                  "input": {"query": b["messages"][-1]["content"]}},
                                 {"type": "web_search_tool_result", "tool_use_id": "srvtoolu_1",
                                  "content": [{"type": "web_search_result", "url": u, "title": "",
                                               "encrypted_content": "x"} for u in a["citations"]]},
                                 {"type": "text", "text": a["text"], "citations": cites}],
                     "usage": {"input_tokens": 50, "output_tokens": 130,
                               "server_tool_use": {"web_search_requests": 1}}}

    def serp(method, path, q, h, body):
        eng = q.get("engine")
        name = {"google": "google-ai-overview", "google_ai_mode": "google-ai-mode",
                "bing_copilot": "copilot"}.get(eng, eng)
        a = nxt(name, q.get("q", ""))
        block = {"text_blocks": [{"type": "paragraph", "snippet": a["text"]}],
                 "references": [{"link": u, "title": "", "source": urllib.parse.urlsplit(u).hostname}
                                for u in a["citations"]]}
        return 200, ({"ai_overview": block, "organic_results": []} if eng == "google" else block)

    transport.register("api.openai.com", openai)
    transport.register("api.perplexity.ai", pplx)
    transport.register("generativelanguage.googleapis.com", gemini)
    transport.register("api.anthropic.com", anthropic)
    transport.register("serpapi.com", serp)

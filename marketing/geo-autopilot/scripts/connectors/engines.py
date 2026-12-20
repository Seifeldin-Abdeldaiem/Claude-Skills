#!/usr/bin/env python3
"""AI answer-engine clients for the Visibility Runner (stdlib only).

Engines (name -> provider):
  chatgpt             OpenAI Responses API with the web_search tool
  perplexity          Perplexity Agent API (POST /v1/agent, model "perplexity/sonar", web_search tool)
  gemini              Gemini generateContent with Google Search grounding (citation redirects resolved)
  claude              Anthropic Messages API with the server-side web search tool
  grok                xAI Responses API (POST /v1/responses) with the web_search tool
  google-ai-overview  SERP provider (SerpApi engine=google, ai_overview block)
  google-ai-mode      SERP provider (SerpApi engine=google_ai_mode)
  copilot             SERP provider (SerpApi engine=bing_copilot)

Each engine returns one normalised record:
  {engine, prompt, run, text, citations:[{url,title}], usage:{...}, cost_usd, raw, status}

Model ids are configuration, never hard-coded: set GEO_OPENAI_MODEL,
GEO_PERPLEXITY_MODEL (an Agent API id such as "perplexity/sonar"; bare Sonar ids
like "sonar" return 400 on the Agent API), GEO_GEMINI_MODEL, GEO_ANTHROPIC_MODEL,
GEO_XAI_MODEL (or pass models={...}). Keys come only from the environment:
OPENAI_API_KEY, PERPLEXITY_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY,
XAI_API_KEY, SERPAPI_API_KEY.

Optional switches: GEO_XAI_X_SEARCH=1 adds xAI's x_search tool (off by default);
GEO_ANTHROPIC_FALLBACKS=0/1 forces the server-side refusal fallback off/on (by
default it is sent only for model families that support it, not Haiku).

Gemini grounding chunk URIs are vertexaisearch.cloud.google.com redirects. Each is
resolved at run time with one request that does not follow redirects (the
Location header is the cited page), cached per client; when that fails the
citation falls back to https://{web.title}/ with "resolved": false. The redirect
host itself is never counted as a citation.

See references/api-verification-2026-12.md for the docs each format was checked against.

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

ENGINES = ["chatgpt", "perplexity", "gemini", "claude", "google-ai-overview", "google-ai-mode", "copilot", "grok"]

# Rough per-call cost estimates in USD (tokens + search fees). Override in run.json "engine_costs".
EST_COST = {"chatgpt": 0.03, "perplexity": 0.01, "gemini": 0.04, "claude": 0.04,
            "google-ai-overview": 0.015, "google-ai-mode": 0.015, "copilot": 0.015, "grok": 0.04}

MODEL_ENV = {"chatgpt": "GEO_OPENAI_MODEL", "perplexity": "GEO_PERPLEXITY_MODEL",
             "gemini": "GEO_GEMINI_MODEL", "claude": "GEO_ANTHROPIC_MODEL", "grok": "GEO_XAI_MODEL"}

KEY_ENV = {"chatgpt": "OPENAI_API_KEY", "perplexity": "PERPLEXITY_API_KEY", "gemini": "GEMINI_API_KEY",
           "claude": "ANTHROPIC_API_KEY", "grok": "XAI_API_KEY", "google-ai-overview": "SERPAPI_API_KEY",
           "google-ai-mode": "SERPAPI_API_KEY", "copilot": "SERPAPI_API_KEY"}

GEMINI_REDIRECT_HOST = "vertexaisearch.cloud.google.com"
ANTHROPIC_MAX_CONTINUATIONS = 2
# Model families documented without server-side refusal fallbacks (the bundled Claude API reference).
ANTHROPIC_NO_FALLBACK = ("haiku",)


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
        self._redirects: dict[str, str | None] = {}   # per-run cache of resolved Gemini redirects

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
        # Sonar Chat Completions ended 2026-09-27; the Agent API needs "perplexity/<model>" ids and the
        # web_search tool (search is opt-in: without it there are no citations).
        key = cred("PERPLEXITY_API_KEY", self.transport)
        raw = self._post("https://api.perplexity.ai/v1/agent",
                         {"Authorization": f"Bearer {key}"},
                         {"model": self.model(), "input": prompt, "tools": [{"type": "web_search"}]},
                         "agent.create")
        return parse_perplexity(raw)

    # ------------------------------------------------------------------ xAI Grok
    def _grok(self, prompt):
        key = cred("XAI_API_KEY", self.transport)
        tools = [{"type": "web_search"}]
        if os.environ.get("GEO_XAI_X_SEARCH", "").strip().lower() in ("1", "true", "yes", "on"):
            tools.append({"type": "x_search"})
        raw = self._post("https://api.x.ai/v1/responses", {"Authorization": f"Bearer {key}"},
                         {"model": self.model(), "input": prompt, "tools": tools}, "responses.create")
        return parse_grok(raw)

    # ------------------------------------------------------------------ Gemini
    def _gemini(self, prompt):
        key = cred("GEMINI_API_KEY", self.transport)
        model = urllib.parse.quote(self.model(), safe="")
        raw = self._post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                         {"x-goog-api-key": key},
                         {"contents": [{"parts": [{"text": prompt}]}], "tools": [{"google_search": {}}]},
                         "generateContent")
        rec = parse_gemini(raw)
        rec["citations"] = _dedupe(self._resolve_gemini(rec["citations"]), keep=("resolved",))
        return rec

    def resolve_redirect(self, uri: str) -> str | None:
        """Location of a grounding redirect, read without following it; cached per client."""
        if uri in self._redirects:
            return self._redirects[uri]
        target = None
        try:
            res = self.call("GET", uri, mutating=False, cost=0.0, op="grounding.redirect", follow_redirects=False)
            loc = (res.header("location") if res is not None else "") or ""
            if res is not None and 300 <= res.status < 400 and loc.startswith(("http://", "https://")) \
                    and _host(loc) != GEMINI_REDIRECT_HOST:
                target = loc
        except ConnectorError:
            target = None
        self._redirects[uri] = target
        return target

    def _resolve_gemini(self, cites: list[dict]) -> list[dict]:
        out = []
        for c in cites:
            url = c.get("url") or ""
            if _host(url) != GEMINI_REDIRECT_HOST:
                out.append(c)
                continue
            target = self.resolve_redirect(url)
            if target:
                out.append({"url": target, "title": c.get("title") or "", "resolved": True})
                continue
            dom = (c.get("title") or "").strip().lower()
            if dom and "." in dom and " " not in dom and "/" not in dom and _host("https://" + dom) != GEMINI_REDIRECT_HOST:
                out.append({"url": f"https://{dom}/", "title": c.get("title") or "", "resolved": False})
            # unresolvable and no usable domain: dropped, never counted as the redirect host
        return out

    # ------------------------------------------------------------------ Anthropic
    def anthropic_fallbacks(self, model: str) -> bool:
        """Send the server-side refusal fallback only where the model supports it.
        GEO_ANTHROPIC_FALLBACKS=1/0 overrides; otherwise off for Haiku-family models."""
        flag = os.environ.get("GEO_ANTHROPIC_FALLBACKS", "").strip().lower()
        if flag in ("1", "true", "yes", "on"):
            return True
        if flag in ("0", "false", "no", "off"):
            return False
        return not any(f in model.lower() for f in ANTHROPIC_NO_FALLBACK)

    def _claude(self, prompt):
        key = cred("ANTHROPIC_API_KEY", self.transport)
        model = self.model()
        messages: list[dict] = [{"role": "user", "content": prompt}]
        body = {"model": model, "max_tokens": 4096, "messages": messages,
                "tools": [{"type": "web_search_20260318", "name": "web_search", "max_uses": 5}]}
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
        if self.anthropic_fallbacks(model):
            # Server-side refusal fallback: a declined request is re-run on a fallback model.
            body["fallbacks"] = "default"
            headers["anthropic-beta"] = "server-side-fallback-2026-07-01"
        raw = self._post("https://api.anthropic.com/v1/messages", headers, body, "messages.create")
        content = list(raw.get("content") or [])
        turns = 0
        # pause_turn: the server paused a long server-tool turn. Send the conversation back with the
        # assistant content appended and the API resumes it (bounded).
        while raw.get("stop_reason") == "pause_turn" and turns < ANTHROPIC_MAX_CONTINUATIONS:
            turns += 1
            body["messages"] = [messages[0], {"role": "assistant", "content": content}]
            raw = self._post("https://api.anthropic.com/v1/messages", headers, body, "messages.create")
            content += list(raw.get("content") or [])
        merged = {**raw, "content": content}
        rec = parse_anthropic(merged)
        rec["usage"]["continuations"] = turns
        return rec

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
def _host(url: str) -> str:
    try:
        return (urllib.parse.urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def _dedupe(cites: list[dict], keep: tuple = ()) -> list[dict]:
    seen, out = set(), []
    for c in cites:
        u = (c.get("url") or "").strip()
        if u and u not in seen:
            seen.add(u)
            rec = {"url": u, "title": c.get("title") or ""}
            rec.update({k: c[k] for k in keep if k in c})
            out.append(rec)
    return out


def _responses_walk(raw: dict, in_text_only: bool = False) -> tuple[list[str], list[dict], list[dict]]:
    """Walk an OpenAI-Responses-shaped output[] -> (texts, cited, annotated-but-not-in-text).
    With ``in_text_only`` a url_citation counts as cited only when its start/end offsets fall inside
    its output_text (xAI may annotate every source read, not only those cited in the text)."""
    texts, cites, rest = [], [], []
    for item in raw.get("output", []) or []:
        if not isinstance(item, dict) or item.get("type") != "message":
            continue
        for part in item.get("content", []) or []:
            if not isinstance(part, dict) or part.get("type") != "output_text":
                continue
            text = part.get("text", "") or ""
            texts.append(text)
            for a in part.get("annotations", []) or []:
                if not isinstance(a, dict) or a.get("type") != "url_citation":
                    continue
                c = {"url": a.get("url"), "title": a.get("title")}
                if in_text_only:
                    s, e = a.get("start_index"), a.get("end_index")
                    inside = isinstance(s, int) and isinstance(e, int) and 0 <= s < e <= len(text)
                    (cites if inside else rest).append(c)
                else:
                    cites.append(c)
    return texts, cites, rest


def parse_openai(raw: dict) -> dict:
    texts, cites, _ = _responses_walk(raw)
    u = raw.get("usage") or {}
    return {"text": "\n".join(texts), "citations": _dedupe(cites), "raw": raw,
            "usage": {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens")}}


def parse_grok(raw: dict) -> dict:
    """xAI Responses: cited = url_citation annotations inside the answer text; every other source
    (out-of-range annotations, the top-level ``citations`` list) is kept as ``searched``."""
    texts, cites, rest = _responses_walk(raw, in_text_only=True)
    rest += [{"url": u} if isinstance(u, str) else {"url": (u or {}).get("url"), "title": (u or {}).get("title")}
             for u in raw.get("citations") or []]
    cited = _dedupe(_label_titles(cites))
    have = {c["url"] for c in cited}
    u = raw.get("usage") or {}
    return {"text": "\n".join(texts), "citations": cited,
            "searched": [c for c in _dedupe(_label_titles(rest)) if c["url"] not in have], "raw": raw,
            "usage": {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens"),
                      "server_side_tool_usage": raw.get("server_side_tool_usage")}}


def _label_titles(cites: list[dict], known: list[dict] = ()) -> list[dict]:
    """xAI/Perplexity url_citation titles can be numeric labels ("1"): use a known page title instead."""
    by_url = {k.get("url"): k.get("title") for k in known if k.get("title")}
    out = []
    for c in cites:
        t = str(c.get("title") or "").strip()
        if not t or t.isdigit():
            t = by_url.get(c.get("url")) or ""
        out.append({**c, "title": t})
    return out


def _search_result_items(item: dict) -> list[dict]:
    for k in ("results", "search_results", "sources"):
        if isinstance(item.get(k), list):
            return [r for r in item[k] if isinstance(r, dict)]
    return []


def parse_perplexity(raw: dict) -> dict:
    """Agent API typed output[] (message text + url_citation annotations + a search_results item).
    The item layout is not confirmed by the official page, so it is read defensively, and the old
    Sonar chat-completions shape still parses while traffic is converted in stages."""
    if isinstance(raw.get("output"), list):
        texts, cites, _ = _responses_walk(raw)
        searched = []
        for item in raw["output"]:
            if isinstance(item, dict) and item.get("type") == "search_results":
                searched += [{"url": r.get("url"), "title": r.get("title")} for r in _search_result_items(item)]
        searched += [{"url": r.get("url"), "title": r.get("title")} for r in raw.get("search_results") or []
                     if isinstance(r, dict)]
        # cited = inline url_citation annotations; without any, the sources used stand in for them
        cited = _dedupe(_label_titles(cites, searched)) or _dedupe(searched)
        u = raw.get("usage") or {}
        return {"text": "\n".join(texts), "citations": cited, "searched": _dedupe(searched), "raw": raw,
                "usage": {"input_tokens": u.get("input_tokens"), "output_tokens": u.get("output_tokens")}}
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
    # Chunk URIs are vertexaisearch redirects; EngineClient._gemini resolves them before scoring.
    return {"text": text, "citations": _dedupe(cites), "raw": raw,
            "web_search_queries": list(gm.get("webSearchQueries") or []),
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

    def _anns(text, urls):
        n = max(len(text), 1)
        return [{"type": "url_citation", "url": u, "title": str(i + 1),
                 "start_index": min(i, n - 1), "end_index": n} for i, u in enumerate(urls)]

    def pplx(method, path, q, h, body):
        if path.rstrip("/") not in ("/v1/agent", "/v1/responses"):
            return 404, {"error": {"message": "mock: Sonar chat completions ended; use /v1/agent"}}
        b = json.loads(body)
        model = str(b.get("model", ""))
        if model != "mock-model" and "/" not in model:
            return 400, {"error": {"message": f"model '{model}' is not an Agent API model id"}}
        if not any(t.get("type") == "web_search" for t in b.get("tools") or []):
            return 200, {"object": "response", "status": "completed",
                         "output": [{"type": "message", "role": "assistant", "content": [
                             {"type": "output_text", "text": "I can't search without the web_search tool.",
                              "annotations": []}]}],
                         "usage": {"input_tokens": 30, "output_tokens": 20}}
        a = nxt("perplexity", b["input"])
        return 200, {"object": "response", "status": "completed", "model": model,
                     "output": [{"type": "search_results", "results": [
                                    {"url": u, "title": "", "date": None} for u in a["citations"]]},
                                {"type": "message", "role": "assistant", "content": [
                                    {"type": "output_text", "text": a["text"],
                                     "annotations": _anns(a["text"], a["citations"])}]}],
                     "usage": {"input_tokens": 30, "output_tokens": 110}}

    redirects: dict[str, str] = {}

    def to_redirect(u: str) -> str:
        tok = "AUZIY" + hashlib.sha256(u.encode()).hexdigest()[:40]
        redirects[tok] = u
        return f"https://{GEMINI_REDIRECT_HOST}/grounding-api-redirect/{tok}"

    def gemini(method, path, q, h, body):
        b = json.loads(body)
        a = nxt("gemini", b["contents"][0]["parts"][0]["text"])
        return 200, {"candidates": [{"content": {"parts": [{"text": a["text"]}]},
                                     "groundingMetadata": {
                                         "webSearchQueries": [b["contents"][0]["parts"][0]["text"]],
                                         "groundingChunks": [
                                             {"web": {"uri": to_redirect(u),
                                                      "title": urllib.parse.urlsplit(u).hostname}}
                                             for u in a["citations"]]}}],
                     "usageMetadata": {"promptTokenCount": 30, "candidatesTokenCount": 110}}

    def vertex_redirect(method, path, q, h, body):
        tok = path.rsplit("/", 1)[-1]
        if tok not in redirects:
            return Response(404, {"content-type": "text/html"}, b"expired")
        return Response(302, {"Location": redirects[tok], "content-type": "text/html"}, b"")

    def grok(method, path, q, h, body):
        b = json.loads(body)
        a = nxt("grok", b["input"])
        text = a["text"]
        anns = _anns(text, a["citations"])
        # xAI may annotate sources it read but did not cite: offsets outside the text
        anns.append({"type": "url_citation", "url": "https://x.com/i/status/1", "title": "99",
                     "start_index": len(text) + 5, "end_index": len(text) + 9})
        return 200, {"id": "resp_mock", "object": "response", "status": "completed",
                     "output": [{"type": "web_search_call", "status": "completed"},
                                {"type": "message", "role": "assistant",
                                 "content": [{"type": "output_text", "text": text, "annotations": anns}]}],
                     "citations": list(a["citations"]) + ["https://x.com/i/status/1"],
                     "server_side_tool_usage": {"web_search": 1},
                     "usage": {"input_tokens": 40, "output_tokens": 120}}

    def anthropic(method, path, q, h, body):
        if h.get("x-api-key", "").startswith("mock-") is False:
            return 401, {"type": "error"}
        b = json.loads(body)
        if "fallbacks" in b and any(f in str(b.get("model", "")).lower() for f in ANTHROPIC_NO_FALLBACK):
            return 400, {"type": "error", "error": {"type": "invalid_request_error",
                                                    "message": "fallbacks: not supported for this model"}}
        if "fallbacks" in b and "server-side-fallback" not in h.get("anthropic-beta", ""):
            return 400, {"type": "error", "error": {"type": "invalid_request_error",
                                                    "message": "fallbacks requires the beta header"}}
        a = nxt("claude", b["messages"][0]["content"])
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
    transport.register(GEMINI_REDIRECT_HOST, vertex_redirect)
    transport.register("api.x.ai", grok)
    transport.register("api.anthropic.com", anthropic)
    transport.register("serpapi.com", serp)

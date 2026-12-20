"""liquid_mini.py - a small, strict subset of Shopify Liquid for the mock storefront and tests.

Enough to render theme snippets the way Shopify would, so a re-crawl verifies the real output:
tags ``if/elsif/else/endif``, ``unless``, ``case/when/else/endcase``, ``comment``, ``assign``, ``render``
(with ``name: value`` arguments); expressions with ``== != > < >= <= contains and or``, ``blank``,
``nil``, ``true``/``false``; filters ``json default money_without_currency remove prepend append
image_url escape upcase downcase size strip``; whitespace control with ``-``.
Unknown tags are dropped. Not a general Liquid engine; it never executes code.
"""
from __future__ import annotations

import html
import json
import re

_TOKEN = re.compile(r"(\{%-?.*?-?%\}|\{\{-?.*?-?\}\})", re.S)
_STR = re.compile(r"""'([^']*)'|"([^"]*)\"""")
BLANK = object()


def tokenize(text: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for part in _TOKEN.split(text):
        if not part:
            continue
        if part.startswith("{%") or part.startswith("{{"):
            kind = "tag" if part.startswith("{%") else "out"
            ltrim, rtrim = part[2] == "-", part[-3] == "-"
            body = part[3 if ltrim else 2: -3 if rtrim else -2].strip()
            if ltrim and out and out[-1][0] == "text":
                out[-1] = ("text", out[-1][1].rstrip())
            out.append((kind, body))
            if rtrim:
                out.append(("rtrim", ""))
        else:
            if out and out[-1][0] == "rtrim":
                out.pop()
                part = part.lstrip()
            out.append(("text", part))
    return [t for t in out if t[0] != "rtrim"]


def parse(tokens: list, i: int = 0, stop: tuple = ()) -> tuple[list, int, str]:
    nodes: list = []
    while i < len(tokens):
        kind, body = tokens[i]
        word = body.split(None, 1)[0] if kind == "tag" and body else ""
        if kind == "tag" and word in stop:
            return nodes, i, body
        i += 1
        if kind == "text":
            nodes.append(("text", body))
        elif kind == "out":
            nodes.append(("out", body))
        elif word == "comment":
            while i < len(tokens) and not (tokens[i][0] == "tag" and tokens[i][1].startswith("endcomment")):
                i += 1
            i += 1
        elif word in ("if", "unless"):
            branches, cond = [], body[len(word):].strip()
            if word == "unless":
                cond = f"__not__ {cond}"
            while True:
                block, i, end = parse(tokens, i, ("elsif", "else", "endif", "endunless"))
                branches.append((cond, block))
                i += 1
                ew = end.split(None, 1)[0]
                if ew == "elsif":
                    cond = end[5:].strip()
                elif ew == "else":
                    block, i, _ = parse(tokens, i, ("endif", "endunless"))
                    branches.append(("true", block))
                    i += 1
                    break
                else:
                    break
            nodes.append(("if", branches))
        elif word == "case":
            subject, whens, default = body[4:].strip(), [], None
            _, i, end = parse(tokens, i, ("when", "else", "endcase"))
            while end.split(None, 1)[0] != "endcase":
                i += 1
                if end.startswith("when"):
                    vals = [v.strip() for v in re.split(r",|\bor\b", end[4:])]
                    block, i, end = parse(tokens, i, ("when", "else", "endcase"))
                    whens.append((vals, block))
                else:
                    default, i, end = parse(tokens, i, ("endcase",))
            i += 1
            nodes.append(("case", subject, whens, default))
        elif word == "assign":
            name, expr = body[6:].split("=", 1)
            nodes.append(("assign", name.strip(), expr.strip()))
        elif word == "render":
            m = re.match(r"render\s+'([\w-]+)'\s*,?\s*(.*)", body)
            if m:
                args = dict((k.strip(), v.strip()) for k, v in re.findall(r"([\w-]+)\s*:\s*([^,]+)", m.group(2)))
                nodes.append(("render", m.group(1), args))
    return nodes, i, ""


def lookup(path: str, ctx: dict):
    cur = ctx
    for part in path.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        elif part == "size" and isinstance(cur, (list, str)):
            cur = len(cur)
        else:
            return None
    return cur


def literal(tok: str, ctx: dict):
    tok = tok.strip()
    m = _STR.fullmatch(tok)
    if m:
        return m.group(1) if m.group(1) is not None else m.group(2)
    if re.fullmatch(r"-?\d+", tok):
        return int(tok)
    if re.fullmatch(r"-?\d+\.\d+", tok):
        return float(tok)
    if tok in ("true", "false"):
        return tok == "true"
    if tok in ("nil", "null"):
        return None
    if tok in ("blank", "empty"):
        return BLANK
    return lookup(tok, ctx)


def is_blank(v) -> bool:
    return v is None or v is False or v == "" or v == [] or v == {}


def compare(a, op, b) -> bool:
    if b is BLANK or a is BLANK:
        other = a if b is BLANK else b
        return is_blank(other) if op == "==" else not is_blank(other)
    try:
        return {"==": lambda: a == b, "!=": lambda: a != b, ">": lambda: a > b, "<": lambda: a < b,
                ">=": lambda: a >= b, "<=": lambda: a <= b,
                "contains": lambda: b in a if a is not None else False}[op]()
    except TypeError:
        return False


def truthy(cond: str, ctx: dict) -> bool:
    if cond.startswith("__not__ "):
        return not truthy(cond[8:], ctx)
    ors = re.split(r"\s+or\s+", cond)
    for o in ors:
        ok = True
        for part in re.split(r"\s+and\s+", o):
            m = re.match(r"(.+?)\s*(==|!=|>=|<=|>|<|\bcontains\b)\s*(.+)", part)
            if m:
                v = compare(literal(m.group(1), ctx), m.group(2), literal(m.group(3), ctx))
            else:
                x = literal(part, ctx)
                v = x is not None and x is not False and x is not BLANK
            ok = ok and v
        if ok:
            return True
    return False


def apply_filters(expr: str, ctx: dict):
    parts = [p.strip() for p in re.split(r"\|(?=(?:[^'\"]|'[^']*'|\"[^\"]*\")*$)", expr)]
    val = literal(parts[0], ctx)
    for f in parts[1:]:
        name, _, argstr = f.partition(":")
        args = [literal(a, ctx) for a in re.findall(r"""'[^']*'|"[^"]*"|[^,\s]+(?:\s*:\s*\S+)?""", argstr)
                if ":" not in a or a.startswith(("'", '"'))]
        name = name.strip()
        if name == "json":
            val = json.dumps(val)
        elif name == "default":
            val = args[0] if is_blank(val) and args else val
        elif name == "money_without_currency":
            val = f"{(val or 0) / 100:,.2f}"
        elif name == "remove":
            val = str(val or "").replace(str(args[0]), "") if args else val
        elif name == "prepend":
            val = f"{args[0]}{val or ''}" if args else val
        elif name == "append":
            val = f"{val or ''}{args[0]}" if args else val
        elif name == "image_url":
            val = str(val or "")
        elif name == "escape":
            val = html.escape(str(val or ""))
        elif name == "upcase":
            val = str(val or "").upper()
        elif name == "downcase":
            val = str(val or "").lower()
        elif name == "strip":
            val = str(val or "").strip()
        elif name == "size":
            val = len(val or "")
    return val


def render_nodes(nodes: list, ctx: dict, files: dict, depth: int) -> str:
    out = []
    for n in nodes:
        k = n[0]
        if k == "text":
            out.append(n[1])
        elif k == "out":
            v = apply_filters(n[1], ctx)
            out.append("" if v is None or v is BLANK else (str(v).lower() if isinstance(v, bool) else str(v)))
        elif k == "if":
            for cond, block in n[1]:
                if cond == "true" or truthy(cond, ctx):
                    out.append(render_nodes(block, ctx, files, depth))
                    break
        elif k == "case":
            subj = literal(n[1], ctx)
            for vals, block in n[2]:
                if any(literal(v, ctx) == subj for v in vals):
                    out.append(render_nodes(block, ctx, files, depth))
                    break
            else:
                if n[3]:
                    out.append(render_nodes(n[3], ctx, files, depth))
        elif k == "assign":
            ctx[n[1]] = apply_filters(n[2], ctx)
        elif k == "render" and depth < 4:
            sub = {**ctx, **{a: literal(v, ctx) for a, v in n[2].items()}}
            out.append(render(files.get(f"snippets/{n[1]}.liquid", ""), sub, files, depth + 1))
    return "".join(out)


def render(text: str, ctx: dict, files: dict | None = None, depth: int = 0) -> str:
    nodes, _, _ = parse(tokenize(text or ""))
    return render_nodes(nodes, dict(ctx), files or {}, depth)

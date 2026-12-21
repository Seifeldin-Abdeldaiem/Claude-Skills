/* AI salesperson widget. Answers only from knowledge.json, the store's own settled facts and product data.
   <script src="widget.js" data-knowledge="knowledge.json" data-server="" defer></script>
   No tracking, no cookies, no storage. With data-server set, questions go to that server; without it nothing leaves the page. */
(function () {
  "use strict";
  // --- answering: mirrors answer() in ai_salesperson.py; tests/test_ai_services.py checks both give the same replies
  function stem(w) { return w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w; }
  function words(t, stop) {
    return (String(t || "").toLowerCase().match(/[a-z0-9]+/g) || []).filter(function (w) { return !stop.has(w); }).map(stem);
  }
  function money(k, n) { return k.currency + n.toFixed(2).replace(/\.00$/, ""); }
  function handoff(k, lead) {
    return { kind: "handoff", text: lead + (k.contact ? " You can ask the team at " + k.contact + "." : " Please ask the team through the contact page."), sources: [], products: [] };
  }
  function find(k, qw, cap) {
    var n = Math.max(1, k.products.length), df = {}, rows = [];
    k._w = k._w || k.products.map(function (p) { return { t: new Set(words(p.t, k._stop)), d: new Set(words(p.d, k._stop)) }; });
    k._w.forEach(function (x) { x.t.forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    var uniq = Array.from(new Set(qw));
    k.products.forEach(function (p, i) {
      if (cap && p.p > cap) return;
      var score = 0, hits = 0;
      uniq.forEach(function (w) {
        var v = k._w[i].t.has(w) ? 3 : k._w[i].d.has(w) ? 1 : 0;
        if (v) { hits++; score += v * (1 + Math.pow(n / (1 + (df[w] || 0)), 0.25)); }
      });
      if (uniq.length ? hits * 2 >= uniq.length : cap) rows.push([-(p.s ? 1 : 0), -score, i, p]);
    });
    rows.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0] || a[2] - b[2]; });
    return rows.map(function (r) { return r[3]; });
  }
  function answer(k, q) {
    k._stop = k._stop || new Set(k.rules.stop);
    q = String(q || "").slice(0, 500);
    var low = q.toLowerCase(), i;
    if (new RegExp(k.rules.person, "i").test(q)) return handoff(k, "That needs a person, and I can't see orders or accounts.");
    for (i = 0; i < k.rules.topics.length; i++) {
      var r = k.rules.topics[i];
      if (!new RegExp(r.match, "i").test(q)) continue;
      var got = r.topics.filter(function (t) { return k.facts[t]; });
      if (!got.length || r.topics.some(function (t) { return k.held.indexOf(t) >= 0; }))
        return handoff(k, "I don't have a confirmed answer on that, so I won't guess.");
      return { kind: "fact", text: got.map(function (t) { return k.facts[t].answer; }).join(" "), sources: got.map(function (t) { return k.facts[t].source; }), products: [] };
    }
    var m = low.match(new RegExp(k.rules.cap)), cap = m ? parseFloat(m[1].replace(/,/g, "")) : 0;
    var qw = words(m ? low.replace(m[0], " ") : low, k._stop);
    if (!qw.length && !cap) return { kind: "help", text: "Tell me what you're looking for, or ask about delivery, returns or a product.", sources: [], products: [] };
    var hit = find(k, qw, cap);
    if (!hit.length) return handoff(k, "I couldn't find that in the store.");
    var top = hit[0], tw = new Set(words(top.t, k._stop)), left = qw.filter(function (w) { return !tw.has(w); });
    if (left.length) {
      var best = null, bs = 0;
      (top.d.match(/[^.!?]+[.!?]*/g) || []).forEach(function (s) {
        var sw = new Set(words(s, k._stop)), c = left.filter(function (w) { return sw.has(w); }).length;
        if (c > bs) { bs = c; best = s.trim(); }
      });
      if (best) return { kind: "product", text: "The product page for " + top.t + " says: “" + best + "”", sources: [k.store + "/products/" + top.h], products: [top.h] };
      if (new RegExp(k.rules.ask, "i").test(q)) {
        var h = handoff(k, "The product page for " + top.t + " doesn't say, so I won't guess.");
        h.products = [top.h];
        return h;
      }
    }
    var some = hit.slice(0, 3);
    return { kind: "products", text: some.length === 1 ? "This is the closest match:" : "These are the closest matches:", sources: some.map(function (p) { return k.store + "/products/" + p.h; }), products: some.map(function (p) { return p.h; }) };
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { answer: answer }; return; }

  // --- the chat panel
  var me = document.currentScript, base = (me && me.src) || location.href;
  var src = new URL((me && me.dataset.knowledge) || "knowledge.json", base).href, server = (me && me.dataset.server) || "";
  var host = document.createElement("div"), root = host.attachShadow({ mode: "open" }), K = null, opened = false;
  var css = document.createElement("style");
  css.textContent = ":host{all:initial;--t:#1d1d1f;--o:#fff;--bg:#fff;--ink:#1d1d1f;--soft:#66666b;--line:rgba(0,0,0,.12);--me:#f0f0f3}" +
    "@media(prefers-color-scheme:dark){:host{--bg:#1c1c1e;--ink:#f5f5f7;--soft:#a5a5ab;--line:rgba(255,255,255,.16);--me:#2c2c30;--t:#f5f5f7;--o:#1d1d1f}}" +
    "*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif}[hidden]{display:none!important}" +
    ".b{position:fixed;right:20px;bottom:20px;z-index:2147483000;min-height:48px;padding:0 20px;border:0;border-radius:999px;background:var(--t);color:var(--o);font-size:16px;font-weight:600;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.22)}" +
    ".p{position:fixed;right:20px;bottom:20px;z-index:2147483001;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100dvh - 40px));display:flex;flex-direction:column;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:22px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.28)}" +
    ".h{display:flex;align-items:center;justify-content:space-between;padding:12px 8px 12px 18px;border-bottom:1px solid var(--line)}.h b{display:block;font-size:16px}.h span{font-size:13px;color:var(--soft)}" +
    ".x{width:44px;height:44px;border:0;background:none;color:var(--ink);font-size:20px;cursor:pointer;border-radius:12px}" +
    ".l{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:10px}.m{max-width:88%;font-size:15px;line-height:1.45;overflow-wrap:anywhere;white-space:pre-wrap}" +
    ".u{align-self:flex-end;background:var(--me);padding:9px 13px;border-radius:16px}.s{font-size:13px;color:var(--soft)}.s a{color:inherit}" +
    ".c{display:flex;justify-content:space-between;align-items:center;gap:14px;min-height:48px;padding:10px 14px;border:1px solid var(--line);border-radius:14px;text-decoration:none;color:var(--ink);font-size:15px}.c i{font-style:normal;color:var(--soft);white-space:nowrap}" +
    "form{display:flex;gap:8px;padding:12px;border-top:1px solid var(--line)}input{flex:1;min-width:0;min-height:44px;padding:0 14px;font-size:16px;border:1px solid var(--line);border-radius:14px;background:var(--bg);color:var(--ink)}" +
    ".g{min-height:44px;padding:0 16px;border:0;border-radius:14px;background:var(--t);color:var(--o);font-size:15px;font-weight:600;cursor:pointer}:focus-visible{outline:3px solid #4c8dff;outline-offset:2px}";
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  var btn = el("button", "b", "Ask us"), panel = el("div", "p"), head = el("div", "h"), log = el("div", "l"), form = el("form"), input = el("input"), send = el("button", "g", "Ask");
  var who = el("div"), title = el("b", "", "Shop assistant"), x = el("button", "x", "×");
  btn.type = x.type = "button"; x.setAttribute("aria-label", "Close"); panel.hidden = true;
  panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Shop assistant"); log.setAttribute("aria-live", "polite");
  input.setAttribute("aria-label", "Your question"); input.placeholder = "Ask about a product or delivery"; input.maxLength = 500; input.autocomplete = "off";
  who.append(title, el("span", "", "AI assistant, not a person")); head.append(who, x); form.append(input, send); panel.append(head, log, form); root.append(css, btn, panel);
  function say(text, cls) { var e = el("div", "m " + (cls || ""), text); log.append(e); return e; }
  function link(url, text, cls) { var a = el("a", cls, text); a.href = url; return a; }
  function card(h) {
    var p = K.products.find(function (v) { return v.h === h; });
    if (!p) return;
    var a = link(K.store + "/products/" + p.h, "", "c"), price = el("i", "", "See price");
    a.append(el("span", "", p.t), price); log.append(a);
    var known = (p.m > p.p ? "from " : "") + money(K, p.p) + (p.s ? "" : ", sold out");
    // today's price and stock from the store itself; the saved copy is only a fallback off the store's own site
    if (location.hostname.replace(/^www\./, "") === new URL(K.store).hostname.replace(/^www\./, "")) {
      fetch("/products/" + encodeURIComponent(p.h) + ".js").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (d) price.textContent = (d.price_varies ? "from " : "") + money(K, d.price_min / 100) + (d.available ? "" : ", sold out");
      }).catch(function () {});
    } else price.textContent = known;
  }
  function show(r) {
    say(r.text);
    (r.products || []).forEach(card);
    if (r.kind === "fact" || r.kind === "product") {
      var s = el("div", "m s", "Source: "), u = (r.sources || []).filter(function (v) { return /^https:\/\//.test(v); });
      if (u.length) { s.append(link(u[0], new URL(u[0]).pathname)); log.append(s); }
    }
    log.scrollTop = log.scrollHeight;
  }
  function open() {
    panel.hidden = false; btn.hidden = true; input.focus();
    if (opened) return;
    opened = true;
    fetch(src).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      K = d; title.textContent = K.name;
      say("Hi, I'm " + K.name + "'s AI assistant. I answer from the store's own information, and I'll tell you when I don't know.");
    }).catch(function () { opened = false; say("The assistant isn't available right now. Please use the contact page."); });
  }
  function close() { panel.hidden = true; btn.hidden = false; btn.focus(); }
  btn.onclick = open; x.onclick = close;
  panel.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  form.onsubmit = function (e) {
    e.preventDefault();
    var q = input.value.trim();
    if (!q || !K) return;
    input.value = ""; say(q, "u"); send.disabled = true;
    var ask = server ? fetch(server.replace(/\/$/, "") + "/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: q }) })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return answer(K, q); }) : Promise.resolve(answer(K, q));
    ask.then(show).finally(function () { send.disabled = false; input.focus(); });
  };
  (document.body || document.documentElement).append(host);
})();

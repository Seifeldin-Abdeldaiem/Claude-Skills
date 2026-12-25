/* Where a world is kept. Every save goes to this browser at once and, when the page runs as a Claude artifact and the player may write there,
   to their own private place in the artifact's store, so it is still there on another day, in another browser or in the app.
   There are three worlds. Whichever copy of a world is newer wins. A world can also be carried as a text code. */
const KEY = 'lanternwake-v1', PICK = 'lanternwake-world', SLOTS = [1, 2, 3], EVERY = 25000, WAIT = 7000;
const key = n => n === 1 ? KEY : `${KEY}.${n}`;
const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }, drop = k => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
const parse = t => { try { const s = JSON.parse(t); return s && typeof s === 'object' && !Array.isArray(s) && Number.isFinite(+s.coins) ? s : null; } catch { return null; } };
const later = (p, ms, v) => Promise.race([p, new Promise(r => setTimeout(() => r(v), ms))]);

let slot = +(get(PICK) || 1); if (!SLOTS.includes(slot)) slot = 1;
let dir = null, read = false, refused = false, busy = false, again = false, sentAt = 0, sentText = '', okAt = 0, okCloud = 0, local = true;
const found = {}; /* what the store holds, by slot */

/* the store is asked while the rest of the game is still loading */
const link = (async () => {
  const c = window.claude; if (!c?.use) return false;
  const [db, user] = await Promise.all([c.use('db').catch(() => null), c.use('user').catch(() => null)]); if (!db || !user) return false;
  const id = await user.id(); if (!id) return false; const d = db.collection('data/users/' + id);
  if (!get(PICK)) try { const n = (await d.doc('pick').get()).data()?.n; if (SLOTS.includes(n) && slot === 1) slot = n; } catch { /* the first world, then */ }
  for (let i = 0; i < 2; i++) try { const q = await Promise.all(SLOTS.map(n => d.doc('world' + n).get())); q.forEach((s, i) => { const b = s.exists ? s.data() : null, w = b && parse(b.s); if (w) found[SLOTS[i]] = w; }); if (!q.some(s => s.metadata?.fromCache)) { dir = d; read = true; return true; } } catch { await new Promise(r => setTimeout(r, 600 + Math.random() * 600)); }
  return false;
})().catch(() => false);

const newest = n => { const a = parse(get(key(n))), b = found[n]; return a && b ? (+b.at || 0) > (+a.at || 0) ? b : a : a || b || null; };
const pull = () => structuredClone(newest(slot));

/* the world to start with, or null for a new one */
export async function open() {
  const hot = window.claude?.hot?.data; if (hot?.fresh && SLOTS.includes(hot.world)) { slot = hot.world; return null; } if (Number.isFinite(hot?.coins)) { if (SLOTS.includes(hot.world)) slot = hot.world; return hot; }
  const hint = document.querySelector('#load span'), was = hint?.textContent; if (hint) hint.textContent = 'Finding your saved world'; await later(link, WAIT, false); if (hint) hint.textContent = was; return pull();
}

export function keeper(S, G) {
  const began = Date.now(); let next = null; S.world = slot; window.claude?.hot?.snapshot(() => next || S);
  /* a slow store may answer after the game began: offer that world instead of writing over it */
  link.then(ok => { const b = ok && found[slot]; if (b && (+b.at || 0) > (+S.from || 0) && (+b.at || 0) < began && b.at !== S.from) { read = false; G.found?.(brief(b), () => go(slot, b), () => { read = true; }); } });
  async function send(text) {
    if (!dir || !read || refused) return false; if (busy) { again = true; return false; } if (text === sentText) return true; busy = true; sentAt = Date.now();
    try { await dir.doc('world' + slot).set({ v: 1, at: S.at, s: text }); sentText = text; okCloud = Date.now(); return true; } catch (e) { if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'not_granted') refused = true; return false; } finally { busy = false; if (again) { again = false; send(JSON.stringify(S)); } }
  }
  /* called often: cheap here, and passed on to the store now and then */
  function save(now = false) { if (next) return Promise.resolve(false); G.before?.(S); S.at = Date.now(); const t = JSON.stringify(S); local = put(key(slot), t); if (local) okAt = S.at; return now || Date.now() - sentAt > EVERY ? send(t) : Promise.resolve(false); }
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); }); addEventListener('pagehide', () => save(true));
  /* the page starts again on the chosen world */
  async function go(n, data) { next = data ? structuredClone(data) : { fresh: 1 }; next.world = slot = n; put(PICK, String(n)); if (data) put(key(n), JSON.stringify(next)); if (dir && read && !refused) await later(dir.doc('pick').set({ n }).catch(() => {}), 2500); location.reload(); }
  return {
    save, get slot() { return slot; }, slots: () => SLOTS.map(n => ({ n, on: n === slot, w: n === slot ? brief(S) : brief(newest(n)) })),
    /* where the last save went: 'account', 'browser' or 'none' */
    state: () => ({ where: dir && read && !refused ? 'account' : local ? 'browser' : 'none', at: Math.max(okAt, okCloud) }),
    async pick(n) { if (n === slot) return; await later(save(true), 3000); go(n, newest(n)); },
    async wipe(n) { drop(key(n)); delete found[n]; if (dir) try { await dir.doc('world' + n).delete(); } catch { /* it can be tried again */ } if (n === slot) go(n, null); },
    code: () => { save(); return 'LW1.' + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(S)))); },
    use(text) { let s = null; try { s = parse(new TextDecoder().decode(Uint8Array.from(atob(String(text).trim().replace(/^LW1\./, '').replace(/\s+/g, '')), c => c.charCodeAt(0)))); } catch { /* not a code */ } if (!s) return false; s.at = Date.now(); if (dir && read && !refused) dir.doc('world' + slot).set({ v: 1, at: s.at, s: JSON.stringify(s) }).catch(() => {}).then(() => go(slot, s)); else go(slot, s); return true; },
  };
}
/* one line about a world, for lists */
export const brief = w => w ? { name: String(w.name || '').slice(0, 16), night: Math.floor((+w.time || 0) / 960) + 1, coins: Math.round(+w.coins || 0), lv: +w.lv || 1, at: +w.at || 0 } : null;

/* Work that takes longer than one picture may take: carving the door of a lair, a shopkeeper, a signpost, the light copy of a house. Done at the moment you come
   near, each of them held a picture up. So whoever will need something says so while the world is set up, and it is made behind the title, nearest first.
   What is left when the walk begins goes on in slices of a few thousandths of a second (a generator: it may stop at every yield) or, where it cannot be cut
   into slices, while you stand or read. Whoever needs a thing before its turn simply makes it on the spot, as ever. */
const todo = [];
let now = null;
/* job: a function, done in one go, or a generator function, done in slices. x, z: where it will be needed */
export const ahead = (job, x = 0, z = 0) => { todo.push({ job, x, z, it: null, cut: job.constructor.name === 'GeneratorFunction' }); };
export const left = () => todo.length + (now ? 1 : 0);
/* ms: how much time there is. whole: also jobs that cannot be interrupted, at most one each time */
export function work(ms, x, z, whole) {
  if (!now && !todo.length) return; const t = performance.now();
  do {
    if (now && !now.cut && !whole) { todo.push(now); now = null; }
    if (!now) { let b = -1, bd = Infinity; for (let i = 0; i < todo.length; i++) { const q = todo[i]; if (!whole && !q.cut) continue; const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; b = i; } } if (b < 0) return; now = todo[b]; todo[b] = todo[todo.length - 1]; todo.pop(); }
    if (now.cut) { now.it ??= now.job(); if (now.it.next().done) now = null; } else { const j = now.job; now = null; j(); return; }
  } while (performance.now() - t < ms);
}
/* a generator run to its end at once, for whoever cannot wait */
export const atOnce = it => { let r; do r = it.next(); while (!r.done); return r.value; };
/* the nearest things first, for as long as somebody is waiting anyway */
export const rush = (ms, x, z) => { const t = performance.now(); while (left() && performance.now() - t < ms) work(4, x, z, true); };

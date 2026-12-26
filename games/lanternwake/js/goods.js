/* What only the small shops sell: a picture, a name, what it does. The pictures are drawn like those in icons.js. */
import { ic } from './icons.js';
const K = '#2a1712', g = b => `<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="${K}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${b}</g></svg>`, css = c => '#' + c.toString(16).padStart(6, '0');
const steam = '<path d="M11 8c-2-2 2-3 0-6M20 8c-2-2 2-3 0-6" fill="none"/>', cup = (a, b) => g(`<path d="M6 13h18v6c0 6-4 9-9 9s-9-3-9-9z" fill="${a}"/><path d="M24 15c5-1 6 6-1 7" fill="none"/><path d="M7 13.500h16v2.500H7z" fill="${b}"/>${steam}`);
const jar = (c, lid) => g(`<path d="M9 10h14l2 4v11q0 3-3 3H10q-3 0-3-3V14z" fill="#e4eee8"/><path d="M7 16h18v9q0 3-3 3H10q-3 0-3-3z" fill="${c}"/><path d="M8 5h16v5H8z" fill="${lid}"/><path d="M11 14v9" stroke="#fff" stroke-width="2" opacity=".6"/>`);
const PIC = {
  gloves: g('<path d="M6 29V17l-3-4q1-3 3.500-1L9 14V5q1.500-2 3 0v6-7q1.500-2 3 0v7-6q1.500-2 3 0v9l-1 5v10z" fill="#e8c46a"/><path d="M6 24h11v5H6z" fill="#6f8a45"/><path d="M20 29V18q3-5 8-3l1 14z" fill="#d3a84a"/><path d="M20 24.500h9V29h-9z" fill="#6f8a45"/>'),
  float: g('<path d="M16 2v6M16 24v6" fill="none"/><path d="M16 7q7 3 7 9t-7 9q-7-3-7-9t7-9z" fill="#fff3d8"/><path d="M9 16q0-6 7-9 7 3 7 9z" fill="#d8443c"/>'),
  bait: g('<path d="M5 14h22l-2 13q-9 3-18 0z" fill="#5b8bb0"/><ellipse cx="16" cy="14" rx="11" ry="4" fill="#4a2f22"/><path d="M11 13q1-6 4-4t3-3M18 13q4-1 3-5" stroke="#e58a7a" stroke-width="2.600" fill="none"/><path d="M10 20h12v4H10z" fill="#fff3d8"/>'),
  cloud: cup('#7fb0c4', '#eef7f4'), plum: cup('#7a4a7e', '#e08aa4'), cupof: cup('#b5402c', '#a9b848'),
  flask: g('<path d="M13 3h6v5h-6z" fill="#5a3824"/><path d="M13 8h6l1 4q7 3 6 10-1 7-10 7T6 22q-1-7 6-10z" fill="#7a4a7e"/><path d="M7 19q9 4 18 0" stroke="#e0a13c" stroke-width="2.400" fill="none"/><circle cx="16" cy="20.500" r="2.200" fill="#e0a13c"/>'),
  bath: g(`<path d="M3 17h26l-2 9q-11 5-22 0z" fill="#b98650"/><ellipse cx="16" cy="17" rx="13" ry="4.200" fill="#8fd0cc"/><path d="M4.500 22h23" stroke="#7a4a28" stroke-width="2"/><circle cx="19" cy="15.500" r="3.400" fill="#e8772f"/>${steam}`),
  egg: g('<path d="M4 18h24q0 10-12 10T4 18z" fill="#2f7278"/><path d="M16 7c4 0 7 6 7 11H9c0-5 3-11 7-11z" fill="#fff8e8"/><ellipse cx="16" cy="17" rx="4" ry="2.600" fill="#f0a030"/>'),
  chestnut: g('<path d="M8 12h16l-3 17H11z" fill="#fff3d8"/><path d="m10 16 12 0M10.500 20h11" stroke="#c8432f" stroke-width="2"/><path d="M8 12q-1-6 4-7 5 2 4 7zM16 12q-1-7 4-8 5 3 4 8z" fill="#8a4a28"/><path d="M9.500 11h5M17.500 11h5" stroke="#e0b27a" stroke-width="2"/>'),
  soup: ic('soup'), edge: g('<path d="M3 21h22l4 4v3H7l-4-3z" fill="#6f7f94"/><path d="M3 21h22v4H3z" fill="#97a6b8"/><path d="m5 17 17-11q5-2 5 2L10 19z" fill="#dfe8ee"/><path d="m24 3 1-2M28 5l2-1" stroke="#ffd060" stroke-width="2"/>'),
  parcel: g('<path d="M4 11h24v16H4z" fill="#b99a6a"/><path d="M14 11h4v16h-4zM4 17h24v3.500H4z" fill="#7a4aa0"/><path d="M16 11q-8 0-7-5 5-2 7 5 2-7 7-5 1 5-7 5z" fill="#a874d0"/><path d="M7 14h3" stroke="#e8d5b4"/>'),
  magnet: g('<path d="M6 5h6v11q0 4 4 4t4-4V5h6v11q0 11-10 11T6 16z" fill="#c8432f"/><path d="M6 5h6v5H6zM20 5h6v5h-6z" fill="#dfe8ee"/><path d="M13 25l3 4 3-4" fill="#ffc05a"/>'),
  crumbs: g('<path d="M9 9q-5 6-5 12 0 8 12 8t12-8q0-6-5-12z" fill="#d9b878"/><path d="M9 9q7 4 14 0l2-5q-9 3-18 0z" fill="#c9a060"/><path d="M8 9.500q8 4 16 0" stroke="#c8432f" stroke-width="2.600" fill="none"/><circle cx="12" cy="20" r="1.800" fill="#8a5a38"/><circle cx="18" cy="23" r="1.800" fill="#8a5a38"/><circle cx="20" cy="17" r="1.500" fill="#8a5a38"/>'),
  straw: g('<path d="M3 17q13 6 26 0-1 11-13 11T3 17z" fill="#d9a23c"/><path d="M5 20l7 5M10 19l8 7M17 19l7 5M23 19l3 2" stroke="#8a5a20"/><path d="M16 5c4 0 7 6 7 11-3 3-11 3-14 0 0-5 3-11 7-11z" fill="#8fc8c0"/><path d="M3 17q-1-2 1-3M29 17q1-2-1-3" fill="none"/>'),
  rumour: g('<path d="M4 7h24v18H4z" fill="#fff3d8"/><path d="m4 7 12 10L28 7" fill="none"/><circle cx="16" cy="18" r="4" fill="#c8432f"/>'),
  fire: jar('#d8443c', '#e0a13c'), jam: jar('#e8772f', '#6f8a45'),
  spice: g('<ellipse cx="16" cy="25" rx="11" ry="4" fill="#8a3f2a"/><path d="M5 10v15q11 6 22 0V10z" fill="#c8432f"/><ellipse cx="16" cy="10" rx="11" ry="4.200" fill="#e0a13c"/><path d="M10 9.500h1M15 11h1M20 9h1M17 8h1" stroke="#7a2a18" stroke-width="2.200"/><path d="M10 17h12v6H10z" fill="#fff3d8"/>'),
  clover: g('<path d="M16 17q1 7 5 12" fill="none" stroke="#3d6b35" stroke-width="3"/><path d="M16 16q-7 1-9-3t3-6q5 0 6 9zM16 16q-1-7 3-9t6 3q0 5-9 6zM16 16q7-1 9 3t-3 6q-5 0-6-9zM16 16q1 7-3 9t-6-3q0-5 9-6z" fill="#5fa04c"/>'),
  wool: g('<circle cx="15" cy="17" r="11" fill="#e8dcc8"/><path d="M6 12q9 0 14 14M5 18q7 0 10 10M11 7q10 3 14 13" stroke="#a8906a" fill="none"/><path d="M4 29 28 5" stroke="#b5402c" stroke-width="2.600"/>'),
  cake: g('<ellipse cx="16" cy="24" rx="13" ry="4" fill="#3f5b8c"/><path d="M5 14v6q0 5 11 5t11-5v-6z" fill="#d9964a"/><path d="M5 14q-1-6 11-6t11 6-11 5-11-5z" fill="#efc07a"/><path d="M18 10a4 4 0 1 0 1 6 4.500 4.500 0 0 1-1-6z" fill="#a8602a"/>'),
  fruit: g('<path d="M4 16h24l-3 11q-9 3-18 0z" fill="#c9a060"/><path d="M5 20h22M7 24h18" stroke="#8a5a28"/><circle cx="11" cy="12" r="5" fill="#e8772f"/><circle cx="20" cy="12" r="5.500" fill="#e8772f"/><path d="M9 8q2 2 4 0M18 7.500q2 2 5 0" stroke="#4b7f3f" stroke-width="2.600" fill="none"/>'),
  cup: g('<path d="M8 8h16l-2 15q-6 4-12 0z" fill="#9cc0c8"/><path d="M8 8q8 4 16 0-8-4-16 0z" fill="#dbeeee"/><path d="M11 15q3-3 5 0t5 0" stroke="#3f5b8c" stroke-width="2" fill="none"/>'),
  wheel: g('<circle cx="16" cy="16" r="12" fill="#c98a4a"/><circle cx="16" cy="16" r="8" fill="#f3dfb4"/><path d="M16 5v22M5 16h22M8 8l16 16M24 8 8 24" stroke="#8a5a28" stroke-width="2.400"/><circle cx="16" cy="16" r="3" fill="#8a3f2a"/>'),
  drawing: g('<path d="m5 4 22 2-1 23-22-2z" fill="#fff8e6"/><circle cx="15" cy="16" r="7" fill="#b0763f"/><circle cx="10" cy="10" r="2.500" fill="#b0763f"/><circle cx="20.500" cy="11" r="2.500" fill="#b0763f"/><path d="M12.500 15h.1M18 15.300h.1" stroke-width="2.600"/><path d="M12 19q3 2.500 6 0" fill="none"/>'),
  overdue: g('<path d="M5 5h18q3 0 3 3v20H8q-3 0-3-3z" fill="#4a5a8c"/><path d="M8 25h18v3H8q-3 0-3-1.500T8 25z" fill="#f3e6cd"/><path d="M19 5v12l-3-3-3 3V5z" fill="#c8432f"/>'),
};
/* papers for the staff light: a name, how it colours the light, and a dot to know it by */
export const PAPERS = {
  moon: ['Moon paper', [.62, .68, .86], 0xcfd8ff], plum: ['Plum paper', [.95, .40, .66], 0xe58ab0], sea: ['Sea paper', [.30, .72, .78], 0x6fd0d0], persimmon: ['Persimmon paper', [1.12, .40, .10], 0xf07a30], leaf: ['Leaf paper', [.55, .80, .24], 0xa8cc58], aurora: ['Aurora paper', [.36, .95, .62], 0x64e8a8],
};
export const WARM = [.95, .52, .19];
/* cloth colours for the wardrobe that only the tailor dyes, and one that only comes at night */
export const DYES = { moss: ['Moss', 0x6f8a45], wine: ['Old wine', 0x6e2338], salmon: ['Salmon', 0xe88a70], ice: ['Thin ice', 0xa9cfe0], ochre: ['Ochre', 0xb8862b], lilac: ['Lilac', 0xb79bd8], mint: ['Mint', 0x9fd8b4], rust: ['Rust', 0xa8502c], slate: ['Slate', 0x5f7186], petal: ['Petal', 0xf2b8c6], night: ['Midnight', 0x1c2350] };
export const NEWDYE = Object.values(DYES).map(d => d[1]);
const paperPic = c => g(`<path d="M16 3v3" fill="none"/><path d="M11 6h10v3H11zM11 25h10v3H11z" fill="#4a2a1c"/><path d="M10 9q-5 8 0 16h12q5-8 0-16z" fill="${css(c)}"/><path d="M8 14.500h16M8 19.500h16" stroke-width="1.100" opacity=".55"/>`), dyePic = c => g(`<path d="M5 13h22l-2 13q-9 4-18 0z" fill="#8a5a38"/><ellipse cx="16" cy="13" rx="11" ry="4.500" fill="${css(c)}"/><path d="M23 2v13q-3 3-6 0V2z" fill="${css(c)}"/><path d="M27 15q2 4 0 6-2-2 0-6z" fill="${css(c)}"/>`);
export const pic = k => { const [a, b] = k.split(':'); return a === 'paper' ? paperPic(PAPERS[b][2]) : a === 'dye' ? dyePic(DYES[b][1]) : a === 'skill' ? ic('book') : PIC[k] || ic(k); };

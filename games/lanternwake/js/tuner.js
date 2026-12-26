/* The helper thread that makes the instruments' pitches, so that the picture never waits for a string to be plucked. Asked for by band.js. */
import { raw } from './band.js';
onmessage = ({ data: [k, q] }) => { const d = raw(k, q); postMessage([k, q, d], [d.buffer]); };

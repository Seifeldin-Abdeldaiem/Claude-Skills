/* Where the newer things stand, in one list, so that the world can keep walkers out of them. */
export const BOOTH = { x: 3.5, z: 12.4 };          // the festival corner of the square
export const PIER = { x: 0, z: 113.2 };            // the end of the middle pier, for lantern boats
export const RACK = { x: -54.4, z: -48.6 };        // shoes, off, before the hot spring
export const UGG = { x: -54.6, z: -44.9 };         // and a few steps off, two boots taller than you
export const CROW = { x: 62.6, z: -1.6 };          // someone keeping an eye on the rice
export const DOOR = { x: -15.4, z: 16.5 };        // a very small house
export const SNOW = { x: -9.6, z: 6.2 };           // only when it snows
export const STACK = { x: -27.4, z: -53.6 };       // stones, one on another
export const CART = { x: 15.8, z: -3.9 };         // the tea seller's pitch on the main street
export const WELL = { x: 5, z: 18 };
export const STONES = [[-12.6, 109.3], [-11.1, 109.9], [-9.6, 109.4], [-8.1, 110], [-6.6, 109.5]]; // wet stones that sing
/* x, z, width, depth: kept clear for good, whatever night it is. The two boots are set down elsewhere at the very end (`weed` in town.js), so that nothing else has to move for them */
export const SOLID = [[BOOTH.x, BOOTH.z - .95, 3.2, .7], [BOOTH.x, BOOTH.z + .2, 2.4, 1.3], [RACK.x, RACK.z, 1.7, .5], [-56.9, -48.4, 2.1, 1.7], [CROW.x, CROW.z, .4, .4], [STACK.x, STACK.z, .7, .7], [DOOR.x, DOOR.z - .35, .9, .8]];

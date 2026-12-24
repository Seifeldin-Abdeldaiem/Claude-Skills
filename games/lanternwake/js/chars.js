import * as THREE from 'three';
import { G, part, merge } from './util.js';

export const vmat = () => new THREE.MeshLambertMaterial({ vertexColors: true });

/* Small chibi people. Feet at y=0, facing +z. */
export function person({ robe = 0x8c3b3b, sash = 0xe8c27a, hair = 0x2a1a18, skin = 0xf0c4a0, hat = null, staff = false }) {
  const p = [
    part(G.box, 0x2a2430, -.16, .2, 0, 0, 0, 0, .2, .4, .24),
    part(G.box, 0x2a2430, .16, .2, 0, 0, 0, 0, .2, .4, .24),
    part(G.cyl, robe, 0, .66, 0, 0, 0, 0, .72, .66, .6),
    part(G.cyl, sash, 0, .6, 0, 0, 0, 0, .7, .12, .59),
    part(G.box, robe, -.4, .76, 0, 0, 0, -.35, .18, .5, .24),
    part(G.box, robe, .4, .76, 0, 0, 0, .35, .18, .5, .24),
    part(G.ball, skin, 0, 1.28, 0, 0, 0, 0, .66, .62, .62),
    part(G.ball, hair, 0, 1.4, -.07, 0, 0, 0, .72, .54, .68),
    part(G.box, 0x1b1010, -.13, 1.26, .3, 0, 0, 0, .07, .09, .03),
    part(G.box, 0x1b1010, .13, 1.26, .3, 0, 0, 0, .07, .09, .03),
  ];
  if (hat !== null) p.push(part(G.cone, hat, 0, 1.68, 0, 0, 0, 0, 1.15, .36, 1.15));
  if (staff) p.push(part(G.cyl, 0x6b4a2c, .56, .95, .14, 0, 0, 0, .09, 1.6, .09));
  return merge(p);
}

export function fox(robe) {
  return merge([
    part(G.cyl, robe, 0, .5, 0, 0, 0, 0, .8, .85, .7),
    part(G.cyl, 0xf4e3c4, 0, .55, 0, 0, 0, 0, .81, .12, .71),
    part(G.ball, 0xe08a3e, 0, 1.2, 0, 0, 0, 0, .72, .64, .64),
    part(G.ball, 0xfff2df, 0, 1.08, .24, 0, 0, 0, .4, .28, .36),
    part(G.cone, 0xe08a3e, -.24, 1.6, 0, 0, 0, .18, .28, .42, .2),
    part(G.cone, 0xe08a3e, .24, 1.6, 0, 0, 0, -.18, .28, .42, .2),
    part(G.box, 0x241208, -.15, 1.25, .3, 0, 0, .25, .14, .04, .04),
    part(G.box, 0x241208, .15, 1.25, .3, 0, 0, -.25, .14, .04, .04),
    part(G.cone, 0xe08a3e, 0, .45, -.52, -1.0, 0, 0, .36, .9, .36),
  ]);
}

export function zombie(skin, cloth, boss) {
  const p = [
    part(G.box, 0x23262b, -.18, .22, 0, 0, 0, .05, .22, .46, .26),
    part(G.box, 0x23262b, .18, .22, 0, 0, 0, -.05, .22, .46, .26),
    part(G.box, cloth, 0, .76, .03, .22, 0, 0, .66, .66, .42),
    part(G.box, skin, -.44, .92, .34, 0, 0, 0, .18, .18, .78),
    part(G.box, skin, .44, .84, .34, .15, 0, 0, .18, .18, .78),
    part(G.ball, skin, .05, 1.36, .14, 0, 0, .2, .66, .64, .62),
    part(G.box, 0xff5a3c, -.1, 1.4, .44, 0, 0, 0, .1, .07, .04),
    part(G.box, 0xff5a3c, .18, 1.37, .44, 0, 0, 0, .08, .06, .04),
    part(G.box, 0x25130f, .03, 1.18, .43, 0, 0, .1, .26, .07, .04),
  ];
  if (boss) {
    for (let i = -2; i <= 2; i++) p.push(part(G.cone, 0xf2c94c, i * .13 + .05, 1.82 - Math.abs(i) * .03, .1, 0, 0, -i * .12, .13, .34, .13));
    p.push(part(G.box, 0x3c1130, 0, .72, -.24, .2, 0, 0, .9, 1.0, .1));
  }
  return merge(p);
}

#!/usr/bin/env node
// node tools/dom-level/water.mjs
//
// Makes public/dom-level/water.webm, the water at the bottom of the well on /dom-level/: four seconds of
// rings spreading from two drips over dark water, with a warm glint, that loops without a jump (every
// wave moves a whole number of times round in four seconds). Needs ffmpeg with libvpx-vp9. No sound.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const out = fileURLToPath(new URL('../../public/dom-level/water.webm', import.meta.url));
const T = 4, W = 320, H = 240;
// Two sets of rings. 2*PI*k/T keeps every term periodic over T seconds.
const w = `(0.5+0.5*sin(hypot(X-110,Y-95)/4-2*PI*2*T/${T})*exp(-hypot(X-110,Y-95)/140)+0.5+0.5*sin(hypot(X-215,Y-150)/3.5-2*PI*3*T/${T})*exp(-hypot(X-215,Y-150)/110))`;
const glint = `pow(max(0,1-hypot(X-180-12*sin(2*PI*T/${T}),Y-70)/60),3)`;
const expr = `geq=r='clip(4+pow(${w}/2,3)*90+230*${glint}*${w}/2,0,255)':g='clip(14+pow(${w}/2,3)*150+190*${glint}*${w}/2,0,255)':b='clip(22+pow(${w}/2,3)*170+120*${glint},0,255)'`;
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${W}x${H}:r=24:d=${T}`, '-vf', `${expr},vignette=PI/4`, '-c:v', 'libvpx-vp9', '-b:v', '300k', '-pix_fmt', 'yuv420p', '-an', out], { stdio: 'inherit' });
console.log(`wrote ${out}`);

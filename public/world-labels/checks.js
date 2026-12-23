// Live checks for /world-labels/. They read the tracker's positions back from the GPU, so they
// wait for a tap and run in a hidden copy of the page.
import { isBench } from '/shared/support.js';

const need = (ok, detail) => { if (!ok) throw new Error(detail); return detail; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const L = async () => {
  const l = window.__labels;
  for (let i = 0; i < 100 && l && !l.labels.length; i++) await wait(50);
  if (!l?.labels.length) throw new Error('the labels are not running in this browser');
  if (isBench) l.canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  if (l.video.paused) { l.video.muted = true; await l.video.play(); }
  for (let i = 0; i < 100 && l.state.trackedFrames < 10; i++) await wait(50);
  if (l.state.trackedFrames < 10) throw new Error('the video is not giving frames');
  return l;
};

/** Median distance from the recorded truth, per thing, over a few seconds of play. */
async function trackingError(keys, samples = 8) {
  const l = await L();
  const err = Object.fromEntries(keys.map((k) => [k, []]));
  for (let s = 0; s < samples; s++) {
    await wait(250);
    const pos = l.readPositions(), f = l.state.truth.frames[l.state.frame];
    keys.forEach((k) => { const i = l.KEYS.indexOf(k); if (l.state.active[i] && f[k] && f[k][0] > 14 && f[k][0] < 626) err[k].push(Math.hypot(pos[i].x - f[k][0], pos[i].y - f[k][1])); });
  }
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const rows = Object.entries(err).filter(([, a]) => a.length).map(([k, a]) => ({ k, m: med(a), max: Math.max(...a) }));
  return { rows, text: (rows.map((r) => `${r.k} ${r.m.toFixed(1)} px (worst ${r.max.toFixed(1)})`).join(', ') || 'none in view') + ' from the truth, in video pixels (640 wide)' };
}

export function checks() {
  return [
    {
      name: 'The GPU tracker stays on the things that stand still (bicycle, cat, lamp)',
      why: 'For two seconds of the clip, reads the tracked positions back every quarter second and compares them with where each thing really is in that frame (recorded when the clip was rendered).',
      apart: true,
      timeout: 20000,
      run: async () => {
        const e = await trackingError(['bike', 'cat', 'lamp']);
        return need(e.rows.length && e.rows.every((r) => r.m < 6), e.text);
      },
    },
    {
      name: 'The GPU tracker stays on the cyclist and the flower stall',
      why: 'The same measurement for a thing that moves across the street and one with a row of look-alike flowers.',
      apart: true,
      expect: 'fail',
      timeout: 20000,
      run: async () => {
        const e = await trackingError(['rider', 'stall'], 16);
        return need(e.rows.length && e.rows.every((r) => r.m < 6), e.text);
      },
    },
    {
      name: 'Without a read, the hit boxes fall behind the drawn labels',
      why: 'Moves the hit boxes to the tracked positions, waits one second while the labels keep moving on the GPU, then reads again and measures the gap in CSS pixels.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const l = await L();
        l.state.mode = 'off';
        l.syncHitBoxes();
        await wait(1000);
        const lag = l.syncHitBoxes();
        l.state.mode = 'tap';
        return need(lag.max > 4, `after ${lag.since.toFixed(1)} s: ${lag.mean.toFixed(0)} px behind on average, worst ${lag.max.toFixed(0)} px`);
      },
    },
    {
      name: 'A read at the press puts the hit box under the drawn label',
      why: 'Lets the labels move for a second, then does what a press does (read the positions, move the hit boxes) and asks what is under the centre of the drawn card of each label on screen.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const l = await L();
        l.state.mode = 'off';
        await wait(1000);
        l.state.mode = 'tap';
        l.syncHitBoxes();
        const pos = l.readPositions(), r = l.canvas.getBoundingClientRect();
        const res = [];
        l.KEYS.forEach((k, i) => {
          if (!l.state.active[i] || !l.labels[i].mesh.visible) return;
          const el = l.labels[i].el, c = l.cardCentre(pos[i], el.offsetWidth, el.offsetHeight);
          const hit = document.elementFromPoint(r.left + c.x, r.top + c.y);
          res.push({ k, ok: hit && el.contains(hit) });
        });
        const bad = res.filter((x) => !x.ok);
        return need(res.length && !bad.length, `${res.length - bad.length} of ${res.length} labels hit at their drawn centre${bad.length ? `; missed ${bad.map((b) => b.k).join(', ')}` : ''}`);
      },
    },
    {
      name: 'Reading the positions back takes less than a frame',
      why: 'Times ten reads of the 6 by 1 position texture, the read a press does.',
      apart: true,
      timeout: 15000,
      run: async () => {
        const l = await L();
        const ts = [];
        for (let i = 0; i < 10; i++) { const t0 = performance.now(); l.readPositions(); ts.push(performance.now() - t0); await wait(30); }
        ts.sort((a, b) => a - b);
        return need(ts[5] < 16, `median ${ts[5].toFixed(2)} ms, worst ${ts[9].toFixed(2)} ms`);
      },
    },
  ];
}

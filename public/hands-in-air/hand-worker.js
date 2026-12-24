// hand-worker.js: MediaPipe's hand landmarker in a classic worker, so its time per frame and its own WebGL
// context stay off the page. It starts on the GPU route, and moves to the CPU if that is faster on the device.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// #region worker
// On the phone the GPU route took 74 to 175 ms a frame (Android Chrome 161), so the worker doesn't trust either
// route: it times the first frames on the GPU and, if they're slow, starts the CPU route, times that too, and keeps
// whichever was faster. The page gets both times.
const OPTS = { runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 };
const SLOW = 45, SAMPLE = 8;
let files = null, landmarker = null, route = '', trial = null, times = {}, lastTs = 0;
const make = (delegate) => self.Vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, ...OPTS });
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
onmessage = async (e) => {
  const d = e.data;
  try {
    if (d.type === 'init') {
      importScripts(`${MP}/vision_bundle.js`);
      files = await self.Vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      let why = '';
      for (const delegate of ['GPU', 'CPU']) {
        try { landmarker = await make(delegate); route = delegate; break; } catch (err) { why = String(err?.message ?? err); }
      }
      if (!landmarker) throw new Error(`Neither route started (${why})`);
      trial = { route, ms: [] };
      postMessage({ type: 'ready', route, why });
    } else if (d.type === 'frame') {
      const ts = lastTs = Math.max(d.ts, lastTs + 1);
      const t = performance.now(), r = landmarker.detectForVideo(d.bitmap, ts), ms = performance.now() - t;
      d.bitmap.close();
      postMessage({ type: 'hand', lm: r.landmarks?.[0]?.map((p) => [p.x, p.y, p.z]) ?? null, ms });
      if (trial && r.landmarks?.length) await choose(ms);   // time frames with a hand in them: they cost the most
    }
  } catch (err) {
    d.bitmap?.close?.();
    postMessage({ type: 'error', message: String(err?.message ?? err) });
  }
};
async function choose(ms) {
  trial.ms.push(ms);
  if (trial.ms.length < SAMPLE) return;
  times[trial.route] = median(trial.ms);
  if (trial.route === 'GPU' && times.GPU > SLOW) {
    try {
      const cpu = await make('CPU');
      trial = { route: 'CPU', ms: [], gpu: landmarker };
      landmarker = cpu; route = 'CPU';
      return;
    } catch (err) { times.CPU = `failed: ${err?.message ?? err}`; }
  } else if (trial.route === 'CPU' && trial.gpu) {
    if (times.CPU > times.GPU) { landmarker.close(); landmarker = trial.gpu; route = 'GPU'; } else trial.gpu.close();
  }
  trial = null;
  postMessage({ type: 'route', route, times });
}
// #endregion worker

// hand-worker.js: MediaPipe's hand landmarker in a classic worker, so its 20 ms a frame and its own WebGL
// context stay off the page. It tries the GPU route first and falls back to the CPU.
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// #region worker
let landmarker = null;
onmessage = async (e) => {
  const d = e.data;
  try {
    if (d.type === 'init') {
      importScripts(`${MP}/vision_bundle.js`);
      const files = await self.Vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      let route = 'GPU', why = '';
      for (const delegate of ['GPU', 'CPU']) {
        try {
          landmarker = await self.Vision.HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
          route = delegate; break;
        } catch (err) { why = String(err?.message ?? err); }
      }
      if (!landmarker) throw new Error(`Neither route started (${why})`);
      postMessage({ type: 'ready', route, why });
    } else if (d.type === 'frame') {
      const t = performance.now(), r = landmarker.detectForVideo(d.bitmap, d.ts);
      d.bitmap.close();
      postMessage({ type: 'hand', lm: r.landmarks?.[0]?.map((p) => [p.x, p.y, p.z]) ?? null, ms: performance.now() - t });
    }
  } catch (err) {
    d.bitmap?.close?.();
    postMessage({ type: 'error', message: String(err?.message ?? err) });
  }
};
// #endregion worker

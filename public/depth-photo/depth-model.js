// Depth Anything V2 Small in the browser, for /depth-photo/.
//
// ONNX Runtime Web runs the model. On WebGPU it is handed the page's own device
// (from webgpu() in /shared/backend.js) as an option of the execution provider, so
// the model and the rest of the page share one device. Without WebGPU it runs on
// the CPU through WebAssembly. Nothing here runs until a person taps.

export const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.bundle.min.mjs';
export const MODEL_URL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model_quantized.onnx';
export const MODEL_MB = 27;

let ortPromise = null;
/** Loads ONNX Runtime Web once. */
export function loadOrt() {
  ortPromise ??= import(ORT_URL).then((ort) => {
    ort.env.wasm.wasmPaths = ORT_URL.slice(0, ORT_URL.lastIndexOf('/') + 1);
    return ort;
  });
  return ortPromise;
}

// #region session
/**
 * Makes a session. With a device, the WebGPU execution provider is given that
 * device, so ORT does not make its own. Setting ort.env.webgpu.device instead
 * does not do this in 1.31.1: the session still opens a second device.
 */
export async function openSession(url, device, extra = {}) {
  const ort = await loadOrt();
  const executionProviders = device ? [{ name: 'webgpu', device }] : ['wasm'];
  return ort.InferenceSession.create(url, { executionProviders, ...extra });
}
// #endregion session

/** Fetches the model with progress, so the 27 MB download shows how far it has got. */
export async function fetchModel(onProgress) {
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`the model download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || MODEL_MB * 1e6;
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(got / total);
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  return bytes;
}

// #region run
/**
 * Runs the model on an image and returns { depth, width, height, ms }. depth is
 * relative inverse depth (bigger is nearer), one float per pixel of a 504 by 336
 * grid for a 3:2 photo. The input is resized so both sides are multiples of 14,
 * as the model needs, and normalised with the ImageNet mean and spread.
 */
export async function estimate(session, image, { width = 504, height = 336 } = {}) {
  const ort = await loadOrt();
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, width, height);
  const rgba = g.getImageData(0, 0, width, height).data; // a plain canvas, read once on the tap
  const n = width * height, mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  const input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) input[k * n + i] = (rgba[i * 4 + k] / 255 - mean[k]) / std[k];
  const t0 = performance.now();
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, height, width]) });
  const t = out[session.outputNames[0]];
  const depth = await t.getData(); // the one readback, after the run that the tap started
  const ms = performance.now() - t0;
  t.dispose?.();
  return { depth: Float32Array.from(depth), width: t.dims.at(-1), height: t.dims.at(-2), ms };
}
// #endregion run

// #region compare
/**
 * Compares a guess with the true disparity. The model only knows depth up to a
 * scale and an offset, so the guess is first fitted to the truth with least
 * squares (truth ≈ a·guess + b). Returns the fitted guess, the correlation, and
 * the median error in metres once both are turned back into distances.
 */
export function compare(guess, truth, toMetres) {
  const n = guess.length;
  let sg = 0, st = 0, sgg = 0, sgt = 0, stt = 0;
  for (let i = 0; i < n; i++) { const g = guess[i], t = truth[i]; sg += g; st += t; sgg += g * g; sgt += g * t; stt += t * t; }
  const vg = sgg - (sg * sg) / n, vt = stt - (st * st) / n, cov = sgt - (sg * st) / n;
  const a = cov / vg, b = (st - a * sg) / n;
  const fitted = new Float32Array(n);
  const errs = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    fitted[i] = Math.min(1, Math.max(0, a * guess[i] + b));
    errs[i] = Math.abs(toMetres(fitted[i]) - toMetres(truth[i]));
  }
  errs.sort();
  return { fitted, r: cov / Math.sqrt(vg * vt), medianMetres: errs[n >> 1], a, b };
}

/** Spreads a guess with no truth to compare against over 0 to 1, ignoring the top and bottom 2%. */
export function normalise(guess) {
  const s = Float32Array.from(guess).sort();
  const lo = s[Math.floor(s.length * 0.02)], hi = s[Math.floor(s.length * 0.98)];
  return guess.map((v) => Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1))));
}
// #endregion compare

/** Samples a grid of values at (u, v) in 0..1 with bilinear filtering. */
export function sampler(values, w, h) {
  return (u, v) => {
    const x = Math.min(w - 1, Math.max(0, u * w - 0.5)), y = Math.min(h - 1, Math.max(0, v * h - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx = x - x0, fy = y - y0;
    const a = values[y0 * w + x0], b = values[y0 * w + x1], c = values[y1 * w + x0], d = values[y1 * w + x1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

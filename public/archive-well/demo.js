import { $, scene, start, note, drag, print, check, swatch } from '/lib/print-stage.js';

const letters = [
  ['AJ', 'Ada James', 'Studio', '09:42', 'New proofs', 'The first prints are ready. Could you check the colours?'],
  ['MT', 'Max Tan', 'Kitchen', '10:20', 'Lunch outside', 'Meet by the fountain at one. I’ll bring the bread.'],
  ['LB', 'Lou Bell', 'Gallery', '11:05', 'Friday show', 'I’ve put two tickets aside for you at the front desk.']
];

// #region effect
function twist(source, pull) {
  const frame = new ImageData(800, 480);
  if (pull >= 1) return frame;
  const from = source.data;
  const to = frame.data;
  const scale = 1 - pull;
  // Cache one inverse transform per squared distance band.
  const cosine = [], sine = [];
  for (let band = 0; band <= 7800; band++) {
    const angle = pull * (1.7 + 7.5 * pull) / (1 + band / 450);
    cosine.push(Math.cos(angle) / scale);
    sine.push(Math.sin(angle) / scale);
  }
  for (let y = 0; y < 480; y++) {
    const dy = y - 240;
    for (let x = 0; x < 800; x++) {
      const dx = x - 660;
      const band = (dx * dx + dy * dy) >> 6;
      const u = 365 + source.width / 2 + dx * cosine[band] - dy * sine[band];
      const v = source.height / 2 + dx * sine[band] + dy * cosine[band];
      if (u < 0 || v < 0 || u >= source.width || v >= source.height) continue;
      // Interpolate instead of rounding the letters to the nearest pixel.
      const left = Math.floor(u), top = Math.floor(v);
      const fx = u - left, fy = v - top;
      const a = (top * source.width + left) * 4;
      const b = left + 1 === source.width ? a : a + 4;
      const row = top + 1 === source.height ? 0 : source.width * 4;
      const out = (y * 800 + x) * 4;
      for (let c = 0; c < 4; c++) {
        const upper = from[a+c] * (1-fx) + from[b+c] * fx;
        const lower = from[a+row+c] * (1-fx) + from[b+row+c] * fx;
        to[out+c] = upper * (1-fy) + lower * fy;
      }
    }
  }
  return frame;
}
// #endregion

function init(ctx) {
  const pull = $('pull'), archive = $('archive');
  let message, index = 0, frame;
  const archived = new Set();
  function draw() {
    if (!message) return;
    const progress = pull.valueAsNumber / 100;
    ctx.putImageData(twist(message, progress), 0, 0);
    ctx.save();
    ctx.translate(660, 240);
    ctx.globalCompositeOperation = 'destination-over';
    for (let i = 0; i < 260; i++) {
      const x = (i * 173) % 800 - 660, y = (i * i * 7 + 19 * i) % 479 - 240;
      ctx.fillStyle = i % 3 ? '#e5dafe55' : '#ffffffa0';
      ctx.fillRect(x, y, i % 3 + 1, 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.rotate(-.3);
    for (let i = 0; i < 13; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 87 + i * 9, 77 + i, 0, 0, 2 * Math.PI);
      ctx.strokeStyle = i < 3 ? '#ffd483' : '#ff93604d';
      ctx.lineWidth = i === 0 ? 5 : 1.5;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 75, 0, 2 * Math.PI);
    ctx.fillStyle = '#0b091a';
    ctx.fill();
    ctx.restore();
    if (progress === 1) archived.add(index);
    else archived.delete(index);
    const action = progress === 1 ? 'Undo' : 'Archive';
    if (archive.textContent !== action) archive.textContent = action;
    note('Mail ' + (index + 1) + ' of 3 · ' + archived.size + ' archived');
  }
  scene.onpaint = () => {
    message = print(ctx, $('mail'));
    draw();
  };
  function animate(target) {
    cancelAnimationFrame(frame);
    const start = performance.now(), initial = pull.valueAsNumber;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 720;
    function tick(now) {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      pull.value = initial + (target - initial) * (t * t * (3 - 2 * t));
      draw();
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }
  archive.onclick = () => animate(pull.valueAsNumber === 100 ? 0 : 100);
  $('other').onclick = () => {
    cancelAnimationFrame(frame);
    index = (index + 1) % letters.length;
    const [avatar, sender, group, time, subject, body] = letters[index];
    $('avatar').textContent = avatar;
    $('sender').textContent = sender;
    $('stamp').textContent = group + ' / ' + time;
    $('subject').textContent = subject;
    $('body').textContent = body;
    pull.value = archived.has(index) ? 100 : 0;
    scene.requestPaint();
  };
  pull.oninput = () => { cancelAnimationFrame(frame); draw(); };
  drag(pull, () => { if (pull.valueAsNumber >= 80) animate(100); });
}

start(init, [
  { name: 'A full pull clears the HTML image', async run() {
    const mail = await swatch('orange');
    check(!twist(mail, 1).data.some(Boolean), 'Ink left in frame');
    return 'No pixels left';
  }},
  { name: 'Rewinding restores the original pixels', async run() {
    const mail = await swatch('tomato');
    const before = twist(mail, 0), middle = twist(mail, .5), after = twist(mail, 0);
    const area = image => new Uint32Array(image.data.buffer).reduce((n, p) => n + Number(p !== 0), 0);
    check(area(before) === 2048 && area(middle) > 0 && area(middle) < 2048, 'Wrong footprint');
    check(before.data.every((value, i) => value === after.data[i]), 'Pixels changed');
    return '2,048 → ' + area(middle) + ' → 2,048 pixels';
  }}
]);

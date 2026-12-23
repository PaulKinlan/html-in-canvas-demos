// The seven scenes of the reel. Each is a list of layers, far to near: [depth, HTML]. A layer is a 360 by 320 box and
// the window shows the middle 300 of it. Depth 0 is the window, below 0 is behind it and above 0 comes out of it.
const svg = (inner) => `<svg viewBox="0 0 360 320" aria-hidden="true">${inner}</svg>`;
const grad = (id, ...stops) => `<linearGradient id="${id}" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const sky = (id, ...stops) => `<defs>${grad(id, ...stops)}</defs><rect width="360" height="320" fill="url(#${id})"/>`;
// Numbers that look random but are the same every time.
const rnd = (n) => { const x = Math.imul(n ^ (n >>> 15), 2246822519) ^ Math.imul(n + 77, 3266489917); return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i, rnd(i * 3 + 1), rnd(i * 3 + 2), rnd(i * 3 + 3))).join('');
const blades = (colour, base, tall, n, seed = 0) => `<path fill="${colour}" d="${many(n, (i, a, b, c) => { const x = i * 360 / n + a * 8 - 4 + seed, h = tall * (0.55 + 0.45 * b), lean = (c - 0.5) * 26; return `M${x} 330 Q${x + lean * 0.3} ${base - h * 0.5} ${x + lean} ${base - h} Q${x + lean * 0.4 + 5} ${base - h * 0.4} ${x + 9} 330Z`; })}"/>`;
const pine = (x, y, h, c) => `<path fill="${c}" d="M${x} ${y - h}l${h * 0.2} ${h * 0.36}h-${h * 0.09}l${h * 0.17} ${h * 0.32}h-${h * 0.1}l${h * 0.16} ${h * 0.32}h-${h * 0.68}l${h * 0.16}-${h * 0.32}h-${h * 0.1}l${h * 0.17}-${h * 0.32}h-${h * 0.09}z"/>`;
const fish = (body, fin) => `<svg viewBox="0 0 86 52" aria-hidden="true"><path fill="${fin}" d="M62 26 84 8v36z M34 8q10-12 22 0z M34 44q10 10 18-1z"/><ellipse cx="38" cy="26" rx="32" ry="19" fill="${body}"/><path d="M30 8q-8 18 0 36M44 8q-8 18 0 36" stroke="#fff" stroke-opacity=".55" stroke-width="5" fill="none"/><circle cx="17" cy="22" r="4.5" fill="#fff"/><circle cx="16" cy="22" r="2.4" fill="#111"/></svg>`;

export const SCENES = [
  { title: 'The meadow', layers: [
    [-3, svg(`${sky('m1', [0, '#3f9fe0'], [0.7, '#bfe6f5'])}<circle cx="262" cy="74" r="30" fill="#fff3b8"/>`)],
    [-2.5, svg(`<g fill="#fff">${many(4, (i, a, b) => `<g transform="translate(${20 + i * 92 + a * 20} ${46 + b * 50})"><ellipse rx="34" ry="13"/><circle cx="-10" cy="-9" r="14"/><circle cx="10" cy="-12" r="17"/></g>`)}</g>`)],
    [-1.8, svg(`<path fill="#7fb069" d="M0 190q70-60 150-24t210-30v190H0z"/><path fill="#5f9650" d="M0 230q90-50 180-14t180-24v140H0z"/>${many(9, (i, a, b) => pine(20 + i * 40 + a * 16, 222 + b * 16, 34 + b * 16, '#33694a'))}`)],
    [-0.7, svg(`<path fill="#8cc152" d="M0 262q100-34 190-6t170-18v90H0z"/><rect x="64" y="172" width="13" height="86" fill="#7a4e2d"/><circle cx="70" cy="150" r="42" fill="#3e8e41"/><circle cx="46" cy="170" r="26" fill="#357a38"/><circle cx="94" cy="166" r="28" fill="#4aa04d"/>`)],
    [0.4, `<h2 style="top:92px;font:900 46px/0.98 Georgia,serif;color:#b3261e;text-shadow:0 2px 0 #fff">Seven<br>views</h2><div class="ui" style="left:0;right:0;top:198px"><button data-next>Start</button></div>`],
    [1.5, svg(blades('#2f7d32', 318, 74, 46) + blades('#56a83b', 322, 50, 40, 4) + many(7, (i, a, b) => `<g transform="translate(${30 + i * 50 + a * 14} ${252 + b * 26})"><path stroke="#2f7d32" stroke-width="3" d="M0 8v60"/><g fill="#ff5a5f">${[0, 72, 144, 216, 288].map((r) => `<ellipse rx="6" ry="10" cy="-9" transform="rotate(${r})"/>`).join('')}</g><circle r="5" fill="#ffd23c"/></g>`))],
  ] },
  { title: 'The lake at night', layers: [
    [-3, svg(`${sky('n1', [0, '#070b2a'], [0.6, '#27306b'], [1, '#4a4a8c'])}${many(70, (i, a, b, c) => `<circle cx="${a * 360}" cy="${b * 170}" r="${0.6 + c * 1.3}" fill="#fff"/>`)}`)],
    [-2.7, svg(`<circle cx="118" cy="70" r="56" fill="#fff" opacity=".10"/><circle cx="118" cy="70" r="34" fill="#fdf6d8"/><g fill="#e6dcb5"><circle cx="106" cy="62" r="7"/><circle cx="128" cy="80" r="9"/><circle cx="126" cy="56" r="4"/></g>`)],
    [-2, svg(`<path fill="#2b3470" d="M0 176 62 96l40 44 50-66 66 84 44-46 98 70v60H0z"/>`)],
    [-1.2, svg(`<path fill="#101848" d="M0 188h360v132H0z"/>${many(26, (i, a, b) => `<rect x="${92 + (a - 0.5) * (20 + i * 2)}" y="${194 + i * 4.6}" width="${20 + b * 26}" height="2.2" rx="1" fill="#fdf6d8" opacity="${0.75 - i * 0.022}"/>`)}`)],
    [0.1, `${svg('<path fill="#5a2d1a" d="M66 226h228q-16 46-54 46H118q-38 0-52-46z"/><path fill="#7d4326" d="M58 218h244v11H58z"/><path stroke="#2c140a" stroke-width="6" d="M236 220v-92"/><defs><radialGradient id="n2"><stop stop-color="#ffd766"/><stop offset="1" stop-color="#ffb52e" stop-opacity="0"/></radialGradient></defs><g class="lamp"><circle cx="236" cy="132" r="96" fill="url(#n2)" opacity="0" class="glow"/><rect x="224" y="116" width="24" height="30" rx="5" fill="#46331f" class="glass"/><path fill="#2c140a" d="M221 116h30l-8-10h-14z"/></g>')}<div class="ui" style="left:62px;top:164px"><button id="lamp" aria-pressed="false">Light the lamp</button></div>`],
    [1.6, svg(blades('#0a1030', 324, 132, 24) + many(6, (i, a, b) => `<rect x="${24 + i * 60 + a * 12}" y="${186 + b * 34}" width="9" height="34" rx="4.5" fill="#2b1a14"/>`))],
  ] },
  { title: 'The reef', layers: [
    [-3, svg(`${sky('r1', [0, '#39c0d6'], [0.55, '#0b6f9c'], [1, '#063a63'])}<g fill="#fff" opacity=".10"><path d="M60-10h50l-40 340H-50zM170-10h36l30 340h-90zM280-10h44l90 340h-80z"/></g>`)],
    [-2.2, svg(`<path fill="#0b5379" d="M0 260q50-90 90-40t70 0 60-60 60 40 80 20v110H0z"/>`)],
    [-1.5, `<button class="fish" style="left:52px;top:62px" aria-label="Far fish">${fish('#ffb02e', '#ff7b1c')}</button>`],
    [-0.4, `${svg(`<g fill="none" stroke="#ff6f91" stroke-width="13" stroke-linecap="round"><path d="M70 330v-70m0 22-24-30m24 10 26-34m-26 60 34-10"/></g><g fill="#ffd166"><circle cx="286" cy="292" r="34"/><circle cx="252" cy="306" r="24"/><circle cx="316" cy="306" r="26"/></g>`)}<button class="fish" style="left:190px;top:96px" aria-label="Middle fish">${fish('#ff5d73', '#c22f55')}</button>`],
    [0.7, `<button class="fish" style="left:98px;top:168px" aria-label="Near fish">${fish('#8f6bff', '#5a37d6')}</button><p class="ui" id="fed" style="left:60px;right:60px;top:28px;font-weight:700">Feed the fish</p>`],
    [1.7, svg(`${blades('#0f7a5a', 326, 170, 9)}${many(12, (i, a, b, c) => `<circle cx="${a * 360}" cy="${40 + b * 240}" r="${3 + c * 6}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.6"/>`)}`)],
  ] },
  { title: 'The station', layers: [
    [-3.2, svg(`${sky('s1', [0, '#d8c9a5'], [1, '#8c7a58'])}<path fill="#2a2320" d="M110 230V120a70 70 0 0 1 140 0v110z"/><circle cx="180" cy="130" r="9" fill="#ffe9a8"/>`)],
    [-2.1, svg(`<path fill="#0c4a3e" d="M18 110q0-18 18-18h288q18 0 18 18v118H18z"/><path fill="#e8c66a" d="M18 186h324v7H18z"/>${many(5, (i) => `<rect x="${36 + i * 60}" y="112" width="46" height="50" rx="6" fill="#ffeab6"/>${rnd(i + 40) > 0.4 ? `<circle cx="${58 + i * 60}" cy="146" r="10" fill="#4a3326"/><path fill="#4a3326" d="M${42 + i * 60} 162q16-20 32 0z"/>` : ''}`)}`)],
    [-0.9, svg(`<path fill="#b9a27a" d="M0 236h360v90H0z"/><path fill="#f5efe0" d="M0 236h360v8H0z"/><path stroke="#8d7a56" stroke-width="2" d="M0 262h360M0 292h360M90 244l-30 80M180 244v80M270 244l30 80"/>`)],
    [0.2, `<div class="ui" style="left:58px;right:58px;top:46px;padding:8px 14px;border-radius:8px;background:#15120f;border:4px solid #6c5532"><table aria-label="Departures"><tr><td>16:12</td><td>Lime St</td></tr><tr><td>16:40</td><td>Hebden</td></tr></table></div><div class="ui" style="left:58px;right:58px;top:196px;display:flex;align-items:center;justify-content:center;gap:10px;padding:8px;border-radius:14px;background:#f8f1dc;color:#2a2320"><button data-tickets="-1" aria-label="One ticket fewer" style="background:#0c4a3e;color:#fff">−</button><output id="tickets" style="min-width:86px;font-weight:800">1 ticket</output><button data-tickets="1" aria-label="One more ticket" style="background:#0c4a3e;color:#fff">+</button></div>`],
    [1.6, svg('<g fill="#5d1f1a"><path d="M22 0h38v330H22zM300 0h38v330h-38z"/><path fill="#7c2d25" d="M22 0h12v330H22zM300 0h12v330h-12z"/><path d="M12 40h58v16H12zM290 40h58v16h-58z"/></g>')],
  ] },
  { title: 'The planets', layers: [
    [-3.4, svg(`${sky('p1', [0, '#0a0618'], [1, '#1c0d35'])}${many(110, (i, a, b, c) => `<circle cx="${a * 360}" cy="${b * 320}" r="${0.4 + c * 1.2}" fill="${c > 0.8 ? '#ffd9a0' : '#fff'}"/>`)}<ellipse cx="220" cy="90" rx="150" ry="34" fill="#8b5cf6" opacity=".16" transform="rotate(-24 220 90)"/>`)],
    [-2.2, `<label class="planet" style="left:232px;top:60px;width:62px;height:62px;background:radial-gradient(circle at 32% 30%,#ffc9a1,#c1440e 60%,#54180a)"><input type="radio" name="planet" value="Mars" aria-label="Mars"></label>`],
    [-1, `<label class="planet" style="left:62px;top:72px;width:104px;height:104px;background:radial-gradient(circle at 32% 30%,#cdeeff,#2f7fd6 45%,#0c2a63)"><input type="radio" name="planet" value="Earth" aria-label="Earth" checked></label>`],
    [0.3, `<p class="ui" id="world" style="left:50px;right:50px;bottom:30px;font-size:19px">Earth</p>`],
    [1.3, `<label class="planet" style="left:176px;top:142px;width:118px;height:118px;background:radial-gradient(circle at 30% 28%,transparent 0,transparent 99%),linear-gradient(172deg,#7a4a22,#f3d5a0 22%,#b9783c 34%,#f7e3bb 48%,#a65f2c 60%,#efcf9b 74%,#6e3f1c)"><input type="radio" name="planet" value="Jupiter" aria-label="Jupiter"></label>`],
    [2, svg('<g fill="#9a8f86"><path d="M20 250l26-14 22 10 4 22-24 16-26-8z"/><path fill="#6d645d" d="M48 284l24-16-4-22-20 14z"/></g><g fill="#8b8078"><path d="M300 34l18-8 14 10-4 18-18 4z"/></g>')],
  ] },
  { title: 'The theatre', layers: [
    [-3, svg(`${sky('t1', [0, '#ffb36b'], [0.65, '#ff7f6b'], [1, '#8f3b6b'])}<circle cx="180" cy="150" r="46" fill="#fff0b0"/>`)],
    [-2.2, svg('<path fill="#4b2a6b" d="M0 190l40-50 30 34 40-70 44 74 36-44 50 60 40-66 80 72v130H0z"/>')],
    [-1.2, svg('<g fill="#1d1230"><path d="M118 238v-46q0-16 14-16t14 16v46zM110 192l-22-22 6-5 26 20z"/><circle cx="132" cy="160" r="14"/><path d="M122 150l10-20 10 20zM214 238l8-52q2-10 12-10t12 10l12 52z"/><circle cx="234" cy="160" r="14"/><path d="M254 190l22-24 6 6-22 28z"/></g>')],
    [-0.5, svg('<path fill="#b5733c" d="M0 236h360v90H0z"/><path stroke="#7d4b22" stroke-width="2" d="M0 252h360M0 274h360M0 302h360"/>')],
    [0.5, `<div id="drapes" style="position:absolute;inset:0"></div>`],
    [0.9, `<label class="ui" style="left:92px;right:92px;bottom:24px;padding:8px 12px;border-radius:16px;background:#2a0d12;color:#ffe1a8">Curtain<input type="range" id="curtain" min="0" max="100" value="70" style="width:100%;margin:4px 0 0;height:26px;accent-color:#ffcf5a"></label>`],
    [1.8, svg(`<path fill="#d9a441" d="M0 0h360v30q-22 26-45 0-22 26-45 0-22 26-45 0-22 26-45 0-22 26-45 0-22 26-45 0-22 26-45 0-22 26-45 0z"/><g fill="#12060a">${many(8, (i, a) => `<circle cx="${22 + i * 46}" cy="${298 + a * 8}" r="16"/><path d="M${-4 + i * 46} 330q26-34 52 0z"/>`)}</g>`)],
  ] },
  { title: 'The postcard', layers: [
    [-3, svg(`${sky('c1', [0, '#ffd9a8'], [0.5, '#ffb199'], [0.5, '#2f8fb3'], [1, '#175676'])}<circle cx="240" cy="150" r="26" fill="#fff6d6"/>`)],
    [-1.8, svg('<path fill="#f3dfb8" d="M0 290q90-46 200-26t160-10v80H0z"/><path fill="#fff" d="M84 176h34l-34-58z"/><path fill="#c8402e" d="M66 180h58l-10 16H76z"/>')],
    [0.4, `<div class="ui" style="left:44px;right:44px;top:62px;height:186px;box-sizing:border-box;padding:16px;border-radius:6px;background:#fffdf5;color:#2a2320;text-align:left;box-shadow:0 0 0 1px #0002"><p style="margin:0 90px 8px 0;font:italic 600 18px/1.3 Georgia,serif">The view from here is lovely. Wish you were</p><input id="wish" value="here" aria-label="Last word of the postcard" autocomplete="off" style="width:150px;min-height:44px;padding:4px 10px;border:0;border-bottom:3px solid #b3261e;background:#fdf1cf;color:#b3261e;font:italic 700 22px Georgia,serif;outline:none"></div>`],
    [1.1, `<div class="ui" style="right:60px;top:76px;width:62px;height:74px;box-sizing:border-box;padding:5px;background:#fff;color:#b3261e;box-shadow:0 0 0 2px #b3261e33"><div style="height:100%;background:#b3261e;color:#fff;display:grid;place-content:center;font:900 24px/1 Georgia,serif">7<small style="font:700 9px system-ui">VIEWS</small></div></div>`],
    [1.9, `${svg('<g fill="none" stroke="#1d3557" stroke-width="3" opacity=".75"><circle cx="222" cy="104" r="26"/><path d="M196 94q20-9 40 0t40 0 40 0M196 106q20-9 40 0t40 0 40 0M196 118q20-9 40 0t40 0 40 0"/></g>')}<div class="ui" style="left:0;right:0;bottom:22px"><button data-next>Go round again</button></div>`],
  ] },
];

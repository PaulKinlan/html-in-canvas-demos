// canvas-input-kinds.js: what <canvas-input> adds for each kind of input.
//
// A kind is { build(api), under(api, g), over(api, g), reset(api), frame, draws }:
//   build   adds real parts (buttons, lists, a select) to api.parts.before | after | below | aux
//   under   draws under the layout's picture, over draws on top of it (g.ctx, g.rect(el), g.brand)
//   frame   false when the kind draws its own box instead of the field box
//   draws   true when the kind draws the control whole: the light-DOM input gets opacity 0 and stays
//           the thing that is tapped, dragged, focused and read out
//
// The kinds for text, masks, tags, search, email, url, tel, password, number and the one-time code are in this file.
// The others are in canvas-input-kinds-choice.js, canvas-input-kinds-time.js and canvas-input-kinds-action.js.

import { mix, alpha, text, pill, textWidth, clamp, Spring } from './canvas-input-draw.js';
import * as choice from './canvas-input-kinds-choice.js';
import * as time from './canvas-input-kinds-time.js';
import * as action from './canvas-input-kinds-action.js';
import * as pro from './canvas-input-kinds-pro.js';
import * as more from './canvas-input-kinds-more.js';
import * as rules from './canvas-input-kinds-rules.js';

/** The kind for an input when the wrapper has no kind attribute. */
export function kindFor(el) {
  if (el.localName === 'fieldset') return el.querySelector('input[type=checkbox]') ? 'checkbox' : 'segmented';
  if (el.localName === 'button') return el.type;   // submit, reset or button
  if (el.localName === 'select') return 'select';
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  if (type === 'text' && el.autocomplete === 'one-time-code') return 'otp';
  if (type === 'text' && el.dataset.mask) return 'mask';
  if (type === 'checkbox' && el.getAttribute('role') === 'switch') return 'switch';
  if (type === 'datetime-local') return 'datetime';
  return type;
}

// #region text
// A character count drawn as a bar along the bottom of the field, and a clear button.
function clearButton(api) {
  const { input, parts, make } = api;
  const b = make('button', { class: 'icon clear', 'aria-label': 'Clear', text: '×', hidden: true, onclick: () => { api.setValue(input, ''); input.focus(); } }, parts.after);
  const sync = () => { b.hidden = !input.value; };
  api.on(input, 'input', sync); sync();
  return b;
}
const text_ = {
  build(api) {
    clearButton(api);
    const max = api.input.maxLength;
    if (max > 0) {
      const sync = () => { api.parts.aux.textContent = `${api.input.value.length} / ${max}`; };
      api.on(api.input, 'input', sync); sync();
    }
  },
  over(api, g) {
    const max = api.input.maxLength;
    if (!(max > 0) || !g.field) return;
    const p = api.input.value.length / max;
    const { ctx, field, brand } = g;
    const color = p > 0.95 ? brand.danger : p > 0.8 ? brand.warn : brand.accent;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(field.x, field.y, field.w, field.h, Math.min(brand.radius, field.h / 2)); ctx.clip();
    ctx.fillStyle = alpha(color, 0.9);
    ctx.fillRect(field.x, field.y + field.h - 3, field.w * p, 3);
    ctx.restore();
  },
};
// #endregion text

// #region otp
// A one-time code: one real input, autocomplete="one-time-code", drawn as a row of cells. The input is
// invisible and covers the row, so a tap anywhere focuses it and the phone offers the code from an SMS.
const otp = {
  draws: true, frame: false,
  build(api) {
    const { input } = api;
    const n = input.maxLength > 0 ? input.maxLength : 6;
    api.state.n = n;
    api.state.filled = [];
    input.setAttribute('inputmode', input.getAttribute('inputmode') || 'numeric');
    input.style.letterSpacing = '1em';
    api.on(input, 'input', () => {
      const v = input.value.replace(/\D/g, '').slice(0, n);
      if (v !== input.value) input.value = v;
      const now = performance.now();
      for (let i = 0; i < n; i++) if (i < v.length && !api.state.filled[i]) api.state.filled[i] = now; else if (i >= v.length) api.state.filled[i] = 0;
      if (v.length === n) input.dispatchEvent(new CustomEvent('complete', { bubbles: true, detail: v }));
      api.animate(500);
    });
    // Keep the caret at the end, as the cells show it there.
    api.on(input, 'select', () => { if (input.selectionStart !== input.value.length) input.setSelectionRange(input.value.length, input.value.length); });
  },
  under(api, g) {
    const { ctx, brand } = g;
    const f = g.rect(api.input);
    if (!f) return;
    const n = api.state.n, gap = 8;
    const size = Math.min(52, (f.w - gap * (n - 1)) / n);
    const total = size * n + gap * (n - 1);
    const x0 = f.x + (f.w - total) / 2, y = f.y + (f.h - size) / 2;
    const v = api.input.value;
    const focused = g.focus > 0.5;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (size + gap);
      const t = api.state.filled[i] ? clamp((g.now - api.state.filled[i]) / 220) : 1;
      const pop = api.state.filled[i] ? 1 + Math.sin(t * Math.PI) * 0.12 : 1;
      if (t < 1) g.again();
      const active = focused && (i === v.length || (i === n - 1 && v.length === n));
      ctx.save();
      ctx.translate(x + size / 2, y + size / 2); ctx.scale(pop, pop);
      ctx.shadowColor = brand.shadow; ctx.shadowBlur = active ? 12 : 4; ctx.shadowOffsetY = 1;
      ctx.fillStyle = brand.surface;
      ctx.beginPath(); ctx.roundRect(-size / 2, -size / 2, size, size, Math.min(brand.radius, 12)); ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = active ? 2 : 1;
      ctx.strokeStyle = g.bad > 0.5 ? brand.danger : active ? brand.accent : i < v.length ? mix(brand.line, brand.accent, 0.5) : brand.line;
      ctx.stroke();
      if (v[i] && api.input.type === 'password') { ctx.fillStyle = brand.ink; ctx.beginPath(); ctx.arc(0, 0, size * 0.11, 0, Math.PI * 2); ctx.fill(); }   // a PIN shows dots
      else if (v[i]) text(ctx, v[i], 0, 1, { size: size * 0.5, weight: 650, color: brand.ink, align: 'center', font: brand.font });
      else if (active && Math.floor(g.t * 2) % 2 === 0) { ctx.fillStyle = brand.accent; ctx.fillRect(-1, -size * 0.25, 2, size * 0.5); }
      ctx.restore();
    }
    if (focused) g.again();
    if (v.length === n && g.state.valid) text(ctx, '✓', x0 + total + 14, y + size / 2, { size: 18, color: brand.ok, align: 'center' });
  },
};
// #endregion otp

// #region search
// A drawn magnifying glass that turns while the query changes, a clear button, a "/" key hint, and
// recent searches as real buttons. data-recent="a,b,c" seeds the list; Enter adds to it.
const search = {
  build(api) {
    const { input, parts, make } = api;
    make('span', { class: 'lens-space', style: 'display:block;width:28px', 'aria-hidden': 'true' }, parts.before);
    clearButton(api);
    api.state.turn = new Spring(0, 0.15);
    const recent = (input.dataset.recent || '').split(',').map((s) => s.trim()).filter(Boolean);
    const list = make('div', { class: 'recent', role: 'group', 'aria-label': 'Recent searches', style: 'display:flex;flex-wrap:wrap;gap:6px' }, parts.below);
    const draw = () => {
      list.replaceChildren(...recent.slice(0, 5).map((q) => make('button', { text: q, onclick: () => { api.setValue(input, q); input.focus(); } })));
    };
    draw();
    api.on(input, 'keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim()) {
        const q = input.value.trim();
        const i = recent.indexOf(q); if (i >= 0) recent.splice(i, 1);
        recent.unshift(q); draw();
      }
    });
    api.on(input, 'input', () => { api.state.turn.set(api.state.turn.target + 1); api.animate(800); });
    if (input.dataset.shortcut === '/') {
      api.on(document, 'keydown', (e) => {
        if (e.key === '/' && !e.target.closest?.('input, textarea, select, [contenteditable]')) { e.preventDefault(); input.focus({ preventScroll: true }); }
      });
    }
  },
  over(api, g) {
    const { ctx, brand } = g;
    const s = g.rect(api.parts.before.firstChild);
    if (!s) return;
    if (api.state.turn.step()) g.again();
    const cx = s.x + 16, cy = s.y + s.h / 2;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(Math.sin(api.state.turn.v * Math.PI) * 0.5);
    ctx.strokeStyle = mix(brand.line, brand.accent, 0.4 + 0.6 * g.focus); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-2, -2, 6.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, 3); ctx.lineTo(8, 8); ctx.stroke();
    ctx.restore();
    if (api.input.dataset.shortcut && !api.input.value && g.focus < 0.5 && g.field) {
      const x = g.field.x + g.field.w - 34, y = g.field.y + g.field.h / 2 - 11;
      ctx.save(); ctx.strokeStyle = brand.line; ctx.fillStyle = alpha(brand.ink, 0.05);
      ctx.beginPath(); ctx.roundRect(x, y, 22, 22, 5); ctx.fill(); ctx.stroke(); ctx.restore();
      text(ctx, api.input.dataset.shortcut, x + 11, y + 11.5, { size: 12, weight: 600, color: alpha(brand.ink, 0.7), align: 'center', font: brand.font });
    }
  },
};
// #endregion search

// #region email
// A suggestion when the domain looks like a typo of a common one (the mailcheck idea), and with
// `multiple`, each address before the last comma becomes a chip with a remove button.
const DOMAINS = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'live.com', 'aol.com', 'proton.me', 'protonmail.com', 'btinternet.com', 'sky.com', 'virginmedia.com'];
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function suggestDomain(address) {
  const at = address.lastIndexOf('@');
  if (at < 1) return '';
  const domain = address.slice(at + 1).toLowerCase();
  if (!domain || DOMAINS.includes(domain)) return '';
  let best = '', score = 3;
  for (const d of DOMAINS) { const s = distance(domain, d); if (s < score) { score = s; best = d; } }
  return best && domain.length > 3 ? address.slice(0, at + 1) + best : '';
}
// The browser's own rule for one address: a scratch email input, never in the page.
let probe = null;
function validAddress(a) { probe ??= Object.assign(document.createElement('input'), { type: 'email' }); probe.value = a; return probe.validity.valid; }
const email = {
  build(api) {
    const { input, parts, make } = api;
    const hint = make('button', { class: 'suggest', hidden: true }, parts.below);
    let suggestion = '';
    hint.addEventListener('click', () => {
      const all = input.value.split(',');
      all[all.length - 1] = (all.length > 1 ? ' ' : '') + suggestion;
      api.setValue(input, all.join(',')); hint.hidden = true; input.focus();
    });
    const chips = make('div', { class: 'chips', role: 'list', style: 'display:flex;flex-wrap:wrap;gap:6px', hidden: true }, parts.below);
    api.state.chips = chips;
    const sync = () => {
      const all = input.value.split(',');
      const last = all[all.length - 1].trim();
      suggestion = suggestDomain(last);
      hint.hidden = !suggestion;
      if (suggestion) hint.textContent = `Did you mean ${suggestion}?`;
      if (input.multiple) {
        const done = all.slice(0, -1).map((s) => s.trim()).filter(Boolean);
        chips.hidden = !done.length;
        chips.replaceChildren(...done.map((addr, i) => {
          const ok = validAddress(addr);
          const b = make('button', { role: 'listitem', 'data-ok': ok ? '1' : '0', 'aria-label': `Remove ${addr}${ok ? '' : ' (not a valid address)'}`, text: `${addr}  ×` });
          b.onclick = () => { const rest = done.filter((_, k) => k !== i); api.setValue(input, rest.join(', ') + (rest.length ? ', ' : '') + last); input.focus(); };
          return b;
        }));
      }
    };
    api.on(input, 'input', sync); sync();
  },
  under(api, g) {
    // Each chip gets a coloured backing under its text: accent for a valid address, red for one that is not.
    const { ctx, brand } = g;
    for (const b of api.state.chips.children) {
      const r = g.rect(b); if (!r) continue;
      ctx.save();
      const ok = b.dataset.ok === '1';
      ctx.fillStyle = alpha(ok ? brand.ok : brand.danger, 0.16);
      pill(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }); ctx.fill();
      if (!ok) { ctx.setLineDash([4, 3]); ctx.strokeStyle = brand.danger; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.restore();
    }
  },
};
// #endregion email

// #region url
// The address is parsed with URL() as it is typed. A padlock is drawn before the field (closed and green
// for https, open and amber for http), and the parts are listed under it on coloured backings.
const url = {
  build(api) {
    const { input, parts, make } = api;
    make('span', { style: 'display:block;width:26px', 'aria-hidden': 'true' }, parts.before);
    const row = make('div', { class: 'url-parts small', style: 'display:flex;flex-wrap:wrap;gap:8px' }, parts.below);
    api.state.row = row;
    const sync = () => {
      let u = null;
      try { u = new URL(input.value); } catch {}
      api.state.u = u;
      row.replaceChildren(...(u ? [
        ['scheme', u.protocol.replace(':', '')],
        ['host', u.hostname],
        u.port && ['port', u.port],
        u.pathname !== '/' && ['path', u.pathname],
        u.search && ['query', `${[...u.searchParams].length} parameter${[...u.searchParams].length === 1 ? '' : 's'}`],
        u.hash && ['fragment', u.hash],
      ].filter(Boolean).map(([k, v]) => make('span', { 'data-part': k, text: `${k}: ${v}`, style: 'padding:2px 8px' })) : []));
      api.setMessage(u && !/^https?:$/.test(u.protocol) && input.dataset.web != null ? 'Enter a web address that starts with https:// or http://' : '');
    };
    api.on(input, 'input', sync); sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    const colours = { scheme: brand.ok, host: brand.accent, port: brand.warn, path: brand.ink, query: brand.warn, fragment: brand.ink };
    for (const s of api.state.row.children) {
      const r = g.rect(s); if (!r) continue;
      let c = colours[s.dataset.part];
      if (s.dataset.part === 'scheme' && api.state.u?.protocol !== 'https:') c = brand.warn;
      ctx.fillStyle = alpha(c, 0.13); pill(ctx, r, 6); ctx.fill();
    }
  },
  over(api, g) {
    const { ctx, brand } = g;
    const s = g.rect(api.parts.before.firstChild); if (!s) return;
    const u = api.state.u;
    const secure = u?.protocol === 'https:';
    const color = !u ? alpha(brand.ink, 0.35) : secure ? brand.ok : brand.warn;
    const cx = s.x + 14, cy = s.y + s.h / 2 + 3;
    ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(cx - 7, cy - 4, 14, 11, 2); ctx.fill();
    ctx.beginPath();
    if (secure || !u) ctx.arc(cx, cy - 5, 4.5, Math.PI, 0); else ctx.arc(cx + 5, cy - 7, 4.5, Math.PI, Math.PI * 1.9);
    ctx.lineTo(secure || !u ? cx + 4.5 : cx + 9.3, cy - 3); ctx.moveTo(cx - 4.5, cy - 5);
    if (secure || !u) ctx.lineTo(cx - 4.5, cy - 3);
    ctx.stroke(); ctx.restore();
  },
};
// #endregion url

// #region tel
// A country select (a real select) before the field, the number grouped as it is typed, and the digits
// still to come drawn faintly after the caret, measured in the input's own font.
export const COUNTRIES = {
  GB: { trunk: '0', name: 'United Kingdom', code: '+44', pattern: '##### ######', example: '07700 900123' },
  US: { name: 'United States', code: '+1', pattern: '(###) ###-####', example: '(201) 555-0123' },
  FR: { trunk: '0', name: 'France', code: '+33', pattern: '## ## ## ## ##', example: '06 12 34 56 78' },
  DE: { trunk: '0', name: 'Germany', code: '+49', pattern: '#### ########', example: '0151 23456789' },
  IN: { name: 'India', code: '+91', pattern: '##### #####', example: '81234 56789' },
  JP: { trunk: '0', name: 'Japan', code: '+81', pattern: '###-####-####', example: '090-1234-5678' },
};
export function formatTel(digits, pattern) {
  let out = '', i = 0;
  for (const ch of pattern) {
    if (i >= digits.length) break;
    if (ch === '#') out += digits[i++]; else out += ch;
  }
  return out;
}
const tel = {
  build(api) {
    const { input, parts, make } = api;
    const sel = make('select', { class: 'part', 'aria-label': 'Country', name: (input.name || 'tel') + '-country' }, parts.before);
    for (const [k, c] of Object.entries(COUNTRIES)) make('option', { value: k, text: `${k} ${c.code}` }, sel);
    sel.value = input.dataset.country || 'GB';
    api.state.sel = sel;
    input.setAttribute('inputmode', 'tel');
    const apply = (e) => {
      let c = COUNTRIES[sel.value];
      const atEnd = input.selectionStart === input.value.length;
      // Chromium's autofill can give a national number without its leading 0 (7700 900123). When a whole
      // number arrives in one go, one digit short and without the trunk digit, the 0 is put back.
      const whole = e && e.isTrusted && (!e.inputType || e.inputType === 'insertReplacementText' || e.inputType === 'insertFromPaste');
      const bare = input.value.replace(/\D/g, '');
      if (whole && c.trunk && !/^\s*(\+|00)/.test(input.value) && !bare.startsWith(c.trunk) && bare.length === c.pattern.split('#').length - 2) input.value = c.trunk + bare;
      // Autofill and paste often give the international form (+44 7700 900123). The country is set from
      // the prefix and the number is shown in its national form.
      const intl = /^\s*(\+|00)/.test(input.value) && Object.entries(COUNTRIES).find(([, k]) => input.value.replace(/^\s*00/, '+').replace(/[^\d+]/g, '').startsWith(k.code));
      if (intl) {
        sel.value = intl[0];
        const rest = input.value.replace(/^\s*00/, '+').replace(/[^\d+]/g, '').slice(intl[1].code.length);
        input.value = (COUNTRIES[intl[0]].trunk ?? '') + rest;
      }
      const c2 = COUNTRIES[sel.value];
      const digits = input.value.replace(/\D/g, '').slice(0, c2.pattern.split('#').length - 1);
      c = c2;
      const v = formatTel(digits, c.pattern);
      if (v !== input.value) { input.value = v; if (atEnd) input.setSelectionRange(v.length, v.length); }
      input.placeholder = c.example;
      const need = c.pattern.split('#').length - 1;
      api.setMessage(digits.length && digits.length < need ? `Enter ${need - digits.length} more digit${need - digits.length === 1 ? '' : 's'} for a ${c.name} number.` : '');
      api.request();
    };
    api.on(input, 'input', apply);
    sel.addEventListener('change', apply);
    apply();
  },
  over(api, g) {
    const { ctx, brand } = g;
    const input = api.input;
    if (!input.value || g.focus < 0.5) return;
    const c = COUNTRIES[api.state.sel.value];
    const rest = c.pattern.slice(input.value.length).replace(/#/g, '0');
    if (!rest) return;
    const r = g.rect(input);
    const cs = getComputedStyle(input);
    const x = r.x + parseFloat(cs.paddingLeft) + textWidth(input, input.value) + 1;
    ctx.save();
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = alpha(brand.ink, 0.25); ctx.textBaseline = 'middle';
    ctx.fillText(rest, x, r.y + r.h / 2 + 1);
    ctx.restore();
  },
};
// #endregion tel

// #region password
// A reveal button, a strength meter drawn in four segments, a list of rules whose ticks are drawn by the
// canvas, and a caps lock warning. The estimate is a small one in the spirit of zxcvbn: length and
// character classes, less for a common password, repeats and runs.
const COMMON = ['password', '123456', '12345678', 'qwerty', 'letmein', 'welcome', 'iloveyou', 'admin', 'monkey', 'dragon', 'football', 'baseball', 'abc123', 'trustno1', 'sunshine', 'princess', 'passw0rd', 'master', 'shadow', 'superman'];
export function strength(pw) {
  if (!pw) return { score: 0, bits: 0 };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  let bits = pw.length * Math.log2(pool || 1);
  const lower = pw.toLowerCase().replace(/[@4]/g, 'a').replace(/0/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/\$/g, 's');
  if (COMMON.some((w) => lower.includes(w))) bits *= 0.3;
  if (/(.)\1{2,}/.test(pw)) bits *= 0.7;
  if (/(012|123|234|345|456|567|678|789|abc|bcd|cde|qwe|wer|asd|zxc)/i.test(pw)) bits *= 0.8;
  const score = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, bits: Math.round(bits) };
}
const LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'];
const password = {
  build(api) {
    const { input, parts, make } = api;
    const eye = make('button', { class: 'icon', 'aria-label': 'Show password', 'aria-pressed': 'false', text: '👁' }, parts.after);
    eye.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      eye.setAttribute('aria-pressed', String(show));
      eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      input.focus({ preventScroll: true });
      api.request();
    });
    api.state.rules = [];
    api.state.fill = new Spring(0, 0.2);
    if (input.dataset.rules === 'off') return;      // a sign-in field: reveal button only
    api.state.meter = make('div', { style: 'width:100%;height:8px', 'aria-hidden': 'true' }, parts.below);
    const min = Number(input.minLength) > 0 ? input.minLength : 12;
    const rules = [
      [`At least ${min} characters`, (v) => v.length >= min],
      ['Upper and lower case', (v) => /[a-z]/.test(v) && /[A-Z]/.test(v)],
      ['A number', (v) => /\d/.test(v)],
      ['A symbol', (v) => /[^a-zA-Z0-9]/.test(v)],
    ];
    const ul = make('ul', { class: 'rules', 'aria-label': 'Password rules' }, parts.below);
    api.state.rules = rules.map(([label, test]) => ({ li: make('li', { text: label }, ul), test, k: new Spring(0, 0.25) }));
    const caps = make('span', { class: 'small', hidden: true, text: 'Caps Lock is on', role: 'status' }, parts.below);
    const minScore = Number(input.dataset.minScore ?? 3);
    const sync = () => {
      const v = input.value;
      const s = strength(v);
      api.state.s = s;
      api.parts.aux.textContent = v ? LABELS[s.score] : '';
      for (const r of api.state.rules) { const ok = r.test(v); r.ok = ok; r.k.set(ok ? 1 : 0); r.li.setAttribute('aria-label', `${r.li.textContent}: ${ok ? 'done' : 'not yet'}`); }
      api.setMessage(v && s.score < minScore ? `Make the password stronger (${LABELS[s.score].toLowerCase()} now).` : '');
      api.animate(500);
    };
    const keys = (e) => { if (e.getModifierState) { caps.hidden = !e.getModifierState('CapsLock'); } };
    api.on(input, 'keydown', keys); api.on(input, 'keyup', keys);
    api.on(input, 'input', sync); sync();
  },
  over(api, g) {
    const { ctx, brand } = g;
    const m = api.state.meter ? g.rect(api.state.meter) : null;
    const s = api.state.s;
    if (m && m.w) {
      const colours = [brand.danger, brand.danger, brand.warn, mix(brand.warn, brand.ok, 0.6), brand.ok];
      api.state.fill.set(api.input.value ? (s.score + 1) / 5 : 0);
      if (api.state.fill.step()) g.again();
      const segs = 4, gap = 4, sw = (m.w - gap * (segs - 1)) / segs;
      for (let i = 0; i < segs; i++) {
        const x = m.x + i * (sw + gap);
        ctx.fillStyle = alpha(brand.ink, 0.1); pill(ctx, { x, y: m.y + 1, w: sw, h: 6 }); ctx.fill();
        const part = clamp(api.state.fill.v * segs * 1.25 - i);
        if (part > 0) { ctx.fillStyle = colours[s.score]; pill(ctx, { x, y: m.y + 1, w: sw * part, h: 6 }); ctx.fill(); }
      }
    }
    for (const r of api.state.rules) {
      const b = g.rect(r.li); if (!b) continue;
      if (r.k.step()) g.again();
      const cx = b.x + 8, cy = b.y + b.h / 2;
      ctx.save();
      ctx.strokeStyle = alpha(brand.ink, 0.35); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
      if (r.k.v > 0.01) {
        ctx.fillStyle = brand.ok; ctx.globalAlpha = r.k.v;
        ctx.beginPath(); ctx.arc(cx, cy, 6 * r.k.v, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.setLineDash([12]); ctx.lineDashOffset = 12 * (1 - r.k.v);
        ctx.beginPath(); ctx.moveTo(cx - 3, cy); ctx.lineTo(cx - 1, cy + 2.4); ctx.lineTo(cx + 3.2, cy - 2.4); ctx.stroke();
      }
      ctx.restore();
    }
  },
};
// #endregion password

// #region number
// Minus and plus buttons that repeat while held, a handle to drag the value sideways (the scrub control
// of design tools), the value formatted with Intl.NumberFormat (data-format="currency:GBP", "percent",
// "unit:kilometer"), and the value's place between min and max drawn along the bottom of the field.
function formatter(spec) {
  if (!spec) return null;
  const [style, arg] = spec.split(':');
  const opts = style === 'currency' ? { style, currency: arg } : style === 'unit' ? { style, unit: arg } : style === 'percent' ? { style } : {};
  try { return new Intl.NumberFormat(undefined, opts); } catch { return null; }
}
const number = {
  build(api) {
    const { input, parts, make } = api;
    input.setAttribute('inputmode', input.step && !Number.isInteger(Number(input.step)) ? 'decimal' : 'numeric');
    const step = (dir) => {
      try { dir > 0 ? input.stepUp() : input.stepDown(); } catch { input.value = String((Number(input.value) || 0) + dir * (Number(input.step) || 1)); }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      api.state.bump = { dir, at: performance.now() }; api.animate(300);
    };
    const repeat = (b, dir) => {
      let timer = 0;
      const stop = () => { clearTimeout(timer); timer = 0; };
      b.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        step(dir);
        const go = (ms) => { timer = setTimeout(() => { step(dir); go(Math.max(40, ms * 0.8)); }, ms); };
        go(400);
      });
      for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, stop);
      b.addEventListener('click', (e) => { if (e.detail === 0) step(dir); });   // keyboard
    };
    repeat(make('button', { class: 'icon', 'aria-label': 'Decrease', text: '−' }, parts.before), -1);
    const scrub = make('button', { class: 'icon scrub', 'aria-hidden': 'true', tabindex: '-1', text: '⇔', title: 'Drag sideways to change', style: 'cursor:ew-resize;touch-action:none' }, parts.after);
    repeat(make('button', { class: 'icon', 'aria-label': 'Increase', text: '+' }, parts.after), 1);
    let start = null;
    scrub.addEventListener('pointerdown', (e) => { start = { x: e.clientX, v: Number(input.value) || 0 }; scrub.setPointerCapture(e.pointerId); });
    scrub.addEventListener('pointermove', (e) => {
      if (!start) return;
      const s = Number(input.step) || 1;
      let v = start.v + Math.round((e.clientX - start.x) / 6) * s;
      if (input.min !== '') v = Math.max(Number(input.min), v);
      if (input.max !== '') v = Math.min(Number(input.max), v);
      const str = String(Number(v.toFixed(6)));
      if (str !== input.value) { input.value = str; input.dispatchEvent(new Event('input', { bubbles: true })); }
    });
    for (const t of ['pointerup', 'pointercancel']) scrub.addEventListener(t, () => { if (start) input.dispatchEvent(new Event('change', { bubbles: true })); start = null; });
    const fmt = formatter(input.dataset.format);
    const sync = () => { const v = input.valueAsNumber; api.parts.aux.textContent = fmt && Number.isFinite(v) ? fmt.format(input.dataset.format === 'percent' ? v / 100 : v) : ''; };
    api.on(input, 'input', sync); sync();
    api.state.pos = new Spring(0, 0.2);
  },
  over(api, g) {
    const { ctx, brand, field } = g;
    const input = api.input;
    if (input.min === '' || input.max === '' || !field) return;
    const p = clamp(((input.valueAsNumber || 0) - Number(input.min)) / ((Number(input.max) - Number(input.min)) || 1));
    if (api.state.pos.set(p).step()) g.again();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(field.x, field.y, field.w, field.h, Math.min(brand.radius, field.h / 2)); ctx.clip();
    ctx.fillStyle = alpha(brand.accent, 0.12); ctx.fillRect(field.x, field.y + field.h - 4, field.w, 4);
    ctx.fillStyle = brand.accent; ctx.fillRect(field.x, field.y + field.h - 4, field.w * api.state.pos.v, 4);
    ctx.restore();
    const b = api.state.bump;
    if (b) {
      const t = (g.now - b.at) / 300;
      if (t < 1) {
        const r = g.rect(b.dir > 0 ? api.parts.after.lastChild : api.parts.before.firstChild);
        if (r) { ctx.save(); ctx.globalAlpha = 0.3 * (1 - t); ctx.fillStyle = brand.accent; ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, 8 + 16 * t, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        g.again();
      }
    }
  },
};
// #endregion number

// #region mask
// A fixed pattern: data-mask="#### #### #### ####" (# a digit, A a letter, * either; anything else is
// put in for you). The characters still to come are drawn faintly after the text. With
// autocomplete="cc-number" the card scheme is guessed from the first digits and drawn as a badge.
const SLOT = { '#': /\d/, A: /[a-z]/i, '*': /[a-z0-9]/i };
export function applyMask(raw, mask) {
  const chars = [...raw].filter((c) => /[a-z0-9]/i.test(c));
  let out = '', i = 0;
  for (const m of mask) {
    if (i >= chars.length) break;
    if (SLOT[m]) { while (i < chars.length && !SLOT[m].test(chars[i])) i++; if (i < chars.length) out += chars[i++]; }
    else out += m;
  }
  return out;
}
const SCHEMES = [[/^4/, 'VISA', '#1a1f71'], [/^(5[1-5]|2[2-7])/, 'MASTERCARD', '#eb001b'], [/^3[47]/, 'AMEX', '#2e77bb'], [/^6/, 'DISCOVER', '#e55c20']];
const mask = {
  build(api) {
    const { input } = api;
    const pattern = input.dataset.mask || '';
    const upper = input.dataset.case === 'upper';
    const apply = () => {
      const atEnd = input.selectionStart === input.value.length;
      // Chrome fills an expiry field as 08/2029 when the field has no maxlength. A ##/## mask takes the
      // last two digits of the year.
      const long = input.autocomplete === 'cc-exp' && /^\s*(\d{1,2})\s*[/-]\s*(\d{4})\s*$/.exec(input.value);
      if (long) input.value = `${long[1].padStart(2, '0')}/${long[2].slice(2)}`;
      let v = applyMask(input.value, pattern);
      if (upper) v = v.toUpperCase();
      if (v !== input.value) { input.value = v; if (atEnd) input.setSelectionRange(v.length, v.length); }
      api.setMessage(v && v.length < pattern.length ? `Enter all ${[...pattern].filter((c) => SLOT[c]).length} characters.` : '');
      api.request();
    };
    api.on(input, 'input', apply); apply();
  },
  over(api, g) {
    const { ctx, brand } = g;
    const input = api.input, r = g.rect(input), cs = getComputedStyle(input);
    const pattern = input.dataset.mask || '';
    if (input.value && g.focus > 0.5 && input.value.length < pattern.length) {
      const rest = pattern.slice(input.value.length).replace(/[#A*]/g, (c) => (c === '#' ? '0' : c === 'A' ? 'A' : '•'));
      ctx.save(); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; ctx.fillStyle = alpha(brand.ink, 0.25); ctx.textBaseline = 'middle';
      ctx.fillText(rest, r.x + parseFloat(cs.paddingLeft) + textWidth(input, input.value) + 1, r.y + r.h / 2 + 1); ctx.restore();
    }
    if (input.autocomplete === 'cc-number') {
      const digits = input.value.replace(/\D/g, '');
      const scheme = SCHEMES.find(([re]) => re.test(digits));
      const b = { x: r.x + r.w - 92, y: r.y + r.h / 2 - 11, w: 82, h: 22 };
      ctx.fillStyle = scheme ? scheme[2] : alpha(brand.ink, 0.12); pill(ctx, b, 5); ctx.fill();
      text(ctx, scheme ? scheme[1] : 'CARD', b.x + b.w / 2, b.y + 11.5, { size: 10, weight: 700, color: scheme ? '#fff' : alpha(brand.ink, 0.6), align: 'center', font: brand.font });
    }
  },
};
// #endregion mask

// #region tags
// A comma list in one text input. Each entry before the last comma becomes a chip (a real button that
// removes it), Enter ends the entry being typed, and data-max limits the count. The input's value is
// still the whole list, so the form sends it as it is.
const tags = {
  build(api) {
    const { input, parts, make } = api;
    const chips = make('div', { class: 'chips', role: 'list', style: 'display:flex;flex-wrap:wrap;gap:6px', hidden: true }, parts.below);
    api.state.chips = chips;
    const max = Number(input.dataset.max || 0);
    const sync = () => {
      const all = input.value.split(',');
      const last = all[all.length - 1].trim();
      const done = all.slice(0, -1).map((t) => t.trim()).filter(Boolean);
      chips.hidden = !done.length;
      chips.replaceChildren(...done.map((tag, i) => {
        const b = make('button', { role: 'listitem', 'data-ok': '1', 'aria-label': `Remove ${tag}`, text: `${tag}  ×` });
        b.onclick = () => { const rest = done.filter((_, k) => k !== i); api.setValue(input, rest.join(', ') + (rest.length ? ', ' : '') + last); input.focus(); };
        return b;
      }));
      const n = done.length + (last ? 1 : 0);
      parts.aux.textContent = max ? `${n} / ${max}` : n ? `${n}` : '';
      api.setMessage(max && n > max ? `No more than ${max}.` : '');
    };
    api.on(input, 'keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim() && !input.value.trim().endsWith(',')) { e.preventDefault(); api.setValue(input, input.value.trim() + ', '); }
    });
    api.on(input, 'input', sync); sync();
  },
  under(api, g) {
    const { ctx, brand } = g;
    for (const b of api.state.chips.children) {
      const r = g.rect(b); if (!r) continue;
      ctx.fillStyle = alpha(brand.accent, 0.14); pill(ctx, { x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }); ctx.fill();
    }
  },
};
// #endregion tags

export const kinds = {
  mask, tags,
  text: text_, otp, search, email, url, tel, password, number,
  textarea: text_,
  // A select is drawn in the field's box like a text field, with a chevron where the system arrow was.
  select: {
    css: `canvas-input[kind-now=select] > select { appearance: none; -webkit-appearance: none; padding-right: 40px; width: 100%; }`,
    over(api, g) {
      const { ctx, brand, field } = g; if (!field) return;
      const x = field.x + field.w - 22, y = field.y + field.h / 2;
      ctx.save(); ctx.strokeStyle = brand.ink; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x - 5, y - 3); ctx.lineTo(x, y + 3); ctx.lineTo(x + 5, y - 3); ctx.stroke(); ctx.restore();
    },
  },
  hidden: { frame: false },
  ...choice.kinds, ...time.kinds, ...action.kinds, ...pro.kinds, ...more.kinds, ...rules.kinds,
};

// Shared helpers: API client, formatting, toasts, modals, small UI pieces.

export const state = { user: null, token: localStorage.getItem('bk_token') || null };

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(state.token ? { authorization: `Bearer ${state.token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (res.status === 401 && state.token && !path.startsWith('/auth')) {
    setToken(null); location.hash = '#/login';
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}
export function setToken(t) {
  state.token = t;
  try { t ? localStorage.setItem('bk_token', t) : localStorage.removeItem('bk_token'); } catch {}
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, (c) => ESC[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const inr = (n) => (n === null || n === undefined || isNaN(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`);
export const lakh = (n) => {
  if (n === null || n === undefined || isNaN(n)) return '—';
  if (Math.abs(n) >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (Math.abs(n) >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return inr(n);
};
export const qtl = (n) => (n === null || n === undefined ? '—' : `${Number(n).toLocaleString('en-IN')} qtl`);
export const fmtDate = (d) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
export function ago(d) {
  if (!d) return 'never';
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hr ago`;
  return `${Math.round(s / 86400)} days ago`;
}
export function until(d) {
  const s = (new Date(d) - Date.now()) / 1000;
  if (s < 0) return ago(d);
  if (s < 3600) return `in ${Math.round(s / 60)} min`;
  if (s < 86400) return `in ${Math.round(s / 3600)} hr`;
  return `in ${Math.round(s / 86400)} days`;
}
export const tel = (p) => (p ? `tel:+91${String(p).replace(/\D/g, '').slice(-10)}` : '#');
export const wa = (p, text) => `https://wa.me/91${String(p).replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text)}`;

export const ORDER_STATUS = {
  placed: ['Waiting for mill', 'amber'], accepted: ['Accepted', 'blue'], rejected: ['Rejected', 'red'],
  dispatched: ['Truck assigned', 'blue'], in_transit: ['On the road', 'green'], part_delivered: ['Part delivered', 'amber'],
  delivered: ['Delivered', 'green'], closed: ['Closed', 'grey'], cancelled: ['Cancelled', 'grey'],
};
export const TRIP_STATUS = {
  assigned: ['Waiting to load', 'grey'], picked_up: ['Loaded', 'blue'], in_transit: ['On the road', 'green'],
  delayed: ['Delayed', 'red'], arrived: ['Arrived', 'blue'], delivered: ['Delivered', 'green'],
};
export const badge = (map, key) => { const [t, c] = map[key] || [key, 'grey']; return `<span class="badge ${c}">${esc(t)}</span>`; };
export const healthDot = (h) => `<span class="dot ${h === 'bad' ? 'red' : h === 'warn' ? 'amber' : 'green'}"></span>`;

export function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? 4500 : 2600);
}
export const toastErr = (e) => toast(e.message || String(e), 'error');

/** Opens a modal; `render(body, close)` fills it. Returns a promise resolved with close(value). */
export function modal(title, render, { wide = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header><h3>${esc(title)}</h3><button class="icon-btn" data-x aria-label="Close">✕</button></header>
      <div class="modal-body"></div></div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    let cleanup = null;
    const close = (v) => {
      if (cleanup) try { cleanup(); } catch {}
      wrap.remove(); document.body.classList.remove('no-scroll'); document.removeEventListener('keydown', onKey); resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    $('[data-x]', wrap).onclick = () => close();
    const out = render($('.modal-body', wrap), close);
    if (typeof out === 'function') cleanup = out;
  });
}
export const confirmBox = (title, text, okLabel = 'Yes') => modal(title, (b, close) => {
  b.innerHTML = `<p>${esc(text)}</p><div class="row end"><button class="btn ghost" data-n>Cancel</button><button class="btn primary" data-y>${esc(okLabel)}</button></div>`;
  $('[data-n]', b).onclick = () => close(false);
  $('[data-y]', b).onclick = () => close(true);
});

/** Read a <form> into a plain object. */
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else o[el.name] = el.value.trim();
  }
  return o;
}

/** Shrink an image file to a JPEG data URL (keeps uploads small on slow networks). */
export function shrinkImage(file, max = 1100, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

/** A grain-pattern placeholder for samples without photos, tinted by rice colour. */
export function grainArt(seed = 'rice', color = '') {
  const tint = /golden|sella|parboil/i.test(color) ? '#E9C98B' : /cream/i.test(color) ? '#F1E6CC' : '#F6F1E4';
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((h = (h * 1103515245 + 12345) >>> 0) / 2 ** 32);
  let grains = '';
  for (let i = 0; i < 38; i++) {
    const x = rnd() * 200, y = rnd() * 120, r = rnd() * 180;
    grains += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="9" ry="2.6" transform="rotate(${r.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#fff" stroke="#d8cba8" stroke-width=".6"/>`;
  }
  return `<svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="120" fill="${tint}"/>${grains}</svg>`;
}
export const samplePic = (s) => (s.photos && s.photos[0] ? `<img src="${s.photos[0]}" alt="${esc(s.variety)} sample photo" loading="lazy">` : grainArt(s.variety + s.id, `${s.color} ${s.process}`));

export const empty = (title, text = '', action = '') => `<div class="empty"><div class="empty-art">🌾</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;

/** Chat panel bound to a thread; polls for new messages. Returns cleanup. */
export function mountChat(el, thread, { me, quick = [], placeholder = 'Type a message…' } = {}) {
  el.innerHTML = `<div class="chat"><div class="chat-log" aria-live="polite"></div>
    ${quick.length ? `<div class="chips">${quick.map((q) => `<button class="chip" type="button">${esc(q)}</button>`).join('')}</div>` : ''}
    <form class="chat-send"><input name="body" placeholder="${esc(placeholder)}" autocomplete="off" maxlength="2000"><button class="btn primary">Send</button></form></div>`;
  const log = $('.chat-log', el);
  let lastId = 0, stopped = false;
  const draw = (msgs) => {
    if (!msgs.length) { if (!lastId) log.innerHTML = '<p class="muted center small">No messages yet.</p>'; return; }
    if (!lastId) log.innerHTML = '';
    for (const m of msgs) {
      lastId = Math.max(lastId, m.id);
      const mine = m.sender_role === me;
      const div = document.createElement('div');
      div.className = `msg ${m.sender_role === 'system' ? 'system' : mine ? 'mine' : 'theirs'}`;
      div.innerHTML = `${!mine && m.sender_role !== 'system' ? `<b>${esc(m.sender_name)}</b>` : ''}<span>${esc(m.body)}</span><time>${fmtDateTime(m.created_at)}</time>`;
      log.appendChild(div);
    }
    log.scrollTop = log.scrollHeight;
  };
  const poll = async () => {
    if (stopped) return;
    try { draw(await api(`/threads/${thread}/messages?after=${lastId}`)); } catch {}
  };
  const send = async (body) => {
    if (!body) return;
    try { await api(`/threads/${thread}/messages`, { method: 'POST', body: { body } }); await poll(); } catch (e) { toastErr(e); }
  };
  $('.chat-send', el).onsubmit = (e) => { e.preventDefault(); const i = e.target.body; const v = i.value.trim(); i.value = ''; send(v); };
  $$('.chip', el).forEach((c) => (c.onclick = () => send(c.textContent)));
  poll();
  const iv = setInterval(poll, 5000);
  return () => { stopped = true; clearInterval(iv); };
}

export const RICE_VARIETIES = ['1121 Basmati', '1509 Basmati', '1401 Basmati', 'Pusa Basmati', 'Traditional Basmati', 'Sona Masoori', 'Kolam', 'Wada Kolam', 'HMT', 'Jai Shriram', 'Dubraj', 'Swarna', 'Mahamaya', 'IR64', 'IR64 Parboiled', 'BPT 5204', 'Parmal', 'Sharbati', 'Gobindobhog', 'Miniket', 'Ponni', 'Matta', 'Idli rice', 'Broken rice'];

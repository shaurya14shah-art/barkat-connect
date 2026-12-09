import { api, state, setToken, esc, $, $$, toast, toastErr, formData } from './core.js';
import * as owner from './views/owner.js';
import * as mill from './views/mill.js';
import { driver } from './views/driver.js';
import { exportDesk } from './views/export.js';
import { renderOrder, renderTrip } from './components.js';

const NAV = {
  owner: [['#/', '🏠', 'Home'], ['#/tracking', '🚚', 'Tracking'], ['#/orders', '🧾', 'Orders'], ['#/samples', '🌾', 'Samples'], ['#/mills', '🏭', 'Mills'], ['#/calls', '📹', 'Calls'], ['#/messages', '💬', 'Messages'], ['#/export', '🌍', 'Export'], ['#/settings', '⚙️', 'Settings']],
  mill: [['#/', '🏠', 'Home'], ['#/orders', '🧾', 'Orders'], ['#/my-samples', '🌾', 'Samples'], ['#/chat', '💬', 'Chat'], ['#/calls', '📹', 'Calls'], ['#/profile', '🏭', 'Profile']],
};
const MOBILE_TABS = { owner: ['#/', '#/tracking', '#/orders', '#/samples', '#/mills'], mill: ['#/', '#/orders', '#/my-samples', '#/chat', '#/profile'] };

const ROUTES = {
  owner: { '/': owner.dashboard, '/tracking': owner.tracking, '/mills': owner.mills, '/mills/:id': owner.millDetail, '/samples': owner.samples, '/calls': owner.calls, '/orders': owner.orders, '/orders/:id': (el, p) => renderOrder(el, p.id), '/trips/:id': (el, p) => renderTrip(el, p.id), '/messages': owner.messages, '/export': exportDesk, '/settings': owner.settings },
  mill: { '/': mill.home, '/orders': mill.orders, '/orders/:id': (el, p) => renderOrder(el, p.id), '/trips/:id': (el, p) => renderTrip(el, p.id), '/my-samples': mill.mySamples, '/chat': mill.chat, '/calls': mill.calls, '/profile': mill.profile },
};

function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
function match(routes, path) {
  for (const [pattern, view] of Object.entries(routes)) {
    const keys = []; const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
    const m = path.match(re);
    if (m) return { view, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

let cleanup = null, renderSeq = 0;
async function route() {
  const seq = ++renderSeq;
  try { cleanup?.(); } catch {}
  cleanup = null;
  const { path, query } = parseHash();
  const app = $('#app');

  if (path === '/drive') { app.innerHTML = '<main class="driver-host"></main>'; cleanup = await driver($('.driver-host'), query); return; }

  if (!state.user && state.token) { try { state.user = await api('/me'); } catch { setToken(null); } }
  if (!state.user) { return authScreen(app, path, query); }
  if (path === '/login' || path === '/signup') { location.hash = '#/'; return; }

  const role = state.user.role;
  const hit = match(ROUTES[role], path);
  shell(app, role, path);
  const main = $('#main');
  if (!hit) { main.innerHTML = '<p>Page not found. <a href="#/">Go home</a></p>'; return; }
  main.innerHTML = '<div class="loading"><span></span><span></span><span></span></div>';
  try {
    const out = await hit.view(main, { ...hit.params, ...query });
    if (seq !== renderSeq) { if (typeof out === 'function') out(); return; }
    cleanup = typeof out === 'function' ? out : null;
  } catch (e) {
    if (seq === renderSeq) main.innerHTML = `<div class="card"><h3>Could not load this page</h3><p>${esc(e.message)}</p><button class="btn ghost" onclick="location.reload()">Try again</button></div>`;
  }
  window.scrollTo(0, 0);
}

function shell(app, role, path) {
  const active = (href) => { const h = href.slice(1); return h === '/' ? path === '/' : path.startsWith(h); };
  if (!$('#main')) {
    app.innerHTML = `<aside class="sidebar"><div class="brand"><span class="logo">🌾</span><div><b>Barkat</b><small>Connect</small></div></div><nav class="side-nav"></nav>
      <div class="side-foot small muted">${esc(state.user.role === 'mill' ? state.user.mill_name || '' : state.user.business || 'Barkat Rice')}<br>${esc(state.user.name)}</div></aside>
      <header class="topbar"><span class="logo">🌾</span><b>Barkat Connect</b><button class="icon-btn" data-more aria-label="Menu">☰</button></header>
      <main id="main"></main><nav class="tabbar"></nav>`;
    $('[data-more]', app).onclick = () => $('.sidebar', app).classList.toggle('open');
  }
  $('.side-nav', app).innerHTML = NAV[role].map(([h, i, l]) => `<a href="${h}" class="${active(h) ? 'on' : ''}"><span>${i}</span>${l}</a>`).join('');
  $('.tabbar', app).innerHTML = NAV[role].filter(([h]) => MOBILE_TABS[role].includes(h)).map(([h, i, l]) => `<a href="${h}" class="${active(h) ? 'on' : ''}"><span>${i}</span>${l}</a>`).join('');
  $('.sidebar', app).classList.remove('open');
}

async function authScreen(app, path, query) {
  const meta = await api('/meta').catch(() => ({ hasOwner: true }));
  const mode = path === '/signup' || !meta.hasOwner ? 'signup' : 'login';
  const role = !meta.hasOwner ? 'owner' : 'mill';
  app.innerHTML = `<div class="auth"><div class="auth-hero"><div class="logo big">🌾</div><h1>Barkat Connect</h1>
      <p>Rice sourcing, orders and live truck tracking — from mill to godown.</p>
      <ul class="hero-points"><li>🏭 Mills share samples with photos</li><li>📹 Video calls to see the rice live</li><li>🚚 Every truck on the map</li><li>🌍 Export desk for buyers abroad</li></ul></div>
    <div class="auth-card card">
      ${mode === 'login' ? `<h2>Log in</h2>
        <form class="stack" data-login><label>Mobile number<input name="phone" type="tel" inputmode="numeric" required autocomplete="tel"></label>
          <label>PIN<input name="pin" type="password" inputmode="numeric" maxlength="6" required autocomplete="current-password"></label><button class="btn primary big">Log in</button></form>
        <p class="small">New mill? <a href="#/signup">Register your mill</a></p>
        <p class="small">Truck driver? <a href="#/drive">Open your trip</a></p>`
      : `<h2>${role === 'owner' ? 'Set up Barkat Connect' : 'Register your mill'}</h2>
        <p class="small muted">${role === 'owner' ? 'This is the owner account for Barkat. You will invite mills after this.' : 'Share your samples with Barkat Rice and get orders online.'}</p>
        <form class="stack" data-signup><input type="hidden" name="role" value="${role}">
          <label>Your name<input name="name" required autocomplete="name"></label>
          <label>${role === 'owner' ? 'Business name' : 'Mill name'}<input name="business" required value="${role === 'owner' ? 'Barkat Rice' : ''}"></label>
          ${role === 'mill' ? '<div class="row"><label class="grow">City<input name="city"></label><label class="grow">State<input name="state"></label></div>' : ''}
          <label>Mobile number<input name="phone" type="tel" inputmode="numeric" required autocomplete="tel"></label>
          <label>Choose a 4–6 digit PIN<input name="pin" type="password" inputmode="numeric" maxlength="6" minlength="4" required autocomplete="new-password"></label>
          <button class="btn primary big">Create account</button></form>
        ${meta.hasOwner ? '<p class="small">Already registered? <a href="#/login">Log in</a></p>' : ''}`}
    </div></div>`;
  const done = async (token) => { setToken(token); state.user = await api('/me'); location.hash = '#/'; route(); };
  $('[data-login]') && ($('[data-login]').onsubmit = async (e) => { e.preventDefault(); try { done((await api('/auth/login', { method: 'POST', body: formData(e.target) })).token); } catch (er) { toastErr(er); } });
  $('[data-signup]') && ($('[data-signup]').onsubmit = async (e) => { e.preventDefault(); try { done((await api('/auth/signup', { method: 'POST', body: formData(e.target) })).token); } catch (er) { toastErr(er); } });
}

window.addEventListener('bk:logout', () => { setToken(null); state.user = null; $('#app').innerHTML = ''; location.hash = '#/login'; route(); });
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

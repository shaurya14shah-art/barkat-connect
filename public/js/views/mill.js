// Mill screens: their samples, orders from Barkat, trucks, chat and calls.
import { api, esc, $, $$, qtl, fmtDate, ago, badge, TRIP_STATUS, toast, toastErr, formData, empty, mountChat, state } from '../core.js';
import { pickLocation, miniMap } from '../map.js';
import { sampleCard, openSample, openSampleForm, openBookCall, callRow, bindCallRows, ordersTable, bindRowLinks } from '../components.js';

export async function home(el) {
  const [orders, calls, trips, mill] = await Promise.all([api('/orders'), api('/calls'), api('/trips'), api(`/mills/${state.user.mill_id}`)]);
  const todo = orders.filter((o) => o.status === 'placed');
  const needTruck = orders.filter((o) => o.status === 'accepted');
  const profileGaps = [!mill.lat && 'pin your mill on the map', !mill.varieties && 'list the rice you mill', !mill.samples.length && 'upload your first sample'].filter(Boolean);
  el.innerHTML = `
    <header class="page-head"><div><h1>${esc(mill.name)}</h1><p class="muted">Supplying Barkat Rice</p></div><button class="btn primary" data-add>+ Add sample</button></header>
    ${profileGaps.length ? `<div class="callout">To get orders faster: ${profileGaps.join(', ')}. <a href="#/profile">Open profile →</a></div>` : ''}
    ${todo.length ? `<section class="alert-card"><h3>🧾 ${todo.length} new order${todo.length > 1 ? 's' : ''} to accept</h3>${todo.map((o) => `<a class="alert-row" href="#/orders/${o.id}"><b>${esc(o.code)}</b><span>${esc(o.variety || '')}</span><span>${qtl(o.qty_qtl)} · by ${fmtDate(o.required_by)}</span><span class="link">Open →</span></a>`).join('')}</section>` : ''}
    ${needTruck.length ? `<section class="alert-card blue"><h3>🚚 Assign a truck</h3>${needTruck.map((o) => `<a class="alert-row" href="#/orders/${o.id}"><b>${esc(o.code)}</b><span>${esc(o.variety || '')}</span><span>${qtl(o.qty_qtl)}</span><span class="link">Assign →</span></a>`).join('')}</section>` : ''}
    <div class="grid two">
      <section class="card"><h3>Trucks on the way</h3>${trips.filter((t) => t.status !== 'assigned').map((t) => `<a class="list-row" href="#/trips/${t.id}"><span class="grow"><b>${esc(t.truck_no)}</b> ${badge(TRIP_STATUS, t.status)}<br><small class="muted">${esc(t.driver_name || '')} · ${t.last_ping_at ? ago(t.last_ping_at) : 'not started'}</small></span><span class="link">Track →</span></a>`).join('') || '<p class="muted small">No trucks moving.</p>'}</section>
      <section class="card"><h3>Video calls</h3>${calls.filter((c) => ['requested', 'confirmed'].includes(c.status)).map((c) => callRow(c, 'mill')).join('') || '<p class="muted small">No calls booked.</p>'}<button class="btn small ghost" data-book>📹 Offer a video call</button></section>
    </div>
    <section><div class="row between"><h2>Your samples</h2><a class="link" href="#/my-samples">All →</a></div>
      <div class="grid four">${mill.samples.slice(0, 4).map((s) => sampleCard(s, { showMill: false })).join('') || '<p class="muted">No samples yet.</p>'}</div></section>`;
  $('[data-add]', el).onclick = () => openSampleForm({}, { onSaved: () => home(el) });
  $('[data-book]', el).onclick = () => openBookCall({ onBooked: () => home(el) });
  $$('[data-sample]', el).forEach((c) => (c.onclick = () => openSample(c.dataset.sample, { onChange: () => home(el) })));
  bindCallRows(el, () => home(el));
}

export async function mySamples(el) {
  const list = await api('/samples');
  el.innerHTML = `<header class="page-head"><div><h1>Your samples</h1><p class="muted">Barkat sees these with photos and quality numbers. Keep prices and stock up to date.</p></div><button class="btn primary" data-add>+ Add sample</button></header>
    <div class="callout small">📷 Photo tip: spread a handful of grains on a dark cloth in daylight, take one close-up and one of the full bag.</div>
    <div class="grid four">${list.map((s) => sampleCard(s, { showMill: false })).join('') || empty('No samples yet', 'Add your first rice sample so Barkat can review it.')}</div>`;
  $('[data-add]', el).onclick = () => openSampleForm({}, { onSaved: () => mySamples(el) });
  $$('[data-sample]', el).forEach((c) => (c.onclick = () => openSample(c.dataset.sample, { onChange: () => mySamples(el) })));
}

export async function profile(el) {
  const m = await api(`/mills/${state.user.mill_id}`);
  let loc = m.lat != null ? { lat: m.lat, lng: m.lng } : null;
  el.innerHTML = `<header class="page-head"><h1>Mill profile</h1></header>
    <form class="card grid-form">
      <label class="span2">Mill name<input name="name" required value="${esc(m.name)}"></label>
      <label>Contact person<input name="contact_name" value="${esc(m.contact_name || '')}"></label>
      <label>Phone<input name="phone" type="tel" value="${esc(m.phone || '')}"></label>
      <label>City<input name="city" value="${esc(m.city || '')}"></label>
      <label>State<input name="state" value="${esc(m.state || '')}"></label>
      <label class="span2">Rice you mill<input name="varieties" value="${esc(m.varieties || '')}" placeholder="Sona Masoori, Kolam…"></label>
      <label>Capacity (tonnes/day)<input name="capacity_tpd" type="number" value="${esc(m.capacity_tpd ?? '')}"></label>
      <label>Certifications<input name="certifications" value="${esc(m.certifications || '')}" placeholder="FSSAI, APEDA…"></label>
      <label class="span2">Mill gate address (for trucks)<input name="address" value="${esc(m.address || '')}"></label>
      <div class="span2"><div class="row between"><span class="label">Map pin</span><button type="button" class="btn small ghost" data-pin>📍 ${loc ? 'Move pin' : 'Pin your mill'}</button></div><div class="mini-map" data-map></div></div>
      <label class="span2">About your mill<textarea name="about" rows="3" placeholder="Machines, years in business, trucks…">${esc(m.about || '')}</textarea></label>
      <div class="span2 row end"><button class="btn primary">Save profile</button></div></form>
    <section class="card"><h3>Account</h3><button class="btn ghost danger" data-logout>Log out</button></section>`;
  let cleanup = miniMap($('[data-map]', el), m.lat, m.lng, 'mill');
  $('[data-pin]', el).onclick = async () => {
    const p = await pickLocation({ title: 'Your mill location', ...(loc || {}), address: $('[name=address]', el).value });
    if (!p) return;
    loc = p; if (p.address && !$('[name=address]', el).value) $('[name=address]', el).value = p.address;
    cleanup(); cleanup = miniMap($('[data-map]', el), p.lat, p.lng, 'mill');
  };
  $('form', el).onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/mills/${m.id}`, { method: 'PUT', body: { ...formData(e.target), ...(loc || {}) } }); toast('Profile saved'); } catch (er) { toastErr(er); }
  };
  $('[data-logout]', el).onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); window.dispatchEvent(new Event('bk:logout')); };
  return () => cleanup();
}

export async function orders(el) {
  const list = await api('/orders');
  el.innerHTML = `<header class="page-head"><h1>Orders from Barkat</h1></header>${ordersTable(list, 'mill')}`;
  bindRowLinks(el);
}

export async function chat(el) {
  el.innerHTML = `<header class="page-head"><h1>Chat with Barkat</h1></header><section class="card chat-page"></section>`;
  return mountChat($('.chat-page', el), `mill:${state.user.mill_id}`, { me: 'mill', quick: ['Today’s rate updated', 'Sample couriered', 'Truck loading now', 'Please call me'] });
}

export async function calls(el) {
  const list = await api('/calls');
  el.innerHTML = `<header class="page-head"><div><h1>Video calls</h1><p class="muted">Show Barkat your rice and godown live.</p></div><button class="btn primary" data-book>📹 Offer a call</button></header>
    <section class="card">${list.map((c) => callRow(c, 'mill')).join('') || '<p class="muted">No calls yet.</p>'}</section>`;
  $('[data-book]', el).onclick = () => openBookCall({ onBooked: () => calls(el) });
  bindCallRows(el, () => calls(el));
}

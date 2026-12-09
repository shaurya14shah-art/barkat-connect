// Owner (Barkat) screens.
import { api, esc, $, $$, inr, lakh, qtl, fmtDate, fmtDateTime, ago, until, tel, badge, ORDER_STATUS, TRIP_STATUS, healthDot, toast, toastErr, modal, confirmBox, formData, empty, mountChat, state } from '../core.js';
import { makeMap, icons, pickLocation, miniMap } from '../map.js';
import { sampleCard, openSample, openSampleForm, openBookCall, callRow, bindCallRows, openNewOrder, ordersTable, bindRowLinks, specLine } from '../components.js';

// ---------- dashboard ----------
export async function dashboard(el) {
  const d = await api('/dashboard');
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const problems = d.trips.filter((t) => t.health !== 'ok');
  el.innerHTML = `
    <header class="page-head"><div><h1>${hello}, ${esc(state.user.name.split(' ')[0])}</h1><p class="muted">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <div class="row wrap"><button class="btn primary" data-new-order>🧾 New order</button><a class="btn ghost" href="#/samples">🌾 Review samples</a></div></header>
    ${problems.length ? `<section class="alert-card"><h3>⚠️ ${problems.length} truck${problems.length > 1 ? 's need' : ' needs'} attention</h3>
      ${problems.map((t) => `<a class="alert-row" href="#/trips/${t.id}"><b>${esc(t.truck_no)}</b><span>${esc(t.mill_name)} → ${esc(t.delivery_name || '')}</span><span>${t.flags.map((f) => esc(f.text)).join(' · ')}</span><span class="link">Track →</span></a>`).join('')}</section>` : ''}
    <div class="grid four kpis">
      <a class="kpi" href="#/tracking"><span>Trucks on the road</span><b>${d.trucks_moving}</b><small>${d.trucks_problem ? `${d.trucks_problem} with issues` : 'all moving fine'}</small></a>
      <a class="kpi" href="#/orders"><span>Open orders</span><b>${d.open_orders}</b><small>${d.awaiting_mill ? `${d.awaiting_mill} waiting for mill` : 'all accepted'}</small></a>
      <div class="kpi"><span>Received this month</span><b>${Number(d.delivered_qtl_month).toLocaleString('en-IN')} <small>qtl</small></b><small>${(d.delivered_qtl_month / 10).toFixed(1)} tonnes</small></div>
      <a class="kpi" href="#/orders"><span>To pay mills</span><b>${lakh(d.due_amount)}</b><small>on accepted orders</small></a>
    </div>
    <div class="grid dash">
      <section class="card span2"><div class="row between"><h3>Live trucks</h3><a href="#/tracking" class="link">Full map →</a></div><div class="dash-map"></div></section>
      <section class="card"><div class="row between"><h3>Upcoming video calls</h3><a href="#/calls" class="link">All →</a></div>
        ${d.upcoming_calls.length ? d.upcoming_calls.map((c) => callRow(c, 'owner')).join('') : '<p class="muted small">No calls booked.</p>'}</section>
      <section class="card"><h3>Inbox</h3>
        <a class="list-row" href="#/messages"><span class="grow">Unread messages from mills</span><b class="count">${d.unread}</b></a>
        <a class="list-row" href="#/samples?f=pending"><span class="grow">Samples waiting for your review</span><b class="count">${d.new_samples}</b></a>
        <a class="list-row" href="#/mills"><span class="grow">Mills in your network</span><b class="count">${d.mills}</b></a>
        <a class="list-row" href="#/export"><span class="grow">Export deals in progress</span><b class="count">${d.export_pipeline.filter((p) => !['paid', 'lost'].includes(p.status)).reduce((a, p) => a + p.n, 0)}</b></a></section>
      <section class="card span2"><h3>What happened recently</h3><ol class="timeline">${d.recent_events.map((e) => `<li><time>${ago(e.at)}</time>${e.order_id ? `<a href="#/orders/${e.order_id}">${esc(e.code)}</a> · ` : ''}${esc(e.text)}</li>`).join('') || '<li>Nothing yet.</li>'}</ol></section>
    </div>`;
  $('[data-new-order]', el).onclick = () => openNewOrder();
  bindCallRows(el, () => dashboard(el));
  return fleetMap($('.dash-map', el), d.trips);
}

function fleetMap(host, trips) {
  const map = makeMap(host);
  const pts = [];
  for (const t of trips) {
    if (t.delivery_lat != null) { L.marker([t.delivery_lat, t.delivery_lng], { icon: icons.home() }).addTo(map); pts.push([t.delivery_lat, t.delivery_lng]); }
    if (t.last_lat != null) {
      L.marker([t.last_lat, t.last_lng], { icon: icons.truck(t.health) }).addTo(map)
        .bindPopup(`<b>${esc(t.truck_no)}</b> ${esc(TRIP_STATUS[t.status]?.[0] || t.status)}<br>${esc(t.mill_name)}<br>${t.remaining_km != null ? `${t.remaining_km} km to go` : ''}<br><a href="#/trips/${t.id}">Track →</a>`);
      pts.push([t.last_lat, t.last_lng]);
    } else if (t.pickup_lat != null) {
      L.marker([t.pickup_lat, t.pickup_lng], { icon: icons.mill() }).addTo(map).bindPopup(`<b>${esc(t.truck_no)}</b> waiting to load at ${esc(t.mill_name)}`);
      pts.push([t.pickup_lat, t.pickup_lng]);
    }
  }
  if (pts.length) map.fitBounds(pts, { padding: [30, 30], maxZoom: 9 });
  return () => map.remove();
}

// ---------- live tracking ----------
export async function tracking(el) {
  el.innerHTML = `<header class="page-head"><div><h1>Live tracking</h1><p class="muted">Refreshes every 15 seconds</p></div></header><div class="track-layout"><div class="card track-map"></div><div class="track-list"></div></div>`;
  let map = null, cleanup = null;
  const draw = async () => {
    const trips = await api('/trips');
    cleanup?.(); cleanup = fleetMap($('.track-map', el), trips);
    $('.track-list', el).innerHTML = trips.length ? trips.map((t) => `<a class="card trip-row ${t.health}" href="#/trips/${t.id}">
      <div class="row between">${healthDot(t.health)}<b class="grow">${esc(t.truck_no || 'Truck')}</b>${badge(TRIP_STATUS, t.status)}</div>
      <p class="small">${esc(t.mill_name)} → ${esc(t.delivery_name || '')} · ${esc(t.order_code)}</p>
      <p class="small muted">${esc(t.driver_name || '')} · ${t.last_ping_at ? `seen ${ago(t.last_ping_at)}` : 'not started'}${t.remaining_km != null ? ` · ${t.remaining_km} km left` : ''}</p>
      ${t.flags.map((f) => `<p class="small warn-text">⚠️ ${esc(f.text)}</p>`).join('')}</a>`).join('') : empty('No trucks on the road', 'When a mill assigns a truck to your order, it shows up here.');
  };
  await draw();
  const iv = setInterval(() => draw().catch(() => {}), 15000);
  return () => { clearInterval(iv); cleanup?.(); };
}

// ---------- mills ----------
export async function mills(el) {
  const list = await api('/mills');
  const states = [...new Set(list.map((m) => m.state).filter(Boolean))].sort();
  el.innerHTML = `
    <header class="page-head"><div><h1>Mills</h1><p class="muted">${list.length} mills · ${list.filter((m) => m.on_app).length} on the app</p></div>
      <div class="row wrap"><button class="btn ghost" data-invite>📲 Invite a mill</button><button class="btn primary" data-add>+ Add mill</button></div></header>
    <div class="filters"><input type="search" placeholder="Search name, city or rice…" data-q><select data-state><option value="">All states</option>${states.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
      <div class="seg"><label><input type="radio" name="view" value="list" checked><span>List</span></label><label><input type="radio" name="view" value="map"><span>Map</span></label></div></div>
    <div class="mill-grid grid three"></div><div class="card mills-map" hidden></div>`;
  let map = null;
  const draw = () => {
    const q = $('[data-q]', el).value.toLowerCase(), st = $('[data-state]', el).value;
    const rows = list.filter((m) => (!st || m.state === st) && (!q || `${m.name} ${m.city} ${m.varieties}`.toLowerCase().includes(q)));
    $('.mill-grid', el).innerHTML = rows.map((m) => `<a class="card mill" href="#/mills/${m.id}">
      <div class="row between"><h3>${esc(m.name)}</h3>${m.unread ? `<span class="badge amber">${m.unread} new</span>` : ''}</div>
      <p class="small muted">📍 ${esc([m.city, m.state].filter(Boolean).join(', ') || 'Location not set')}${m.capacity_tpd ? ` · ${m.capacity_tpd} t/day` : ''}</p>
      <p class="small">${esc(m.varieties || '')}</p>
      <div class="row wrap">${m.verified ? '<span class="badge green">✓ Verified</span>' : ''}${m.on_app ? '<span class="badge blue">On app</span>' : '<span class="badge grey">Not on app</span>'}${m.rating ? `<span class="badge grey">★ ${m.rating}</span>` : ''}</div>
      <div class="row between small"><span>${m.sample_count} samples${m.min_price ? ` · from ${inr(m.min_price)}/qtl` : ''}</span><span class="muted">${m.order_count} orders</span></div></a>`).join('') || empty('No mills match');
    if (map) { map.eachLayer((l) => l instanceof L.Marker && map.removeLayer(l)); rows.filter((m) => m.lat != null).forEach((m) => L.marker([m.lat, m.lng], { icon: icons.mill() }).addTo(map).bindPopup(`<b>${esc(m.name)}</b><br>${esc(m.varieties || '')}<br><a href="#/mills/${m.id}">Open →</a>`)); }
  };
  $('[data-q]', el).oninput = draw; $('[data-state]', el).onchange = draw;
  $$('[name=view]', el).forEach((r) => (r.onchange = () => {
    const isMap = r.value === 'map' && r.checked;
    $('.mill-grid', el).hidden = isMap; $('.mills-map', el).hidden = !isMap;
    if (isMap && !map) { map = makeMap($('.mills-map', el)); draw(); } else if (map) setTimeout(() => map.invalidateSize(), 50);
  }));
  $('[data-add]', el).onclick = () => millForm({}, () => location.reload());
  $('[data-invite]', el).onclick = () => inviteMill();
  draw();
  return () => map?.remove();
}

export function inviteMill() {
  const link = `${location.origin}/#/signup?role=mill`;
  const text = `Namaste ji, Barkat Rice is now taking samples and orders online. Please register your mill here and upload your rice samples with photos: ${link}`;
  modal('Invite a mill', (b) => {
    b.innerHTML = `<p>Send this to any mill owner. They register with their phone number, add their mill details and upload samples. Their mill then shows up in your list.</p>
      <div class="code-box">${esc(link)}</div>
      <div class="row wrap"><a class="btn primary" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Share on WhatsApp</a><button class="btn ghost" data-copy>Copy link</button></div>`;
    $('[data-copy]', b).onclick = () => navigator.clipboard?.writeText(text).then(() => toast('Copied'));
  });
}

export function millForm(m = {}, onSaved) {
  let loc = m.lat != null ? { lat: m.lat, lng: m.lng } : null;
  return modal(m.id ? 'Edit mill' : 'Add a mill', (b, close) => {
    b.innerHTML = `<form class="grid-form">
      <label class="span2">Mill name *<input name="name" required value="${esc(m.name || '')}"></label>
      <label>Owner / contact<input name="contact_name" value="${esc(m.contact_name || '')}"></label>
      <label>Phone<input name="phone" type="tel" inputmode="numeric" value="${esc(m.phone || '')}"></label>
      <label>City<input name="city" value="${esc(m.city || '')}"></label>
      <label>State<input name="state" value="${esc(m.state || '')}"></label>
      <label class="span2">Rice they mill<input name="varieties" value="${esc(m.varieties || '')}" placeholder="Sona Masoori, Kolam, 1121 Basmati…"></label>
      <label>Capacity (tonnes/day)<input name="capacity_tpd" type="number" inputmode="decimal" value="${esc(m.capacity_tpd ?? '')}"></label>
      <label>Certifications<input name="certifications" value="${esc(m.certifications || '')}" placeholder="FSSAI, APEDA, ISO…"></label>
      <label class="span2">Address<input name="address" value="${esc(m.address || '')}"></label>
      <div class="span2 row between"><span class="small loc-text">${loc ? `📍 ${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}` : 'No map pin yet'}</span><button type="button" class="btn small ghost" data-pin>📍 Pin on map</button></div>
      <label class="span2">About<textarea name="about" rows="2">${esc(m.about || '')}</textarea></label>
      <div class="span2 row end"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Save</button></div></form>`;
    $('[data-cancel]', b).onclick = () => close();
    $('[data-pin]', b).onclick = async () => {
      const p = await pickLocation({ title: 'Mill location', ...(loc || {}), address: $('[name=address]', b).value });
      if (p) { loc = p; $('.loc-text', b).textContent = `📍 ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`; if (p.address && !$('[name=address]', b).value) $('[name=address]', b).value = p.address; }
    };
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      const body = { ...formData(e.target), ...(loc ? { lat: loc.lat, lng: loc.lng } : {}) };
      try { if (m.id) await api(`/mills/${m.id}`, { method: 'PUT', body }); else await api('/mills', { method: 'POST', body }); toast('Saved'); close(); onSaved?.(); } catch (er) { toastErr(er); }
    };
  }, { wide: true });
}

export async function millDetail(el, { id }) {
  const m = await api(`/mills/${id}`);
  const calls = (await api('/calls')).filter((c) => c.mill_id === m.id);
  const orders = (await api('/orders')).filter((o) => o.mill_id === m.id);
  el.innerHTML = `
    <a class="back" href="#/mills">← Mills</a>
    <header class="page-head"><div><h1>${esc(m.name)} ${m.verified ? '<span class="badge green">✓ Verified</span>' : ''}</h1>
      <p class="muted">📍 ${esc([m.address, m.city, m.state].filter(Boolean).join(', '))}${m.capacity_tpd ? ` · ${m.capacity_tpd} tonnes/day` : ''}</p></div>
      <div class="row wrap">
        ${m.phone ? `<a class="btn ghost" href="${tel(m.phone)}">📞 Call ${esc(m.contact_name || '')}</a>` : ''}
        <button class="btn ghost" data-call>📹 Book video call</button>
        <button class="btn primary" data-order>🧾 Order</button></div></header>
    <div class="grid mill-layout">
      <div class="stack">
        <section><div class="row between"><h2>Samples (${m.samples.length})</h2><button class="btn small ghost" data-add-sample>+ Add sample for them</button></div>
          <div class="grid three">${m.samples.map((s) => sampleCard(s, { showMill: false, owner: true })).join('') || '<p class="muted">No samples yet. Ask them to upload, or book a video call.</p>'}</div></section>
        <section class="card"><h3>Orders with this mill</h3>${ordersTable(orders, 'owner')}</section>
      </div>
      <div class="stack">
        <section class="card"><h3>Chat</h3><div class="chat-host"></div></section>
        <section class="card"><h3>Profile</h3>
          <div class="mini-map" data-map></div>
          <dl class="specs"><div><dt>Contact</dt><dd>${esc(m.contact_name || '—')}</dd></div><div><dt>Rice</dt><dd>${esc(m.varieties || '—')}</dd></div>
            <div><dt>Certificates</dt><dd>${esc(m.certifications || '—')}</dd></div><div><dt>Orders so far</dt><dd>${m.stats.orders} · ${qtl(m.stats.qtl)}</dd></div>
            <div><dt>On-time trucks</dt><dd>${m.onTime ? `${m.onTime.on_time} of ${m.onTime.delivered}` : 'No deliveries yet'}</dd></div><div><dt>On the app</dt><dd>${m.on_app ? 'Yes' : 'No — <button class="link" data-invite>invite</button>'}</dd></div></dl>
          ${m.about ? `<p class="small">${esc(m.about)}</p>` : ''}
          <div class="row wrap"><button class="btn small ghost" data-edit>Edit</button><button class="btn small ghost" data-verify>${m.verified ? 'Remove verified' : '✓ Mark verified'}</button></div></section>
        <section class="card"><h3>Video calls</h3>${calls.map((c) => callRow(c, 'owner')).join('') || '<p class="small muted">None yet.</p>'}</section>
      </div></div>`;
  const reload = () => millDetail(el, { id });
  $$('[data-sample]', el).forEach((c) => (c.onclick = () => openSample(c.dataset.sample, { onChange: reload })));
  $('[data-call]', el).onclick = () => openBookCall({ mill_id: m.id, onBooked: reload });
  $('[data-order]', el).onclick = () => openNewOrder({ mill_id: m.id });
  $('[data-add-sample]', el).onclick = () => openSampleForm({}, { mill_id: m.id, onSaved: reload });
  $('[data-edit]', el).onclick = () => millForm(m, reload);
  $('[data-invite]', el) && ($('[data-invite]', el).onclick = inviteMill);
  $('[data-verify]', el).onclick = async () => { await api(`/mills/${m.id}`, { method: 'PUT', body: { verified: m.verified ? 0 : 1 } }); reload(); };
  bindCallRows(el, reload); bindRowLinks(el);
  const c1 = mountChat($('.chat-host', el), `mill:${m.id}`, { me: 'owner', quick: ['Send today’s rate', 'Courier 1 kg sample', 'Can you load tomorrow?'] });
  const c2 = miniMap($('[data-map]', el), m.lat, m.lng, 'mill');
  return () => { c1(); c2(); };
}

// ---------- samples ----------
export async function samples(el, params) {
  const list = await api('/samples');
  const varieties = [...new Set(list.map((s) => s.variety))].sort();
  let picked = new Set();
  el.innerHTML = `
    <header class="page-head"><div><h1>Samples</h1><p class="muted">Every rice sample mills have sent you. Tap one to see photos, rate it and order.</p></div>
      <button class="btn ghost" data-compare disabled>Compare (0)</button></header>
    <div class="filters">
      <input type="search" placeholder="Search…" data-q>
      <select data-variety><option value="">All rice</option>${varieties.map((v) => `<option>${esc(v)}</option>`).join('')}</select>
      <select data-f><option value="">All</option><option value="pending" ${params.f === 'pending' ? 'selected' : ''}>To review</option><option value="shortlist">Shortlisted</option><option value="reject">Not for us</option></select>
      <select data-sort><option value="new">Newest</option><option value="price">Lowest price</option><option value="broken">Lowest broken %</option><option value="rating">Your rating</option></select>
    </div>
    <p class="small muted">Tick up to 4 samples to compare them side by side.</p>
    <div class="grid four sample-grid"></div>`;
  const draw = () => {
    const q = $('[data-q]', el).value.toLowerCase(), v = $('[data-variety]', el).value, f = $('[data-f]', el).value, sort = $('[data-sort]', el).value;
    let rows = list.filter((s) => (!v || s.variety === v) && (!f || (s.owner_decision || 'pending') === f) && (!q || `${s.variety} ${s.grade} ${s.mill_name} ${s.city}`.toLowerCase().includes(q)));
    const by = { price: (a, b) => (a.price_per_qtl ?? 1e9) - (b.price_per_qtl ?? 1e9), broken: (a, b) => (a.broken_pct ?? 99) - (b.broken_pct ?? 99), rating: (a, b) => (b.owner_rating || 0) - (a.owner_rating || 0), new: (a, b) => b.id - a.id };
    rows.sort(by[sort]);
    $('.sample-grid', el).innerHTML = rows.map((s) => `<div class="pick-wrap"><label class="pick" title="Compare"><input type="checkbox" data-pick="${s.id}" ${picked.has(s.id) ? 'checked' : ''}><span>Compare</span></label>${sampleCard(s, { owner: true })}</div>`).join('') || empty('No samples match', 'Invite mills to upload samples, or clear the filters.');
    $$('[data-sample]', el).forEach((c) => (c.onclick = () => openSample(c.dataset.sample, { onChange: () => samples(el, params) })));
    $$('[data-pick]', el).forEach((c) => (c.onchange = () => {
      const id = +c.dataset.pick;
      if (c.checked && picked.size >= 4) { c.checked = false; return toast('Compare up to 4 at a time', 'error'); }
      c.checked ? picked.add(id) : picked.delete(id);
      const b = $('[data-compare]', el); b.disabled = picked.size < 2; b.textContent = `Compare (${picked.size})`;
    }));
  };
  ['[data-q]', '[data-variety]', '[data-f]', '[data-sort]'].forEach((s) => ($(s, el)[s === '[data-q]' ? 'oninput' : 'onchange'] = draw));
  $('[data-compare]', el).onclick = () => compare(list.filter((s) => picked.has(s.id)));
  draw();
}

function compare(rows) {
  const best = (k, low = true) => { const vals = rows.map((r) => r[k]).filter((x) => x != null); if (!vals.length) return null; return low ? Math.min(...vals) : Math.max(...vals); };
  const line = (label, k, unit = '', low = true) => {
    const b = best(k, low);
    return `<tr><th>${label}</th>${rows.map((r) => `<td class="${r[k] != null && r[k] === b && rows.length > 1 ? 'best' : ''}">${r[k] != null ? `${k === 'price_per_qtl' ? inr(r[k]) : esc(r[k])}${unit}` : '—'}</td>`).join('')}</tr>`;
  };
  modal('Compare samples', (b) => {
    b.innerHTML = `<div class="table-wrap"><table class="table compare"><thead><tr><th></th>${rows.map((r) => `<th>${esc(r.variety)}<br><small>${esc(r.mill_name)}</small></th>`).join('')}</tr></thead><tbody>
      ${line('Price / qtl', 'price_per_qtl')}${line('Grain length', 'grain_length_mm', ' mm', false)}${line('Broken', 'broken_pct', '%')}${line('Moisture', 'moisture_pct', '%')}${line('Purity', 'purity_pct', '%', false)}${line('Chalky', 'chalky_pct', '%')}
      ${line('Stock ready', 'available_qtl', ' qtl', false)}${line('Min. order', 'moq_qtl', ' qtl')}${line('Your rating', 'owner_rating', '★', false)}
      <tr><th>Grade</th>${rows.map((r) => `<td>${esc(r.grade || '—')}</td>`).join('')}</tr><tr><th>Process</th>${rows.map((r) => `<td>${esc(r.process || '—')}</td>`).join('')}</tr>
      <tr><th></th>${rows.map((r) => `<td><button class="btn small primary" data-o="${r.id}">Order</button></td>`).join('')}</tr></tbody></table></div><p class="small muted">Green = best in this group.</p>`;
    $$('[data-o]', b).forEach((x) => (x.onclick = () => { const s = rows.find((r) => r.id === +x.dataset.o); document.querySelector('.modal-wrap [data-x]').click(); openNewOrder({ mill_id: s.mill_id, sample: s }); }));
  }, { wide: true });
}

// ---------- calls ----------
export async function calls(el) {
  const [list, millList] = await Promise.all([api('/calls'), api('/mills')]);
  const upcoming = list.filter((c) => ['requested', 'confirmed'].includes(c.status));
  const past = list.filter((c) => !['requested', 'confirmed'].includes(c.status)).reverse();
  el.innerHTML = `<header class="page-head"><div><h1>Video calls</h1><p class="muted">See the rice, the godown and the milling live before you buy.</p></div><button class="btn primary" data-book>📹 Book a call</button></header>
    <section class="card"><h3>Upcoming</h3>${upcoming.map((c) => callRow(c, 'owner')).join('') || '<p class="muted">No calls booked.</p>'}</section>
    ${past.length ? `<section class="card"><h3>Past</h3>${past.map((c) => callRow(c, 'owner')).join('')}</section>` : ''}`;
  $('[data-book]', el).onclick = () => openBookCall({ mills: millList, onBooked: () => calls(el) });
  bindCallRows(el, () => calls(el));
}

// ---------- orders ----------
export async function orders(el, params) {
  const list = await api('/orders');
  const groups = { open: ['placed', 'accepted', 'dispatched', 'in_transit', 'part_delivered'], done: ['delivered', 'closed'], other: ['cancelled', 'rejected'] };
  let tab = params.tab || 'open';
  el.innerHTML = `<header class="page-head"><div><h1>Orders</h1></div><button class="btn primary" data-new>🧾 New order</button></header>
    <div class="tabs">${Object.entries({ open: 'Open', done: 'Delivered', other: 'Cancelled' }).map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l} <small>${list.filter((o) => groups[k].includes(o.status)).length}</small></button>`).join('')}</div>
    <div class="orders-host"></div>`;
  const draw = () => { $('.orders-host', el).innerHTML = ordersTable(list.filter((o) => groups[tab].includes(o.status)), 'owner'); bindRowLinks(el); };
  $$('[data-tab]', el).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]', el).forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
  $('[data-new]', el).onclick = () => openNewOrder();
  draw();
}

// ---------- messages ----------
export async function messages(el) {
  const threads = await api('/threads');
  el.innerHTML = `<header class="page-head"><h1>Messages</h1></header>
    <div class="card">${threads.map((t) => `<a class="list-row thread" href="#/mills/${t.mill_id}"><div class="grow"><b>${esc(t.name)}</b><p class="small muted ellipsis">${t.last_role === 'owner' ? 'You: ' : ''}${esc(t.last_body)}</p></div><div class="end-col"><small class="muted">${ago(t.last_at)}</small>${t.unread ? `<span class="count">${t.unread}</span>` : ''}</div></a>`).join('') || empty('No messages yet', 'Open a mill to start chatting.')}</div>`;
}

// ---------- settings ----------
export async function settings(el) {
  const wh = await api('/warehouses');
  el.innerHTML = `<header class="page-head"><h1>Settings</h1></header>
    <div class="grid two">
      <section class="card"><div class="row between"><h3>Delivery locations</h3><button class="btn small primary" data-add-wh>+ Add</button></div>
        <p class="small muted">Your godowns and shops. Pick one when placing an order — drivers get directions straight to the pin.</p>
        ${wh.map((w) => `<div class="list-row"><span class="grow"><b>🏠 ${esc(w.name)}</b><br><small class="muted">${esc(w.address || `${w.lat}, ${w.lng}`)}</small></span><button class="btn small ghost danger" data-del-wh="${w.id}">Remove</button></div>`).join('') || '<p class="muted">Add your godown first.</p>'}</section>
      <section class="card"><h3>Account</h3>
        <p>${esc(state.user.name)} · ${esc(state.user.business || '')}<br><small class="muted">Login: ${esc(state.user.phone)}</small></p>
        <form class="stack" data-pin><label>Current PIN<input name="old_pin" type="password" inputmode="numeric" maxlength="6" required></label><label>New PIN<input name="pin" type="password" inputmode="numeric" maxlength="6" required></label><button class="btn ghost">Change PIN</button></form>
        <hr><button class="btn ghost" data-invite>📲 Invite a mill</button> <button class="btn ghost danger" data-logout>Log out</button></section>
    </div>`;
  $('[data-add-wh]', el).onclick = async () => {
    const p = await pickLocation({ title: 'Add a delivery location' });
    if (!p) return;
    const name = prompt('Name for this place (e.g. "Main godown")', 'Godown');
    if (!name) return;
    try { await api('/warehouses', { method: 'POST', body: { name, address: p.address, lat: p.lat, lng: p.lng } }); settings(el); } catch (e) { toastErr(e); }
  };
  $$('[data-del-wh]', el).forEach((b) => (b.onclick = async () => { if (await confirmBox('Remove location?', 'Old orders keep their address.', 'Remove')) { await api(`/warehouses/${b.dataset.delWh}`, { method: 'DELETE' }); settings(el); } }));
  $('[data-pin]', el).onsubmit = async (e) => { e.preventDefault(); try { await api('/me/pin', { method: 'PUT', body: formData(e.target) }); toast('PIN changed'); e.target.reset(); } catch (er) { toastErr(er); } };
  $('[data-invite]', el).onclick = inviteMill;
  $('[data-logout]', el).onclick = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); window.dispatchEvent(new Event('bk:logout')); };
}

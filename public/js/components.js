// Pieces shared by the owner and mill screens: samples, calls, orders, trips.
import { api, esc, $, $$, inr, lakh, qtl, fmtDate, fmtDateTime, ago, until, tel, wa, badge, ORDER_STATUS, TRIP_STATUS, healthDot, toast, toastErr, modal, confirmBox, formData, shrinkImage, samplePic, mountChat, RICE_VARIETIES, state, empty } from './core.js';
import { makeMap, icons, roadRoute, pickLocation, miniMap, navUrl } from './map.js';

// ---------- samples ----------
export const specLine = (s) => [
  s.grain_length_mm && `${s.grain_length_mm} mm`,
  s.broken_pct != null && `${s.broken_pct}% broken`,
  s.moisture_pct != null && `${s.moisture_pct}% moisture`,
].filter(Boolean).join(' · ');

const DECISION = { shortlist: ['Shortlisted', 'green'], reject: ['Not for us', 'red'], pending: ['To review', 'amber'] };
export function sampleCard(s, { showMill = true, owner = false } = {}) {
  return `<article class="card sample" data-sample="${s.id}">
    <div class="sample-pic">${samplePic(s)}${s.photo_count > 1 ? `<span class="pic-count">${s.photo_count} photos</span>` : ''}</div>
    <div class="sample-body">
      <div class="row between"><h4>${esc(s.variety)}</h4>${owner ? badge(DECISION, s.owner_decision || 'pending') : s.status === 'sold_out' ? '<span class="badge grey">Sold out</span>' : ''}</div>
      <p class="small muted">${esc([s.grade, s.process].filter(Boolean).join(' · '))}</p>
      ${showMill ? `<p class="small">🏭 ${esc(s.mill_name)}${s.city ? `, ${esc(s.city)}` : ''}</p>` : ''}
      <p class="small">${esc(specLine(s))}</p>
      <div class="row between end-y"><span class="price">${s.price_per_qtl ? `${inr(s.price_per_qtl)}<small>/qtl</small>` : '<small>Price on call</small>'}</span>
      ${owner && s.owner_rating ? `<span class="stars" aria-label="${s.owner_rating} of 5">${'★'.repeat(s.owner_rating)}${'☆'.repeat(5 - s.owner_rating)}</span>` : s.available_qtl ? `<span class="small muted">${qtl(s.available_qtl)} ready</span>` : ''}</div>
    </div></article>`;
}

const SPEC_ROWS = [['grain_length_mm', 'Grain length', ' mm'], ['broken_pct', 'Broken', '%'], ['moisture_pct', 'Moisture', '%'], ['purity_pct', 'Purity', '%'], ['chalky_pct', 'Chalky', '%'], ['color', 'Colour', ''], ['aroma', 'Aroma', ''], ['crop_year', 'Crop year', ''], ['moq_qtl', 'Min. order', ' qtl'], ['available_qtl', 'Stock ready', ' qtl']];
export const specTable = (s) => `<dl class="specs">${SPEC_ROWS.filter(([k]) => s[k] !== null && s[k] !== '' && s[k] !== undefined).map(([k, l, u]) => `<div><dt>${l}</dt><dd>${esc(s[k])}${u}</dd></div>`).join('')}</dl>`;

/** Full sample view in a modal. Owner gets review + action buttons. */
export async function openSample(id, { onChange } = {}) {
  const s = await api(`/samples/${id}`);
  const owner = state.user.role === 'owner';
  await modal(`${s.variety}${s.grade ? ` · ${s.grade}` : ''}`, (b, close) => {
    b.innerHTML = `
      <div class="gallery">${s.photos.length ? s.photos.map((p) => `<img src="${p}" alt="Sample photo">`).join('') : `<div class="sample-pic big">${samplePic(s)}</div>`}</div>
      <p>🏭 <a href="#/mills/${s.mill_id}" data-close>${esc(s.mill_name)}</a>${s.city ? `, ${esc(s.city)}, ${esc(s.state)}` : ''}</p>
      <div class="row between"><span class="price big">${s.price_per_qtl ? `${inr(s.price_per_qtl)}<small>/qtl</small>` : 'Price on call'}</span><span class="muted small">${esc(s.process || '')}</span></div>
      ${specTable(s)}
      ${s.notes ? `<p class="note">${esc(s.notes)}</p>` : ''}
      ${owner ? `
      <form class="review">
        <h4>Your review</h4>
        <div class="stars-input" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n <= (s.owner_rating || 0) ? 'on' : ''}" aria-label="${n} stars">★</button>`).join('')}</div>
        <div class="seg">${Object.entries(DECISION).map(([k, [l]]) => `<label><input type="radio" name="owner_decision" value="${k}" ${s.owner_decision === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <textarea name="owner_notes" rows="2" placeholder="Notes: taste, cooking, smell, packing…">${esc(s.owner_notes || '')}</textarea>
        <button class="btn ghost">Save review</button>
      </form>
      <div class="row wrap">
        <button class="btn primary" data-order>🧾 Order this rice</button>
        <button class="btn ghost" data-call>📹 Video call the mill</button>
        <button class="btn ghost" data-courier>📦 Ask for physical sample</button>
      </div>` : `<div class="row"><button class="btn ghost" data-edit>Edit sample</button><button class="btn danger ghost" data-del>Delete</button></div>`}`;
    $$('[data-close]', b).forEach((a) => (a.onclick = () => close()));
    if (owner) {
      let rating = s.owner_rating || 0;
      $$('[data-star]', b).forEach((st) => (st.onclick = () => { rating = +st.dataset.star; $$('[data-star]', b).forEach((x) => x.classList.toggle('on', +x.dataset.star <= rating)); }));
      $('.review', b).onsubmit = async (e) => {
        e.preventDefault();
        const f = formData(e.target);
        try { await api(`/samples/${s.id}`, { method: 'PUT', body: { owner_rating: rating || null, owner_decision: e.target.querySelector('[name=owner_decision]:checked')?.value || 'pending', owner_notes: f.owner_notes } }); toast('Review saved'); onChange?.(); } catch (er) { toastErr(er); }
      };
      $('[data-order]', b).onclick = () => { close(); openNewOrder({ mill_id: s.mill_id, sample: s }); };
      $('[data-call]', b).onclick = () => { close(); openBookCall({ mill_id: s.mill_id, sample_id: s.id, topic: `Show the ${s.variety} lot` }); };
      $('[data-courier]', b).onclick = async () => {
        try { await api(`/threads/mill:${s.mill_id}/messages`, { method: 'POST', body: { body: `📦 Please courier a 1 kg physical sample of ${s.variety}${s.grade ? ` (${s.grade})` : ''} to our godown.` } }); toast('Request sent to the mill'); } catch (er) { toastErr(er); }
      };
    } else {
      $('[data-edit]', b).onclick = () => { close(); openSampleForm(s, { onSaved: onChange }); };
      $('[data-del]', b).onclick = async () => {
        if (!(await confirmBox('Delete sample?', 'Barkat will no longer see this sample.', 'Delete'))) return;
        try { await api(`/samples/${s.id}`, { method: 'DELETE' }); toast('Deleted'); close(); onChange?.(); } catch (er) { toastErr(er); }
      };
    }
  }, { wide: true });
}

export function openSampleForm(s = {}, { mill_id, onSaved } = {}) {
  let photos = [...(s.photos || [])];
  return modal(s.id ? 'Edit sample' : 'Add a rice sample', (b, close) => {
    b.innerHTML = `<form class="grid-form">
      <label class="span2">Rice variety *<input name="variety" list="varieties" required value="${esc(s.variety || '')}" placeholder="e.g. Sona Masoori"></label>
      <datalist id="varieties">${RICE_VARIETIES.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
      <label>Grade<input name="grade" value="${esc(s.grade || '')}" placeholder="Premium, Sortex, 5% broken"></label>
      <label>Process<select name="process">${['', 'Raw', 'Steam', 'Parboiled', 'Parboiled (Sella)', 'Raw, aged'].map((p) => `<option ${s.process === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Price (₹ per quintal)<input name="price_per_qtl" type="number" inputmode="decimal" value="${esc(s.price_per_qtl ?? '')}"></label>
      <label>Stock ready (qtl)<input name="available_qtl" type="number" inputmode="decimal" value="${esc(s.available_qtl ?? '')}"></label>
      <label>Min. order (qtl)<input name="moq_qtl" type="number" inputmode="decimal" value="${esc(s.moq_qtl ?? '')}"></label>
      <label>Crop year<input name="crop_year" value="${esc(s.crop_year || '')}" placeholder="2025–26"></label>
      <fieldset class="span2"><legend>Quality numbers</legend><div class="grid-form inner">
        <label>Grain length (mm)<input name="grain_length_mm" type="number" step="0.01" inputmode="decimal" value="${esc(s.grain_length_mm ?? '')}"></label>
        <label>Broken %<input name="broken_pct" type="number" step="0.1" inputmode="decimal" value="${esc(s.broken_pct ?? '')}"></label>
        <label>Moisture %<input name="moisture_pct" type="number" step="0.1" inputmode="decimal" value="${esc(s.moisture_pct ?? '')}"></label>
        <label>Purity %<input name="purity_pct" type="number" step="0.1" inputmode="decimal" value="${esc(s.purity_pct ?? '')}"></label>
        <label>Chalky %<input name="chalky_pct" type="number" step="0.1" inputmode="decimal" value="${esc(s.chalky_pct ?? '')}"></label>
        <label>Colour<input name="color" value="${esc(s.color || '')}" placeholder="White, creamy, golden"></label>
        <label>Aroma<select name="aroma">${['', 'None', 'Mild', 'Medium', 'Strong'].map((p) => `<option ${s.aroma === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        <label>Status<select name="status"><option value="available">Available</option><option value="sold_out" ${s.status === 'sold_out' ? 'selected' : ''}>Sold out</option></select></label>
      </div></fieldset>
      <label class="span2">Notes<textarea name="notes" rows="2" placeholder="Lab report, packing options, loading time…">${esc(s.notes || '')}</textarea></label>
      <div class="span2"><span class="label">Photos (spread grains on a black cloth in daylight)</span>
        <div class="photo-row"></div>
        <label class="btn ghost file-btn">📷 Add photos<input type="file" accept="image/*" multiple hidden></label></div>
      <div class="span2 row end"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Save sample</button></div>
    </form>`;
    const row = $('.photo-row', b);
    const drawPhotos = () => {
      row.innerHTML = photos.map((p, i) => `<div class="thumb"><img src="${p}" alt=""><button type="button" data-rm="${i}" aria-label="Remove photo">✕</button></div>`).join('');
      $$('[data-rm]', row).forEach((x) => (x.onclick = () => { photos.splice(+x.dataset.rm, 1); drawPhotos(); }));
    };
    drawPhotos();
    $('input[type=file]', b).onchange = async (e) => {
      for (const f of [...e.target.files].slice(0, 6 - photos.length)) { try { photos.push(await shrinkImage(f)); } catch (er) { toastErr(er); } }
      e.target.value = ''; drawPhotos();
    };
    $('[data-cancel]', b).onclick = () => close();
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      const body = { ...formData(e.target), photos };
      if (mill_id) body.mill_id = mill_id;
      const btn = e.submitter; btn.disabled = true;
      try {
        if (s.id) await api(`/samples/${s.id}`, { method: 'PUT', body }); else await api('/samples', { method: 'POST', body });
        toast('Sample saved'); close(true); onSaved?.();
      } catch (er) { toastErr(er); btn.disabled = false; }
    };
  }, { wide: true });
}

// ---------- video calls ----------
export const meetUrl = (room) => `https://meet.jit.si/${encodeURIComponent(room)}#config.prejoinConfig.enabled=true`;
export function openBookCall({ mill_id, sample_id, topic = '', mills = null, onBooked } = {}) {
  const d = new Date(Date.now() + 864e5); d.setHours(11, 0, 0, 0);
  const local = new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  return modal('Book a video call', (b, close) => {
    b.innerHTML = `<form class="stack">
      ${mills ? `<label>Mill<select name="mill_id" required>${mills.map((m) => `<option value="${m.id}" ${m.id === mill_id ? 'selected' : ''}>${esc(m.name)} — ${esc(m.city || '')}</option>`).join('')}</select></label>` : ''}
      <label>Date and time<input type="datetime-local" name="scheduled_at" required value="${local}"></label>
      <label>What should they show?<input name="topic" value="${esc(topic)}" placeholder="Show the godown, the lot, cook a sample…"></label>
      <p class="small muted">Both sides get a private video link in the app. It opens in the phone browser or the free Jitsi Meet app — no account needed.</p>
      <div class="row end"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Book call</button></div></form>`;
    $('[data-cancel]', b).onclick = () => close();
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      const f = formData(e.target);
      try {
        await api('/calls', { method: 'POST', body: { mill_id: f.mill_id || mill_id, sample_id, topic: f.topic, scheduled_at: new Date(f.scheduled_at).toISOString() } });
        toast('Call booked — the mill has been told'); close(true); onBooked?.();
      } catch (er) { toastErr(er); }
    };
  });
}
export function callRow(c, role) {
  const soon = Math.abs(new Date(c.scheduled_at) - Date.now()) < 30 * 60e3;
  const canConfirm = c.status === 'requested' && c.requested_by !== role;
  return `<div class="list-row call" data-call="${c.id}">
    <div class="when"><b>${new Date(c.scheduled_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</b><span>${new Date(c.scheduled_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span></div>
    <div class="grow"><b>${esc(role === 'owner' ? c.mill_name : 'Barkat Rice')}</b> ${badge({ requested: ['Requested', 'amber'], confirmed: ['Confirmed', 'green'], done: ['Done', 'grey'], cancelled: ['Cancelled', 'grey'] }, c.status)}
      <p class="small muted">${esc(c.topic || 'Sample review')}${c.sample_variety ? ` · ${esc(c.sample_variety)}` : ''} · ${until(c.scheduled_at)}</p></div>
    <div class="row wrap end">
      ${canConfirm ? '<button class="btn small primary" data-act="confirmed">Confirm</button>' : ''}
      ${['requested', 'confirmed'].includes(c.status) ? `<a class="btn small ${soon ? 'primary' : 'ghost'}" href="${meetUrl(c.room)}" target="_blank" rel="noopener">📹 Join</a><button class="btn small ghost" data-act="cancelled">Cancel</button>` : ''}
      ${c.status === 'confirmed' && new Date(c.scheduled_at) < Date.now() ? '<button class="btn small ghost" data-act="done">Mark done</button>' : ''}
    </div></div>`;
}
export function bindCallRows(root, reload) {
  $$('[data-call] [data-act]', root).forEach((btn) => (btn.onclick = async () => {
    const id = btn.closest('[data-call]').dataset.call;
    try { await api(`/calls/${id}`, { method: 'PUT', body: { status: btn.dataset.act } }); toast('Updated'); reload(); } catch (e) { toastErr(e); }
  }));
}

// ---------- orders ----------
export async function openNewOrder({ mill_id, sample = null } = {}) {
  const [mills, warehouses] = await Promise.all([api('/mills'), api('/warehouses')]);
  let samples = sample ? [sample] : [];
  let dest = warehouses[0] ? { lat: warehouses[0].lat, lng: warehouses[0].lng, address: warehouses[0].address, name: warehouses[0].name } : null;
  const due = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  return modal('New order', (b, close) => {
    b.innerHTML = `<form class="grid-form">
      <label class="span2">Mill *<select name="mill_id" required><option value="">Choose mill</option>${mills.map((m) => `<option value="${m.id}" ${m.id === mill_id ? 'selected' : ''}>${esc(m.name)} — ${esc(m.city || '')}</option>`).join('')}</select></label>
      <label class="span2">Sample / rice<select name="sample_id"></select></label>
      <label>Quantity (quintals) *<input name="qty_qtl" type="number" inputmode="decimal" required min="1" step="any"></label>
      <label>Bag size<select name="bag_kg">${[5, 10, 25, 26, 30, 50].map((k) => `<option value="${k}" ${k === 25 ? 'selected' : ''}>${k} kg bags</option>`).join('')}</select></label>
      <label>Agreed price (₹/qtl)<input name="price_per_qtl" type="number" inputmode="decimal"></label>
      <label>Needed by<input name="required_by" type="date" value="${due}"></label>
      <div class="span2 total-line"></div>
      <div class="span2"><span class="label">Deliver to *</span>
        <div class="seg wrap dest-seg">${warehouses.map((w, i) => `<label><input type="radio" name="wh" value="${w.id}" ${i === 0 ? 'checked' : ''}><span>${esc(w.name)}</span></label>`).join('')}<label><input type="radio" name="wh" value="other" ${warehouses.length ? '' : 'checked'}><span>Other place…</span></label></div>
        <p class="small dest-text"></p></div>
      <label class="span2">Notes for the mill<textarea name="notes" rows="2" placeholder="Packing, Barkat branding on bags, loading time…"></textarea></label>
      <div class="span2 row end"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Place order</button></div></form>`;
    const f = $('form', b);
    const sampleSel = f.sample_id;
    const drawSamples = () => {
      sampleSel.innerHTML = `<option value="">— No specific sample —</option>` + samples.filter((s) => s.status !== 'sold_out' || s.id === sample?.id).map((s) => `<option value="${s.id}" data-price="${s.price_per_qtl ?? ''}">${esc(s.variety)}${s.grade ? ` · ${esc(s.grade)}` : ''}${s.price_per_qtl ? ` — ${inr(s.price_per_qtl)}/qtl` : ''}</option>`).join('');
      if (sample) { sampleSel.value = sample.id; f.price_per_qtl.value = sample.price_per_qtl ?? ''; if (sample.moq_qtl) f.qty_qtl.placeholder = `Min. ${sample.moq_qtl}`; }
      calc();
    };
    const loadSamples = async () => { samples = f.mill_id.value ? (await api(`/mills/${f.mill_id.value}`)).samples : []; drawSamples(); };
    const calc = () => { const t = (+f.qty_qtl.value || 0) * (+f.price_per_qtl.value || 0); $('.total-line', b).innerHTML = t ? `Order value: <b>${inr(t)}</b> (${lakh(t)}) · ${Math.ceil((+f.qty_qtl.value * 100) / +f.bag_kg.value)} bags` : ''; };
    const drawDest = () => { $('.dest-text', b).innerHTML = dest ? `📍 ${esc(dest.address || `${dest.lat}, ${dest.lng}`)} <button type="button" class="link" data-pick>change</button>` : '<button type="button" class="btn small ghost" data-pick>📍 Pin delivery location</button>'; $('[data-pick]', b).onclick = pick; };
    const pick = async () => { const p = await pickLocation({ title: 'Delivery location', ...(dest || {}) }); if (p) { dest = { ...p, name: 'Custom location' }; drawDest(); } };
    f.mill_id.onchange = () => { sample = null; loadSamples(); };
    sampleSel.onchange = () => { const o = sampleSel.selectedOptions[0]; if (o?.dataset.price) f.price_per_qtl.value = o.dataset.price; calc(); };
    f.qty_qtl.oninput = f.price_per_qtl.oninput = f.bag_kg.onchange = calc;
    $$('[name=wh]', f).forEach((r) => (r.onchange = () => {
      if (r.value === 'other') { dest = null; drawDest(); pick(); }
      else { const w = warehouses.find((x) => x.id === +r.value); dest = { lat: w.lat, lng: w.lng, address: w.address, name: w.name }; drawDest(); }
    }));
    if (sample) drawSamples(); else if (mill_id) loadSamples(); else drawSamples();
    drawDest();
    $('[data-cancel]', b).onclick = () => close();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!dest) return toast('Set where the rice should arrive', 'error');
      const d = formData(f);
      try {
        const r = await api('/orders', { method: 'POST', body: { mill_id: d.mill_id, sample_id: d.sample_id || null, qty_qtl: d.qty_qtl, bag_kg: d.bag_kg, price_per_qtl: d.price_per_qtl, required_by: d.required_by, notes: d.notes, delivery_name: dest.name, delivery_address: dest.address, delivery_lat: dest.lat, delivery_lng: dest.lng } });
        toast(`Order ${r.code} sent to the mill`); close(true); location.hash = `#/orders/${r.id}`;
      } catch (er) { toastErr(er); }
    };
  }, { wide: true });
}

export const driverLink = (code) => `${location.origin}/#/drive?code=${code}`;
const driverMsg = (t, o) => `Barkat Connect — trip for order ${o.code}\nTruck: ${t.truck_no || ''}\nOpen this link, enter your phone number, and press START:\n${driverLink(t.code)}\nTrip code: ${t.code}`;

export function openAssignTruck(o, onDone) {
  const left = Math.max(0, o.qty_qtl - o.trips.reduce((a, t) => a + (t.qty_qtl || 0), 0));
  return modal('Assign a truck', (b, close) => {
    b.innerHTML = `<form class="stack">
      <label>Driver name<input name="driver_name" required autocomplete="off"></label>
      <label>Driver mobile *<input name="driver_phone" type="tel" inputmode="numeric" required placeholder="10-digit number"></label>
      <label>Truck number<input name="truck_no" placeholder="MH 12 AB 3456" style="text-transform:uppercase"></label>
      <label>Quantity on this truck (qtl)<input name="qty_qtl" type="number" inputmode="decimal" value="${left || o.qty_qtl}"></label>
      <div class="row end"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Create trip</button></div></form>`;
    $('[data-cancel]', b).onclick = () => close();
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      try {
        const r = await api(`/orders/${o.id}/trips`, { method: 'POST', body: formData(e.target) });
        const t = { ...formData(e.target), code: r.code };
        b.innerHTML = `<div class="center stack">
          <p>Give this code to the driver</p><div class="big-code">${r.code}</div>
          <p class="small muted">The driver opens the link on their phone, types their number and taps Start. GPS tracking begins and they get directions to the godown.</p>
          <a class="btn primary" href="${wa(t.driver_phone, driverMsg(t, o))}" target="_blank" rel="noopener">Send to driver on WhatsApp</a>
          <button class="btn ghost" data-copy>Copy link</button>
          <button class="btn ghost" data-done>Done</button></div>`;
        $('[data-copy]', b).onclick = () => navigator.clipboard?.writeText(driverMsg(t, o)).then(() => toast('Copied'));
        $('[data-done]', b).onclick = () => close(true);
        onDone?.();
      } catch (er) { toastErr(er); }
    };
  });
}

function tripCard(t, o, role) {
  return `<div class="card trip ${t.health}">
    <div class="row between"><div><b>🚚 ${esc(t.truck_no || 'Truck')}</b> ${badge(TRIP_STATUS, t.status)}</div><span class="small muted">${qtl(t.received_qtl ?? t.qty_qtl)}</span></div>
    <p class="small">${esc(t.driver_name || 'Driver')} · <a href="${tel(t.driver_phone)}">📞 ${esc(t.driver_phone)}</a></p>
    ${t.flags.length ? `<ul class="flags">${t.flags.map((f) => `<li>⚠️ ${esc(f.text)}</li>`).join('')}</ul>` : ''}
    ${t.status === 'delivered' ? `<p class="small">Delivered ${fmtDateTime(t.delivered_at)}${t.has_pod ? ` · <button class="link" data-pod="${t.id}">see proof photo</button>` : ''}</p>`
      : t.last_ping_at ? `<p class="small">Last seen ${ago(t.last_ping_at)}${t.remaining_km != null ? ` · ${t.remaining_km} km to go · ETA ${fmtDateTime(t.eta_at)}` : ''}</p>`
      : `<p class="small muted">Trip code <b>${esc(t.code)}</b> — waiting for driver to start</p>`}
    <div class="row wrap">
      <a class="btn small primary" href="#/trips/${t.id}">Track live</a>
      ${t.status !== 'delivered' ? `<a class="btn small ghost" href="${wa(t.driver_phone, driverMsg(t, o))}" target="_blank" rel="noopener">Resend link</a>` : ''}
    </div></div>`;
}

export async function renderOrder(el, id) {
  const role = state.user.role;
  let cleanups = [];
  const draw = async () => {
    cleanups.forEach((c) => c()); cleanups = [];
    const o = await api(`/orders/${id}`);
    const due = Math.max(0, (o.total || 0) - (o.paid_amount || 0));
    const delivered = o.trips.filter((t) => t.status === 'delivered').reduce((a, t) => a + (t.received_qtl ?? t.qty_qtl ?? 0), 0);
    const assigned = o.trips.reduce((a, t) => a + (t.qty_qtl || 0), 0);
    const canTruck = ['accepted', 'dispatched', 'in_transit', 'part_delivered'].includes(o.status) && assigned < o.qty_qtl;
    el.innerHTML = `
      <a class="back" href="#/orders">← Orders</a>
      <header class="page-head"><div><h1>${esc(o.code)} ${badge(ORDER_STATUS, o.status)}</h1>
        <p class="muted">${esc(o.variety || 'Rice')} · ${qtl(o.qty_qtl)} in ${o.bag_kg} kg bags · ${role === 'owner' ? `🏭 <a href="#/mills/${o.mill_id}">${esc(o.mill_name)}</a>` : 'for Barkat Rice'}</p></div>
        <div class="row wrap">
          ${role === 'mill' && o.status === 'placed' ? '<button class="btn primary" data-st="accepted">✓ Accept order</button><button class="btn ghost danger" data-st="rejected">Reject</button>' : ''}
          ${canTruck ? '<button class="btn primary" data-truck>🚚 Assign truck</button>' : ''}
          ${role === 'owner' && ['placed', 'accepted'].includes(o.status) ? '<button class="btn ghost danger" data-st="cancelled">Cancel order</button>' : ''}
          ${role === 'owner' && ['delivered', 'part_delivered'].includes(o.status) ? '<button class="btn ghost" data-st="closed">Close order</button>' : ''}
          ${role === 'owner' ? `<a class="btn ghost" href="${tel(o.mill_phone)}">📞 Call mill</a>` : ''}
        </div></header>
      ${o.status === 'placed' && role === 'mill' ? '<div class="callout">Barkat has placed this order. Check the pickup address below, then accept it.</div>' : ''}
      ${o.status === 'placed' && role === 'owner' ? '<div class="callout">Waiting for the mill to accept and confirm the pickup address.</div>' : ''}
      <div class="grid two">
        <section class="card addr"><div class="row between"><h3>⬆️ Pickup — mill</h3>${role === 'mill' && !['delivered', 'closed', 'cancelled'].includes(o.status) ? '<button class="link" data-edit-pickup>change</button>' : ''}</div>
          <p class="small">${esc(o.pickup_address || 'Mill has not set the pickup address yet')}</p><div class="mini-map" data-map="pickup"></div></section>
        <section class="card addr"><div class="row between"><h3>⬇️ Delivery — Barkat</h3>${role === 'owner' && !['delivered', 'closed', 'cancelled'].includes(o.status) ? '<button class="link" data-edit-delivery>change</button>' : ''}</div>
          <p class="small"><b>${esc(o.delivery_name || '')}</b> ${esc(o.delivery_address || '')}</p><div class="mini-map" data-map="delivery"></div></section>
      </div>
      <div class="grid three stats">
        <div class="stat"><span>Needed by</span><b>${fmtDate(o.required_by)}</b></div>
        <div class="stat"><span>Delivered</span><b>${qtl(delivered)} <small>of ${o.qty_qtl}</small></b><div class="bar"><i style="width:${Math.min(100, (delivered / o.qty_qtl) * 100)}%"></i></div></div>
        <div class="stat"><span>Order value</span><b>${inr(o.total)}</b><small class="muted">${o.price_per_qtl ? `${inr(o.price_per_qtl)}/qtl` : 'price not set'}</small></div>
      </div>
      <section><div class="row between"><h2>Trucks</h2>${canTruck ? `<span class="small muted">${qtl(o.qty_qtl - assigned)} not yet on a truck</span>` : ''}</div>
        ${o.trips.length ? `<div class="grid two">${o.trips.map((t) => tripCard(t, o, role)).join('')}</div>` : `<p class="muted">No truck yet. ${o.status === 'placed' ? 'The mill assigns one after accepting.' : 'The mill (or you) can assign the truck and driver.'}</p>`}
      </section>
      <div class="grid two">
        <section class="card"><div class="row between"><h3>Payments</h3>${role === 'owner' && o.total ? '<button class="btn small ghost" data-pay>+ Record payment</button>' : ''}</div>
          <div class="money"><div><span>Paid</span><b>${inr(o.paid_amount)}</b></div><div><span>Due</span><b class="${due > 0 ? 'warn-text' : ''}">${inr(due)}</b></div></div>
          ${o.payments.map((p) => `<div class="list-row small"><span>${fmtDate(p.at)}</span><span class="grow">${esc(p.method || '')} ${esc(p.note || '')}</span><b>${inr(p.amount)}</b></div>`).join('') || '<p class="small muted">No payments recorded.</p>'}
        </section>
        <section class="card"><h3>History</h3><ol class="timeline">${o.events.map((e) => `<li><time>${fmtDateTime(e.at)}</time>${esc(e.text)}</li>`).join('')}</ol></section>
      </div>
      ${o.notes ? `<section class="card"><h3>Notes</h3><p>${esc(o.notes)}</p></section>` : ''}`;

    cleanups.push(miniMap($('[data-map=pickup]', el), o.pickup_lat, o.pickup_lng, 'mill'));
    cleanups.push(miniMap($('[data-map=delivery]', el), o.delivery_lat, o.delivery_lng, 'home'));
    $$('[data-st]', el).forEach((btn) => (btn.onclick = async () => {
      const st = btn.dataset.st;
      if (['rejected', 'cancelled'].includes(st) && !(await confirmBox('Are you sure?', st === 'rejected' ? 'Barkat will be told you cannot supply this order.' : 'The mill will see this order as cancelled.', 'Yes'))) return;
      if (st === 'accepted' && o.pickup_lat == null) { toast('Set the pickup location first', 'error'); return editPickup(); }
      try { await api(`/orders/${o.id}`, { method: 'PUT', body: { status: st } }); toast('Order updated'); draw(); } catch (e) { toastErr(e); }
    }));
    const editPickup = async () => {
      const p = await pickLocation({ title: 'Pickup location (mill gate)', lat: o.pickup_lat ?? o.mill_lat, lng: o.pickup_lng ?? o.mill_lng, address: o.pickup_address || o.mill_address || '' });
      if (!p) return;
      try { await api(`/orders/${o.id}`, { method: 'PUT', body: { pickup_lat: p.lat, pickup_lng: p.lng, pickup_address: p.address } }); toast('Pickup saved'); draw(); } catch (e) { toastErr(e); }
    };
    $('[data-edit-pickup]', el) && ($('[data-edit-pickup]', el).onclick = editPickup);
    $('[data-edit-delivery]', el) && ($('[data-edit-delivery]', el).onclick = async () => {
      const p = await pickLocation({ title: 'Delivery location', lat: o.delivery_lat, lng: o.delivery_lng, address: o.delivery_address || '' });
      if (!p) return;
      try { await api(`/orders/${o.id}`, { method: 'PUT', body: { delivery_lat: p.lat, delivery_lng: p.lng, delivery_address: p.address } }); toast('Delivery location saved'); draw(); } catch (e) { toastErr(e); }
    });
    $('[data-truck]', el) && ($('[data-truck]', el).onclick = () => openAssignTruck(o, draw));
    $('[data-pay]', el) && ($('[data-pay]', el).onclick = () => modal('Record payment to mill', (b, close) => {
      b.innerHTML = `<form class="stack"><label>Amount (₹)<input name="amount" type="number" inputmode="decimal" required value="${due || ''}"></label>
        <label>Method<select name="method"><option>RTGS</option><option>NEFT</option><option>UPI</option><option>Cheque</option><option>Cash</option></select></label>
        <label>Note<input name="note" placeholder="UTR / cheque no."></label><button class="btn primary">Save payment</button></form>`;
      $('form', b).onsubmit = async (e) => { e.preventDefault(); try { await api(`/orders/${o.id}/payments`, { method: 'POST', body: formData(e.target) }); toast('Payment saved'); close(); draw(); } catch (er) { toastErr(er); } };
    }));
    $$('[data-pod]', el).forEach((btn) => (btn.onclick = () => showPod(btn.dataset.pod)));
  };
  await draw();
  const iv = setInterval(() => { if (!document.querySelector('.modal-wrap')) draw().catch(() => {}); }, 30000);
  return () => { clearInterval(iv); cleanups.forEach((c) => c()); };
}

export async function showPod(tripId) {
  const { pod_photo } = await api(`/trips/${tripId}/pod`);
  modal('Proof of delivery', (b) => { b.innerHTML = pod_photo ? `<img class="pod" src="${pod_photo}" alt="Delivery proof photo">` : '<p>No photo.</p>'; });
}

// ---------- live trip view (owner / mill) ----------
export async function renderTrip(el, id) {
  const role = state.user.role;
  el.innerHTML = `<div class="trip-page"><div class="trip-map"></div><aside class="trip-side"><div class="trip-info"></div><h3>Messages with driver</h3><div class="chat-box"></div></aside></div>`;
  const map = makeMap($('.trip-map', el));
  const info = $('.trip-info', el);
  const layers = L.layerGroup().addTo(map);
  let fitted = false, road = null, roadKey = '', chatCleanup = null;
  const draw = async () => {
    const t = await api(`/trips/${id}`);
    layers.clearLayers();
    if (t.pickup_lat != null) L.marker([t.pickup_lat, t.pickup_lng], { icon: icons.mill() }).bindPopup(`<b>Pickup</b><br>${esc(t.mill?.name)}`).addTo(layers);
    if (t.delivery_lat != null) L.marker([t.delivery_lat, t.delivery_lng], { icon: icons.home() }).bindPopup(`<b>Delivery</b><br>${esc(t.delivery_name)}`).addTo(layers);
    const pts = t.path.map((p) => [p.lat, p.lng]);
    if (pts.length) L.polyline(pts, { color: '#1f6f4a', weight: 5, opacity: 0.85 }).addTo(layers);
    if (t.last_lat != null) {
      L.marker([t.last_lat, t.last_lng], { icon: icons.truck(t.health), zIndexOffset: 1000 }).bindPopup(`<b>${esc(t.truck_no)}</b><br>${esc(t.driver_name)}<br>Last seen ${ago(t.last_ping_at)}`).addTo(layers);
      const key = `${t.last_lat.toFixed(2)},${t.last_lng.toFixed(2)}`;
      if (t.delivery_lat != null && t.status !== 'delivered' && key !== roadKey) {
        const r = await roadRoute([t.last_lat, t.last_lng], [t.delivery_lat, t.delivery_lng]);
        if (r) { road = r; roadKey = key; }
      }
      if (road && t.status !== 'delivered') L.polyline(road.coords, { color: '#c98a1b', weight: 4, dashArray: '8 8' }).addTo(layers);
    }
    if (!fitted) {
      const b = L.latLngBounds([...pts, ...(t.pickup_lat != null ? [[t.pickup_lat, t.pickup_lng]] : []), ...(t.delivery_lat != null ? [[t.delivery_lat, t.delivery_lng]] : [])]);
      if (b.isValid()) map.fitBounds(b, { padding: [40, 40] });
      fitted = true;
    }
    // Road time from OSRM is for cars; loaded trucks take ~35% longer.
    const eta = road ? new Date(Date.now() + road.hours * 1.35 * 3600e3).toISOString() : t.eta_at;
    info.innerHTML = `
      <a class="back" href="#/orders/${t.order_id}">← Order ${esc(t.order_code)}</a>
      <h2>🚚 ${esc(t.truck_no || 'Truck')} ${badge(TRIP_STATUS, t.status)}</h2>
      <p class="muted small">${esc(t.variety || '')} · ${qtl(t.qty_qtl)} · from ${esc(t.mill?.name || '')}</p>
      ${t.flags.length ? `<ul class="flags big">${t.flags.map((f) => `<li>⚠️ ${esc(f.text)}</li>`).join('')}</ul>` : !['delivered', 'assigned'].includes(t.status) ? '<p class="ok-text">✓ Moving normally</p>' : ''}
      <div class="grid two stats compact">
        <div class="stat"><span>Last GPS</span><b>${t.last_ping_at ? ago(t.last_ping_at) : '—'}</b></div>
        <div class="stat"><span>Speed</span><b>${t.last_speed != null ? `${Math.round(t.last_speed * 3.6)} km/h` : '—'}</b></div>
        <div class="stat"><span>Distance left</span><b>${t.status === 'delivered' ? '0 km' : road ? `${Math.round(road.km)} km` : t.remaining_km != null ? `~${t.remaining_km} km` : '—'}</b></div>
        <div class="stat"><span>Expected</span><b>${t.status === 'delivered' ? 'Delivered' : eta ? fmtDateTime(eta) : '—'}</b></div>
      </div>
      <p class="small">Due by <b>${fmtDate(t.required_by)}</b>${t.started_at ? ` · started ${fmtDateTime(t.started_at)}` : ''}</p>
      <div class="row wrap"><a class="btn primary" href="${tel(t.driver_phone)}">📞 Call ${esc(t.driver_name || 'driver')}</a>
        ${role === 'owner' && ['arrived', 'in_transit', 'delayed', 'picked_up'].includes(t.status) ? `<button class="btn ${t.status === 'arrived' ? 'primary' : 'ghost'}" data-deliver>✓ Confirm received</button>` : ''}
        ${t.status === 'assigned' ? `<span class="small muted">Trip code <b>${esc(t.code)}</b> — driver has not started</span>` : ''}</div>`;
    const btn = $('[data-deliver]', info);
    if (btn) btn.onclick = () => confirmDelivery(t, draw);
    if (!chatCleanup) chatCleanup = mountChat($('.chat-box', el), `trip:${t.id}`, { me: role, quick: role === 'owner' ? ['Kahan pahunche?', 'Call me', 'Godown open till 8 pm', 'Do not stop at night'] : [] });
  };
  await draw();
  const iv = setInterval(() => { if (!document.querySelector('.modal-wrap')) draw().catch(() => {}); }, 10000);
  return () => { clearInterval(iv); chatCleanup?.(); map.remove(); };
}

export function confirmDelivery(t, after) {
  return modal('Confirm rice received', (b, close) => {
    let photo = null;
    b.innerHTML = `<form class="stack"><label>Quantity received (qtl)<input name="received_qtl" type="number" inputmode="decimal" value="${t.qty_qtl ?? ''}"></label>
      <label class="btn ghost file-btn">📷 Photo of weighbridge slip / bags<input type="file" accept="image/*" capture="environment" hidden></label><div class="photo-row"></div>
      <button class="btn primary">Confirm delivered</button></form>`;
    $('input[type=file]', b).onchange = async (e) => { photo = await shrinkImage(e.target.files[0]); $('.photo-row', b).innerHTML = `<div class="thumb"><img src="${photo}" alt=""></div>`; };
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      try { await api(`/trips/${t.id}/status`, { method: 'POST', body: { status: 'delivered', received_qtl: e.target.received_qtl.value, pod_photo: photo } }); toast('Marked delivered'); close(); after?.(); } catch (er) { toastErr(er); }
    };
  });
}

export function ordersTable(orders, role) {
  if (!orders.length) return empty('No orders yet', role === 'owner' ? 'Pick a sample you like and place an order.' : 'Orders from Barkat will show up here.');
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>${role === 'owner' ? 'Mill' : 'Placed'}</th><th>Rice</th><th class="num">Qty</th><th class="num">Value</th><th>Due by</th><th>Status</th></tr></thead><tbody>
    ${orders.map((o) => `<tr data-href="#/orders/${o.id}"><td><a href="#/orders/${o.id}"><b>${esc(o.code)}</b></a></td><td>${role === 'owner' ? esc(o.mill_name) : fmtDate(o.created_at)}</td><td>${esc(o.variety || '')}</td>
      <td class="num">${qtl(o.qty_qtl)}${o.delivered_qtl ? `<br><small class="muted">${o.delivered_qtl} recd</small>` : ''}</td><td class="num">${lakh(o.total)}</td><td>${fmtDate(o.required_by)}</td>
      <td>${badge(ORDER_STATUS, o.status)}${o.trucks_moving ? ` <small>🚚×${o.trucks_moving}</small>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
}
export const bindRowLinks = (root) => $$('tr[data-href]', root).forEach((tr) => (tr.onclick = (e) => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }));

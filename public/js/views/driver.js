// Driver screen: join with trip code, share GPS, get directions, report status. Hindi + English.
import { esc, $, $$, toast, shrinkImage, tel, fmtDateTime, ago } from '../core.js';
import { makeMap, icons, roadRoute, navUrl } from '../map.js';

const T = {
  en: {
    title: 'Driver trip', code: 'Trip code', phone: 'Your mobile number', join: 'Open my trip', joinHelp: 'The mill gives you a 6-digit trip code.',
    deliverTo: 'Deliver to', navigate: 'Start directions (Google Maps)', start: 'Rice loaded — START TRIP', startHelp: 'Location sharing starts. Keep this screen open while driving.',
    sharing: 'Sharing location', notSharing: 'Location is OFF', lastSent: 'Last sent', waiting: 'waiting to send (no network)',
    delay: 'Report a delay', back: 'Back on the road', reached: 'I have reached', unload: 'Unloaded — finish trip', photo: 'Photo of bilty / weighbridge slip', received: 'Quantity unloaded (qtl)', finish: 'Finish delivery',
    done: 'Delivery complete. Thank you!', callOwner: 'Call Barkat', callMill: 'Call mill', messages: 'Messages from Barkat', send: 'Send', reasons: ['Traffic jam', 'Tyre puncture', 'Truck breakdown', 'Police / RTO check', 'Waiting at toll / checkpost', 'Food / rest break', 'Bad road', 'Other'],
    quick: ['On the way', 'Reached checkpost', 'Will reach tonight', 'Please call me'], keepOpen: 'Keep this screen open so Barkat can see the truck.', finding: 'Finding GPS signal…', turnOn: 'Turn on', allow: 'Please allow location when the phone asks.', lang: 'हिंदी', km: 'km left', logout: 'Not your trip?',
  },
  hi: {
    title: 'ड्राइवर ट्रिप', code: 'ट्रिप कोड', phone: 'आपका मोबाइल नंबर', join: 'मेरी ट्रिप खोलें', joinHelp: 'मिल वाले आपको 6 अंकों का ट्रिप कोड देंगे।',
    deliverTo: 'माल यहाँ पहुँचाना है', navigate: 'रास्ता दिखाओ (Google Maps)', start: 'माल लोड हो गया — ट्रिप शुरू करें', startHelp: 'लोकेशन शेयर होनी शुरू होगी। गाड़ी चलाते समय यह स्क्रीन खुली रखें।',
    sharing: 'लोकेशन शेयर हो रही है', notSharing: 'लोकेशन बंद है', lastSent: 'आखिरी बार भेजा', waiting: 'नेटवर्क नहीं — बाद में भेजेंगे',
    delay: 'देरी की जानकारी दें', back: 'फिर से रास्ते पर', reached: 'मैं पहुँच गया', unload: 'माल उतर गया — ट्रिप खत्म करें', photo: 'बिल्टी / कांटा पर्ची की फोटो', received: 'कितना माल उतरा (क्विंटल)', finish: 'डिलीवरी पूरी करें',
    done: 'डिलीवरी पूरी हुई। धन्यवाद!', callOwner: 'बरकत को कॉल करें', callMill: 'मिल को कॉल करें', messages: 'बरकत के संदेश', send: 'भेजें', reasons: ['ट्रैफिक जाम', 'टायर पंचर', 'गाड़ी खराब', 'पुलिस / RTO चेकिंग', 'टोल / चेकपोस्ट पर रुके', 'खाना / आराम', 'खराब रास्ता', 'कुछ और'],
    quick: ['रास्ते में हूँ', 'चेकपोस्ट पहुँचा', 'रात तक पहुँचूँगा', 'कृपया कॉल करें'], keepOpen: 'यह स्क्रीन खुली रखें ताकि बरकत गाड़ी देख सके।', finding: 'GPS सिग्नल ढूँढ रहे हैं…', turnOn: 'चालू करें', allow: 'फोन पूछे तो लोकेशन की अनुमति दें।', lang: 'English', km: 'किमी बाकी', logout: 'आपकी ट्रिप नहीं है?',
  },
};
let lang = (() => { try { return localStorage.getItem('bk_lang') || 'hi'; } catch { return 'hi'; } })();
const t = (k) => T[lang][k];

const store = {
  get: (k, d = null) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
async function dapi(path, { method = 'GET', body } = {}) {
  const token = store.get('bk_driver_token');
  const r = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (r.status === 401) { store.set('bk_driver_token', null); }
  if (!r.ok) { const e = new Error(j?.error || 'Network problem'); e.status = r.status; throw e; }
  return j;
}

export async function driver(el, params) {
  document.body.classList.add('driver-mode');
  let cleanup = () => {};
  const render = async () => {
    cleanup();
    if (!store.get('bk_driver_token')) cleanup = joinScreen(el, params, render);
    else {
      try { cleanup = await tripScreen(el, render); }
      catch (e) { if (e.status === 401 || e.status === 403 || e.status === 404) { store.set('bk_driver_token', null); render(); } else { el.innerHTML = `<div class="driver"><p>${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Retry</button></div>`; } }
    }
  };
  await render();
  return () => { cleanup(); document.body.classList.remove('driver-mode'); };
}

const langBtn = () => `<button class="lang-btn" data-lang type="button">${t('lang')}</button>`;
const bindLang = (el, render) => { $('[data-lang]', el).onclick = () => { lang = lang === 'hi' ? 'en' : 'hi'; try { localStorage.setItem('bk_lang', lang); } catch {} render(); }; };

function joinScreen(el, params, render) {
  el.innerHTML = `<div class="driver join"><div class="row between"><div class="brand-mini">🌾 Barkat Connect</div>${langBtn()}</div>
    <h1>🚚 ${t('title')}</h1><p class="muted">${t('joinHelp')}</p>
    <form class="stack"><label>${t('code')}<input name="code" inputmode="numeric" maxlength="6" required value="${esc(params.code || '')}" class="huge-input" autocomplete="one-time-code"></label>
      <label>${t('phone')}<input name="phone" type="tel" inputmode="numeric" maxlength="13" required class="huge-input" autocomplete="tel"></label>
      <button class="btn primary huge">${t('join')}</button></form></div>`;
  bindLang(el, render);
  $('form', el).onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await dapi('/driver/join', { method: 'POST', body: { code: e.target.code.value, phone: e.target.phone.value } }); store.set('bk_driver_token', r.token); render(); }
    catch (er) { toast(er.message, 'error'); }
  };
  return () => {};
}

async function tripScreen(el, render) {
  const { trip_id } = await dapi('/driver/trip');
  let trip = await dapi(`/trips/${trip_id}`);
  let gps = 'off', watchId = null, wakeLock = null, lastSent = null, lastPos = null, map = null, meMarker = null, routeDrawn = false, flushing = false, msgAfter = 0;
  const queueKey = `bk_q_${trip_id}`;
  const queue = () => store.get(queueKey, []);

  const flush = async () => {
    if (flushing) return; const q = queue(); if (!q.length) return;
    flushing = true;
    try { await dapi(`/trips/${trip_id}/ping`, { method: 'POST', body: { points: q } }); store.set(queueKey, queue().slice(q.length)); lastSent = new Date(); }
    catch {} finally { flushing = false; drawGps(); }
  };
  const onPos = (p) => {
    gps = 'on';
    const pt = { lat: p.coords.latitude, lng: p.coords.longitude, speed: p.coords.speed, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() };
    const prev = lastPos; lastPos = pt;
    if (meMarker) meMarker.setLatLng([pt.lat, pt.lng]); else if (map) { meMarker = L.marker([pt.lat, pt.lng], { icon: icons.me() }).addTo(map); fit(); }
    if (map && !routeDrawn && trip.delivery_lat != null) drawRoute(pt);
    // Save a point every 20 s, or sooner after moving 200 m.
    const q = queue(); const lastQ = q[q.length - 1];
    const due = !lastQ || Date.parse(pt.at) - Date.parse(lastQ.at) > 20e3 || (prev && Math.hypot(pt.lat - prev.lat, pt.lng - prev.lng) > 0.002);
    if (due) { store.set(queueKey, [...q, pt].slice(-2000)); flush(); }
    drawGps();
  };
  const startGps = async () => {
    if (!navigator.geolocation) return toast('GPS not available on this phone', 'error');
    if (watchId !== null) return;
    gps = 'waiting';
    watchId = navigator.geolocation.watchPosition(onPos, (err) => {
      if (err.code === 1) { gps = 'denied'; navigator.geolocation.clearWatch(watchId); watchId = null; toast(t('allow'), 'error'); }
      else if (gps !== 'on') gps = 'waiting';
      drawGps();
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
  };
  const stopGps = () => { if (watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; gps = 'off'; wakeLock?.release?.().catch(() => {}); wakeLock = null; };
  const onVisible = async () => { if (document.visibilityState === 'visible' && watchId !== null && !wakeLock) { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {} } };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', flush);

  const setStatus = async (status, extra = {}) => {
    try { await flush(); await dapi(`/trips/${trip_id}/status`, { method: 'POST', body: { status, ...extra } }); trip = await dapi(`/trips/${trip_id}`); draw(); }
    catch (e) { toast(e.message, 'error'); }
  };

  const fit = () => {
    const pts = [lastPos && [lastPos.lat, lastPos.lng], trip.delivery_lat != null && [trip.delivery_lat, trip.delivery_lng], !lastPos && trip.pickup_lat != null && [trip.pickup_lat, trip.pickup_lng]].filter(Boolean);
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30] }); else if (pts.length) map.setView(pts[0], 12);
  };
  const drawRoute = async (from) => {
    routeDrawn = true;
    const r = await roadRoute([from.lat, from.lng], [trip.delivery_lat, trip.delivery_lng]);
    if (r && map) { L.polyline(r.coords, { color: '#c98a1b', weight: 5 }).addTo(map); const k = $('[data-km]', el); if (k) k.textContent = `${Math.round(r.km)} ${t('km')}`; }
  };

  const drawGps = () => {
    const box = $('[data-gps]', el); if (!box) return;
    const q = queue().length;
    box.className = `gps-pill ${gps === 'on' ? 'on' : gps === 'waiting' ? 'wait' : 'off'}`;
    box.innerHTML = gps === 'on' ? `<span class="pulse"></span> ${t('sharing')}${lastSent ? ` · ${t('lastSent')} ${ago(lastSent)}` : ''}${q > 1 ? ` · ${q} ${t('waiting')}` : ''}`
      : gps === 'waiting' ? `📡 ${t('finding')}`
      : `⛔ ${t('notSharing')} <button class="btn small primary" type="button" data-gps-on>${t('turnOn')}</button>`;
    const b = $('[data-gps-on]', box); if (b) b.onclick = () => { startGps(); drawGps(); };
  };

  const draw = () => {
    const moving = ['picked_up', 'in_transit', 'delayed', 'arrived'].includes(trip.status);
    if (moving) startGps(); else stopGps();
    const ownerPhone = trip.owner?.phone, millPhone = trip.mill?.phone;
    if (map) { map.remove(); map = null; meMarker = null; routeDrawn = false; }
    el.innerHTML = `<div class="driver">
      <div class="row between"><div class="brand-mini">🌾 Barkat Connect</div>${langBtn()}</div>
      <div class="truck-head"><b>🚚 ${esc(trip.truck_no || '')}</b><span>${esc(trip.order_code)} · ${esc(trip.variety || '')} · ${esc(trip.qty_qtl ?? '')} qtl</span></div>
      ${trip.status === 'delivered' ? `<div class="done-card">✅ ${t('done')}</div>` : `
      <div class="dest-card"><span class="small">${t('deliverTo')}</span><b>${esc(trip.delivery_name || '')}</b><p>${esc(trip.delivery_address || '')}</p><span class="small" data-km></span>
        ${trip.delivery_lat != null ? `<a class="btn huge nav" href="${navUrl(trip.delivery_lat, trip.delivery_lng)}" target="_blank" rel="noopener">🧭 ${t('navigate')}</a>` : ''}</div>
      ${moving ? `<div data-gps class="gps-pill"></div><p class="small muted center">${t('keepOpen')}</p>` : ''}
      <div class="driver-map"></div>
      <div class="driver-actions">
        ${trip.status === 'assigned' ? `<button class="btn primary huge" data-s="picked_up">▶ ${t('start')}</button><p class="small muted center">${t('startHelp')}</p>` : ''}
        ${['picked_up', 'in_transit'].includes(trip.status) ? `<button class="btn primary huge" data-s="arrived">📍 ${t('reached')}</button><button class="btn warn huge" data-delay>⚠️ ${t('delay')}</button>` : ''}
        ${trip.status === 'delayed' ? `<div class="callout">⚠️ ${esc(trip.delay_reason || '')}</div><button class="btn primary huge" data-s="in_transit">▶ ${t('back')}</button><button class="btn ghost huge" data-s="arrived">📍 ${t('reached')}</button>` : ''}
        ${trip.status === 'arrived' ? `<button class="btn primary huge" data-finish>✅ ${t('unload')}</button>` : ''}
      </div>`}
      <div class="row call-row">${ownerPhone ? `<a class="btn ghost big" href="${tel(ownerPhone)}">📞 ${t('callOwner')}</a>` : ''}${millPhone ? `<a class="btn ghost big" href="${tel(millPhone)}">📞 ${t('callMill')}</a>` : ''}</div>
      <section class="driver-chat"><h3>${t('messages')}</h3><div class="chat-log"></div>
        <div class="chips">${t('quick').map((q) => `<button class="chip" type="button">${esc(q)}</button>`).join('')}</div>
        <form class="chat-send"><input name="body" autocomplete="off"><button class="btn primary">${t('send')}</button></form></section>
      <button class="link small center-block" data-out>${t('logout')}</button></div>`;
    bindLang(el, draw);
    drawGps();
    const mapEl = $('.driver-map', el);
    if (mapEl) {
      map = makeMap(mapEl);
      if (trip.delivery_lat != null) L.marker([trip.delivery_lat, trip.delivery_lng], { icon: icons.home() }).addTo(map);
      if (trip.pickup_lat != null && !moving) L.marker([trip.pickup_lat, trip.pickup_lng], { icon: icons.mill() }).addTo(map);
      if (lastPos) { meMarker = L.marker([lastPos.lat, lastPos.lng], { icon: icons.me() }).addTo(map); drawRoute(lastPos); }
      fit();
    }
    $$('[data-s]', el).forEach((b) => (b.onclick = () => setStatus(b.dataset.s)));
    $('[data-delay]', el) && ($('[data-delay]', el).onclick = () => delaySheet());
    $('[data-finish]', el) && ($('[data-finish]', el).onclick = () => finishSheet());
    $('[data-out]', el).onclick = () => { stopGps(); store.set('bk_driver_token', null); render(); };
    msgAfter = 0; chatLoad();
    $('.chat-send', el).onsubmit = (e) => { e.preventDefault(); const v = e.target.body.value.trim(); e.target.body.value = ''; sendMsg(v); };
    $$('.driver-chat .chip', el).forEach((c) => (c.onclick = () => sendMsg(c.textContent)));
  };

  const sheet = (html, bind) => {
    const w = document.createElement('div'); w.className = 'sheet-wrap';
    w.innerHTML = `<div class="sheet">${html}<button class="btn ghost huge" data-close>✕</button></div>`;
    document.body.appendChild(w);
    const close = () => w.remove();
    $('[data-close]', w).onclick = close; w.onclick = (e) => { if (e.target === w) close(); };
    bind(w, close);
  };
  const delaySheet = () => sheet(`<h3>${t('delay')}</h3>${t('reasons').map((r) => `<button class="btn ghost huge" data-r="${esc(r)}">${esc(r)}</button>`).join('')}`, (w, close) => {
    $$('[data-r]', w).forEach((b) => (b.onclick = () => { close(); setStatus('delayed', { reason: b.dataset.r }); }));
  });
  const finishSheet = () => sheet(`<h3>${t('unload')}</h3><label>${t('received')}<input class="huge-input" name="q" type="number" inputmode="decimal" value="${esc(trip.qty_qtl ?? '')}"></label>
    <label class="btn ghost huge file-btn">📷 ${t('photo')}<input type="file" accept="image/*" capture="environment" hidden></label><div class="photo-row"></div>
    <button class="btn primary huge" data-ok>✅ ${t('finish')}</button>`, (w, close) => {
    let photo = null;
    $('input[type=file]', w).onchange = async (e) => { if (e.target.files[0]) { photo = await shrinkImage(e.target.files[0]); $('.photo-row', w).innerHTML = `<div class="thumb"><img src="${photo}" alt=""></div>`; } };
    $('[data-ok]', w).onclick = () => { close(); setStatus('delivered', { received_qtl: $('[name=q]', w).value, pod_photo: photo }); };
  });

  const chatLoad = async () => {
    const log = $('.driver-chat .chat-log', el); if (!log) return;
    try {
      const msgs = await dapi(`/threads/trip:${trip_id}/messages?after=${msgAfter}`);
      const initial = !msgAfter;
      if (initial) log.innerHTML = '';
      for (const m of msgs) {
        msgAfter = Math.max(msgAfter, m.id);
        const d = document.createElement('div'); d.className = `msg ${m.sender_role === 'driver' ? 'mine' : m.sender_role === 'system' ? 'system' : 'theirs'}`;
        d.innerHTML = `${m.sender_role !== 'driver' && m.sender_role !== 'system' ? `<b>${esc(m.sender_name)}</b>` : ''}<span>${esc(m.body)}</span><time>${fmtDateTime(m.created_at)}</time>`;
        log.appendChild(d);
        if (!initial && m.sender_role === 'owner' && navigator.vibrate) navigator.vibrate(300);
      }
      log.scrollTop = log.scrollHeight;
    } catch {}
  };
  const sendMsg = async (body) => { if (!body) return; try { await dapi(`/threads/trip:${trip_id}/messages`, { method: 'POST', body: { body } }); chatLoad(); } catch (e) { toast(e.message, 'error'); } };

  draw();
  const iv = setInterval(() => { chatLoad(); flush(); drawGps(); }, 8000);
  return () => { clearInterval(iv); stopGps(); map?.remove(); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', flush); };
}

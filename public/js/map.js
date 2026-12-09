// Leaflet helpers: base map, markers, road route, and a location picker.
import { modal, esc, toast } from './core.js';

const INDIA = [22.5, 79];

export function makeMap(el, { center = INDIA, zoom = 5, interactive = true } = {}) {
  const map = L.map(el, { zoomControl: interactive, attributionControl: true, scrollWheelZoom: interactive, dragging: interactive || !L.Browser.mobile, tap: false }).setView(center, zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

const pin = (cls, label) => L.divIcon({ className: '', html: `<div class="pin ${cls}"><span>${label}</span></div>`, iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -30] });
export const icons = {
  mill: () => pin('mill', '🏭'),
  home: () => pin('home', '🏠'),
  truck: (health = 'ok') => L.divIcon({ className: '', html: `<div class="truck ${health}">🚚</div>`, iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -18] }),
  me: () => L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
};

/** Fetch a driving route from the public OSRM server; resolves null on failure. */
const routeCache = new Map();
export async function roadRoute(a, b) {
  const key = [a, b].map((p) => p.map((v) => v.toFixed(3)).join(',')).join('|');
  if (routeCache.has(key)) return routeCache.get(key);
  try {
    const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 7000);
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=simplified&geometries=geojson`, { signal: ctrl.signal });
    const j = await r.json();
    const route = j.routes?.[0];
    const out = route ? { coords: route.geometry.coordinates.map(([x, y]) => [y, x]), km: route.distance / 1000, hours: route.duration / 3600 } : null;
    routeCache.set(key, out);
    return out;
  } catch { return null; }
}

export const navUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

/** Modal to pick a point: click the map, use GPS, or search a place. Resolves {lat,lng,address} or undefined. */
export function pickLocation({ title = 'Set location', lat, lng, address = '' } = {}) {
  return modal(title, (body, close) => {
    body.innerHTML = `
      <form class="row search-row" data-search><input name="q" placeholder="Search a town, area or landmark" value="${esc(address)}"><button class="btn ghost">Search</button></form>
      <div class="search-results"></div>
      <div class="picker-map"></div>
      <p class="small muted">Tap the map to drop the pin exactly at the gate or godown.</p>
      <label>Address shown to drivers<textarea name="address" rows="2" placeholder="Full address with landmark">${esc(address)}</textarea></label>
      <div class="row between"><button class="btn ghost" data-gps type="button">📍 Use my current location</button><button class="btn primary" data-ok type="button">Save location</button></div>`;
    const map = makeMap(body.querySelector('.picker-map'), lat != null ? { center: [lat, lng], zoom: 14 } : {});
    let marker = null, point = lat != null ? { lat, lng } : null;
    const place = (p, zoom) => {
      point = p;
      if (marker) marker.setLatLng([p.lat, p.lng]); else marker = L.marker([p.lat, p.lng], { draggable: true }).addTo(map).on('dragend', (e) => (point = e.target.getLatLng()));
      if (zoom) map.setView([p.lat, p.lng], zoom);
    };
    if (point) place(point);
    map.on('click', (e) => place(e.latlng));
    body.querySelector('[data-gps]').onclick = () => {
      if (!navigator.geolocation) return toast('This phone does not share location', 'error');
      navigator.geolocation.getCurrentPosition((p) => place({ lat: p.coords.latitude, lng: p.coords.longitude }, 16), () => toast('Location permission was denied', 'error'), { enableHighAccuracy: true, timeout: 15000 });
    };
    const results = body.querySelector('.search-results');
    body.querySelector('[data-search]').onsubmit = async (e) => {
      e.preventDefault();
      const q = e.target.q.value.trim(); if (!q) return;
      results.innerHTML = '<p class="small muted">Searching…</p>';
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&countrycodes=in&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': 'en' } });
        const list = await r.json();
        results.innerHTML = list.length ? list.map((x, i) => `<button type="button" class="result" data-i="${i}">${esc(x.display_name)}</button>`).join('') : '<p class="small muted">No match — tap the map instead.</p>';
        results.querySelectorAll('.result').forEach((b) => (b.onclick = () => {
          const x = list[b.dataset.i];
          place({ lat: +x.lat, lng: +x.lon }, 15);
          body.querySelector('[name=address]').value = x.display_name;
          results.innerHTML = '';
        }));
      } catch { results.innerHTML = '<p class="small muted">Search is offline — tap the map instead.</p>'; }
    };
    body.querySelector('[data-ok]').onclick = () => {
      if (!point) return toast('Drop a pin on the map first', 'error');
      close({ lat: +(+point.lat).toFixed(6), lng: +(+point.lng).toFixed(6), address: body.querySelector('[name=address]').value.trim() });
    };
    return () => map.remove();
  }, { wide: true });
}

/** Small read-only map showing a point. */
export function miniMap(el, lat, lng, kind = 'home') {
  if (lat == null) { el.innerHTML = '<div class="map-missing">No location pinned yet</div>'; return () => {}; }
  const map = makeMap(el, { center: [lat, lng], zoom: 11 });
  L.marker([lat, lng], { icon: icons[kind]() }).addTo(map);
  return () => map.remove();
}

import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { all, get, run, insert, update, hashPin, checkPin, newToken, tripCode, now } from './db.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '20mb' }));

// ---------- helpers ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const wrap = (fn) => async (req, res) => {
  try { const out = await fn(req, res); if (!res.headersSent) res.json(out ?? { ok: true }); }
  catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : e.message });
  }
};
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
const phoneKey = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const toRad = (d) => (d * Math.PI) / 180;
export function km(aLat, aLng, bLat, bLng) {
  const R = 6371, dLat = toRad(bLat - aLat), dLng = toRad(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const logEvent = (order_id, trip_id, kind, text) => run('INSERT INTO events (order_id,trip_id,kind,text) VALUES (?,?,?,?)', order_id, trip_id, kind, text);

// ---------- auth ----------
// Short PINs need brute-force protection: only FAILED tries count —
// 8 per phone and 40 per IP (mobile carriers share IPs) in 15 minutes.
const failures = new Map();
const recent = (k) => (failures.get(k) || []).filter((t) => Date.now() - t < 15 * 60e3);
function throttle(req, key) {
  if (recent(`k:${key}`).length >= 8 || recent(`ip:${req.ip}`).length >= 40) fail(429, 'Too many wrong tries. Wait 15 minutes and try again.');
}
function recordFailure(req, key) {
  for (const k of [`k:${key}`, `ip:${req.ip}`]) failures.set(k, [...recent(k), Date.now()]);
}
const clearThrottle = (key) => failures.delete(`k:${key}`);
function session(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return null;
  const s = get('SELECT * FROM sessions WHERE token=?', token);
  if (!s) return null;
  if (s.role === 'driver') {
    const trip = get('SELECT id, driver_name, driver_phone FROM trips WHERE id=?', s.trip_id);
    if (!trip) return null;
    return { role: 'driver', trip_id: trip.id, name: trip.driver_name || 'Driver', token };
  }
  const user = get('SELECT id, role, name, phone, business FROM users WHERE id=?', s.user_id);
  if (!user) return null;
  const mill = user.role === 'mill' ? get('SELECT id, name FROM mills WHERE user_id=?', user.id) : null;
  return { ...user, mill_id: mill?.id ?? null, mill_name: mill?.name ?? null, token };
}
const auth = (...roles) => (req, res, next) => {
  const s = session(req);
  if (!s) return res.status(401).json({ error: 'Please log in again' });
  if (roles.length && !roles.includes(s.role)) return res.status(403).json({ error: 'Not allowed for your account' });
  req.user = s; next();
};

app.get('/api/meta', wrap(() => ({ hasOwner: !!get("SELECT 1 FROM users WHERE role='owner'") })));

app.post('/api/auth/signup', wrap((req) => {
  const { role, name, phone, pin, business, city, state } = req.body || {};
  if (!['owner', 'mill'].includes(role)) fail(400, 'Choose owner or mill');
  if (!name || phoneKey(phone).length !== 10) fail(400, 'Enter your name and a 10-digit phone number');
  if (!/^\d{4,6}$/.test(String(pin || ''))) fail(400, 'PIN must be 4–6 digits');
  if (role === 'owner' && get("SELECT 1 FROM users WHERE role='owner'")) fail(409, 'The owner account already exists. Log in instead.');
  if (get('SELECT 1 FROM users WHERE phone=?', phoneKey(phone))) fail(409, 'This phone number is already registered. Log in instead.');
  const id = insert('users', { role, name, phone: phoneKey(phone), pin_hash: hashPin(pin), business }, ['role', 'name', 'phone', 'pin_hash', 'business']);
  if (role === 'mill') {
    // A mill the owner already added with this phone gets linked instead of duplicated.
    const existing = get('SELECT id FROM mills WHERE user_id IS NULL AND phone=?', phoneKey(phone));
    if (existing) run('UPDATE mills SET user_id=? WHERE id=?', id, existing.id);
    else insert('mills', { user_id: id, name: business || `${name}'s Mill`, contact_name: name, phone: phoneKey(phone), city, state }, ['user_id', 'name', 'contact_name', 'phone', 'city', 'state']);
  }
  const token = newToken();
  run('INSERT INTO sessions (token, role, user_id) VALUES (?,?,?)', token, role, id);
  return { token };
}));

app.post('/api/auth/login', wrap((req) => {
  const { phone, pin } = req.body || {};
  throttle(req, `login:${phoneKey(phone)}`);
  const u = get('SELECT * FROM users WHERE phone=?', phoneKey(phone));
  if (!u || !checkPin(pin, u.pin_hash)) { recordFailure(req, `login:${phoneKey(phone)}`); fail(401, 'Wrong phone number or PIN'); }
  clearThrottle(`login:${phoneKey(phone)}`);
  const token = newToken();
  run('INSERT INTO sessions (token, role, user_id) VALUES (?,?,?)', token, u.role, u.id);
  return { token };
}));

app.post('/api/driver/join', wrap((req) => {
  const { code, phone } = req.body || {};
  throttle(req, `join:${phoneKey(phone)}`);
  const t = get('SELECT * FROM trips WHERE code=?', String(code || '').trim());
  if (!t || phoneKey(t.driver_phone) !== phoneKey(phone)) { recordFailure(req, `join:${phoneKey(phone)}`); fail(401, 'Trip code and phone number do not match'); }
  if (t.status === 'delivered') fail(410, 'This trip is already delivered');
  const token = newToken();
  run("INSERT INTO sessions (token, role, trip_id) VALUES (?, 'driver', ?)", token, t.id);
  return { token, trip_id: t.id };
}));

app.get('/api/me', auth(), wrap((req) => { const { token, ...u } = req.user; return u; }));
app.post('/api/auth/logout', auth(), wrap((req) => { run('DELETE FROM sessions WHERE token=?', req.user.token); }));
app.put('/api/me/pin', auth('owner', 'mill'), wrap((req) => {
  const { old_pin, pin } = req.body || {};
  const u = get('SELECT pin_hash FROM users WHERE id=?', req.user.id);
  if (!checkPin(old_pin, u.pin_hash)) fail(401, 'Current PIN is wrong');
  if (!/^\d{4,6}$/.test(String(pin || ''))) fail(400, 'PIN must be 4–6 digits');
  run('UPDATE users SET pin_hash=? WHERE id=?', hashPin(pin), req.user.id);
}));

// ---------- mills ----------
const MILL_FIELDS = ['name', 'contact_name', 'phone', 'email', 'city', 'state', 'address', 'lat', 'lng', 'capacity_tpd', 'varieties', 'certifications', 'about'];
function millAccess(user, millId) {
  if (user.role === 'owner') return;
  if (user.role === 'mill' && user.mill_id === Number(millId)) return;
  fail(403, 'Not your mill');
}
app.get('/api/mills', auth('owner'), wrap(() => all(`
  SELECT m.*, (m.user_id IS NOT NULL) AS on_app,
    (SELECT COUNT(*) FROM samples s WHERE s.mill_id=m.id AND s.status='available') AS sample_count,
    (SELECT MIN(price_per_qtl) FROM samples s WHERE s.mill_id=m.id AND s.status='available') AS min_price,
    (SELECT COUNT(*) FROM orders o WHERE o.mill_id=m.id) AS order_count,
    (SELECT COUNT(*) FROM messages g WHERE g.thread='mill:'||m.id AND g.sender_role='mill' AND g.read_by_owner=0) AS unread
  FROM mills m ORDER BY unread DESC, m.verified DESC, m.name`)));
app.get('/api/mills/:id', auth('owner', 'mill'), wrap((req) => {
  millAccess(req.user, req.params.id);
  const m = get('SELECT *, (user_id IS NOT NULL) AS on_app FROM mills WHERE id=?', req.params.id) || fail(404, 'Mill not found');
  m.samples = all('SELECT * FROM samples WHERE mill_id=? ORDER BY id DESC', m.id).map(parseSample);
  m.stats = get(`SELECT COUNT(*) AS orders, COALESCE(SUM(qty_qtl),0) AS qtl FROM orders WHERE mill_id=? AND status NOT IN ('cancelled','rejected')`, m.id);
  m.onTime = tripPunctuality(m.id);
  return m;
}));
app.post('/api/mills', auth('owner'), wrap((req) => {
  const b = req.body || {};
  if (!b.name) fail(400, 'Mill name is required');
  if (b.phone) b.phone = phoneKey(b.phone);
  ['lat', 'lng', 'capacity_tpd'].forEach((k) => { if (k in b) b[k] = num(b[k]); });
  return { id: insert('mills', b, MILL_FIELDS) };
}));
app.put('/api/mills/:id', auth('owner', 'mill'), wrap((req) => {
  millAccess(req.user, req.params.id);
  const b = req.body || {};
  ['lat', 'lng', 'capacity_tpd'].forEach((k) => { if (k in b) b[k] = num(b[k]); });
  const fields = req.user.role === 'owner' ? [...MILL_FIELDS, 'verified', 'rating'] : MILL_FIELDS;
  update('mills', req.params.id, b, fields);
}));
app.delete('/api/mills/:id', auth('owner'), wrap((req) => {
  if (get('SELECT 1 FROM orders WHERE mill_id=?', req.params.id)) fail(409, 'This mill has orders, so it cannot be deleted');
  run('DELETE FROM mills WHERE id=?', req.params.id);
}));

function tripPunctuality(millId) {
  const rows = all(`SELECT t.delivered_at, o.required_by FROM trips t JOIN orders o ON o.id=t.order_id
    WHERE o.mill_id=? AND t.status='delivered' AND o.required_by IS NOT NULL`, millId);
  if (!rows.length) return null;
  const onTime = rows.filter((r) => r.delivered_at.slice(0, 10) <= r.required_by).length;
  return { delivered: rows.length, on_time: onTime };
}

// ---------- samples ----------
const SAMPLE_FIELDS = ['variety', 'grade', 'crop_year', 'process', 'grain_length_mm', 'broken_pct', 'moisture_pct', 'purity_pct', 'chalky_pct', 'color', 'aroma', 'price_per_qtl', 'moq_qtl', 'available_qtl', 'photos', 'notes', 'status'];
const SAMPLE_NUMS = ['grain_length_mm', 'broken_pct', 'moisture_pct', 'purity_pct', 'chalky_pct', 'price_per_qtl', 'moq_qtl', 'available_qtl', 'owner_rating'];
const OWNER_SAMPLE_FIELDS = ['owner_rating', 'owner_decision', 'owner_notes'];
function parseSample(s, thumbOnly = false) {
  let photos = [];
  try { photos = JSON.parse(s.photos || '[]'); } catch {}
  return { ...s, photos: thumbOnly ? photos.slice(0, 1) : photos, photo_count: photos.length };
}
function prepSample(b) {
  SAMPLE_NUMS.forEach((k) => { if (k in b) b[k] = num(b[k]); });
  if (b.photos !== undefined) {
    if (!Array.isArray(b.photos)) fail(400, 'photos must be a list');
    if (b.photos.length > 6) fail(400, 'Up to 6 photos per sample');
    if (b.photos.some((p) => typeof p !== 'string' || !p.startsWith('data:image/'))) fail(400, 'Photos must be images');
    b.photos = JSON.stringify(b.photos);
  }
  return b;
}
app.get('/api/samples', auth('owner', 'mill'), wrap((req) => {
  const rows = req.user.role === 'owner'
    ? all(`SELECT s.*, m.name AS mill_name, m.city, m.state, m.verified FROM samples s JOIN mills m ON m.id=s.mill_id ORDER BY s.id DESC`)
    : all(`SELECT s.*, m.name AS mill_name FROM samples s JOIN mills m ON m.id=s.mill_id WHERE s.mill_id=? ORDER BY s.id DESC`, req.user.mill_id);
  return rows.map((s) => parseSample(s, true));
}));
app.get('/api/samples/:id', auth('owner', 'mill'), wrap((req) => {
  const s = get('SELECT s.*, m.name AS mill_name, m.city, m.state FROM samples s JOIN mills m ON m.id=s.mill_id WHERE s.id=?', req.params.id) || fail(404, 'Sample not found');
  millAccess(req.user, s.mill_id);
  return parseSample(s);
}));
app.post('/api/samples', auth('owner', 'mill'), wrap((req) => {
  const b = prepSample({ ...req.body });
  b.mill_id = req.user.role === 'mill' ? req.user.mill_id : num(b.mill_id);
  if (!b.mill_id || !get('SELECT 1 FROM mills WHERE id=?', b.mill_id)) fail(400, 'Choose a mill');
  if (!b.variety) fail(400, 'Rice variety is required');
  const id = insert('samples', b, ['mill_id', ...SAMPLE_FIELDS]);
  if (req.user.role === 'mill') {
    run("INSERT INTO messages (thread, sender_role, sender_name, body) VALUES (?, 'system', 'Barkat Connect', ?)", `mill:${b.mill_id}`, `New sample listed: ${b.variety}${b.grade ? ` (${b.grade})` : ''}${b.price_per_qtl ? ` at ₹${b.price_per_qtl}/qtl` : ''}`);
  }
  return { id };
}));
app.put('/api/samples/:id', auth('owner', 'mill'), wrap((req) => {
  const s = get('SELECT mill_id FROM samples WHERE id=?', req.params.id) || fail(404, 'Sample not found');
  millAccess(req.user, s.mill_id);
  const b = prepSample({ ...req.body });
  update('samples', req.params.id, b, req.user.role === 'owner' ? [...SAMPLE_FIELDS, ...OWNER_SAMPLE_FIELDS] : SAMPLE_FIELDS);
}));
app.delete('/api/samples/:id', auth('owner', 'mill'), wrap((req) => {
  const s = get('SELECT mill_id FROM samples WHERE id=?', req.params.id) || fail(404, 'Sample not found');
  millAccess(req.user, s.mill_id);
  run('DELETE FROM samples WHERE id=?', req.params.id);
}));

// ---------- messages ----------
function threadAccess(user, thread) {
  const [kind, idStr] = String(thread).split(':');
  const id = Number(idStr);
  if (kind === 'mill') {
    if (user.role === 'owner' || (user.role === 'mill' && user.mill_id === id)) return;
  } else if (kind === 'trip') {
    if (user.role === 'owner' || (user.role === 'driver' && user.trip_id === id)) return;
    if (user.role === 'mill' && get('SELECT 1 FROM trips t JOIN orders o ON o.id=t.order_id WHERE t.id=? AND o.mill_id=?', id, user.mill_id)) return;
  }
  fail(403, 'Not your conversation');
}
app.get('/api/threads', auth('owner'), wrap(() => all(`
  SELECT g.thread, m.id AS mill_id, m.name, g.body AS last_body, g.created_at AS last_at, g.sender_role AS last_role,
    (SELECT COUNT(*) FROM messages x WHERE x.thread=g.thread AND x.sender_role!='owner' AND x.read_by_owner=0) AS unread
  FROM messages g JOIN mills m ON g.thread='mill:'||m.id
  WHERE g.id IN (SELECT MAX(id) FROM messages WHERE thread LIKE 'mill:%' GROUP BY thread)
  ORDER BY g.id DESC`)));
app.get('/api/threads/:thread/messages', auth(), wrap((req) => {
  threadAccess(req.user, req.params.thread);
  const after = Number(req.query.after || 0);
  if (req.user.role === 'owner') run('UPDATE messages SET read_by_owner=1 WHERE thread=?', req.params.thread);
  return all('SELECT id, sender_role, sender_name, body, created_at FROM messages WHERE thread=? AND id>? ORDER BY id LIMIT 500', req.params.thread, after);
}));
app.post('/api/threads/:thread/messages', auth(), wrap((req) => {
  threadAccess(req.user, req.params.thread);
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!body) fail(400, 'Message is empty');
  const name = req.user.role === 'mill' ? req.user.mill_name : req.user.name;
  const id = Number(run('INSERT INTO messages (thread, sender_role, sender_name, body, read_by_owner) VALUES (?,?,?,?,?)', req.params.thread, req.user.role, name, body, req.user.role === 'owner' ? 1 : 0).lastInsertRowid);
  return { id };
}));

// ---------- video calls ----------
app.get('/api/calls', auth('owner', 'mill'), wrap((req) => {
  const where = req.user.role === 'mill' ? 'WHERE c.mill_id=?' : '';
  return all(`SELECT c.*, m.name AS mill_name, m.phone AS mill_phone, s.variety AS sample_variety
    FROM calls c JOIN mills m ON m.id=c.mill_id LEFT JOIN samples s ON s.id=c.sample_id ${where}
    ORDER BY c.scheduled_at`, ...(req.user.role === 'mill' ? [req.user.mill_id] : []));
}));
app.post('/api/calls', auth('owner', 'mill'), wrap((req) => {
  const b = req.body || {};
  const mill_id = req.user.role === 'mill' ? req.user.mill_id : num(b.mill_id);
  if (!mill_id) fail(400, 'Choose a mill');
  if (!b.scheduled_at || isNaN(Date.parse(b.scheduled_at))) fail(400, 'Pick a date and time');
  const room = `BarkatConnect-${crypto.randomBytes(6).toString('hex')}`;
  const id = insert('calls', { mill_id, sample_id: num(b.sample_id), scheduled_at: new Date(b.scheduled_at).toISOString(), duration_min: num(b.duration_min) || 20, topic: b.topic, room, requested_by: req.user.role, status: 'requested' },
    ['mill_id', 'sample_id', 'scheduled_at', 'duration_min', 'topic', 'room', 'requested_by', 'status']);
  const when = new Date(b.scheduled_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  run("INSERT INTO messages (thread, sender_role, sender_name, body) VALUES (?, 'system', 'Barkat Connect', ?)", `mill:${mill_id}`, `📹 Video call requested for ${when}${b.topic ? ` — ${b.topic}` : ''}`);
  return { id, room };
}));
app.put('/api/calls/:id', auth('owner', 'mill'), wrap((req) => {
  const c = get('SELECT * FROM calls WHERE id=?', req.params.id) || fail(404, 'Call not found');
  millAccess(req.user, c.mill_id);
  const b = req.body || {};
  if (b.status && !['requested', 'confirmed', 'done', 'cancelled'].includes(b.status)) fail(400, 'Bad status');
  if (b.scheduled_at) b.scheduled_at = new Date(b.scheduled_at).toISOString();
  update('calls', c.id, b, ['status', 'scheduled_at', 'topic']);
}));

// ---------- warehouses ----------
app.get('/api/warehouses', auth('owner'), wrap(() => all('SELECT * FROM warehouses ORDER BY name')));
app.post('/api/warehouses', auth('owner'), wrap((req) => {
  const b = req.body || {};
  if (!b.name || b.lat == null) fail(400, 'Give the warehouse a name and pin it on the map');
  return { id: insert('warehouses', { ...b, lat: num(b.lat), lng: num(b.lng) }, ['name', 'address', 'lat', 'lng']) };
}));
app.delete('/api/warehouses/:id', auth('owner'), wrap((req) => { run('DELETE FROM warehouses WHERE id=?', req.params.id); }));

// ---------- orders ----------
const ORDER_OWNER_FIELDS = ['qty_qtl', 'bag_kg', 'price_per_qtl', 'delivery_name', 'delivery_address', 'delivery_lat', 'delivery_lng', 'required_by', 'notes', 'status'];
const ORDER_MILL_FIELDS = ['pickup_address', 'pickup_lat', 'pickup_lng', 'status'];
const ORDER_NUMS = ['qty_qtl', 'bag_kg', 'price_per_qtl', 'delivery_lat', 'delivery_lng', 'pickup_lat', 'pickup_lng'];
function orderAccess(user, order) {
  if (user.role === 'owner') return;
  if (user.role === 'mill' && user.mill_id === order.mill_id) return;
  fail(403, 'Not your order');
}
function recomputeOrder(orderId) {
  const o = get('SELECT * FROM orders WHERE id=?', orderId);
  if (!o || ['placed', 'rejected', 'cancelled', 'closed'].includes(o.status)) return;
  const trips = all('SELECT status, qty_qtl, received_qtl FROM trips WHERE order_id=?', orderId);
  let status = 'accepted';
  if (trips.length) status = 'dispatched';
  if (trips.some((t) => ['picked_up', 'in_transit', 'delayed', 'arrived'].includes(t.status))) status = 'in_transit';
  const delivered = trips.filter((t) => t.status === 'delivered').reduce((a, t) => a + (t.received_qtl ?? t.qty_qtl ?? 0), 0);
  if (trips.length && trips.every((t) => t.status === 'delivered')) status = delivered >= o.qty_qtl * 0.98 ? 'delivered' : 'part_delivered';
  run('UPDATE orders SET status=?, updated_at=? WHERE id=?', status, now(), orderId);
}
app.get('/api/orders', auth('owner', 'mill'), wrap((req) => {
  const where = req.user.role === 'mill' ? 'WHERE o.mill_id=?' : '';
  const rows = all(`SELECT o.*, m.name AS mill_name, m.city AS mill_city,
      (SELECT COUNT(*) FROM trips t WHERE t.order_id=o.id) AS trip_count,
      (SELECT COUNT(*) FROM trips t WHERE t.order_id=o.id AND t.status IN ('picked_up','in_transit','delayed','arrived')) AS trucks_moving,
      (SELECT COALESCE(SUM(COALESCE(received_qtl, qty_qtl)),0) FROM trips t WHERE t.order_id=o.id AND t.status='delivered') AS delivered_qtl
    FROM orders o JOIN mills m ON m.id=o.mill_id ${where} ORDER BY o.id DESC`, ...(req.user.role === 'mill' ? [req.user.mill_id] : []));
  return rows;
}));
app.get('/api/orders/:id', auth('owner', 'mill'), wrap((req) => {
  const o = get('SELECT o.*, m.name AS mill_name, m.phone AS mill_phone, m.city AS mill_city, m.address AS mill_address, m.lat AS mill_lat, m.lng AS mill_lng FROM orders o JOIN mills m ON m.id=o.mill_id WHERE o.id=?', req.params.id) || fail(404, 'Order not found');
  orderAccess(req.user, o);
  o.trips = all('SELECT * FROM trips WHERE order_id=? ORDER BY id', o.id).map((t) => tripView({ ...t, ...pick(o, ['delivery_lat', 'delivery_lng', 'required_by']) }));
  o.events = all('SELECT * FROM events WHERE order_id=? ORDER BY id DESC LIMIT 200', o.id);
  o.payments = all('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC', o.id);
  return o;
}));
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
app.post('/api/orders', auth('owner'), wrap((req) => {
  const b = { ...req.body };
  ORDER_NUMS.forEach((k) => { if (k in b) b[k] = num(b[k]); });
  b.mill_id = num(b.mill_id);
  const mill = get('SELECT * FROM mills WHERE id=?', b.mill_id) || fail(400, 'Choose a mill');
  if (!(b.qty_qtl > 0)) fail(400, 'Quantity must be more than 0');
  if (b.delivery_lat == null) fail(400, 'Set the delivery location on the map');
  if (b.sample_id) {
    const s = get('SELECT variety, grade FROM samples WHERE id=? AND mill_id=?', b.sample_id, b.mill_id) || fail(400, 'Sample does not belong to this mill');
    b.variety = b.variety || [s.variety, s.grade].filter(Boolean).join(' · ');
  }
  b.total = b.price_per_qtl ? Math.round(b.price_per_qtl * b.qty_qtl) : null;
  // Pre-fill pickup from the mill's own pinned location; the mill can change it.
  b.pickup_address = mill.address; b.pickup_lat = mill.lat; b.pickup_lng = mill.lng;
  const seq = ((get('SELECT MAX(id) AS n FROM orders').n || 0) + 1).toString().padStart(4, '0');
  b.code = `BK-${new Date().getFullYear().toString().slice(2)}${seq}`;
  const id = insert('orders', b, ['code', 'mill_id', 'sample_id', 'variety', 'qty_qtl', 'bag_kg', 'price_per_qtl', 'total', 'delivery_name', 'delivery_address', 'delivery_lat', 'delivery_lng', 'pickup_address', 'pickup_lat', 'pickup_lng', 'required_by', 'notes']);
  logEvent(id, null, 'placed', `Order ${b.code} placed: ${b.qty_qtl} qtl ${b.variety || ''}`.trim());
  run("INSERT INTO messages (thread, sender_role, sender_name, body) VALUES (?, 'system', 'Barkat Connect', ?)", `mill:${b.mill_id}`, `🧾 New order ${b.code}: ${b.qty_qtl} qtl ${b.variety || ''}. Please accept it and confirm the pickup address.`);
  return { id, code: b.code };
}));
app.put('/api/orders/:id', auth('owner', 'mill'), wrap((req) => {
  const o = get('SELECT * FROM orders WHERE id=?', req.params.id) || fail(404, 'Order not found');
  orderAccess(req.user, o);
  const b = { ...req.body };
  ORDER_NUMS.forEach((k) => { if (k in b) b[k] = num(b[k]); });
  if (b.status) {
    const allowed = req.user.role === 'mill' ? { placed: ['accepted', 'rejected'] } : { placed: ['cancelled'], accepted: ['cancelled'], delivered: ['closed'], part_delivered: ['closed', 'accepted'] };
    if (!(allowed[o.status] || []).includes(b.status)) fail(400, `Cannot change order from ${o.status} to ${b.status}`);
  }
  const fields = [...(req.user.role === 'owner' ? ORDER_OWNER_FIELDS : ORDER_MILL_FIELDS)];
  if ('qty_qtl' in b || 'price_per_qtl' in b) {
    const q = b.qty_qtl ?? o.qty_qtl, p = b.price_per_qtl ?? o.price_per_qtl;
    b.total = p ? Math.round(p * q) : null; fields.push('total');
  }
  b.updated_at = now();
  update('orders', o.id, b, [...fields, 'updated_at']);
  if (b.status) logEvent(o.id, null, b.status, `${req.user.role === 'mill' ? req.user.mill_name : 'Barkat'} marked the order ${b.status.replace('_', ' ')}`);
  if (b.pickup_lat != null && req.user.role === 'mill') logEvent(o.id, null, 'pickup', `Pickup address set: ${b.pickup_address || 'pinned on map'}`);
}));
app.post('/api/orders/:id/payments', auth('owner'), wrap((req) => {
  const o = get('SELECT * FROM orders WHERE id=?', req.params.id) || fail(404, 'Order not found');
  const amount = num(req.body?.amount);
  if (!(amount > 0)) fail(400, 'Enter an amount');
  insert('payments', { order_id: o.id, amount, method: req.body.method, note: req.body.note }, ['order_id', 'amount', 'method', 'note']);
  run('UPDATE orders SET paid_amount=COALESCE(paid_amount,0)+? WHERE id=?', amount, o.id);
  logEvent(o.id, null, 'payment', `Payment recorded: ₹${amount.toLocaleString('en-IN')}${req.body.method ? ` via ${req.body.method}` : ''}`);
}));

// ---------- trips & tracking ----------
const ACTIVE = ['assigned', 'picked_up', 'in_transit', 'delayed', 'arrived'];
const MOVING = ['picked_up', 'in_transit', 'delayed'];
const AVG_KMPH = 38; // loaded truck average on Indian highways incl. stops
function tripView(t) {
  const out = { ...t, flags: [] };
  delete out.pod_photo; out.has_pod = !!t.pod_photo;
  const nowMs = Date.now();
  if (t.last_lat != null && t.delivery_lat != null) {
    out.remaining_km = Math.round(km(t.last_lat, t.last_lng, t.delivery_lat, t.delivery_lng) * 1.25);
    out.eta_at = new Date(nowMs + (out.remaining_km / AVG_KMPH) * 3600e3).toISOString();
  }
  if (MOVING.includes(t.status)) {
    const silentMin = t.last_ping_at ? (nowMs - Date.parse(t.last_ping_at)) / 60e3 : Infinity;
    if (silentMin > 20) out.flags.push({ key: 'no_signal', text: t.last_ping_at ? `No GPS for ${fmtMin(silentMin)}` : 'GPS not started' });
    const recent = all('SELECT lat, lng, at FROM pings WHERE trip_id=? AND at>=? ORDER BY at', t.id, new Date(nowMs - 50 * 60e3).toISOString());
    if (recent.length >= 3 && silentMin <= 20) {
      const first = recent[0], last = recent[recent.length - 1];
      const spanMin = (Date.parse(last.at) - Date.parse(first.at)) / 60e3;
      const maxMove = Math.max(...recent.map((p) => km(p.lat, p.lng, last.lat, last.lng)));
      if (spanMin >= 40 && maxMove < 0.4) out.flags.push({ key: 'stopped', text: `Standing still for ${fmtMin(spanMin)}` });
    }
    if (t.status === 'delayed') out.flags.push({ key: 'reported', text: `Driver reported: ${t.delay_reason || 'delay'}` });
  }
  if (ACTIVE.includes(t.status) && t.required_by) {
    const deadline = Date.parse(`${t.required_by}T23:59:59+05:30`);
    if (out.eta_at && Date.parse(out.eta_at) > deadline) out.flags.push({ key: 'late', text: 'Will miss the due date' });
    else if (!out.eta_at && nowMs > deadline) out.flags.push({ key: 'late', text: 'Past the due date' });
  }
  out.health = out.flags.length === 0 ? 'ok' : out.flags.some((f) => ['late', 'no_signal'].includes(f.key)) ? 'bad' : 'warn';
  return out;
}
const fmtMin = (m) => (m >= 90 ? `${Math.round(m / 60)} hr` : `${Math.round(m)} min`);
function tripAccess(user, tripId) {
  const t = get('SELECT t.*, o.mill_id, o.code AS order_code, o.variety, o.required_by, o.delivery_name, o.delivery_address, o.delivery_lat, o.delivery_lng, o.pickup_address, o.pickup_lat, o.pickup_lng FROM trips t JOIN orders o ON o.id=t.order_id WHERE t.id=?', tripId) || fail(404, 'Trip not found');
  if (user.role === 'owner') return t;
  if (user.role === 'mill' && user.mill_id === t.mill_id) return t;
  if (user.role === 'driver' && user.trip_id === t.id) return t;
  fail(403, 'Not your trip');
}
app.post('/api/orders/:id/trips', auth('owner', 'mill'), wrap((req) => {
  const o = get('SELECT * FROM orders WHERE id=?', req.params.id) || fail(404, 'Order not found');
  orderAccess(req.user, o);
  if (['placed', 'rejected', 'cancelled', 'closed'].includes(o.status)) fail(400, o.status === 'placed' ? 'Accept the order before assigning a truck' : 'This order is closed');
  if (o.pickup_lat == null) fail(400, 'Set the pickup location first');
  const b = req.body || {};
  if (phoneKey(b.driver_phone).length !== 10) fail(400, "Enter the driver's 10-digit phone number");
  let code; do { code = tripCode(); } while (get('SELECT 1 FROM trips WHERE code=?', code));
  const id = insert('trips', { order_id: o.id, code, driver_name: b.driver_name, driver_phone: phoneKey(b.driver_phone), truck_no: String(b.truck_no || '').toUpperCase(), qty_qtl: num(b.qty_qtl) ?? o.qty_qtl }, ['order_id', 'code', 'driver_name', 'driver_phone', 'truck_no', 'qty_qtl']);
  logEvent(o.id, id, 'assigned', `Truck ${String(b.truck_no || '').toUpperCase() || ''} assigned — driver ${b.driver_name || ''} (${phoneKey(b.driver_phone)})`);
  recomputeOrder(o.id);
  return { id, code };
}));
app.get('/api/trips', auth('owner', 'mill'), wrap((req) => {
  const scope = req.query.scope === 'all' ? '' : `AND t.status IN (${ACTIVE.map((s) => `'${s}'`).join(',')})`;
  const millWhere = req.user.role === 'mill' ? 'AND o.mill_id=?' : '';
  return all(`SELECT t.*, o.code AS order_code, o.variety, o.required_by, o.delivery_name, o.delivery_lat, o.delivery_lng, o.pickup_lat, o.pickup_lng, m.name AS mill_name
    FROM trips t JOIN orders o ON o.id=t.order_id JOIN mills m ON m.id=o.mill_id WHERE 1=1 ${scope} ${millWhere} ORDER BY t.id DESC LIMIT 300`,
  ...(req.user.role === 'mill' ? [req.user.mill_id] : [])).map(tripView);
}));
app.get('/api/trips/:id', auth(), wrap((req) => {
  const t = tripAccess(req.user, req.params.id);
  const view = tripView(t);
  view.path = all('SELECT lat, lng, at, speed FROM pings WHERE trip_id=? ORDER BY at DESC LIMIT 800', t.id).reverse();
  view.mill = get('SELECT name, phone, city FROM mills WHERE id=?', t.mill_id);
  view.owner = get("SELECT name, phone, business FROM users WHERE role='owner'");
  if (req.user.role === 'driver') view.pod_photo = undefined;
  return view;
}));
app.get('/api/trips/:id/pod', auth('owner', 'mill'), wrap((req) => {
  const t = tripAccess(req.user, req.params.id);
  return { pod_photo: get('SELECT pod_photo FROM trips WHERE id=?', t.id).pod_photo };
}));
app.get('/api/driver/trip', auth('driver'), wrap((req) => ({ trip_id: req.user.trip_id })));

app.post('/api/trips/:id/ping', auth('driver'), wrap((req) => {
  const t = tripAccess(req.user, req.params.id);
  if (!MOVING.includes(t.status) && t.status !== 'arrived') return { ignored: true };
  const points = (Array.isArray(req.body?.points) ? req.body.points : [req.body]).slice(-200)
    .map((p) => ({ lat: Number(p.lat), lng: Number(p.lng), speed: num(p.speed), accuracy: num(p.accuracy), at: p.at && !isNaN(Date.parse(p.at)) ? new Date(p.at).toISOString() : now() }))
    .filter((p) => Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0))
    .filter((p) => Date.parse(p.at) <= Date.now() + 60e3);
  if (!points.length) fail(400, 'No valid GPS points');
  for (const p of points) run('INSERT INTO pings (trip_id, lat, lng, speed, accuracy, at) VALUES (?,?,?,?,?,?)', t.id, p.lat, p.lng, p.speed, p.accuracy, p.at);
  const latest = points.reduce((a, p) => (p.at > a.at ? p : a));
  if (!t.last_ping_at || latest.at >= t.last_ping_at) {
    run('UPDATE trips SET last_lat=?, last_lng=?, last_speed=?, last_ping_at=? WHERE id=?', latest.lat, latest.lng, latest.speed, latest.at, t.id);
  }
  // Auto-arrive within 300 m of the delivery point.
  if (t.delivery_lat != null && MOVING.includes(t.status) && km(latest.lat, latest.lng, t.delivery_lat, t.delivery_lng) < 0.3) {
    run("UPDATE trips SET status='arrived' WHERE id=?", t.id);
    logEvent(t.order_id, t.id, 'arrived', `Truck ${t.truck_no || ''} reached the delivery location`);
    recomputeOrder(t.order_id);
  }
  return { saved: points.length };
}));

const TRIP_STATUS_TEXT = { picked_up: 'Rice loaded — trip started', in_transit: 'Back on the road', delayed: 'Delay reported', arrived: 'Reached delivery location', delivered: 'Delivered' };
app.post('/api/trips/:id/status', auth(), wrap((req) => {
  const t = tripAccess(req.user, req.params.id);
  const { status, reason, pod_photo, received_qtl } = req.body || {};
  const next = { assigned: ['picked_up'], picked_up: ['in_transit', 'delayed', 'arrived', 'delivered'], in_transit: ['delayed', 'arrived', 'delivered'], delayed: ['in_transit', 'arrived', 'delivered'], arrived: ['delivered', 'in_transit'] };
  if (!(next[t.status] || []).includes(status)) fail(400, `Cannot go from ${t.status} to ${status}`);
  if (status === 'delivered' && req.user.role === 'mill') fail(403, 'Only Barkat or the driver can confirm delivery');
  if (pod_photo && !String(pod_photo).startsWith('data:image/')) fail(400, 'Proof must be a photo');
  const patch = { status, delay_reason: status === 'delayed' ? String(reason || 'Delay').slice(0, 200) : null };
  if (status === 'picked_up') patch.started_at = now();
  if (status === 'delivered') { patch.delivered_at = now(); patch.pod_photo = pod_photo || null; patch.received_qtl = num(received_qtl); }
  update('trips', t.id, patch, ['status', 'delay_reason', 'started_at', 'delivered_at', 'pod_photo', 'received_qtl']);
  const who = req.user.role === 'driver' ? `Driver ${t.driver_name || ''}`.trim() : req.user.role === 'mill' ? req.user.mill_name : 'Barkat';
  logEvent(t.order_id, t.id, status, `${TRIP_STATUS_TEXT[status]}${status === 'delayed' ? `: ${patch.delay_reason}` : ''}${status === 'delivered' && received_qtl ? ` (${received_qtl} qtl received)` : ''} · ${who} · ${t.truck_no || ''}`);
  if (status === 'delayed' || status === 'delivered') {
    run('INSERT INTO messages (thread, sender_role, sender_name, body) VALUES (?, ?, ?, ?)', `trip:${t.id}`, 'system', 'Barkat Connect', status === 'delayed' ? `⚠️ ${who} reported a delay: ${patch.delay_reason}` : `✅ Delivered${received_qtl ? ` — ${received_qtl} qtl received` : ''}`);
  }
  recomputeOrder(t.order_id);
}));

// ---------- dashboard ----------
app.get('/api/dashboard', auth('owner'), wrap(() => {
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const trips = all(`SELECT t.*, o.code AS order_code, o.variety, o.required_by, o.delivery_name, o.delivery_lat, o.delivery_lng, m.name AS mill_name
    FROM trips t JOIN orders o ON o.id=t.order_id JOIN mills m ON m.id=o.mill_id WHERE t.status IN (${ACTIVE.map((s) => `'${s}'`).join(',')})`).map(tripView);
  const money = get(`SELECT COALESCE(SUM(total),0) AS billed, COALESCE(SUM(paid_amount),0) AS paid FROM orders WHERE status NOT IN ('cancelled','rejected','placed')`);
  return {
    open_orders: get(`SELECT COUNT(*) AS n FROM orders WHERE status IN ('placed','accepted','dispatched','in_transit','part_delivered')`).n,
    awaiting_mill: get(`SELECT COUNT(*) AS n FROM orders WHERE status='placed'`).n,
    trucks_moving: trips.filter((t) => MOVING.includes(t.status) || t.status === 'arrived').length,
    trucks_problem: trips.filter((t) => t.health !== 'ok').length,
    delivered_qtl_month: get(`SELECT COALESCE(SUM(COALESCE(received_qtl, qty_qtl)),0) AS q FROM trips WHERE status='delivered' AND delivered_at>=?`, monthStart.toISOString()).q,
    due_amount: Math.max(0, money.billed - money.paid),
    mills: get('SELECT COUNT(*) AS n FROM mills').n,
    new_samples: get(`SELECT COUNT(*) AS n FROM samples WHERE owner_decision='pending' AND status='available'`).n,
    unread: get(`SELECT COUNT(*) AS n FROM messages WHERE sender_role!='owner' AND read_by_owner=0 AND thread LIKE 'mill:%'`).n,
    upcoming_calls: all(`SELECT c.*, m.name AS mill_name FROM calls c JOIN mills m ON m.id=c.mill_id WHERE c.status IN ('requested','confirmed') AND c.scheduled_at>=? ORDER BY c.scheduled_at LIMIT 5`, new Date(Date.now() - 60 * 60e3).toISOString()),
    trips,
    recent_events: all(`SELECT e.*, o.code FROM events e LEFT JOIN orders o ON o.id=e.order_id ORDER BY e.id DESC LIMIT 12`),
    export_pipeline: all(`SELECT status, COUNT(*) AS n, COALESCE(SUM(qty_mt),0) AS mt FROM export_deals GROUP BY status`),
  };
}));

// ---------- export ----------
const EXPORT_FIELDS = ['buyer', 'country', 'port', 'contact', 'variety', 'qty_mt', 'incoterm', 'price_usd_mt', 'containers', 'status', 'docs', 'etd', 'eta', 'container_no', 'vessel', 'notes'];
const prepDeal = (b) => {
  ['qty_mt', 'price_usd_mt', 'containers'].forEach((k) => { if (k in b) b[k] = num(b[k]); });
  if (b.docs && typeof b.docs === 'object') b.docs = JSON.stringify(b.docs);
  return b;
};
const parseDeal = (d) => { let docs = {}; try { docs = JSON.parse(d.docs || '{}'); } catch {} return { ...d, docs }; };
app.get('/api/export/deals', auth('owner'), wrap(() => all('SELECT * FROM export_deals ORDER BY id DESC').map(parseDeal)));
app.post('/api/export/deals', auth('owner'), wrap((req) => {
  const b = prepDeal({ ...req.body });
  if (!b.buyer) fail(400, 'Buyer name is required');
  return { id: insert('export_deals', b, EXPORT_FIELDS) };
}));
app.put('/api/export/deals/:id', auth('owner'), wrap((req) => { update('export_deals', req.params.id, prepDeal({ ...req.body }), EXPORT_FIELDS); }));
app.delete('/api/export/deals/:id', auth('owner'), wrap((req) => { run('DELETE FROM export_deals WHERE id=?', req.params.id); }));

// ---------- static ----------
const pub = path.join(import.meta.dirname, '..', 'public');
app.use(express.static(pub, { extensions: ['html'], setHeaders: (res, p) => { if (p.endsWith('.js') || p.endsWith('.css') || p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.sendFile(path.join(pub, 'index.html')));

const PORT = Number(process.env.PORT || 4321);
app.listen(PORT, () => console.log(`Barkat Connect running on http://localhost:${PORT}`));

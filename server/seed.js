// Fills the database with realistic demo data (or wipes it with --empty).
// Usage: npm run demo   |   npm run reset
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = path.join(process.env.DATA_DIR || path.join(import.meta.dirname, '..', 'data'), 'barkat.db');
for (const f of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) fs.rmSync(f, { force: true });
const { run, insert, hashPin } = await import('./db.js');

if (process.argv.includes('--empty')) {
  console.log('Database wiped. Open the app to create the owner account.');
  process.exit(0);
}

const iso = (minsAgo) => new Date(Date.now() - minsAgo * 60e3).toISOString();
const day = (offset) => { const d = new Date(Date.now() + offset * 864e5); return d.toISOString().slice(0, 10); };

const ownerId = insert('users', { role: 'owner', name: 'Papa', phone: '9000000001', pin_hash: hashPin('1234'), business: 'Barkat Rice' }, ['role', 'name', 'phone', 'pin_hash', 'business']);
const millUser = insert('users', { role: 'mill', name: 'Ramesh Agrawal', phone: '9000000002', pin_hash: hashPin('1234'), business: 'Gondia Kolam Mills' }, ['role', 'name', 'phone', 'pin_hash', 'business']);

const W = insert('warehouses', { name: 'Barkat Godown — Bhiwandi', address: 'Bhiwandi, Thane, Maharashtra', lat: 19.2813, lng: 73.0483 }, ['name', 'address', 'lat', 'lng']);
insert('warehouses', { name: 'Barkat Retail Store', address: 'Thane West, Maharashtra', lat: 19.2183, lng: 72.9781 }, ['name', 'address', 'lat', 'lng']);

const MF = ['user_id', 'name', 'contact_name', 'phone', 'city', 'state', 'address', 'lat', 'lng', 'capacity_tpd', 'varieties', 'certifications', 'about', 'verified', 'rating'];
const mills = {
  gondia: insert('mills', { user_id: millUser, name: 'Gondia Kolam Mills', contact_name: 'Ramesh Agrawal', phone: '9000000002', city: 'Gondia', state: 'Maharashtra', address: 'MIDC Area, Gondia', lat: 21.4602, lng: 80.192, capacity_tpd: 120, varieties: 'Kolam, Wada Kolam, HMT, Jai Shriram', certifications: 'FSSAI, ISO 22000', about: 'Third-generation miller. Sortex-cleaned Kolam with low broken. 6 trucks on contract.', verified: 1, rating: 4.6 }, MF),
  raipur: insert('mills', { name: 'Shree Annapurna Rice Mill', contact_name: 'Sunil Sahu', phone: '9000000003', city: 'Raipur', state: 'Chhattisgarh', address: 'Urla Industrial Area, Raipur', lat: 21.2514, lng: 81.6296, capacity_tpd: 200, varieties: 'Dubraj, Swarna, Mahamaya, HMT', certifications: 'FSSAI', about: 'Large parboiling and raw rice unit. Good for bulk Swarna and fragrant Dubraj.', verified: 1, rating: 4.2 }, MF),
  karnal: insert('mills', { name: 'Karnal Basmati Agro', contact_name: 'Harpreet Singh', phone: '9000000004', city: 'Karnal', state: 'Haryana', address: 'GT Road, Karnal', lat: 29.6857, lng: 76.9905, capacity_tpd: 300, varieties: '1121 Basmati, 1509 Basmati, Pusa Basmati, Sharbati', certifications: 'FSSAI, APEDA RCMC, BRCGS, Halal', about: 'Export-grade basmati with aged stock (12–24 months). Already ships to the Gulf.', verified: 1, rating: 4.8 }, MF),
  kakinada: insert('mills', { name: 'Godavari Rice Industries', contact_name: 'K. Venkat Rao', phone: '9000000005', city: 'Kakinada', state: 'Andhra Pradesh', address: 'Port Road, Kakinada', lat: 16.9891, lng: 82.2475, capacity_tpd: 250, varieties: 'Sona Masoori, BPT 5204, IR64 Parboiled', certifications: 'FSSAI, APEDA RCMC', about: 'Near Kakinada port — strong for non-basmati export to Africa.', verified: 0, rating: 4.0 }, MF),
  bardhaman: insert('mills', { name: 'Bardhaman Gobindobhog Mills', contact_name: 'Subhash Ghosh', phone: '9000000006', city: 'Bardhaman', state: 'West Bengal', address: 'GT Road, Bardhaman', lat: 23.2324, lng: 87.8615, capacity_tpd: 80, varieties: 'Gobindobhog, Miniket, Ratna', certifications: 'FSSAI, GI-tag Gobindobhog', about: 'Small-batch aromatic Gobindobhog. Premium retail packs.', verified: 0, rating: null }, MF),
};

const SF = ['mill_id', 'variety', 'grade', 'crop_year', 'process', 'grain_length_mm', 'broken_pct', 'moisture_pct', 'purity_pct', 'chalky_pct', 'color', 'aroma', 'price_per_qtl', 'moq_qtl', 'available_qtl', 'notes', 'owner_rating', 'owner_decision', 'owner_notes'];
const s = {
  kolam: insert('samples', { mill_id: mills.gondia, variety: 'Wada Kolam', grade: 'Premium Sortex', crop_year: '2025–26', process: 'Raw, steam-aged', grain_length_mm: 5.2, broken_pct: 3, moisture_pct: 12.5, purity_pct: 98, chalky_pct: 2, color: 'Bright white', aroma: 'Mild', price_per_qtl: 5400, moq_qtl: 50, available_qtl: 1800, notes: 'Same lot as last Diwali order.', owner_rating: 5, owner_decision: 'shortlist', owner_notes: 'Best Kolam this season. Cooks soft.' }, SF),
  hmt: insert('samples', { mill_id: mills.gondia, variety: 'HMT', grade: 'Standard', crop_year: '2025–26', process: 'Raw', grain_length_mm: 5.0, broken_pct: 6, moisture_pct: 13, purity_pct: 96, chalky_pct: 4, color: 'White', aroma: 'None', price_per_qtl: 4100, moq_qtl: 100, available_qtl: 3000 }, SF),
  dubraj: insert('samples', { mill_id: mills.raipur, variety: 'Dubraj', grade: 'Aromatic A', crop_year: '2025–26', process: 'Raw', grain_length_mm: 5.6, broken_pct: 5, moisture_pct: 12.8, purity_pct: 97, chalky_pct: 3, color: 'Creamy white', aroma: 'Strong', price_per_qtl: 6200, moq_qtl: 25, available_qtl: 600, owner_rating: 4, owner_decision: 'shortlist' }, SF),
  swarna: insert('samples', { mill_id: mills.raipur, variety: 'Swarna', grade: 'Parboiled', crop_year: '2025–26', process: 'Parboiled', grain_length_mm: 5.3, broken_pct: 5, moisture_pct: 13, purity_pct: 97, color: 'Golden', aroma: 'None', price_per_qtl: 3600, moq_qtl: 200, available_qtl: 8000 }, SF),
  b1121: insert('samples', { mill_id: mills.karnal, variety: '1121 Basmati', grade: 'Steam, Extra Long', crop_year: '2024–25 (aged)', process: 'Steam', grain_length_mm: 8.35, broken_pct: 1, moisture_pct: 11.5, purity_pct: 99, chalky_pct: 1, color: 'Creamy', aroma: 'Strong', price_per_qtl: 9800, moq_qtl: 50, available_qtl: 5000, notes: 'Export lot. Lab report available on request.' }, SF),
  b1509: insert('samples', { mill_id: mills.karnal, variety: '1509 Basmati', grade: 'Golden Sella', crop_year: '2025–26', process: 'Parboiled (Sella)', grain_length_mm: 8.2, broken_pct: 2, moisture_pct: 12, purity_pct: 98, color: 'Golden', aroma: 'Medium', price_per_qtl: 8400, moq_qtl: 50, available_qtl: 4000, owner_decision: 'pending' }, SF),
  sona: insert('samples', { mill_id: mills.kakinada, variety: 'Sona Masoori', grade: 'Premium', crop_year: '2025–26', process: 'Raw, aged 6 months', grain_length_mm: 5.0, broken_pct: 4, moisture_pct: 12.5, purity_pct: 97, color: 'White', aroma: 'Mild', price_per_qtl: 5000, moq_qtl: 100, available_qtl: 6000 }, SF),
  ir64: insert('samples', { mill_id: mills.kakinada, variety: 'IR64 Parboiled', grade: '5% broken', crop_year: '2025–26', process: 'Parboiled', grain_length_mm: 6.0, broken_pct: 5, moisture_pct: 13, purity_pct: 96, color: 'Golden', aroma: 'None', price_per_qtl: 3300, moq_qtl: 500, available_qtl: 20000, notes: 'Container loading at Kakinada port possible.' }, SF),
  gobindo: insert('samples', { mill_id: mills.bardhaman, variety: 'Gobindobhog', grade: 'GI Premium', crop_year: '2025–26', process: 'Raw', grain_length_mm: 3.8, broken_pct: 3, moisture_pct: 12, purity_pct: 98, color: 'White', aroma: 'Strong', price_per_qtl: 9000, moq_qtl: 10, available_qtl: 300 }, SF),
};

const OF = ['code', 'mill_id', 'sample_id', 'variety', 'qty_qtl', 'bag_kg', 'price_per_qtl', 'total', 'delivery_name', 'delivery_address', 'delivery_lat', 'delivery_lng', 'pickup_address', 'pickup_lat', 'pickup_lng', 'required_by', 'status', 'paid_amount', 'created_at'];
const dest = { delivery_name: 'Barkat Godown — Bhiwandi', delivery_address: 'Bhiwandi, Thane, Maharashtra', delivery_lat: 19.2813, delivery_lng: 73.0483 };
const ev = (order_id, trip_id, kind, text, at) => run('INSERT INTO events (order_id,trip_id,kind,text,at) VALUES (?,?,?,?,?)', order_id, trip_id, kind, text, at);
const TF = ['order_id', 'code', 'driver_name', 'driver_phone', 'truck_no', 'qty_qtl', 'status', 'started_at', 'delivered_at', 'last_lat', 'last_lng', 'last_speed', 'last_ping_at', 'delay_reason', 'received_qtl'];

function drive(tripId, from, to, startMin, endMin, frac0, frac1, stopForMin = 0) {
  // Write pings every 4 minutes along a gently wiggling line from `from` toward `to`.
  let last;
  const steps = Math.floor((startMin - endMin) / 4);
  for (let i = 0; i <= steps; i++) {
    const f = frac0 + (frac1 - frac0) * (i / steps);
    const wig = Math.sin(f * 40) * 0.04;
    last = { lat: from[0] + (to[0] - from[0]) * f + wig, lng: from[1] + (to[1] - from[1]) * f - wig, at: iso(startMin - i * 4) };
    run('INSERT INTO pings (trip_id, lat, lng, speed, accuracy, at) VALUES (?,?,?,?,?,?)', tripId, last.lat, last.lng, 11 + Math.random() * 5, 12, last.at);
  }
  for (let m = stopForMin; m >= 0; m -= 4) {
    last = { ...last, at: iso(m) };
    run('INSERT INTO pings (trip_id, lat, lng, speed, accuracy, at) VALUES (?,?,?,?,?,?)', tripId, last.lat + Math.random() * 1e-4, last.lng, 0, 15, last.at);
  }
  return last;
}

// 1) Kolam order — truck on the highway, healthy.
const o1 = insert('orders', { code: 'BK-260001', mill_id: mills.gondia, sample_id: s.kolam, variety: 'Wada Kolam · Premium Sortex', qty_qtl: 250, bag_kg: 25, price_per_qtl: 5400, total: 1350000, ...dest, pickup_address: 'MIDC Area, Gondia', pickup_lat: 21.4602, pickup_lng: 80.192, required_by: day(2), status: 'in_transit', paid_amount: 500000, created_at: iso(60 * 50) }, OF);
const t1 = insert('trips', { order_id: o1, code: '246810', driver_name: 'Raju Yadav', driver_phone: '9800000001', truck_no: 'MH35 AJ 4521', qty_qtl: 250, status: 'in_transit', started_at: iso(60 * 9) }, TF);
const p1 = drive(t1, [21.4602, 80.192], [19.2813, 73.0483], 60 * 9, 2, 0, 0.42);
run('UPDATE trips SET last_lat=?, last_lng=?, last_speed=?, last_ping_at=? WHERE id=?', p1.lat, p1.lng, 13, p1.at, t1);
run('INSERT INTO payments (order_id, amount, method, note, at) VALUES (?,?,?,?,?)', o1, 500000, 'RTGS', 'Advance 37%', iso(60 * 48));
ev(o1, null, 'placed', 'Order BK-260001 placed: 250 qtl Wada Kolam', iso(60 * 50));
ev(o1, null, 'accepted', 'Gondia Kolam Mills marked the order accepted', iso(60 * 47));
ev(o1, t1, 'assigned', 'Truck MH35 AJ 4521 assigned — driver Raju Yadav (9800000001)', iso(60 * 12));
ev(o1, t1, 'picked_up', 'Rice loaded — trip started · Driver Raju Yadav · MH35 AJ 4521', iso(60 * 9));

// 2) Swarna order — truck stopped, driver reported a delay.
const o2 = insert('orders', { code: 'BK-260002', mill_id: mills.raipur, sample_id: s.swarna, variety: 'Swarna · Parboiled', qty_qtl: 400, bag_kg: 50, price_per_qtl: 3600, total: 1440000, ...dest, pickup_address: 'Urla Industrial Area, Raipur', pickup_lat: 21.2514, pickup_lng: 81.6296, required_by: day(1), status: 'in_transit', paid_amount: 0, created_at: iso(60 * 70) }, OF);
const t2 = insert('trips', { order_id: o2, code: '135790', driver_name: 'Mohan Lal', driver_phone: '9800000002', truck_no: 'CG04 MK 7788', qty_qtl: 200, status: 'delayed', started_at: iso(60 * 6), delay_reason: 'Tyre puncture near Durg' }, TF);
const p2 = drive(t2, [21.2514, 81.6296], [19.2813, 73.0483], 60 * 6, 70, 0, 0.09, 64);
run('UPDATE trips SET last_lat=?, last_lng=?, last_speed=0, last_ping_at=? WHERE id=?', p2.lat, p2.lng, p2.at, t2);
const t2b = insert('trips', { order_id: o2, code: '975310', driver_name: 'Imran Khan', driver_phone: '9800000003', truck_no: 'CG04 PL 1290', qty_qtl: 200, status: 'assigned' }, TF);
ev(o2, null, 'placed', 'Order BK-260002 placed: 400 qtl Swarna', iso(60 * 70));
ev(o2, null, 'accepted', 'Shree Annapurna Rice Mill marked the order accepted', iso(60 * 66));
ev(o2, t2, 'picked_up', 'Rice loaded — trip started · Driver Mohan Lal · CG04 MK 7788', iso(60 * 6));
ev(o2, t2, 'delayed', 'Delay reported: Tyre puncture near Durg · Driver Mohan Lal · CG04 MK 7788', iso(68));
ev(o2, t2b, 'assigned', 'Truck CG04 PL 1290 assigned — driver Imran Khan (9800000003)', iso(40));
run("INSERT INTO messages (thread, sender_role, sender_name, body, created_at) VALUES (?, 'system', 'Barkat Connect', ?, ?)", `trip:${t2}`, '⚠️ Driver Mohan Lal reported a delay: Tyre puncture near Durg', iso(68));
run("INSERT INTO messages (thread, sender_role, sender_name, body, created_at) VALUES (?, 'owner', 'Papa', ?, ?)", `trip:${t2}`, 'Kitna time lagega? Call me when fixed.', iso(55));
run("INSERT INTO messages (thread, sender_role, sender_name, body, created_at) VALUES (?, 'driver', 'Mohan Lal', ?, ?)", `trip:${t2}`, 'Mechanic aa raha hai, 1 ghanta', iso(50));

// 3) Basmati order — waiting for the mill to accept.
const o3 = insert('orders', { code: 'BK-260003', mill_id: mills.karnal, sample_id: s.b1121, variety: '1121 Basmati · Steam, Extra Long', qty_qtl: 100, bag_kg: 25, price_per_qtl: 9800, total: 980000, ...dest, pickup_address: 'GT Road, Karnal', pickup_lat: 29.6857, pickup_lng: 76.9905, required_by: day(8), status: 'placed', paid_amount: 0, created_at: iso(90) }, OF);
ev(o3, null, 'placed', 'Order BK-260003 placed: 100 qtl 1121 Basmati', iso(90));

// 4) Sona Masoori — delivered last week, part-paid.
const o4 = insert('orders', { code: 'BK-250098', mill_id: mills.kakinada, sample_id: s.sona, variety: 'Sona Masoori · Premium', qty_qtl: 300, bag_kg: 25, price_per_qtl: 5000, total: 1500000, ...dest, pickup_address: 'Port Road, Kakinada', pickup_lat: 16.9891, pickup_lng: 82.2475, required_by: day(-6), status: 'delivered', paid_amount: 1000000, created_at: iso(60 * 24 * 12) }, OF);
const t4 = insert('trips', { order_id: o4, code: '864200', driver_name: 'Suresh Babu', driver_phone: '9800000004', truck_no: 'AP05 TX 3321', qty_qtl: 300, status: 'delivered', started_at: iso(60 * 24 * 9), delivered_at: iso(60 * 24 * 7), received_qtl: 298, last_lat: 19.2813, last_lng: 73.0483, last_ping_at: iso(60 * 24 * 7) }, TF);
run('INSERT INTO payments (order_id, amount, method, note, at) VALUES (?,?,?,?,?)', o4, 1000000, 'Cheque', 'Part payment', iso(60 * 24 * 5));
ev(o4, t4, 'delivered', 'Delivered (298 qtl received) · Barkat · AP05 TX 3321', iso(60 * 24 * 7));

// Messages with mills
const msg = (mill, role, name, body, minsAgo, read = 1) => run('INSERT INTO messages (thread, sender_role, sender_name, body, created_at, read_by_owner) VALUES (?,?,?,?,?,?)', `mill:${mill}`, role, name, body, iso(minsAgo), read);
msg(mills.karnal, 'owner', 'Papa', 'Need 100 qtl 1121 steam for retail packs. Can you send a lab report?', 200);
msg(mills.karnal, 'mill', 'Karnal Basmati Agro', 'Ji, report attached with sample courier. Aged stock, 8.35 mm average.', 150, 0);
msg(mills.kakinada, 'mill', 'Godavari Rice Industries', 'We can load 20 ft containers at Kakinada if you take export orders. IR64 5% available.', 30, 0);
msg(mills.gondia, 'mill', 'Gondia Kolam Mills', 'Truck left at 6 am, Raju driver. Bilty sent on WhatsApp.', 60 * 9);

// Video calls
const room = () => `BarkatConnect-${Math.random().toString(16).slice(2, 14)}`;
const tomorrow11 = new Date(); tomorrow11.setDate(tomorrow11.getDate() + 1); tomorrow11.setHours(11, 0, 0, 0);
const dayAfter4 = new Date(); dayAfter4.setDate(dayAfter4.getDate() + 2); dayAfter4.setHours(16, 30, 0, 0);
insert('calls', { mill_id: mills.karnal, sample_id: s.b1509, scheduled_at: tomorrow11.toISOString(), topic: 'Show 1509 Sella lot and godown', room: room(), status: 'confirmed', requested_by: 'owner' }, ['mill_id', 'sample_id', 'scheduled_at', 'topic', 'room', 'status', 'requested_by']);
insert('calls', { mill_id: mills.bardhaman, sample_id: s.gobindo, scheduled_at: dayAfter4.toISOString(), topic: 'Gobindobhog for premium 1 kg packs', room: room(), status: 'requested', requested_by: 'mill' }, ['mill_id', 'sample_id', 'scheduled_at', 'topic', 'room', 'status', 'requested_by']);

// Export pipeline
const EF = ['buyer', 'country', 'port', 'contact', 'variety', 'qty_mt', 'incoterm', 'price_usd_mt', 'containers', 'status', 'docs', 'etd', 'eta', 'notes'];
insert('export_deals', { buyer: 'Al Noor Foodstuff Trading (demo)', country: 'United Arab Emirates', port: 'Jebel Ali', contact: 'Purchase manager', variety: '1121 Basmati Steam', qty_mt: 50, incoterm: 'CIF', price_usd_mt: 1180, containers: 2, status: 'negotiation', docs: JSON.stringify({ iec: true, rcmc: true }), notes: 'Wants Barkat brand on 5 kg and 10 kg bags. Asked for samples by courier.' }, EF);
insert('export_deals', { buyer: 'Golfe Distribution SARL (demo)', country: 'Benin', port: 'Cotonou', contact: 'Agent via Kakinada mill', variety: 'IR64 Parboiled 5%', qty_mt: 500, incoterm: 'FOB', price_usd_mt: 405, containers: 20, status: 'contract', docs: JSON.stringify({ iec: true, rcmc: true, rcac: true, contract: true, lc: true }), etd: day(20), notes: 'LC received. Register contract with APEDA before loading.' }, EF);
insert('export_deals', { buyer: 'Gulf Star Supermarkets (demo)', country: 'Saudi Arabia', port: 'Jeddah', variety: 'Sona Masoori', qty_mt: 25, incoterm: 'CIF', price_usd_mt: 720, containers: 1, status: 'inquiry', notes: 'Met at trade fair.' }, EF);

console.log('Demo data loaded.');
console.log('  Owner login : 9000000001 / PIN 1234');
console.log('  Mill login  : 9000000002 / PIN 1234 (Gondia Kolam Mills)');
console.log('  Driver trip : code 246810, phone 9800000001');

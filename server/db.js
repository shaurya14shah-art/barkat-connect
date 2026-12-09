import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const dir = process.env.DATA_DIR || path.join(import.meta.dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });
export const DB_PATH = path.join(dir, 'barkat.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('owner','mill')),
  name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, pin_hash TEXT NOT NULL,
  business TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, role TEXT NOT NULL, user_id INTEGER, trip_id INTEGER,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS mills (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL, contact_name TEXT, phone TEXT, email TEXT,
  city TEXT, state TEXT, address TEXT, lat REAL, lng REAL,
  capacity_tpd REAL, varieties TEXT, certifications TEXT, about TEXT,
  verified INTEGER DEFAULT 0, rating REAL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS samples (
  id INTEGER PRIMARY KEY, mill_id INTEGER NOT NULL REFERENCES mills(id) ON DELETE CASCADE,
  variety TEXT NOT NULL, grade TEXT, crop_year TEXT, process TEXT,
  grain_length_mm REAL, broken_pct REAL, moisture_pct REAL, purity_pct REAL,
  chalky_pct REAL, color TEXT, aroma TEXT,
  price_per_qtl REAL, moq_qtl REAL, available_qtl REAL,
  photos TEXT DEFAULT '[]', notes TEXT, status TEXT DEFAULT 'available',
  owner_rating INTEGER, owner_decision TEXT DEFAULT 'pending', owner_notes TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY, thread TEXT NOT NULL, sender_role TEXT NOT NULL,
  sender_name TEXT, body TEXT NOT NULL, read_by_owner INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread, id);
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY, mill_id INTEGER NOT NULL REFERENCES mills(id) ON DELETE CASCADE,
  sample_id INTEGER, scheduled_at TEXT NOT NULL, duration_min INTEGER DEFAULT 20,
  topic TEXT, room TEXT NOT NULL, status TEXT DEFAULT 'requested', requested_by TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT, lat REAL, lng REAL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, mill_id INTEGER NOT NULL REFERENCES mills(id),
  sample_id INTEGER, variety TEXT, qty_qtl REAL NOT NULL, bag_kg REAL DEFAULT 25,
  price_per_qtl REAL, total REAL,
  delivery_name TEXT, delivery_address TEXT, delivery_lat REAL, delivery_lng REAL,
  pickup_address TEXT, pickup_lat REAL, pickup_lng REAL,
  required_by TEXT, status TEXT DEFAULT 'placed', notes TEXT, paid_amount REAL DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE, driver_name TEXT, driver_phone TEXT NOT NULL, truck_no TEXT,
  qty_qtl REAL, status TEXT DEFAULT 'assigned', started_at TEXT, delivered_at TEXT,
  last_lat REAL, last_lng REAL, last_speed REAL, last_ping_at TEXT,
  delay_reason TEXT, pod_photo TEXT, received_qtl REAL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS pings (
  id INTEGER PRIMARY KEY, trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  lat REAL NOT NULL, lng REAL NOT NULL, speed REAL, accuracy REAL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS pings_trip ON pings(trip_id, at);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, order_id INTEGER, trip_id INTEGER, kind TEXT, text TEXT,
  at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS events_order ON events(order_id, id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  amount REAL NOT NULL, method TEXT, note TEXT,
  at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS export_deals (
  id INTEGER PRIMARY KEY, buyer TEXT NOT NULL, country TEXT, port TEXT, contact TEXT,
  variety TEXT, qty_mt REAL, incoterm TEXT DEFAULT 'FOB', price_usd_mt REAL,
  containers INTEGER, status TEXT DEFAULT 'inquiry', docs TEXT DEFAULT '{}',
  etd TEXT, eta TEXT, container_no TEXT, vessel TEXT, notes TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`);

const clean = (v) => (v === undefined ? null : v);
export const all = (sql, ...p) => db.prepare(sql).all(...p.map(clean));
export const get = (sql, ...p) => db.prepare(sql).get(...p.map(clean));
export const run = (sql, ...p) => db.prepare(sql).run(...p.map(clean));

/** Insert only whitelisted keys that are present on obj. */
export function insert(table, obj, allowed) {
  const keys = allowed.filter((k) => obj[k] !== undefined);
  const sql = `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
  return Number(run(sql, ...keys.map((k) => obj[k])).lastInsertRowid);
}
export function update(table, id, obj, allowed) {
  const keys = allowed.filter((k) => obj[k] !== undefined);
  if (!keys.length) return 0;
  const sql = `UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=?`;
  return Number(run(sql, ...keys.map((k) => obj[k]), id).changes);
}

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(String(pin), salt, 32).toString('hex')}`;
}
export function checkPin(pin, stored) {
  const [salt, hash] = String(stored).split(':');
  const test = crypto.scryptSync(String(pin), salt, 32);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}
export const newToken = () => crypto.randomBytes(32).toString('hex');
export const tripCode = () => String(crypto.randomInt(100000, 1000000));
export const now = () => new Date().toISOString();

# Barkat Connect

Rice sourcing, orders and live truck tracking for **Barkat Rice**: from mill to godown.

| Who | What they do in the app |
|---|---|
| **Barkat (owner)** | Browse mills, review samples with photos and quality numbers, compare them, book video calls, place orders with the delivery pin, track every truck live, chat with drivers, record payments, run the export desk. |
| **Mill** | Registers with phone + PIN, pins the mill gate, uploads samples, accepts orders, sets the pickup address, assigns a truck and driver, and sends the driver the trip link on WhatsApp. |
| **Driver** | Nothing to install and no account needed. Opens the link, types their phone number, taps **Start**. They get Google Maps directions to the godown, share GPS, report delays with one tap, message Barkat, and finish with a photo of the bilty or weighbridge slip. Hindi and English. |

## Run it

Needs Node 22.5 or newer (it uses the built-in SQLite).

```bash
npm install
npm run demo     # optional: load demo mills, samples, trucks and export deals
npm start        # http://localhost:4321
```

Demo logins (after `npm run demo`):
- Owner: `9000000001`, PIN `1234`
- Mill (Gondia Kolam Mills): `9000000002`, PIN `1234`
- Driver: open `/#/drive`, trip code `246810`, phone `9800000001`

`npm run reset` wipes everything. The first person to open the app then creates the owner account.

## Put it online (needed for phones)

Phones only share GPS with **HTTPS** sites, so the drivers' phones need it hosted. Any Node host with a persistent disk works (Render, Railway, Fly.io, or a small VPS with Caddy):

- Start command: `npm start`; set `PORT` if the host requires it.
- Set `DATA_DIR` to the persistent disk path (the database is `barkat.db` in that folder). Back up that file daily.
- Open the site on Papa's phone and tap **Add to Home Screen**. It installs like an app.

## How tracking works

- The driver's browser sends a GPS point every ~20 s, or sooner after moving 200 m. With no network, points queue on the phone and upload later, so the route has no gaps.
- The server flags a truck when **GPS is silent for 20+ min**, it has **stood still for 40+ min**, the driver **reports a delay**, or the **ETA is past the due date**.
- The truck is marked **arrived** automatically within 300 m of the delivery pin.
- The screen stays awake (Wake Lock) while the trip page is open. **Limitation:** a web page can't track once the phone is locked or the browser is closed. For guaranteed background tracking, see the native-app item in [docs/STRATEGY.md](docs/STRATEGY.md).

## Outside services (all free, no keys)

| Service | Used for | Before scaling |
|---|---|---|
| OpenStreetMap tiles | Maps | Switch to a paid tile provider |
| OSRM public router | Road route and distance on maps | Self-host OSRM or use a paid routing API |
| Nominatim | Place search in the location picker | Rate-limited to 1 request/s; self-host or pay |
| Jitsi Meet (meet.jit.si) | Video calls | Fine for now; self-host Jitsi or switch to a paid video API for branding |

## Code map

- `server/index.js`: Express API with auth (phone + PIN, scrypt-hashed, rate-limited), mills, samples, chat, calls, orders, trips/GPS, dashboard and export.
- `server/db.js`: SQLite schema and helpers.
- `server/seed.js`: demo data.
- `public/js/`: no-build frontend (ES modules + Leaflet). `views/owner.js`, `views/mill.js`, `views/driver.js`, `views/export.js`, with shared pieces in `components.js`.

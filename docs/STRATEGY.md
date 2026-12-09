# Barkat Connect: from family tool to B2B SaaS, and into exports

## 1. What exists today (v1)

One business (Barkat) and its mills and drivers:
- **Sourcing:** mill directory with a map, samples with photos and quality specs (length, broken, moisture, purity, chalky), star ratings, a shortlist, side-by-side comparison, physical-sample requests, and video calls (Jitsi links).
- **Ordering:** order from a sample. Barkat pins the delivery point; the mill pins the pickup gate, accepts, and assigns trucks. An order can be split across several trucks. Payments and due amounts are tracked.
- **Tracking:** the driver needs only a link and a trip code. The app shows a live map, ETA, offline GPS buffering, automatic flags (silent GPS, standing still, late, driver-reported delay), auto-arrival at the godown, two-way chat, and a proof-of-delivery photo.
- **Export desk:** deal pipeline, a 14-item paperwork checklist (IEC, RCMC, RCAC, phyto…), and an FOB/CFR/CIF price calculator.

## 2. Turning it into a B2B SaaS

### Who pays
**Traders and brand owners** like Barkat, who buy from processors and move goods by truck. India has tens of thousands of them in rice, plus the same workflow in **pulses (dal), spices, sugar, flour (atta) and edible oil**. Mills and drivers use it free: every paying trader brings in their own mills and drivers. That is the growth loop.

### Pricing (start simple)
| Plan | For | Price idea |
|---|---|---|
| Starter | 1 godown, ≤ 30 trips/month | ₹1,999 / month |
| Business | Several godowns, unlimited trips, staff logins | ₹4,999 / month |
| Export add-on | Buyer portal, document generation | +₹2,999 / month |
| Pay-per-trip | Occasional users | ₹49 per tracked trip |

### What to build next (in order)
1. **Multi-tenant accounts:** an `organisation` table, staff roles (owner, purchase manager, godown in-charge), and mills that can supply several traders.
2. **WhatsApp alerts** through the WhatsApp Business API: new order, truck started, delay, delivered. In India this matters more than in-app notifications.
3. **Background tracking that can't be switched off:**
   - an Android wrapper (Capacitor) with a background location service, for drivers who keep the app;
   - **SIM/telecom consent-based tracking** (driver approves once by SMS; no app needed);
   - **FASTag toll crossings and Vahan vehicle data through ULIP**, the government's Unified Logistics Interface Platform. This works even when the driver's phone is off.
4. **GST e-way bill and invoice** generated from the order. **Tally export** for payments.
5. **Quality from a photo:** estimate broken % and chalkiness from the sample photo, so mills can't oversell a lot.
6. **Transporter ratings:** on-time % per mill, per transporter and per route, from real GPS history. Nobody else has this data.
7. **Rate board:** daily mill prices by variety and region, built from samples and orders. Later this can become a paid market-intelligence product.

### Moat
The tracking and quality history. After a year it shows which mill ships on time, which lot matched its sample, and which route is slow in monsoon. That is hard to copy and makes the app sticky.

### Going to production
- Postgres instead of SQLite once there is more than one business; daily backups.
- OTP login by SMS (keep PINs as the fallback).
- **DPDP Act 2023:** get driver consent before collecting location, stop tracking at delivery (already done), and delete GPS history after a set period, for example 180 days.
- A paid map/routing provider and a self-hosted video server once usage grows.

### Go-to-market
1. Barkat's own mills and transporters (pilot: 3 months, real orders).
2. Each mill supplies 5–20 other traders. Give mills a "share your catalog" link that brings those traders in.
3. Rice-cluster roadshows: Karnal, Raipur, Kakinada, Gondia, Bardhaman. Also APMC trader associations.
4. Case study: "delays cut by X%, N hours of phone calls saved per week."

## 3. Expanding Barkat into exports

### Phase 0: paperwork (1–2 months)
IEC → APEDA RCMC → FSSAI central licence → AD code with the bank → **trademark "Barkat"** (class 30) in India, then in target countries. Since Sept 2025, non-basmati contracts must also be **registered with APEDA (RCAC)** before shipping.

### Phase 1: low-risk first shipments
- **Merchant export with a partner mill** that already exports (port-side, with APEDA registration and lab tests). Barkat brands, sells and manages; the mill processes and loads. The app already filters mills by APEDA certification.
- **Nepal by road:** short cycle and familiar trucking (the tracking works as is).
- **Small Gulf orders** of branded 5–10 kg bags for Indian-diaspora grocers. Use LC or advance payment, and **ECGC cover** against buyer default.

### Phase 2: scale
- Trade fairs (Gulfood Dubai in February) and APEDA buyer-seller meets.
- **West Africa** (Benin, Togo, Senegal, Côte d'Ivoire): parboiled 5% broken in 25–50 kg bags. High volume, thin margin, and the calculator matters most here.
- **Gulf basmati** (1121/1509, steam and sella): higher margin, and brand-led.

### Export features to add to the app
1. **Buyer portal:** overseas buyers see the Barkat catalog, ask for quotes, and track their container.
2. **Document generator:** commercial invoice, packing list and proforma as PDFs, from the deal.
3. **Container tracking** using shipping-line or aggregator APIs (container number already stored).
4. **Mill-to-port truck tracking:** already works; set the container freight station as the delivery pin.
5. **FX and LC reminders:** LC expiry, shipment-date deadlines, and an exchange-rate alert on open quotes.

### Risks to plan for
- **Policy swings:** India banned non-basmati white rice exports in July 2023 and lifted the ban in late 2024; duties and minimum export prices change often. Have more than one product line (basmati and non-basmati) and more than one market.
- **Residue limits:** the EU, UK and US enforce strict pesticide MRLs (for example tricyclazole in basmati). Buy lab-tested lots only.
- **Payment risk:** never ship on open credit to a new buyer. Use LC, advance payment, or ECGC insurance.

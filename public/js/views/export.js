// Export desk: deal pipeline, shipment document checklist, FOB/CIF price calculator.
import { api, esc, $, $$, inr, fmtDate, toast, toastErr, modal, confirmBox, formData, empty, RICE_VARIETIES } from '../core.js';

const STAGES = [['inquiry', 'Inquiry'], ['negotiation', 'Negotiation'], ['contract', 'Contract signed'], ['production', 'Milling & packing'], ['shipped', 'Shipped'], ['paid', 'Paid'], ['lost', 'Lost']];
export const DOCS = [
  ['iec', 'IEC — Import Export Code (DGFT)', 'once'],
  ['rcmc', 'APEDA RCMC registration', 'once'],
  ['fssai', 'FSSAI licence (central)', 'once'],
  ['contract', 'Sales contract signed with buyer', 'deal'],
  ['rcac', 'Contract registered with APEDA (RCAC)', 'deal'],
  ['lc', 'Letter of credit / advance received', 'deal'],
  ['inspection', 'Pre-shipment quality & weight inspection', 'deal'],
  ['fumigation', 'Fumigation certificate', 'deal'],
  ['phyto', 'Phytosanitary certificate (Plant Quarantine)', 'deal'],
  ['coo', 'Certificate of origin', 'deal'],
  ['invoice', 'Commercial invoice + packing list', 'deal'],
  ['sb', 'Shipping bill filed (ICEGATE)', 'deal'],
  ['bl', 'Bill of lading received', 'deal'],
  ['insurance', 'Marine insurance (CIF only)', 'deal'],
];
const docPct = (d) => { const need = DOCS.filter(([k]) => k !== 'insurance' || d.incoterm === 'CIF'); return Math.round((need.filter(([k]) => d.docs?.[k]).length / need.length) * 100); };

export async function exportDesk(el, params) {
  let tab = params.tab || 'deals';
  el.innerHTML = `<header class="page-head"><div><h1>Export desk</h1><p class="muted">Take Barkat rice abroad: track buyers, paperwork and prices in one place.</p></div><button class="btn primary" data-new>+ New buyer / deal</button></header>
    <div class="tabs">${[['deals', 'Deals'], ['calc', 'Price calculator'], ['guide', 'How to export']].map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div><div class="ex-host"></div>`;
  const host = $('.ex-host', el);
  const show = async () => {
    $$('[data-tab]', el).forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'deals') await deals(host, show);
    if (tab === 'calc') calculator(host);
    if (tab === 'guide') guide(host);
  };
  $$('[data-tab]', el).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; show(); }));
  $('[data-new]', el).onclick = () => dealForm({}, show);
  await show();
}

async function deals(host, reload) {
  const list = await api('/export/deals');
  const active = list.filter((d) => !['paid', 'lost'].includes(d.status));
  const mt = active.reduce((a, d) => a + (d.qty_mt || 0), 0);
  const usd = active.reduce((a, d) => a + (d.qty_mt || 0) * (d.price_usd_mt || 0), 0);
  host.innerHTML = `<div class="grid three kpis small-kpis">
      <div class="kpi"><span>Active deals</span><b>${active.length}</b></div>
      <div class="kpi"><span>Volume in pipeline</span><b>${mt.toLocaleString('en-IN')} <small>MT</small></b><small>${Math.ceil(mt / 25)} containers approx.</small></div>
      <div class="kpi"><span>Pipeline value</span><b>$${Math.round(usd).toLocaleString('en-US')}</b></div></div>
    ${list.length ? `<div class="board">${STAGES.map(([k, l]) => `<div class="col"><h4>${l} <small>${list.filter((d) => d.status === k).length}</small></h4>
      ${list.filter((d) => d.status === k).map((d) => `<button class="card deal" data-deal="${d.id}"><b>${esc(d.buyer)}</b><span class="small muted">🌍 ${esc([d.port, d.country].filter(Boolean).join(', '))}</span>
        <span class="small">${esc(d.variety || '')} · ${d.qty_mt ?? '—'} MT${d.price_usd_mt ? ` · $${d.price_usd_mt}/MT ${esc(d.incoterm)}` : ''}</span>
        <span class="docs-bar" title="Paperwork done"><i style="width:${docPct(d)}%"></i></span><span class="small muted">Papers ${docPct(d)}%${d.etd ? ` · ETD ${fmtDate(d.etd)}` : ''}</span></button>`).join('')}</div>`).join('')}</div>`
      : empty('No export deals yet', 'Add your first buyer inquiry — from a trade fair, an agent, or a website lead.')}`;
  $$('[data-deal]', host).forEach((b) => (b.onclick = () => dealForm(list.find((d) => d.id === +b.dataset.deal), reload)));
}

function dealForm(d = {}, reload) {
  const docs = { ...(d.docs || {}) };
  return modal(d.id ? d.buyer : 'New export deal', (b, close) => {
    b.innerHTML = `<form class="grid-form">
      <label class="span2">Buyer / company *<input name="buyer" required value="${esc(d.buyer || '')}"></label>
      <label>Country<input name="country" value="${esc(d.country || '')}" placeholder="UAE, Saudi Arabia, Benin…"></label>
      <label>Destination port<input name="port" value="${esc(d.port || '')}" placeholder="Jebel Ali, Jeddah, Cotonou…"></label>
      <label>Contact<input name="contact" value="${esc(d.contact || '')}"></label>
      <label>Stage<select name="status">${STAGES.map(([k, l]) => `<option value="${k}" ${d.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Rice<input name="variety" list="ex-var" value="${esc(d.variety || '')}"></label><datalist id="ex-var">${RICE_VARIETIES.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
      <label>Quantity (MT)<input name="qty_mt" type="number" step="any" value="${esc(d.qty_mt ?? '')}"></label>
      <label>Incoterm<select name="incoterm">${['FOB', 'CFR', 'CIF', 'EXW'].map((x) => `<option ${d.incoterm === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label>Price (US$ / MT)<input name="price_usd_mt" type="number" step="any" value="${esc(d.price_usd_mt ?? '')}"></label>
      <label>Containers<input name="containers" type="number" value="${esc(d.containers ?? '')}"></label>
      <label>Ship by (ETD)<input name="etd" type="date" value="${esc(d.etd || '')}"></label>
      <label>Arrives (ETA)<input name="eta" type="date" value="${esc(d.eta || '')}"></label>
      <label>Container no.<input name="container_no" value="${esc(d.container_no || '')}"></label>
      <label>Vessel / line<input name="vessel" value="${esc(d.vessel || '')}"></label>
      <fieldset class="span2"><legend>Paperwork checklist</legend><div class="checklist">${DOCS.map(([k, l]) => `<label class="check"><input type="checkbox" data-doc="${k}" ${docs[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <label class="span2">Notes<textarea name="notes" rows="3">${esc(d.notes || '')}</textarea></label>
      <div class="span2 row between">${d.id ? '<button type="button" class="btn ghost danger" data-del>Delete</button>' : '<span></span>'}<div class="row"><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Save</button></div></div></form>`;
    $$('[data-doc]', b).forEach((c) => (c.onchange = () => (docs[c.dataset.doc] = c.checked)));
    $('[data-cancel]', b).onclick = () => close();
    $('[data-del]', b) && ($('[data-del]', b).onclick = async () => { if (await confirmBox('Delete deal?', 'This cannot be undone.', 'Delete')) { await api(`/export/deals/${d.id}`, { method: 'DELETE' }); close(); reload(); } });
    $('form', b).onsubmit = async (e) => {
      e.preventDefault();
      const f = formData(e.target); Object.keys(f).forEach((k) => k.startsWith('doc') && delete f[k]);
      const body = { ...f, docs };
      try { if (d.id) await api(`/export/deals/${d.id}`, { method: 'PUT', body }); else await api('/export/deals', { method: 'POST', body }); toast('Saved'); close(); reload(); } catch (er) { toastErr(er); }
    };
  }, { wide: true });
}

function calculator(host) {
  const saved = (() => { try { return JSON.parse(localStorage.getItem('bk_calc') || '{}'); } catch { return {}; } })();
  const F = [
    ['mill', 'Rice price from mill (₹/qtl)', 5000], ['pack', 'Bags & packing (₹/qtl)', 120], ['inland', 'Truck to port (₹/qtl)', 180],
    ['port', 'Port, CHA, docs, inspection (₹/container)', 45000], ['mtc', 'MT per 20 ft container', 25], ['duty', 'Export duty (%)', 0],
    ['fx', 'Exchange rate (₹ per US$)', 84], ['freight', 'Ocean freight (US$/container)', 900], ['ins', 'Insurance (% of value)', 0.3], ['margin', 'Your margin (%)', 8],
  ];
  host.innerHTML = `<div class="grid two"><form class="card grid-form calc">${F.map(([k, l, v]) => `<label>${l}<input type="number" step="any" name="${k}" value="${saved[k] ?? v}"></label>`).join('')}
    <p class="span2 small muted">Change any number — prices update instantly. Check freight and the exchange rate on the day you quote.</p></form>
    <section class="card calc-out"></section></div>`;
  const out = $('.calc-out', host);
  const calc = () => {
    const v = Object.fromEntries(F.map(([k]) => [k, +$(`[name=${k}]`, host).value || 0]));
    try { localStorage.setItem('bk_calc', JSON.stringify(v)); } catch {}
    const perMtInr = (v.mill + v.pack + v.inland) * 10 + (v.mtc ? v.port / v.mtc : 0);
    const costUsd = perMtInr / (v.fx || 1);
    const fob = costUsd * (1 + v.duty / 100) * (1 + v.margin / 100);
    const cfr = fob + (v.mtc ? v.freight / v.mtc : 0);
    const cif = cfr / (1 - (1.1 * v.ins) / 100);
    const profitPerCont = (fob - costUsd * (1 + v.duty / 100)) * v.mtc;
    out.innerHTML = `<h3>Quote per metric tonne</h3>
      <div class="quote"><span>Your cost at port</span><b>$${costUsd.toFixed(0)}</b><small>${inr(perMtInr)} / MT</small></div>
      <div class="quote main"><span>FOB price</span><b>$${fob.toFixed(0)}</b><small>buyer arranges ship</small></div>
      <div class="quote"><span>CFR price</span><b>$${cfr.toFixed(0)}</b><small>you pay freight</small></div>
      <div class="quote"><span>CIF price</span><b>$${cif.toFixed(0)}</b><small>freight + insurance</small></div>
      <p class="small">Profit per container ≈ <b>$${Math.round(profitPerCont).toLocaleString('en-US')}</b> (${inr(profitPerCont * v.fx)}). One container ≈ ${v.mtc} MT = ${v.mtc * 10} qtl = ${Math.round((v.mtc * 1000) / 25)} bags of 25 kg.</p>`;
  };
  $$('input', host).forEach((i) => (i.oninput = calc));
  calc();
}

function guide(host) {
  host.innerHTML = `<div class="grid two guide">
    <section class="card"><h3>1 · One-time registrations</h3><ol>
      <li><b>IEC</b> from DGFT — the basic licence to export.</li>
      <li><b>APEDA RCMC</b> — rice exporters must register with APEDA (apply on the DGFT portal).</li>
      <li><b>FSSAI central licence</b> for export, plus GST and a current account with an AD-code bank.</li>
      <li>Trademark <b>"Barkat"</b> in India first, then in key markets (Gulf, Africa) before printing export bags.</li></ol></section>
    <section class="card"><h3>2 · For every deal</h3><ol>
      <li>Sign the sales contract and <b>register it with APEDA</b> (RCAC). Since Sept 2025 this is required for non-basmati too.</li>
      <li>Get payment security: LC from the buyer's bank, or advance.</li>
      <li>Pre-shipment inspection, fumigation, and <b>phytosanitary certificate</b> from Plant Quarantine.</li>
      <li>Certificate of origin, invoice, packing list, shipping bill on ICEGATE, then the bill of lading.</li></ol>
      <p class="small muted">Rules change often. Check apeda.gov.in and the destination country's import rules before each new market.</p></section>
    <section class="card"><h3>Where Indian rice sells</h3><ul>
      <li><b>Gulf (Saudi, UAE, Iraq, Kuwait, Oman):</b> 1121 / 1509 basmati, steam and sella. Branded 5–10 kg bags.</li>
      <li><b>West Africa (Benin, Togo, Senegal, Côte d'Ivoire, Guinea):</b> parboiled non-basmati, 5% broken, 25–50 kg bags. Price-driven.</li>
      <li><b>Neighbours (Nepal, Bangladesh):</b> by truck through land ports — the easiest first export.</li>
      <li><b>Indian diaspora (UK, US, Canada, Australia):</b> Sona Masoori, Kolam, Ponni through ethnic grocers. Strict pesticide limits.</li></ul></section>
    <section class="card"><h3>How this app helps</h3><ul>
      <li>Find export-ready mills: filter mills by <b>APEDA</b> certification and port-side location.</li>
      <li>Ask mills for lab reports by video call before you quote.</li>
      <li>Truck tracking works for the mill-to-port leg too — set the port's container yard as the delivery pin.</li>
      <li>Use the calculator to quote FOB / CIF fast, and the checklist so no paper is missed.</li></ul></section></div>`;
}

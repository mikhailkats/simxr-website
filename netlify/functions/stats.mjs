// SIM XR — private report of the visit counter (see hit.mjs).
//
//   /.netlify/functions/stats?k=<STATS_KEY>            last 30 days, HTML
//   /.netlify/functions/stats?k=<STATS_KEY>&days=7     another range (1–365)
//   /.netlify/functions/stats?k=<STATS_KEY>&format=json
//
// STATS_KEY is a Netlify env var (Site settings → Environment), not in the
// repo. Without it, or with another key, the answer is 404.
//
// A finished day is summed once into agg/<day> and its salt is deleted;
// today is summed live from the raw events on every request.

import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";

function same(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function dayList(n) {
  const out = [];
  const now = Date.now();
  for (let i = 0; i < n; i++) out.push(new Date(now - i * 86400000).toISOString().slice(0, 10));
  return out;
}

async function readDay(store, day) {
  const { blobs } = await store.list({ prefix: `ev/${day}/` });
  const evs = [];
  for (let i = 0; i < blobs.length; i += 25) {
    const part = await Promise.all(blobs.slice(i, i + 25).map((b) => store.get(b.key, { type: "json" })));
    evs.push(...part.filter(Boolean));
  }
  return evs;
}

function sumDay(day, evs) {
  const inc = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; };
  const visitors = new Set();
  const a = { day, pv: 0, uv: 0, pages: {}, refs: {}, countries: {}, devices: {}, sources: {}, hosts: {} };
  const seenCountry = new Set();
  for (const e of evs) {
    a.pv++;
    visitors.add(e.v);
    inc(a.pages, e.p);
    inc(a.refs, e.r);
    inc(a.sources, e.s);
    inc(a.hosts, e.h);
    if (!seenCountry.has(e.v)) { seenCountry.add(e.v); inc(a.countries, e.c || "??"); inc(a.devices, e.d); }
  }
  a.uv = visitors.size;
  return a;
}

async function dayAgg(store, day, today) {
  if (day !== today) {
    const cached = await store.get(`agg/${day}`, { type: "json" });
    if (cached) return cached;
  }
  const agg = sumDay(day, await readDay(store, day));
  if (day !== today) {
    await store.setJSON(`agg/${day}`, agg);
    await store.delete(`salt/${day}`);
  }
  return agg;
}

function merge(list, field) {
  const out = {};
  for (const a of list) for (const [k, v] of Object.entries(a[field] || {})) out[k] = (out[k] || 0) + v;
  return Object.entries(out).sort((x, y) => y[1] - x[1]);
}

function table(title, rows, unit) {
  if (!rows.length) return `<section><h2>${esc(title)}</h2><p class="none">None yet.</p></section>`;
  const max = rows[0][1];
  return `<section><h2>${esc(title)}</h2><table>${rows.slice(0, 20).map(([k, v]) =>
    `<tr><td>${esc(k)}</td><td class="n">${v}</td><td class="bar"><i style="width:${Math.max(2, Math.round((v / max) * 100))}%"></i></td></tr>`).join("")}</table>${unit ? `<p class="unit">${esc(unit)}</p>` : ""}</section>`;
}

export default async (req) => {
  const url = new URL(req.url);
  const key = process.env.STATS_KEY ?? "";
  if (!key || !same(url.searchParams.get("k") ?? "", key)) {
    return new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
  }

  const n = Math.min(365, Math.max(1, parseInt(url.searchParams.get("days") || "30", 10) || 30));
  const store = getStore("visits");
  const today = new Date().toISOString().slice(0, 10);
  const days = dayList(n);
  const aggs = [];
  for (let i = 0; i < days.length; i += 10) {
    aggs.push(...(await Promise.all(days.slice(i, i + 10).map((d) => dayAgg(store, d, today)))));
  }

  const totals = { pv: aggs.reduce((s, a) => s + a.pv, 0), uvDays: aggs.reduce((s, a) => s + a.uv, 0) };

  if (url.searchParams.get("format") === "json") {
    return Response.json({ days: n, totals, perDay: aggs.map(({ day, pv, uv }) => ({ day, pv, uv })),
      pages: merge(aggs, "pages"), refs: merge(aggs, "refs"), countries: merge(aggs, "countries"),
      devices: merge(aggs, "devices"), sources: merge(aggs, "sources"), hosts: merge(aggs, "hosts") },
      { headers: { "cache-control": "no-store" } });
  }

  const maxPv = Math.max(1, ...aggs.map((a) => a.pv));
  const daily = `<section><h2>By day</h2><table>${aggs.map((a) =>
    `<tr><td>${a.day}</td><td class="n">${a.uv}</td><td class="n dim">${a.pv}</td><td class="bar"><i style="width:${Math.round((a.pv / maxPv) * 100)}%"></i></td></tr>`).join("")}</table><p class="unit">visitors · page views</p></section>`;

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>SIM XR — visits</title>
<style>
body{margin:0;background:#E7E6E1;color:#191A1D;font:15px/1.45 -apple-system,system-ui,sans-serif}
main{max-width:880px;margin:0 auto;padding:32px 20px 60px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#54565A;margin:0 0 8px}
.lead{color:#54565A;margin:0 0 24px}.kpis{display:flex;gap:32px;margin:0 0 28px;flex-wrap:wrap}
.kpi b{display:block;font-size:40px;color:#17596B;line-height:1}.kpi span{font-size:12px;color:#54565A;text-transform:uppercase;letter-spacing:.1em}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:28px}@media(max-width:700px){.grid{grid-template-columns:1fr}}
section{border-top:1px solid #C6C4BC;padding-top:12px}table{width:100%;border-collapse:collapse}
td{padding:3px 6px 3px 0;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px}
td.n{text-align:right;width:44px;font-variant-numeric:tabular-nums}.dim{color:#54565A}
td.bar{width:40%}td.bar i{display:block;height:8px;background:#17596B}
.none,.unit{color:#54565A;font-size:12px;margin:6px 0 0}
</style></head><body><main>
<h1>Visits</h1><p class="lead">Last ${n} days, simxr.tech and simxr.app. Real browsers only; bots are not counted. A visitor is counted once per day.</p>
<div class="kpis"><div class="kpi"><b>${totals.uvDays}</b><span>visitors (sum of days)</span></div><div class="kpi"><b>${totals.pv}</b><span>page views</span></div></div>
<div class="grid">
${daily}
<div>
${table("Pages", merge(aggs, "pages"), "page views")}
${table("Where they came from", merge(aggs, "refs"), "page views; direct visits not listed")}
</div>
${table("Countries", merge(aggs, "countries"), "visitors")}
${table("Devices", merge(aggs, "devices"), "visitors")}
${table("Campaigns (utm_source)", merge(aggs, "sources"), "page views")}
${table("Site", merge(aggs, "hosts"), "page views")}
</div></main></body></html>`;

  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
};

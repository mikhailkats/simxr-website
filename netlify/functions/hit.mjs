// SIM XR — our own visit counter, no third-party service and no cookies.
//
// Every page loads /a.js, which sends one beacon per page view to this
// function. A beacon is stored as one small blob in the Netlify Blobs store
// "visits", under ev/<day>/<time>-<random>. The stats function reads them.
//
// What is stored per view: day, time, host, path, the referring site's host
// (not the full URL), country code, device class, utm_source, and a visitor
// hash. No IP address, no full user agent, no cookie.
//
// The visitor hash is sha256(daily salt + IP + user agent), cut to 16 hex
// characters. The salt is random, kept in the store under salt/<day>, and
// deleted by the stats function once the day is over, so a hash cannot be
// traced back to an IP and the same person counts as a new visitor each day
// (the same method Plausible uses).

import { getStore } from "@netlify/blobs";
import { createHash, randomBytes } from "node:crypto";

const HOSTS = new Set(["simxr.tech", "www.simxr.tech", "simxr.app", "www.simxr.app"]);
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python|httpclient|go-http|java\/|facebookexternalhit|embedly|vercel|netlify/i;

const clip = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
}

async function saltFor(store, day) {
  const key = `salt/${day}`;
  const have = await store.get(key);
  if (have) return have;
  const fresh = randomBytes(16).toString("hex");
  await store.set(key, fresh, { onlyIfNew: true });
  return (await store.get(key)) || fresh;
}

export default async (req, context) => {
  const ok = new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (req.method !== "POST") return ok;

  const ua = req.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua)) return ok;

  let body;
  try { body = JSON.parse(await req.text()); } catch { return ok; }

  let page;
  try { page = new URL(clip(body.u, 500)); } catch { return ok; }
  const host = page.hostname.toLowerCase();
  if (!HOSTS.has(host)) return ok;

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const store = getStore("visits");

  const salt = await saltFor(store, day);
  const ip = context.ip || req.headers.get("x-nf-client-connection-ip") || "";
  const vid = createHash("sha256").update(salt + ip + ua).digest("hex").slice(0, 16);

  const ref = hostOf(clip(body.r, 500));
  const ev = {
    t: now.toISOString(),
    h: host.replace(/^www\./, ""),
    p: clip(page.pathname, 200) || "/",
    r: ref && !HOSTS.has(ref) && !HOSTS.has("www." + ref) ? ref : "",
    c: context.geo?.country?.code || "",
    d: /mobi|android|iphone|ipad/i.test(ua) ? "mobile" : "desktop",
    s: clip(page.searchParams.get("utm_source") || "", 60),
    v: vid,
  };

  const key = `ev/${day}/${now.getTime()}-${randomBytes(4).toString("hex")}`;
  await store.setJSON(key, ev);
  return ok;
};

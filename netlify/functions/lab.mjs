// SIM XR — entry to an internal lab scene from the dashboard.
//
// A lab scene is served from a lab box, not from the operator fleet, and its
// address is not public. The dashboard shows the lab card only in a browser
// that was opened once with `?lab=<code>`; the card links here with that
// code, and this function redirects to the current address of the scene.
//
// Netlify env vars (Site settings → Environment), none of them in the repo:
//   LAB_PASS       the code
//   LAB_MOLMO_URL  the current address of the scene page, with its own key
// With either unset, or with another code, the answer is 404.

import { timingSafeEqual } from "node:crypto";

function same(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export default async (req) => {
  const given = new URL(req.url).searchParams.get("p") ?? "";
  const pass = process.env.LAB_PASS ?? "";
  const target = process.env.LAB_MOLMO_URL ?? "";
  if (!pass || !target || !same(given, pass)) {
    return new Response("Not available.", { status: 404, headers: { "cache-control": "no-store" } });
  }
  return new Response(null, { status: 302, headers: { location: target, "cache-control": "no-store" } });
};

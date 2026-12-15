// SIM XR visit counter: one beacon per page view to our own Netlify function.
// No cookies. Open any page once with ?notrack=1 to stop counting this
// browser (?notrack=0 to count it again).
(function () {
  try {
    var q = new URLSearchParams(location.search);
    if (q.has("notrack")) {
      if (q.get("notrack") === "0") localStorage.removeItem("simxr_notrack");
      else localStorage.setItem("simxr_notrack", "1");
    }
    if (localStorage.getItem("simxr_notrack") || navigator.webdriver) return;
    if (!/(^|\.)simxr\.(tech|app)$/.test(location.hostname)) return;
  } catch (e) { return; }

  var last = "";
  function send() {
    var u = location.href.split("#")[0];
    if (u === last) return;
    var r = last || document.referrer;
    last = u;
    var body = JSON.stringify({ u: u, r: r });
    try {
      if (!(navigator.sendBeacon && navigator.sendBeacon("/.netlify/functions/hit", body))) {
        fetch("/.netlify/functions/hit", { method: "POST", body: body, keepalive: true });
      }
    } catch (e) {}
  }

  // The home page is a single-page app: count route changes too.
  var push = history.pushState;
  history.pushState = function () { var x = push.apply(this, arguments); setTimeout(send, 0); return x; };
  addEventListener("popstate", function () { setTimeout(send, 0); });
  send();
})();

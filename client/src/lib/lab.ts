// SIM XR — internal lab scenes on the dashboard.
//
// A browser opened once with `?lab=<code>` remembers the code and shows the
// lab card; `?lab=off` forgets it. The code is checked on the server
// (netlify/functions/lab.mjs), which also holds the address of the scene, so
// nothing here is a secret.

const KEY = "simxr_lab";

export function labCode(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const given = params.get("lab");
    if (given !== null) {
      if (given === "" || given === "off") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, given);
      params.delete("lab");
      const query = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
    }
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function labUrl(code: string): string {
  return `/.netlify/functions/lab?p=${encodeURIComponent(code)}`;
}

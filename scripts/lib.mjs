export const BASE = process.env.BASE || "http://localhost:3100";
export class Device {
  constructor(name) { this.name = name; this.cookie = ""; }
  async req(path, body, opts = {}) {
    const headers = { "content-type": "text/plain", ...(this.cookie ? { cookie: this.cookie } : {}), ...(opts.headers || {}) };
    const t0 = performance.now();
    const res = await fetch(BASE + path, { method: body === undefined ? "GET" : "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get("set-cookie");
    if (sc) { const kv = sc.split(";")[0]; this.cookie = kv.endsWith("=") ? "" : kv; }
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, json, ms: performance.now() - t0 };
  }
  me() { return this.req("/api/auth/me").then(r => r.json.user); }
  mp(body) { return this.req("/api/mp", body, { headers: { "sec-fetch-site": "same-origin" } }); }
}
let fails = 0;
export function check(name, cond, extra = "") { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  -> " + extra : ""}`); }
export const failed = () => fails;
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

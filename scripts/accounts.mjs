import { Device, check, failed, BASE } from "./lib.mjs";
const tag = Math.random().toString(36).slice(2, 7);
const A = new Device("laptop"), B = new Device("phone"), C = new Device("tablet");
const ga = await A.me(), gb = await B.me();
check("two devices get distinct guest identities", ga.guest && gb.guest && ga.id !== gb.id, `${ga.username} / ${gb.username}`);
check("guest identity is stable across requests", (await A.me()).id === ga.id);

let r = await A.req("/api/auth/register", { username: "ab", email: "x@y.zz", password: "12345678" });
check("rejects short username", r.status === 400, r.json.error);
r = await A.req("/api/auth/register", { username: "Hero" + tag, email: `hero${tag}@example.com`, password: "short" });
check("rejects short password", r.status === 400, r.json.error);
r = await A.req("/api/auth/register", { username: "Hero" + tag, email: `Hero${tag}@Example.com`, password: "correct horse" });
check("register upgrades guest in place", r.status === 200 && r.json.user.id === ga.id && !r.json.user.guest, JSON.stringify(r.json.user));
check("session survives (/me returns account)", (await A.me()).username === "Hero" + tag);

r = await B.req("/api/auth/register", { username: "hero" + tag, email: `other${tag}@example.com`, password: "correct horse" });
check("username unique (case-insensitive)", r.status === 409, r.json.error);
r = await B.req("/api/auth/register", { username: "Other" + tag, email: `HERO${tag}@example.com`, password: "correct horse" });
check("email unique (case-insensitive)", r.status === 409, r.json.error);
r = await B.req("/api/auth/register", { username: gb.username, email: `own${tag}@example.com`, password: "correct horse" });
check("guest may keep own random name when registering", r.status === 200 && r.json.user.username === gb.username, r.json.error);
r = await A.req("/api/auth/register", { username: "Again" + tag, email: `again${tag}@example.com`, password: "correct horse" });
check("signed-in account cannot re-register", r.status === 409, r.json.error);

r = await C.req("/api/auth/login", { email: `hero${tag}@example.com`, password: "wrong password" });
check("wrong password rejected", r.status === 401, r.json.error);
r = await C.req("/api/auth/login", { email: `nobody${tag}@example.com`, password: "whatever12" });
check("unknown email gives same error", r.status === 401 && r.json.error === "WRONG EMAIL OR PASSWORD");
r = await C.req("/api/auth/login", { email: `hero${tag}@example.com`, password: "correct horse" });
check("login from another device works (case-insensitive email)", r.status === 200 && r.json.user.id === ga.id, r.json.error);
check("device C now sees the account", (await C.me()).id === ga.id);
check("device A still signed in (multi-device)", (await A.me()).id === ga.id);

// guest progress merges on login
const D = new Device("console");
const gd = await D.me();
await (async () => { const { Pool } = await import("pg"); const p = new Pool({ connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/app_db" }); await p.query("update players set kills=5, deaths=2 where id=$1", [gd.id]); await p.end(); })();
r = await D.req("/api/auth/login", { email: `hero${tag}@example.com`, password: "correct horse" });
check("guest stats merged into account on login", r.json.user.kills === 5 && r.json.user.deaths === 2, JSON.stringify(r.json.user));

// cross-origin protection
r = await C.req("/api/auth/login", { email: `hero${tag}@example.com`, password: "correct horse" }, { headers: { "sec-fetch-site": "cross-site" } });
check("cross-site POST blocked (CSRF)", r.status === 403);
r = await C.req("/api/auth/logout", {}, { headers: { origin: "https://evil.example", host: "localhost:3100" } });
check("foreign Origin blocked", r.status === 403);

// logout invalidates only that device
r = await C.req("/api/auth/logout", {});
check("logout ok", r.status === 200);
const c2 = await C.me();
check("after logout device gets a fresh guest", c2.guest && c2.id !== ga.id);
check("other device still signed in after logout elsewhere", (await A.me()).id === ga.id);

// lockout
const L = new Device("attacker");
let last;
for (let i = 0; i < 9; i++) last = await L.req("/api/auth/login", { email: `own${tag}@example.com`, password: "bad-guess-" + i });
check("brute force locks the account", last.status === 429, last.json.error);
r = await L.req("/api/auth/login", { email: `own${tag}@example.com`, password: "correct horse" });
check("locked account rejects even the right password", r.status === 429);

r = await fetch(BASE + "/api/auth/me", { headers: { cookie: "smashdown_session=" + "a".repeat(64) } });
check("forged session cookie gets a new guest, not access", (await r.json()).user.guest === true);
console.log(failed() ? `\n${failed()} FAILED` : "\nALL ACCOUNT CHECKS PASSED");

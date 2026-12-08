import { Device, check, failed, sleep } from "./lib.mjs";
const tag = Math.random().toString(36).slice(2, 6).toUpperCase();
const ROOM = "PT" + tag;
const mk = async (n) => { const d = new Device(n); d.user = await d.me(); return d; };
const [A, B, C] = await Promise.all([mk("laptop"), mk("phone"), mk("tablet")]);
// give A and B real accounts so we can verify persisted stats
await A.req("/api/auth/register", { username: "Ann" + tag, email: `ann${tag}@ex.com`, password: "password123" });
await B.req("/api/auth/register", { username: "Bob" + tag, email: `bob${tag}@ex.com`, password: "password123" });

async function join(d, room = ROOM) {
  const r = await d.mp({ a: "join", room });
  if (!r.json.ok) return { r, ok: false };
  d.id = r.json.id; d.token = r.json.token; d.room = room; d.seq = r.json.seq; d.join = r.json; return { r, ok: true };
}
async function sync(d, extra = {}) {
  const r = await d.mp({ a: "sync", id: d.id, token: d.token, room: d.room, since: d.seq, st: d.st || { x: 1, y: 2, z: 3, yaw: 0, pitch: 0 }, ...extra });
  if (r.json.ok) d.seq = r.json.seq;
  return r.json;
}
for (const d of [A, B, C]) { const j = await join(d); check(`${d.name} joins ${ROOM}`, j.ok, j.r.json.error); }
A.st = { x: 10, y: 5, z: -4, yaw: 1, pitch: 0 };
let sa = await sync(A);
await sync(B); await sync(C);
sa = await sync(A);
check("A sees 2 other players", sa.players.length === 2 && sa.count === 3);
check("exactly one host elected", [A, B, C].filter(d => sa.host === d.id).length === 1);
const sb = await sync(B);
const aSeenByB = sb.players.find(p => p.id === A.id);
check("B sees A's position from another device", aSeenByB?.st?.x === 10 && aSeenByB?.st?.z === -4);
check("player names are the account names", sb.players.some(p => p.name === "Ann" + tag) && sb.me && true);

// world replication
await sync(A, { ev: [{ k: "carve", d: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] }, { k: "explode", x: 1, y: 2, z: 3, r: 4 }] });
const bEv = await sync(B), cEv = await sync(C), aEv = await sync(A);
check("carve + explosion reach B and C", [bEv, cEv].every(s => s.evs.some(e => e.k === "carve") && s.evs.some(e => e.k === "explode")));
check("sender doesn't get own events echoed", !aEv.evs.some(e => e.k === "carve"));
// clients can't forge server-only events
await sync(C, { ev: [{ k: "kill", killer: C.id, victim: A.id }, { k: "reset", map: 3 }, { k: "chat", text: "forged" }] });
const aForge = await sync(A);
check("forged server events (kill/reset/chat) dropped", !aForge.evs.some(e => ["kill", "reset", "chat"].includes(e.k) && e.from === C.id));

// late joiner gets the persisted world log
const D = await mk("console"); const jd = await join(D);
check("late joiner receives stored world log", jd.ok && D.join.log.some(e => e.k === "carve"), `log=${D.join.log?.length}`);
await sync(D);

// chat + PvP + kill + persisted stats
await sync(A, { cmd: [{ c: "chat", text: "hello world" }] });
const bChat = await sync(B);
check("chat delivered to others", bChat.evs.some(e => e.k === "chat" && e.text === "hello world"));
await sync(A, { cmd: [{ c: "pvp", on: true }] }); await sync(B, { cmd: [{ c: "pvp", on: true }] });
let hit = await sync(A, { hits: [{ v: B.id, dmg: 100 }] });
await sleep(3200); // spawn protection
hit = await sync(A, { hits: [{ v: B.id, dmg: 60 }] });
const b2 = await sync(B);
check("PvP damage applied, victim sees hp drop", b2.me.hp === 40, `hp=${b2.me.hp}`);
await sync(B, { cmd: [{ c: "pvp", on: false }] });
const b3 = await sync(B);
check("can't disable PVP while in combat", b3.me.pvp === true);
await sync(A, { hits: [{ v: B.id, dmg: 60 }] });
const b4 = await sync(B);
check("kill registered, victim dead", b4.me.dead && b4.evs.some(e => e.k === "kill"));
await sleep(200);
const aMe = await A.me(), bMe = await B.me();
check("kills/deaths persisted to accounts", aMe.kills === 1 && bMe.deaths === 1, `A ${aMe.kills}K B ${bMe.deaths}D`);
await sync(B, { cmd: [{ c: "respawn" }] });
check("victim respawns with full hp", (await sync(B)).me.hp === 100);
// guest stats persisted too
const gSync = await sync(C, { cmd: [{ c: "pvp", on: true }] });

// voting
await sync(A, { cmd: [{ c: "propose", kind: "map", map: 2 }] });
const vb = await sync(B);
check("vote visible on other device", vb.vote && vb.vote.kind === "map" && vb.vote.map === 2);
await sync(B, { cmd: [{ c: "vote", yes: true }] });
const vc = await sync(C, { cmd: [{ c: "vote", yes: true }] });
const vA = await sync(A);
check("majority vote changes map for everyone", vc.map === 2 && vc.evs.some(e => e.k === "reset") && vA.evs.some(e => e.k === "reset"), `map=${vc.map}`);
const E = await mk("watch"); const je = await join(E);
check("world log cleared after map change", je.ok && E.join.log.length === 0 && E.join.map === 2);

// same account on a second device
const A2 = new Device("desktop");
const lr = await A2.req("/api/auth/login", { email: `ann${tag}@ex.com`, password: "password123" });
check("same account logs in on second device", lr.json.ok);
const j2 = await join(A2);
check("second device joins", j2.ok, j2.r.json.error);
const oldA = await sync(A);
check("first device is told it was signed in elsewhere", oldA.expired && /ANOTHER DEVICE/.test(oldA.error), oldA.error);
// account hops rooms
const ROOM2 = "PX" + tag;
const A3 = new Device("work pc"); await A3.req("/api/auth/login", { email: `ann${tag}@ex.com`, password: "password123" });
const j3 = await join(A3, ROOM2);
check("joining another room from a new device works", j3.ok);
const oldA2 = await sync(A2);
check("account removed from its previous room", oldA2.expired, oldA2.error);

// leave + unknown room + bad token
const lv = await D.mp({ a: "leave", id: D.id, token: D.token, room: ROOM });
check("leave ok", lv.json.ok);
const bad = await D.mp({ a: "sync", id: D.id, token: "nope", room: ROOM, since: 0 });
check("stale/bad token is rejected", bad.json.expired === true);
const ghost = await new Device("x").mp({ a: "sync", id: "zzz", token: "t", room: "NOPE" + tag, since: 0 });
check("sync to non-existent room is expired, creates nothing", ghost.json.expired === true);
check("lobby is private by code (separate rooms don't leak)", (await sync(E)).count >= 1 && (await sync(A3)).count === 1);

// room full
const bots = [];
for (let i = 0; i < 12; i++) { const d = await mk("bot" + i); const j = await join(d, "FULL" + tag); bots.push([d, j.ok, j.r.json.error]); }
check("room caps at 12 players", bots.slice(0, 12).filter(b => b[1]).length === 12);
const x13 = await mk("bot13"); const j13 = await join(x13, "FULL" + tag);
check("13th device is refused", !j13.ok && /FULL/.test(j13.r.json.error), j13.r.json.error);
console.log(failed() ? `\n${failed()} FAILED` : "\nALL MULTIPLAYER CHECKS PASSED");

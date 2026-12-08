import { Device, sleep } from "./lib.mjs";
const N = Number(process.env.BOTS || 12), SECS = Number(process.env.SECS || 12), ROOM = "LOAD" + Math.random().toString(36).slice(2, 6).toUpperCase();
const bots = [];
for (let i = 0; i < N; i++) { const d = new Device("bot" + i); await d.me(); const r = await d.mp({ a: "join", room: ROOM }); if (!r.json.ok) throw new Error(r.json.error); Object.assign(d, { id: r.json.id, token: r.json.token, seq: r.json.seq }); bots.push(d); }
const lat = []; let errors = 0, expired = 0, busy = 0, syncs = 0, evSeen = 0; const stop = Date.now() + SECS * 1000;
await Promise.all(bots.map(async (d, i) => {
  let t = 0;
  while (Date.now() < stop) {
    const t0 = performance.now(); t++;
    const ev = t % 4 === 0 ? [{ k: "carve", d: Array.from({ length: 12 }, () => Array.from({ length: 10 }, () => Math.random() * 100 | 0)) }] : [];
    const r = await d.mp({ a: "sync", id: d.id, token: d.token, room: ROOM, since: d.seq, st: { x: Math.random() * 50, y: 3, z: i, yaw: 0, pitch: 0 }, ev });
    syncs++; lat.push(r.ms);
    if (r.status !== 200 || !r.json?.ok) { errors++; if (r.json?.expired) expired++; if (/BUSY/.test(r.json?.error)) busy++; }
    else { d.seq = r.json.seq; evSeen += r.json.evs.length; }
    await sleep(Math.max(0, 66 - (performance.now() - t0)));
  }
}));
lat.sort((a, b) => a - b); const q = (p) => lat[Math.floor(lat.length * p)]?.toFixed(0);
console.log(`bots=${N} secs=${SECS} syncs=${syncs} (${(syncs / SECS).toFixed(0)}/s) errors=${errors} expired=${expired} busy=${busy}`);
console.log(`latency ms  p50=${q(0.5)} p95=${q(0.95)} p99=${q(0.99)} max=${lat.at(-1).toFixed(0)}   events delivered=${evSeen}`);
const { Pool } = await import("pg"); const p = new Pool({ connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/app_db" });
const { rows } = await p.query("select pg_column_size(state) state_b, pg_column_size(world_log) log_b, jsonb_array_length(state->'events') evs, version from mp_rooms where code=$1", [ROOM]);
console.log("stored room:", rows[0]); await p.end();

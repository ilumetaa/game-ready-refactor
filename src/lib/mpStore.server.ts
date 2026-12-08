import { recordStat } from "./auth.server";
import type { Json, MpUser, RoomState } from "./mpEngine";
import { cleanRoomCode, handleMp } from "./mpEngine";

/**
 * Room state lives in the database (never in server memory) so every server instance and device
 * sees the same room. Each request is a read-modify-write guarded by the room's version number:
 * if another request saved first, the cycle is retried with fresh state.
 */

interface Loaded {
  state: RoomState | null;
  version: number;
  oldEpoch: number;
  oldSeq: number;
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function load(code: string, withLog: boolean, since: number | null): Promise<Loaded> {
  const sb = await db();
  const { data: row, error } = await sb.from("mp_rooms").select(withLog ? "state, version, world_log" : "state, version").eq("code", code).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) return { state: null, version: 0, oldEpoch: 0, oldSeq: 0 };
  const r = row as unknown as { state: RoomState; version: number; world_log?: RoomState["worldLog"] };
  const state = r.state;
  state.worldLog = r.world_log ?? [];
  state.events = [];
  if (since !== null) {
    const ev = await sb.from("mp_events").select("data").eq("code", code).gt("seq", since).order("seq");
    if (ev.error) throw new Error(ev.error.message);
    state.events = (ev.data ?? []).map((e) => e.data as unknown as RoomState["events"][number]);
  }
  return { state, version: Number(r.version), oldEpoch: state.worldEpoch ?? 0, oldSeq: state.seq };
}

async function save(code: string, loaded: Loaded, room: RoomState, fullLogLoaded: boolean): Promise<boolean> {
  const sb = await db();
  let mode: string;
  if (room.players.length === 0) {
    if (!loaded.state) return true;
    mode = "delete";
  } else if (!loaded.state) mode = "insert";
  else if ((room.worldEpoch ?? 0) !== loaded.oldEpoch) mode = "reset";
  else if (!fullLogLoaded && room.worldLog.length > 0) mode = "append";
  else mode = "state";
  const { data, error } = await sb.rpc("sd_mp_save", {
    _code: code,
    _version: loaded.version,
    _mode: mode,
    _state: JSON.parse(JSON.stringify({ ...room, worldLog: [], events: [] })),
    _log: JSON.parse(JSON.stringify(room.worldLog)),
    _events: JSON.parse(JSON.stringify(room.events.filter((event) => event.seq > loaded.oldSeq))),
    _prune: Math.random() < 0.1,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

async function withRetry<T>(fn: () => Promise<{ done: true; value: T } | { done: false }>): Promise<T> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const r = await fn();
    if (r.done) return r.value;
    await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20 * (attempt + 1)));
  }
  throw new Error("Room is busy");
}

async function recordStats(stats: { userId: string; kills: number; deaths: number }[]): Promise<void> {
  for (const stat of stats) {
    try {
      await recordStat(stat.userId, stat.kills, stat.deaths);
    } catch (error) {
      console.error("Could not save player stats", error);
    }
  }
}

/** One account can only be in one room at a time; drop it from any room other than `keepCode`. */
async function removeAccountFromOtherRooms(userId: string, keepCode: string): Promise<void> {
  const sb = await db();
  const { data, error } = await sb.rpc("sd_rooms_with_user", { _keep: keepCode, _user: userId });
  if (error) throw new Error(error.message);
  for (const code of (data ?? []) as string[]) {
    await withRetry(async () => {
      const loaded = await load(code, false, null);
      const room = loaded.state;
      const existing = room?.players.find((player) => player.userId === userId);
      if (!room || !existing) return { done: true, value: undefined };
      room.kicked.push({ id: existing.id, reason: "SIGNED IN FROM ANOTHER DEVICE", at: Date.now() });
      const result = handleMp(room, { a: "leave", id: existing.id, token: existing.token, room: code });
      if (result.room && !(await save(code, loaded, result.room, false))) return { done: false };
      return { done: true, value: undefined };
    });
  }
}

export async function handleStoredMp(body: Json, user?: MpUser | null): Promise<Json> {
  const action = String(body.a ?? "");
  const code = cleanRoomCode(body.room);
  if (action === "join" && user) await removeAccountFromOtherRooms(user.id, code);

  const outcome = await withRetry(async () => {
    const withLog = action === "join";
    const since = action === "sync" ? Math.max(0, Math.floor(Number(body.since) || 0)) : null;
    const loaded = await load(code, withLog, since);
    const result = handleMp(loaded.state, structuredClone(body), user);
    if (!result.room) return { done: true, value: { response: result.response, stats: [] as { userId: string; kills: number; deaths: number }[] } };
    if (result.response.expired || result.response.error === "UNKNOWN ACTION") return { done: true, value: { response: result.response, stats: [] } };
    if (!(await save(code, loaded, result.room, withLog))) return { done: false };
    return { done: true, value: { response: result.response, stats: result.stats } };
  });
  await recordStats(outcome.stats);
  return outcome.response;
}

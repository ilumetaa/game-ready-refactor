import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { MpUser } from "./mpEngine";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;

export const SESSION_COOKIE = "smashdown_session";
const USERNAME_RE = /^[A-Za-z0-9_-]{3,14}$/;
const GUEST_TTL_MS = 14 * 86400000;
const USER_SESSION_TTL_MS = 30 * 86400000;
const TOUCH_INTERVAL_MS = 3600000;
const MAX_FAILED_LOGINS = 8;
const LOCK_MS = 10 * 60000;

const ADJECTIVES = ["Swift", "Brave", "Lucky", "Rusty", "Sneaky", "Mighty", "Jolly", "Fuzzy", "Wild", "Epic", "Salty", "Crazy", "Tiny", "Atomic", "Pixel", "Turbo", "Blazing", "Cosmic", "Dizzy", "Grumpy"];
const NOUNS = ["Fox", "Wolf", "Bear", "Panda", "Tiger", "Otter", "Hawk", "Moose", "Goat", "Shark", "Crab", "Newt", "Toad", "Bison", "Yak", "Lynx", "Rhino", "Gecko", "Robot", "Ninja"];

export interface PlayerRow {
  id: string;
  username: string;
  username_key: string;
  is_guest: boolean;
  email: string | null;
  email_key: string | null;
  password_hash: string | null;
  kills: number;
  deaths: number;
  failed_logins: number;
  locked_until: string | null;
  created_at: string;
  last_seen_at: string;
}
export type PublicUser = MpUser & { kills: number; deaths: number };

export interface AuthContext {
  player: PlayerRow;
  tokenHash: string;
  setCookie?: string;
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function must<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) throw Object.assign(new Error(result.error.message), { code: result.error.code, details: result.error });
  return result.data;
}

export function validUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

export function toPublicUser(player: PlayerRow): PublicUser {
  return { id: player.id, username: player.username, guest: player.is_guest, kills: player.kills, deaths: player.deaths };
}

/** CSRF defence: mutating endpoints only accept requests that originate from this site. */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (origin === "null") return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !!host && new URL(origin).host === (host.split(",")[0] ?? "").trim();
  } catch {
    return false;
  }
}

function isHttps(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : new URL(request.url).protocol === "https:";
}

function cookieString(request: Request, value: string, maxAgeSeconds: number): string {
  // Over HTTPS the cookie is partitioned + SameSite=None so the game also works inside the preview iframe.
  const flags = isHttps(request) ? "; Secure; SameSite=None; Partitioned" : "; SameSite=Lax";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Max-Age=${maxAgeSeconds}${flags}`;
}

export function clearSessionCookie(request: Request): string {
  return cookieString(request, "", 0);
}

function readCookie(request: Request, name: string): string | null {
  for (const part of request.headers.get("cookie")?.split(";") ?? []) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

export function jsonHeaders(extra?: string): HeadersInit {
  return { "Cache-Control": "no-store", ...(extra ? { "Set-Cookie": extra } : {}) };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, 64, SCRYPT);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

const DUMMY_HASH = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [scheme, saltHex, keyHex] = (stored ?? DUMMY_HASH).split("$");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = await scrypt(password.normalize("NFKC"), Buffer.from(saltHex, "hex"), expected.length, SCRYPT);
  return timingSafeEqual(actual, expected) && stored !== null;
}

function candidateName(attempt: number): string {
  const adjective = ADJECTIVES[randomInt(ADJECTIVES.length)] ?? "Swift";
  const noun = NOUNS[randomInt(NOUNS.length)] ?? "Fox";
  const digits = attempt < 6 ? 3 : 4;
  const minimum = 10 ** (digits - 1);
  const number = String(minimum + randomInt(9 * minimum));
  const name = `${adjective}${noun}${number}`;
  return name.length <= 14 ? name : `${adjective.slice(0, 5)}${noun.slice(0, 4)}${number}`.slice(0, 14);
}

async function startSession(request: Request, playerId: string, registered: boolean): Promise<{ tokenHash: string; cookie: string }> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = sha256(token);
  const ttl = registered ? USER_SESSION_TTL_MS : GUEST_TTL_MS;
  const sb = await db();
  must(await sb.from("sessions").insert({ token_hash: tokenHash, player_id: playerId, expires_at: new Date(Date.now() + ttl).toISOString() }));
  return { tokenHash, cookie: cookieString(request, token, Math.floor(ttl / 1000)) };
}

async function housekeeping(): Promise<void> {
  if (randomInt(25) !== 0) return;
  const sb = await db();
  await sb.from("sessions").delete().lt("expires_at", new Date().toISOString());
  await sb.from("players").delete().eq("is_guest", true).lt("last_seen_at", new Date(Date.now() - GUEST_TTL_MS).toISOString());
}

export async function getSession(request: Request): Promise<AuthContext | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/i.test(token)) return null;
  const tokenHash = sha256(token.toLowerCase());
  const sb = await db();
  const session = must(await sb.from("sessions").select("*").eq("token_hash", tokenHash).maybeSingle());
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await sb.from("sessions").delete().eq("token_hash", tokenHash);
    return null;
  }
  const player = must(await sb.from("players").select("*").eq("id", session.player_id).maybeSingle()) as PlayerRow | null;
  if (!player) return null;
  if (Date.now() - new Date(session.last_seen_at).getTime() > TOUCH_INTERVAL_MS) {
    const ttl = player.is_guest ? GUEST_TTL_MS : USER_SESSION_TTL_MS;
    const now = new Date().toISOString();
    await sb.from("sessions").update({ last_seen_at: now, expires_at: new Date(Date.now() + ttl).toISOString() }).eq("token_hash", tokenHash);
    await sb.from("players").update({ last_seen_at: now }).eq("id", player.id);
    return { player, tokenHash, setCookie: cookieString(request, token.toLowerCase(), Math.floor(ttl / 1000)) };
  }
  return { player, tokenHash };
}

async function createGuest(request: Request): Promise<AuthContext> {
  await housekeeping();
  const sb = await db();
  for (let attempt = 0; attempt < 40; attempt++) {
    const username = candidateName(attempt);
    const { data, error } = await sb.from("players").insert({ username, username_key: username.toLowerCase(), is_guest: true }).select("*").single();
    if (error) {
      if (error.code === "23505") continue;
      throw new Error(error.message);
    }
    const player = data as PlayerRow;
    const { tokenHash, cookie } = await startSession(request, player.id, false);
    return { player, tokenHash, setCookie: cookie };
  }
  throw new Error("Could not allocate a guest username");
}

export async function getOrCreateSession(request: Request): Promise<AuthContext> {
  return (await getSession(request)) ?? (await createGuest(request));
}

export type RegisterResult = { ok: true; user: PublicUser; cookie: string } | { ok: false; status: number; error: string };

/** Upgrade the current guest into a registered account in place, so its stats carry over. */
export async function registerAccount(request: Request, input: { username: string; email: string; password: string }): Promise<RegisterResult> {
  const current = await getOrCreateSession(request);
  if (!current.player.is_guest) return { ok: false, status: 409, error: "ALREADY SIGNED IN - LOG OUT FIRST" };
  const emailKey = input.email.toLowerCase();
  const passwordHash = await hashPassword(input.password);
  const sb = await db();
  const { data, error } = await sb
    .from("players")
    .update({
      username: input.username,
      username_key: input.username.toLowerCase(),
      is_guest: false,
      email: input.email,
      email_key: emailKey,
      password_hash: passwordHash,
      last_seen_at: new Date().toISOString(),
    })
    .eq("id", current.player.id)
    .eq("is_guest", true)
    .select("*")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") {
      if (error.message.includes("players_email_key_uq")) return { ok: false, status: 409, error: "ACCOUNT ALREADY EXISTS FOR THIS EMAIL" };
      return { ok: false, status: 409, error: "USERNAME ALREADY TAKEN" };
    }
    throw new Error(error.message);
  }
  if (!data) return { ok: false, status: 409, error: "ALREADY SIGNED IN - LOG OUT FIRST" };
  await sb.from("sessions").delete().eq("token_hash", current.tokenHash);
  const { cookie } = await startSession(request, data.id, true);
  return { ok: true, user: toPublicUser(data as PlayerRow), cookie };
}

export type LoginResult = { ok: true; user: PublicUser; cookie: string } | { ok: false; status: number; error: string };

export async function loginAccount(request: Request, input: { email: string; password: string }): Promise<LoginResult> {
  const emailKey = input.email.toLowerCase();
  const sb = await db();
  const account = must(await sb.from("players").select("*").eq("email_key", emailKey).eq("is_guest", false).maybeSingle()) as PlayerRow | null;
  if (account?.locked_until && new Date(account.locked_until).getTime() > Date.now()) {
    return { ok: false, status: 429, error: "TOO MANY ATTEMPTS - TRY AGAIN IN A FEW MINUTES" };
  }
  const valid = await verifyPassword(input.password, account?.password_hash ?? null);
  if (!account || !valid) {
    if (account) must(await sb.rpc("sd_login_failed", { _player: account.id, _max: MAX_FAILED_LOGINS, _lock_ms: LOCK_MS }));
    return { ok: false, status: 401, error: "WRONG EMAIL OR PASSWORD" };
  }
  const previous = await getSession(request);
  const guestId = previous?.player.is_guest && previous.player.id !== account.id ? previous.player.id : null;
  const rows = must(
    await sb.rpc("sd_login_success", {
      _account: account.id,
      _guest: guestId,
      _old_token: !guestId && previous ? previous.tokenHash : null,
    } as unknown as { _account: string; _guest: string; _old_token: string }),
  ) as PlayerRow[];
  const user = rows[0] ?? account;
  const { cookie } = await startSession(request, user.id, true);
  return { ok: true, user: toPublicUser(user), cookie };
}

export async function logout(request: Request): Promise<void> {
  const current = await getSession(request);
  if (!current) return;
  const sb = await db();
  if (current.player.is_guest) await sb.from("players").delete().eq("id", current.player.id);
  else await sb.from("sessions").delete().eq("token_hash", current.tokenHash);
}

export async function recordStat(playerId: string, kills: number, deaths: number): Promise<void> {
  if (kills < 0 || deaths < 0 || kills > 1000 || deaths > 1000) throw new Error("Invalid stat delta");
  const sb = await db();
  must(await sb.rpc("sd_record_stat", { _player: playerId, _kills: kills, _deaths: deaths }));
}

export async function pingDb(): Promise<boolean> {
  const sb = await db();
  const { error } = await sb.from("mp_rooms").select("code").limit(1);
  return !error;
}

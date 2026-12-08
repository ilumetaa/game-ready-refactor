CREATE TABLE public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  username_key text NOT NULL,
  is_guest boolean NOT NULL DEFAULT true,
  email text,
  email_key text,
  password_hash text,
  kills integer NOT NULL DEFAULT 0,
  deaths integer NOT NULL DEFAULT 0,
  failed_logins integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT players_username_format CHECK (username ~ '^[A-Za-z0-9_-]{3,14}$'),
  CONSTRAINT players_stats_nonnegative CHECK (kills >= 0 AND deaths >= 0),
  CONSTRAINT players_registered_has_credentials CHECK (is_guest OR (email_key IS NOT NULL AND password_hash IS NOT NULL))
);
CREATE UNIQUE INDEX players_username_key_uq ON public.players(username_key);
CREATE UNIQUE INDEX players_email_key_uq ON public.players(email_key);
CREATE INDEX players_guest_seen_idx ON public.players(is_guest, last_seen_at);
GRANT ALL ON public.players TO service_role;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sessions (
  token_hash text PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_player_idx ON public.sessions(player_id);
CREATE INDEX sessions_expires_idx ON public.sessions(expires_at);
GRANT ALL ON public.sessions TO service_role;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.mp_rooms (
  code text PRIMARY KEY,
  state jsonb NOT NULL,
  world_log jsonb NOT NULL DEFAULT '[]'::jsonb,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.mp_rooms TO service_role;
ALTER TABLE public.mp_rooms ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.mp_events (
  code text NOT NULL REFERENCES public.mp_rooms(code) ON DELETE CASCADE,
  seq bigint NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (code, seq)
);
GRANT ALL ON public.mp_events TO service_role;
ALTER TABLE public.mp_events ENABLE ROW LEVEL SECURITY;

-- Atomic stat add
CREATE FUNCTION public.sd_record_stat(_player uuid, _kills int, _deaths int) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE players SET kills = kills + _kills, deaths = deaths + _deaths WHERE id = _player;
$$;

-- Atomic failed-login counter with lockout
CREATE FUNCTION public.sd_login_failed(_player uuid, _max int, _lock_ms int) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE players SET
    locked_until = CASE WHEN failed_logins + 1 >= _max THEN now() + make_interval(secs => _lock_ms / 1000.0) ELSE locked_until END,
    failed_logins = CASE WHEN failed_logins + 1 >= _max THEN 0 ELSE failed_logins + 1 END
  WHERE id = _player;
$$;

-- Fold guest stats into account, retire guest (or drop old session), clear lockout
CREATE FUNCTION public.sd_login_success(_account uuid, _guest uuid, _old_token text) RETURNS SETOF public.players
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE g players;
BEGIN
  IF _guest IS NOT NULL AND _guest <> _account THEN
    SELECT * INTO g FROM players WHERE id = _guest AND is_guest;
    IF FOUND THEN
      UPDATE players SET kills = kills + g.kills, deaths = deaths + g.deaths WHERE id = _account;
      DELETE FROM players WHERE id = _guest AND is_guest;
    END IF;
  ELSIF _old_token IS NOT NULL THEN
    DELETE FROM sessions WHERE token_hash = _old_token;
  END IF;
  RETURN QUERY UPDATE players SET failed_logins = 0, locked_until = NULL, last_seen_at = now() WHERE id = _account RETURNING *;
END $$;

-- Room save with optimistic version check. mode: 'insert' | 'reset' | 'append' | 'state' | 'delete'. Returns true on success.
CREATE FUNCTION public.sd_mp_save(_code text, _version bigint, _mode text, _state jsonb, _log jsonb, _events jsonb, _prune boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF _mode = 'delete' THEN
    DELETE FROM mp_rooms WHERE code = _code AND version = _version;
    RETURN true;
  ELSIF _mode = 'insert' THEN
    INSERT INTO mp_rooms (code, state, world_log, version) VALUES (_code, _state, _log, 1) ON CONFLICT DO NOTHING;
  ELSIF _mode = 'reset' THEN
    UPDATE mp_rooms SET state = _state, world_log = _log, version = version + 1, updated_at = now() WHERE code = _code AND version = _version;
  ELSIF _mode = 'append' THEN
    UPDATE mp_rooms SET state = _state, world_log = world_log || _log, version = version + 1, updated_at = now() WHERE code = _code AND version = _version;
  ELSE
    UPDATE mp_rooms SET state = _state, version = version + 1, updated_at = now() WHERE code = _code AND version = _version;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN false; END IF;
  IF jsonb_array_length(_events) > 0 THEN
    INSERT INTO mp_events (code, seq, data) SELECT _code, (e ->> 'seq')::bigint, e FROM jsonb_array_elements(_events) AS e ON CONFLICT DO NOTHING;
  END IF;
  IF _prune THEN DELETE FROM mp_events WHERE code = _code AND created_at < now() - interval '30 seconds'; END IF;
  RETURN true;
END $$;

CREATE FUNCTION public.sd_rooms_with_user(_keep text, _user uuid) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT code FROM mp_rooms WHERE code <> _keep AND state -> 'players' @> jsonb_build_array(jsonb_build_object('userId', _user::text)) LIMIT 50;
$$;

REVOKE EXECUTE ON FUNCTION public.sd_record_stat(uuid,int,int), public.sd_login_failed(uuid,int,int), public.sd_login_success(uuid,uuid,text), public.sd_mp_save(text,bigint,text,jsonb,jsonb,jsonb,boolean), public.sd_rooms_with_user(text,uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sd_record_stat(uuid,int,int), public.sd_login_failed(uuid,int,int), public.sd_login_success(uuid,uuid,text), public.sd_mp_save(text,bigint,text,jsonb,jsonb,jsonb,boolean), public.sd_rooms_with_user(text,uuid) TO service_role;
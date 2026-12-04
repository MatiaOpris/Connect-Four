-- ============================================================================
-- Connect Four Desktop — Authoritative Database Schema, RLS, Views, and RPCs
-- ============================================================================

-- 1. Domain Enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'game_difficulty') THEN
    CREATE TYPE public.game_difficulty AS ENUM ('easy', 'medium', 'hard', 'godlike');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'game_result') THEN
    CREATE TYPE public.game_result AS ENUM ('user_win', 'computer_win', 'draw');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'game_status') THEN
    CREATE TYPE public.game_status AS ENUM ('in_progress', 'completed', 'abandoned');
  END IF;
END
$$;

-- 2. Table 1: public.profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL
    CONSTRAINT profiles_username_format_chk CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  avatar_url text NULL
    CONSTRAINT profiles_avatar_url_len_chk CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 512),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

-- Automatic profile provisioning trigger on auth.users registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_username text;
  v_clean text;
  v_candidate text;
  v_suffix text;
BEGIN
  v_raw_username := COALESCE(
    NEW.raw_user_meta_data ->> 'username',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    ''
  );

  -- Strip any characters outside [A-Za-z0-9_]
  v_clean := regexp_replace(v_raw_username, '[^A-Za-z0-9_]', '', 'g');
  IF char_length(v_clean) < 3 THEN
    v_clean := 'player_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
  END IF;
  v_candidate := substr(v_clean, 1, 20);

  BEGIN
    INSERT INTO public.profiles (id, username)
    VALUES (NEW.id, v_candidate);
  EXCEPTION
    WHEN unique_violation THEN
      v_suffix := '_' || substr(replace(NEW.id::text, '-', ''), 1, 6);
      v_candidate := substr(v_clean, 1, 20 - char_length(v_suffix)) || v_suffix;
      INSERT INTO public.profiles (id, username)
      VALUES (NEW.id, v_candidate);
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 3. Table 2: public.games
CREATE TABLE IF NOT EXISTS public.games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  difficulty public.game_difficulty NOT NULL,
  result public.game_result NULL,
  status public.game_status NOT NULL DEFAULT 'in_progress',
  moves jsonb NOT NULL DEFAULT '[]'::jsonb,
  board_state jsonb NOT NULL DEFAULT '[[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0]]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,

  CONSTRAINT games_status_result_consistency_chk CHECK (
    (status = 'in_progress' AND result IS NULL AND completed_at IS NULL)
    OR (status = 'completed' AND result IS NOT NULL AND completed_at IS NOT NULL)
    OR (status = 'abandoned' AND result IS NULL AND completed_at IS NOT NULL)
  ),
  CONSTRAINT games_moves_array_chk CHECK (jsonb_typeof(moves) = 'array'),
  CONSTRAINT games_board_shape_chk CHECK (
    jsonb_typeof(board_state) = 'array' AND jsonb_array_length(board_state) = 6
  )
);

-- At most one active game per user at any point in time
CREATE UNIQUE INDEX IF NOT EXISTS games_one_active_per_user_uidx
  ON public.games (user_id)
  WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS games_user_started_at_idx
  ON public.games (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS games_user_difficulty_status_idx
  ON public.games (user_id, difficulty, status);

-- Immutability guard: once a game reaches completed or abandoned, it can never be altered
CREATE OR REPLACE FUNCTION public.prevent_finished_game_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status <> 'in_progress'::public.game_status THEN
    RAISE EXCEPTION 'Finished games are immutable (game_id=%)', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_games_immutable_once_finished ON public.games;
CREATE TRIGGER trg_games_immutable_once_finished
  BEFORE UPDATE ON public.games
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_finished_game_mutation();

-- 4. Row Level Security & Least-Privilege Grants
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.games FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (username) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

REVOKE ALL ON public.games FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.games TO authenticated;
GRANT ALL ON public.games TO service_role;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_own_username ON public.profiles;
CREATE POLICY profiles_update_own_username
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS games_select_own ON public.games;
CREATE POLICY games_select_own
  ON public.games
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 5. Derived Statistics SQL View (no redundant stored counters)
--Forfeits with >=1 move count as losses; 0-move abandoned drafts are excluded.
CREATE OR REPLACE VIEW public.user_stats
WITH (security_invoker = true)
AS
WITH eligible_games AS (
  SELECT
    g.user_id,
    g.difficulty,
    g.status,
    g.result,
    (g.status = 'completed' AND g.result = 'user_win') AS is_win,
    (
      (g.status = 'completed' AND g.result = 'computer_win')
      OR (g.status = 'abandoned' AND jsonb_array_length(g.moves) >= 1)
    ) AS is_loss,
    (g.status = 'abandoned' AND jsonb_array_length(g.moves) >= 1) AS is_forfeit,
    (g.status = 'completed' AND g.result = 'draw') AS is_draw
  FROM public.games g
  WHERE g.status = 'completed'
     OR (g.status = 'abandoned' AND jsonb_array_length(g.moves) >= 1)
)
SELECT
  p.id AS user_id,
  COUNT(eg.user_id)::integer AS total_games,
  COALESCE(SUM(CASE WHEN eg.is_win THEN 1 ELSE 0 END), 0)::integer AS wins,
  COALESCE(SUM(CASE WHEN eg.is_loss THEN 1 ELSE 0 END), 0)::integer AS losses,
  COALESCE(SUM(CASE WHEN eg.is_forfeit THEN 1 ELSE 0 END), 0)::integer AS forfeits,
  COALESCE(SUM(CASE WHEN eg.is_draw THEN 1 ELSE 0 END), 0)::integer AS draws,
  COALESCE(
    ROUND(
      100.0 * SUM(CASE WHEN eg.is_win THEN 1 ELSE 0 END)::numeric
      / NULLIF(COUNT(eg.user_id), 0),
      2
    ),
    0
  )::numeric(5, 2) AS win_rate,
  jsonb_build_object(
    'easy', jsonb_build_object(
      'played', COALESCE(SUM(CASE WHEN eg.difficulty = 'easy' THEN 1 ELSE 0 END), 0),
      'wins', COALESCE(SUM(CASE WHEN eg.difficulty = 'easy' AND eg.is_win THEN 1 ELSE 0 END), 0),
      'losses', COALESCE(SUM(CASE WHEN eg.difficulty = 'easy' AND eg.is_loss THEN 1 ELSE 0 END), 0),
      'forfeits', COALESCE(SUM(CASE WHEN eg.difficulty = 'easy' AND eg.is_forfeit THEN 1 ELSE 0 END), 0),
      'draws', COALESCE(SUM(CASE WHEN eg.difficulty = 'easy' AND eg.is_draw THEN 1 ELSE 0 END), 0)
    ),
    'medium', jsonb_build_object(
      'played', COALESCE(SUM(CASE WHEN eg.difficulty = 'medium' THEN 1 ELSE 0 END), 0),
      'wins', COALESCE(SUM(CASE WHEN eg.difficulty = 'medium' AND eg.is_win THEN 1 ELSE 0 END), 0),
      'losses', COALESCE(SUM(CASE WHEN eg.difficulty = 'medium' AND eg.is_loss THEN 1 ELSE 0 END), 0),
      'forfeits', COALESCE(SUM(CASE WHEN eg.difficulty = 'medium' AND eg.is_forfeit THEN 1 ELSE 0 END), 0),
      'draws', COALESCE(SUM(CASE WHEN eg.difficulty = 'medium' AND eg.is_draw THEN 1 ELSE 0 END), 0)
    ),
    'hard', jsonb_build_object(
      'played', COALESCE(SUM(CASE WHEN eg.difficulty = 'hard' THEN 1 ELSE 0 END), 0),
      'wins', COALESCE(SUM(CASE WHEN eg.difficulty = 'hard' AND eg.is_win THEN 1 ELSE 0 END), 0),
      'losses', COALESCE(SUM(CASE WHEN eg.difficulty = 'hard' AND eg.is_loss THEN 1 ELSE 0 END), 0),
      'forfeits', COALESCE(SUM(CASE WHEN eg.difficulty = 'hard' AND eg.is_forfeit THEN 1 ELSE 0 END), 0),
      'draws', COALESCE(SUM(CASE WHEN eg.difficulty = 'hard' AND eg.is_draw THEN 1 ELSE 0 END), 0)
    ),
    'godlike', jsonb_build_object(
      'played', COALESCE(SUM(CASE WHEN eg.difficulty = 'godlike' THEN 1 ELSE 0 END), 0),
      'wins', COALESCE(SUM(CASE WHEN eg.difficulty = 'godlike' AND eg.is_win THEN 1 ELSE 0 END), 0),
      'losses', COALESCE(SUM(CASE WHEN eg.difficulty = 'godlike' AND eg.is_loss THEN 1 ELSE 0 END), 0),
      'forfeits', COALESCE(SUM(CASE WHEN eg.difficulty = 'godlike' AND eg.is_forfeit THEN 1 ELSE 0 END), 0),
      'draws', COALESCE(SUM(CASE WHEN eg.difficulty = 'godlike' AND eg.is_draw THEN 1 ELSE 0 END), 0)
    )
  ) AS by_difficulty
FROM public.profiles p
LEFT JOIN eligible_games eg ON eg.user_id = p.id
GROUP BY p.id;

REVOKE ALL ON public.user_stats FROM PUBLIC, anon;
GRANT SELECT ON public.user_stats TO authenticated, service_role;

-- 6. Server-Only Atomic Game Operations (callable ONLY by service_role)

CREATE OR REPLACE FUNCTION public.rpc_create_game(
  p_user_id uuid,
  p_difficulty public.game_difficulty
)
RETURNS public.games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_count integer;
  v_new_game public.games;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'USER_ID_REQUIRED' USING ERRCODE = '22023';
  END IF;

  -- Per-user game-creation rate limit (max 15 new games per rolling 60 seconds)
  SELECT COUNT(*)::integer
    INTO v_recent_count
    FROM public.games
   WHERE user_id = p_user_id
     AND started_at > (now() - interval '60 seconds');

  IF v_recent_count >= 15 THEN
    RAISE EXCEPTION 'RATE_LIMIT_EXCEEDED' USING ERRCODE = 'P0001';
  END IF;

  -- Atomically close any prior in_progress game for this user
  UPDATE public.games
     SET status = 'abandoned'::public.game_status,
         completed_at = now()
   WHERE user_id = p_user_id
     AND status = 'in_progress'::public.game_status;

  INSERT INTO public.games (user_id, difficulty, status)
  VALUES (p_user_id, p_difficulty, 'in_progress'::public.game_status)
  RETURNING * INTO v_new_game;

  RETURN v_new_game;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_apply_turn(
  p_user_id uuid,
  p_game_id uuid,
  p_expected_ply integer,
  p_board_state jsonb,
  p_new_moves jsonb,
  p_status public.game_status,
  p_result public.game_result DEFAULT NULL
)
RETURNS public.games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated public.games;
  v_exists boolean;
BEGIN
  UPDATE public.games
     SET board_state = p_board_state,
         moves = moves || p_new_moves,
         status = p_status,
         result = p_result,
         completed_at = CASE
           WHEN p_status = 'completed'::public.game_status THEN now()
           ELSE NULL
         END
   WHERE id = p_game_id
     AND user_id = p_user_id
     AND status = 'in_progress'::public.game_status
     AND jsonb_array_length(moves) = p_expected_ply
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    SELECT EXISTS(
      SELECT 1 FROM public.games WHERE id = p_game_id AND user_id = p_user_id
    ) INTO v_exists;

    IF NOT v_exists THEN
      RAISE EXCEPTION 'GAME_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    RAISE EXCEPTION 'STALE_OR_FINISHED_GAME' USING ERRCODE = '40001';
  END IF;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_abandon_game(
  p_user_id uuid,
  p_game_id uuid
)
RETURNS public.games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_game public.games;
BEGIN
  SELECT *
    INTO v_game
    FROM public.games
   WHERE id = p_game_id
     AND user_id = p_user_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GAME_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_game.status = 'abandoned'::public.game_status THEN
    RETURN v_game;
  END IF;

  IF v_game.status = 'completed'::public.game_status THEN
    RAISE EXCEPTION 'GAME_ALREADY_COMPLETED' USING ERRCODE = '40001';
  END IF;

  UPDATE public.games
     SET status = 'abandoned'::public.game_status,
         completed_at = now()
   WHERE id = p_game_id
  RETURNING * INTO v_game;

  RETURN v_game;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_create_game(uuid, public.game_difficulty)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_create_game(uuid, public.game_difficulty)
  TO service_role;

REVOKE ALL ON FUNCTION public.rpc_apply_turn(
  uuid, uuid, integer, jsonb, jsonb, public.game_status, public.game_result
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_turn(
  uuid, uuid, integer, jsonb, jsonb, public.game_status, public.game_result
) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_abandon_game(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_abandon_game(uuid, uuid)
  TO service_role;

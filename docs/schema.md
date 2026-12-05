# Database Schema

Defined in [`supabase/migrations/20261204000001_initial_schema_rls_and_rpcs.sql`](../supabase/migrations/20261204000001_initial_schema_rls_and_rpcs.sql).

## Entity Relationship

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "1:1 (trigger-created)"
  AUTH_USERS ||--o{ GAMES : plays
  PROFILES {
    uuid id PK "FK auth.users ON DELETE CASCADE"
    text username "UNIQUE (lower), CHECK ^[A-Za-z0-9_]{3,20}$"
    text avatar_url "nullable"
    timestamptz created_at
  }
  GAMES {
    uuid id PK "gen_random_uuid()"
    uuid user_id FK "auth.users ON DELETE CASCADE"
    game_difficulty difficulty "easy | medium | hard | godlike"
    game_result result "user_win | computer_win | draw | NULL"
    game_status status "in_progress | completed | abandoned"
    jsonb moves "array of {ply, player, column, row}"
    jsonb board_state "6x7 integer matrix (0/1/2)"
    timestamptz started_at
    timestamptz completed_at "nullable"
  }
```

## Constraints & Indexes

- `games_status_result_consistency_chk`: `in_progress` requires `result IS NULL AND completed_at IS NULL`; `completed` requires both non-null; `abandoned` requires `result IS NULL AND completed_at IS NOT NULL`.
- `games_one_active_per_user_uidx`: Partial unique index `ON public.games (user_id) WHERE status = 'in_progress'`.
- `games_user_started_at_idx`: `(user_id, started_at DESC)` for fast recent match history queries.
- `games_user_difficulty_status_idx`: `(user_id, difficulty, status)` for statistics aggregation.

## Views & Functions

- **`public.user_stats` (`security_invoker = true`)**: Computes `total_games`, `wins`, `losses` (including forfeits with `>= 1` move), `forfeits`, `draws`, `win_rate`, and per-difficulty breakdowns directly from `public.games` without redundant stored counters.
- **`public.handle_new_user()`**: Auto-provisions `public.profiles` on `auth.users` insert, sanitizing usernames and resolving case-insensitive collisions deterministically.
- **`public.rpc_create_game`, `public.rpc_apply_turn`, `public.rpc_abandon_game`**: Atomic `service_role`-only functions providing per-user rate limiting (15 new games / 60 s), optimistic ply locking, and state transitions.

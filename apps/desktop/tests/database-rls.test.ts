// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ALICE_ID = '11111111-1111-4111-8111-111111111111';
const BOB_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Minimal Supabase `auth` schema + roles harness inside real PostgreSQL (PGlite WASM)
 * so our exact SQL migration (`supabase/migrations/20261204000001_*.sql`) executes unmodified.
 */
const SUPABASE_AUTH_BOOTSTRAP_SQL = `
  CREATE SCHEMA IF NOT EXISTS auth;

  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      CREATE ROLE anon NOLOGIN NOINHERIT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      CREATE ROLE authenticated NOLOGIN NOINHERIT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
    END IF;
  END
  $$;

  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY,
    email text UNIQUE,
    raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE OR REPLACE FUNCTION auth.uid()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $$
    SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;

  GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
`;

describe('PostgreSQL schema, RLS policies, column privileges, triggers, and atomic RPCs', () => {
  let db: PGlite;

  async function asAuthenticated<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    await db.exec('BEGIN;');
    try {
      await db.exec(`SET LOCAL ROLE authenticated;`);
      await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true);`, [userId]);
      const result = await fn();
      await db.exec('COMMIT;');
      return result;
    } catch (err) {
      await db.exec('ROLLBACK;');
      throw err;
    }
  }

  async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
    await db.exec('BEGIN;');
    try {
      await db.exec(`SET LOCAL ROLE anon;`);
      await db.query(`SELECT set_config('request.jwt.claim.sub', '', true);`);
      const result = await fn();
      await db.exec('COMMIT;');
      return result;
    } catch (err) {
      await db.exec('ROLLBACK;');
      throw err;
    }
  }

  async function asServiceRole<T>(fn: () => Promise<T>): Promise<T> {
    await db.exec('BEGIN;');
    try {
      await db.exec(`SET LOCAL ROLE service_role;`);
      const result = await fn();
      await db.exec('COMMIT;');
      return result;
    } catch (err) {
      await db.exec('ROLLBACK;');
      throw err;
    }
  }

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_AUTH_BOOTSTRAP_SQL);
    const migrationPath = path.resolve(
      __dirname,
      '../../../supabase/migrations/20261204000001_initial_schema_rls_and_rpcs.sql',
    );
    const migrationSql = fs.readFileSync(migrationPath, 'utf8');
    await db.exec(migrationSql);

    // Register Alice and Bob (triggers handle_new_user automatically)
    await db.query(
      `INSERT INTO auth.users (id, email, raw_user_meta_data)
       VALUES ($1, 'alice@example.com', '{"username":"Alice_Pro"}'::jsonb),
              ($2, 'bob@example.com', '{"username":"alice_pro"}'::jsonb);`,
      [ALICE_ID, BOB_ID],
    );
  });

  afterAll(async () => {
    await db.close();
  });

  it('auto-creates profiles on registration and resolves case-insensitive username collisions safely', async () => {
    const aliceRows = await asAuthenticated(ALICE_ID, () =>
      db.query<{ id: string; username: string }>('SELECT id, username FROM public.profiles;'),
    );
    expect(aliceRows.rows).toHaveLength(1);
    expect(aliceRows.rows[0]?.username).toBe('Alice_Pro');

    const bobRows = await asAuthenticated(BOB_ID, () =>
      db.query<{ id: string; username: string }>('SELECT id, username FROM public.profiles;'),
    );
    expect(bobRows.rows).toHaveLength(1);
    // Bob requested colliding 'alice_pro', so trigger appended deterministic suffix
    expect(bobRows.rows[0]?.username).toMatch(/^alice_pro_[0-9a-f]{6}$/);
  });

  it('enforces profile isolation, username-only column updates, and username format checks', async () => {
    // Alice can update her own username
    await asAuthenticated(ALICE_ID, () =>
      db.query(`UPDATE public.profiles SET username = 'Alice_Champ' WHERE id = $1;`, [ALICE_ID]),
    );

    // Alice cannot update avatar_url or created_at due to column-level grant lockdown
    await expect(
      asAuthenticated(ALICE_ID, () =>
        db.query(`UPDATE public.profiles SET avatar_url = 'https://evil.test/x.svg' WHERE id = $1;`, [
          ALICE_ID,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);

    // XSS payload in username rejected by CHECK constraint
    await expect(
      asAuthenticated(ALICE_ID, () =>
        db.query(`UPDATE public.profiles SET username = '<script>x</script>' WHERE id = $1;`, [
          ALICE_ID,
        ]),
      ),
    ).rejects.toThrow();

    // Alice cannot modify Bob's row (0 rows affected under RLS)
    const crossUpdate = await asAuthenticated(ALICE_ID, () =>
      db.query(`UPDATE public.profiles SET username = 'Hacked_Bob' WHERE id = $1 RETURNING id;`, [
        BOB_ID,
      ]),
    );
    expect(crossUpdate.rows).toHaveLength(0);

    // Anonymous users cannot read profiles
    await expect(asAnon(() => db.query('SELECT * FROM public.profiles;'))).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('blocks direct client writes and forged results on games and restricts RPCs to service_role', async () => {
    await expect(
      asAuthenticated(ALICE_ID, () =>
        db.query(
          `INSERT INTO public.games (user_id, difficulty, status, result, completed_at)
           VALUES ($1, 'godlike', 'completed', 'user_win', now());`,
          [ALICE_ID],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);

    await expect(
      asAuthenticated(ALICE_ID, () =>
        db.query(`SELECT public.rpc_create_game($1, 'godlike');`, [ALICE_ID]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it('executes atomic game creation, optimistic locking, immutability, user isolation, and accurate user_stats', async () => {
    // 1. Alice creates a 0-move draft on easy, then starts a hard game -> 0-move draft abandoned (not counted as loss)
    const draft = await asServiceRole(() =>
      db.query<{ id: string }>(`SELECT (public.rpc_create_game($1, 'easy')).id;`, [ALICE_ID]),
    );
    expect(draft.rows[0]?.id).toBeTruthy();

    const activeHard = await asServiceRole(() =>
      db.query<{ id: string }>(`SELECT (public.rpc_create_game($1, 'hard')).id;`, [ALICE_ID]),
    );
    const hardGameId = activeHard.rows[0]!.id;

    // 2. Apply turn 1 (ply 0 -> 2 moves) on Alice's hard game
    const boardAfter1 = Array.from({ length: 6 }, () => Array(7).fill(0));
    boardAfter1[5]![3] = 1;
    boardAfter1[5]![2] = 2;
    const moves1 = JSON.stringify([
      { ply: 1, player: 1, column: 4, row: 6 },
      { ply: 2, player: 2, column: 3, row: 6 },
    ]);

    await asServiceRole(() =>
      db.query(
        `SELECT public.rpc_apply_turn($1, $2, 0, $3::jsonb, $4::jsonb, 'in_progress', NULL);`,
        [ALICE_ID, hardGameId, JSON.stringify(boardAfter1), moves1],
      ),
    );

    // 3. Stale duplicate turn with expected_ply = 0 is rejected atomically
    await expect(
      asServiceRole(() =>
        db.query(
          `SELECT public.rpc_apply_turn($1, $2, 0, $3::jsonb, $4::jsonb, 'in_progress', NULL);`,
          [ALICE_ID, hardGameId, JSON.stringify(boardAfter1), moves1],
        ),
      ),
    ).rejects.toThrow(/STALE_OR_FINISHED_GAME/);

    // 4. Abandon the in-progress hard game (has >=1 move -> counts as forfeit & loss)
    await asServiceRole(() =>
      db.query(`SELECT public.rpc_abandon_game($1, $2);`, [ALICE_ID, hardGameId]),
    );

    // 5. Finished games are immutable even for service_role
    await expect(
      asServiceRole(() =>
        db.query(`UPDATE public.games SET status = 'in_progress', completed_at = NULL WHERE id = $1;`, [
          hardGameId,
        ]),
      ),
    ).rejects.toThrow(/immutable/i);

    // 6. Complete a Godlike win for Alice and an Easy win for Bob
    const godlikeRes = await asServiceRole(() =>
      db.query<{ id: string }>(`SELECT (public.rpc_create_game($1, 'godlike')).id;`, [ALICE_ID]),
    );
    const godlikeId = godlikeRes.rows[0]!.id;
    await asServiceRole(() =>
      db.query(
        `SELECT public.rpc_apply_turn($1, $2, 0, $3::jsonb, $4::jsonb, 'completed', 'user_win');`,
        [
          ALICE_ID,
          godlikeId,
          JSON.stringify(boardAfter1),
          JSON.stringify([{ ply: 1, player: 1, column: 4, row: 6 }]),
        ],
      ),
    );

    const bobGameRes = await asServiceRole(() =>
      db.query<{ id: string }>(`SELECT (public.rpc_create_game($1, 'easy')).id;`, [BOB_ID]),
    );
    await asServiceRole(() =>
      db.query(
        `SELECT public.rpc_apply_turn($1, $2, 0, $3::jsonb, $4::jsonb, 'completed', 'user_win');`,
        [
          BOB_ID,
          bobGameRes.rows[0]!.id,
          JSON.stringify(boardAfter1),
          JSON.stringify([{ ply: 1, player: 1, column: 4, row: 6 }]),
        ],
      ),
    );

    // 7. Verify user isolation on games and user_stats view
    const aliceGames = await asAuthenticated(ALICE_ID, () =>
      db.query<{ user_id: string }>('SELECT user_id FROM public.games;'),
    );
    expect(aliceGames.rows.every((r) => r.user_id === ALICE_ID)).toBe(true);

    const aliceStats = await asAuthenticated(ALICE_ID, () =>
      db.query<{
        user_id: string;
        total_games: number;
        wins: number;
        losses: number;
        forfeits: number;
        draws: number;
        win_rate: string;
        by_difficulty: Record<string, { played: number; wins: number; losses: number; forfeits: number }>;
      }>('SELECT * FROM public.user_stats;'),
    );

    // Alice has: 1 zero-move draft (excluded), 1 hard forfeit (loss), 1 godlike win => 2 total, 1 win, 1 loss, 50.00%
    expect(aliceStats.rows).toHaveLength(1);
    const stats = aliceStats.rows[0]!;
    expect(stats.user_id).toBe(ALICE_ID);
    expect(stats.total_games).toBe(2);
    expect(stats.wins).toBe(1);
    expect(stats.losses).toBe(1);
    expect(stats.forfeits).toBe(1);
    expect(stats.draws).toBe(0);
    expect(Number(stats.win_rate)).toBe(50);
    expect(stats.by_difficulty.easy).toEqual({
      played: 0,
      wins: 0,
      losses: 0,
      forfeits: 0,
      draws: 0,
    });
    expect(stats.by_difficulty.hard?.forfeits).toBe(1);
    expect(stats.by_difficulty.godlike?.wins).toBe(1);
  });
});

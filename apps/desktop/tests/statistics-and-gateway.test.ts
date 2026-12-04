// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import type { Difficulty, GameResult, GameSession, GameStatus } from '@shared/game-types';
import { buildCumulativeWinRateTrend, calculateStatisticsFromGames } from '../src/renderer/lib/stats-calculator';
import {
  createProductionSupabaseGateway,
  type DbUserStatsViewRow,
  mapDbStatsRowToUserStatistics,
} from '../src/renderer/lib/supabase-data-gateway';

const TEST_USER = '33333333-3333-4333-8333-333333333333';

describe('Statistics parity (PostgreSQL user_stats view vs TypeScript selectors) & Supabase Data Gateway', () => {
  it('produces 100% identical statistics between PostgreSQL user_stats view and TypeScript calculator', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE SCHEMA auth;
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN BYPASSRLS;
        GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
        CREATE TABLE auth.users (
          id uuid PRIMARY KEY,
          email text UNIQUE,
          raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb
        );
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
          SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$;
      `);

      const migrationSql = fs.readFileSync(
        path.resolve(__dirname, '../../../supabase/migrations/20261204000001_initial_schema_rls_and_rpcs.sql'),
        'utf8',
      );
      await db.exec(migrationSql);
      await db.query(
        `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, 'stats@example.com', '{"username":"StatsTester"}'::jsonb);`,
        [TEST_USER],
      );

      const emptyGrid = Array.from({ length: 6 }, () => Array(7).fill(0));
      const oneMove = [{ ply: 1, player: 1 as const, column: 4, row: 6 }];

      const fixtures: Array<{
        difficulty: Difficulty;
        status: GameStatus;
        result: GameResult | null;
        hasMove: boolean;
      }> = [
        { difficulty: 'easy', status: 'completed', result: 'user_win', hasMove: true },
        { difficulty: 'easy', status: 'completed', result: 'draw', hasMove: true },
        { difficulty: 'medium', status: 'completed', result: 'computer_win', hasMove: true },
        { difficulty: 'medium', status: 'abandoned', result: null, hasMove: true }, // forfeit -> loss
        { difficulty: 'medium', status: 'abandoned', result: null, hasMove: false }, // 0-move draft -> excluded
        { difficulty: 'hard', status: 'completed', result: 'user_win', hasMove: true },
        { difficulty: 'hard', status: 'completed', result: 'user_win', hasMove: true },
        { difficulty: 'godlike', status: 'completed', result: 'computer_win', hasMove: true },
        { difficulty: 'godlike', status: 'completed', result: 'user_win', hasMove: true },
        { difficulty: 'godlike', status: 'in_progress', result: null, hasMove: true }, // active -> excluded
      ];

      const jsSessions: GameSession[] = [];
      for (const [idx, item] of fixtures.entries()) {
        const started = new Date(Date.UTC(2026, 11, 1, 12, idx, 0)).toISOString();
        const completed =
          item.status === 'in_progress'
            ? null
            : new Date(Date.UTC(2026, 11, 1, 12, idx, 45)).toISOString();
        const moves = item.hasMove ? oneMove : [];
        const id = `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;

        await db.query(
          `INSERT INTO public.games (id, user_id, difficulty, status, result, moves, board_state, started_at, completed_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9);`,
          [
            id,
            TEST_USER,
            item.difficulty,
            item.status,
            item.result,
            JSON.stringify(moves),
            JSON.stringify(emptyGrid),
            started,
            completed,
          ],
        );

        jsSessions.push({
          id,
          userId: TEST_USER,
          difficulty: item.difficulty,
          status: item.status,
          result: item.result,
          board: emptyGrid,
          moves,
          winningCells: [],
          startedAt: started,
          completedAt: completed,
        });
      }

      await db.exec('BEGIN; SET LOCAL ROLE authenticated;');
      await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true);`, [TEST_USER]);
      const viewQuery = await db.query<DbUserStatsViewRow>('SELECT * FROM public.user_stats;');
      await db.exec('COMMIT;');

      const fromSqlView = mapDbStatsRowToUserStatistics(viewQuery.rows[0] ?? null);
      const fromTsSelector = calculateStatisticsFromGames(jsSessions);

      expect(fromSqlView).toEqual(fromTsSelector);
      expect(fromSqlView.totalGames).toBe(8);
      expect(fromSqlView.wins).toBe(4);
      expect(fromSqlView.losses).toBe(3); // 2 computer_win + 1 forfeit
      expect(fromSqlView.forfeits).toBe(1);
      expect(fromSqlView.draws).toBe(1);
      expect(fromSqlView.winRate).toBe(50);

      const trend = buildCumulativeWinRateTrend(jsSessions);
      expect(trend).toHaveLength(8);
      expect(trend[trend.length - 1]?.cumulativeWinRate).toBe(50);
    } finally {
      await db.close();
    }
  });

  it('invokes Edge Functions with Bearer JWT and maps PostgREST profile/stats responses cleanly', async () => {
    const capturedAuthHeaders: string[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers);
      const authHeader = headers.get('Authorization') ?? '';

      if (url.includes('/auth/v1/token')) {
        return new Response(
          JSON.stringify({
            access_token: 'jwt_live_token_abc',
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: 'refresh_xyz',
            user: {
              id: TEST_USER,
              aud: 'authenticated',
              role: 'authenticated',
              email: 'player@example.com',
              email_confirmed_at: '2026-12-04T10:00:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/functions/v1/game-create')) {
        capturedAuthHeaders.push(authHeader);
        return new Response(
          JSON.stringify({
            data: {
              id: '99999999-9999-4999-8999-999999999999',
              userId: TEST_USER,
              difficulty: 'godlike',
              status: 'in_progress',
              result: null,
              board: Array.from({ length: 6 }, () => Array(7).fill(0)),
              moves: [],
              winningCells: [],
              startedAt: '2026-12-04T12:00:00Z',
              completedAt: null,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/functions/v1/game-move')) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'INVALID_MOVE',
              message: 'Selected column is invalid or already full',
            },
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/rest/v1/profiles') && init?.method === 'PATCH') {
        return new Response(
          JSON.stringify({
            code: '23505',
            message: 'duplicate key value violates unique constraint "profiles_username_lower_uidx"',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const gateway = createProductionSupabaseGateway(
      {
        url: 'https://testref.supabase.co',
        publishableKey: 'sb_publishable_test_12345',
      },
      { fetchImpl: mockFetch },
    );

    await gateway.auth.signInWithPassword({
      email: 'player@example.com',
      password: 'ValidPassword123',
    });

    const created = await gateway.games.createGame('godlike');
    expect(created.difficulty).toBe('godlike');
    expect(capturedAuthHeaders[0]).toBe('Bearer jwt_live_token_abc');

    await expect(
      gateway.games.makeMove({
        gameId: created.id,
        column: 4,
        expectedPly: 0,
      }),
    ).rejects.toThrow('Selected column is invalid or already full');

    await expect(gateway.profile.updateUsername('duplicate_name')).rejects.toThrow(
      /already taken/i,
    );
  });
});

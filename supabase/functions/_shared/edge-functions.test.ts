import type { AuthTokenVerifier } from './auth.ts';
import type { DbGameRow, Difficulty, GameResult, MoveRecordDto } from './contract.ts';
import { HttpEngineClient, signEnginePayload, type EngineClient } from './engine-client.ts';
import {
  createGameAbandonHandler,
  createGameCreateHandler,
  createGameMoveHandler,
  type GameRepository,
} from './game-service.ts';
import { ApiError } from './http.ts';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const GAME_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function emptyBoard(): number[][] {
  return Array.from({ length: 6 }, () => Array(7).fill(0));
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEquals<T>(actual: T, expected: T, label = ''): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${label ? label + ': ' : ''}expected ${b}, got ${a}`);
  }
}

function createFakeDeps() {
  const games = new Map<string, DbGameRow>();
  let rateLimited = false;
  let forceInternalFailure = false;

  const auth: AuthTokenVerifier = {
    async verifyBearerToken(jwt: string) {
      if (jwt === 'token.user.a') return { userId: USER_A };
      if (jwt === 'token.user.b') return { userId: USER_B };
      throw new ApiError(401, 'UNAUTHORIZED', 'Invalid token');
    },
  };

  const repo: GameRepository = {
    async createGame(userId: string, difficulty: Difficulty) {
      if (forceInternalFailure) {
        throw new Error('FATAL: password authentication failed for postgres_internal');
      }
      if (rateLimited) {
        throw new ApiError(429, 'RATE_LIMITED', 'Too many games created');
      }
      for (const existing of games.values()) {
        if (existing.user_id === userId && existing.status === 'in_progress') {
          existing.status = 'abandoned';
          existing.completed_at = '2026-12-04T12:00:00Z';
        }
      }
      const created: DbGameRow = {
        id: GAME_1,
        user_id: userId,
        difficulty,
        result: null,
        status: 'in_progress',
        moves: [],
        board_state: emptyBoard(),
        started_at: '2026-12-04T12:00:00Z',
        completed_at: null,
      };
      games.set(created.id, created);
      return created;
    },

    async getOwnedGame(userId: string, gameId: string) {
      const row = games.get(gameId);
      if (!row || row.user_id !== userId) {
        return null;
      }
      return structuredClone(row);
    },

    async applyTurn(params: {
      userId: string;
      gameId: string;
      expectedPly: number;
      boardState: number[][];
      newMoves: MoveRecordDto[];
      status: 'in_progress' | 'completed';
      result: GameResult | null;
    }) {
      const row = games.get(params.gameId);
      if (!row || row.user_id !== params.userId) {
        throw new ApiError(404, 'GAME_NOT_FOUND', 'Not found');
      }
      if (row.status !== 'in_progress' || row.moves.length !== params.expectedPly) {
        throw new ApiError(409, 'STALE_GAME_STATE', 'Stale');
      }
      row.board_state = params.boardState;
      row.moves = [...row.moves, ...params.newMoves];
      row.status = params.status;
      row.result = params.result;
      row.completed_at = params.status === 'completed' ? '2026-12-04T12:05:00Z' : null;
      return structuredClone(row);
    },

    async abandonGame(userId: string, gameId: string) {
      const row = games.get(gameId);
      if (!row || row.user_id !== userId) {
        throw new ApiError(404, 'GAME_NOT_FOUND', 'Not found');
      }
      if (row.status === 'completed') {
        throw new ApiError(409, 'STALE_GAME_STATE', 'Already completed');
      }
      row.status = 'abandoned';
      row.completed_at = '2026-12-04T12:06:00Z';
      return structuredClone(row);
    },
  };

  const engine: EngineClient = {
    async playTurn({ board, column }) {
      if (board[0]?.[column - 1] !== 0) {
        throw new ApiError(422, 'INVALID_MOVE', 'Column is full');
      }
      const next = structuredClone(board);
      let placedRow = 6;
      for (let r = 5; r >= 0; r--) {
        if (next[r]![column - 1] === 0) {
          next[r]![column - 1] = 1;
          placedRow = r + 1;
          break;
        }
      }
      // Check horizontal win on bottom row for test scenario
      if ([0, 1, 2, 3].every((c) => next[5]![c] === 1)) {
        return {
          board: next,
          userMove: { player: 1, column, row: placedRow },
          computerMove: null,
          status: 'completed',
          result: 'user_win',
          winningCells: [
            { row: 5, col: 0 },
            { row: 5, col: 1 },
            { row: 5, col: 2 },
            { row: 5, col: 3 },
          ],
        };
      }
      next[5]![6] = 2;
      return {
        board: next,
        userMove: { player: 1, column, row: placedRow },
        computerMove: { player: 2, column: 7, row: 6 },
        status: 'in_progress',
        result: null,
        winningCells: [],
      };
    },
  };

  return {
    deps: { auth, repo, engine },
    setRateLimited: (v: boolean) => {
      rateLimited = v;
    },
    setInternalFailure: (v: boolean) => {
      forceInternalFailure = v;
    },
    games,
  };
}

function jsonReq(url: string, body: unknown, opts?: { token?: string; origin?: string; method?: string }) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (opts?.token) headers.set('Authorization', `Bearer ${opts.token}`);
  if (opts?.origin) headers.set('Origin', opts.origin);
  return new Request(url, {
    method: opts?.method ?? 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

Deno.test('Edge Functions reject unauthenticated, malformed-bearer, and disallowed-origin requests', async () => {
  const { deps } = createFakeDeps();
  const createHandler = createGameCreateHandler(deps);

  const noAuth = await createHandler(jsonReq('https://edge.local/game-create', { difficulty: 'easy' }));
  assertEquals(noAuth.status, 401);

  const badJwt = await createHandler(
    jsonReq('https://edge.local/game-create', { difficulty: 'easy' }, { token: 'forged.jwt' }),
  );
  assertEquals(badJwt.status, 401);

  const evilOrigin = await createHandler(
    jsonReq(
      'https://edge.local/game-create',
      { difficulty: 'easy' },
      { token: 'token.user.a', origin: 'https://attacker.example' },
    ),
  );
  assertEquals(evilOrigin.status, 403);
});

Deno.test('Edge Functions reject injected user_id, forged results, out-of-range columns, and oversized payloads', async () => {
  const { deps } = createFakeDeps();
  const createHandler = createGameCreateHandler(deps);
  const moveHandler = createGameMoveHandler(deps);

  // Attempt to inject user_id into create request
  const injectedUser = await createHandler(
    jsonReq(
      'https://edge.local/game-create',
      { difficulty: 'hard', user_id: USER_B },
      { token: 'token.user.a' },
    ),
  );
  assertEquals(injectedUser.status, 400);

  // Valid create derives userId exclusively from verified token
  const validCreate = await createHandler(
    jsonReq('https://edge.local/game-create', { difficulty: 'hard' }, { token: 'token.user.a' }),
  );
  assertEquals(validCreate.status, 201);
  const createdBody = await validCreate.json();
  assertEquals(createdBody.data.userId, USER_A);

  // Out-of-range column (8) and forged result field rejected
  const badCol = await moveHandler(
    jsonReq(
      'https://edge.local/game-move',
      { gameId: GAME_1, column: 8, expectedPly: 0 },
      { token: 'token.user.a' },
    ),
  );
  assertEquals(badCol.status, 400);

  const forgedResult = await moveHandler(
    jsonReq(
      'https://edge.local/game-move',
      { gameId: GAME_1, column: 4, expectedPly: 0, result: 'user_win' },
      { token: 'token.user.a' },
    ),
  );
  assertEquals(forgedResult.status, 400);

  // Oversized payload (> 8 KB) rejected with 413
  const huge = new Request('https://edge.local/game-create', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer token.user.a',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ difficulty: 'easy', pad: 'x'.repeat(10_000) }),
  });
  const hugeResp = await createHandler(huge);
  assertEquals(hugeResp.status, 413);
});

Deno.test('Edge Functions enforce cross-user isolation, optimistic locking, completion, and abandon flows', async () => {
  const { deps, setRateLimited, setInternalFailure } = createFakeDeps();
  const createHandler = createGameCreateHandler(deps);
  const moveHandler = createGameMoveHandler(deps);
  const abandonHandler = createGameAbandonHandler(deps);

  await createHandler(
    jsonReq('https://edge.local/game-create', { difficulty: 'godlike' }, { token: 'token.user.a' }),
  );

  // User B cannot play or abandon User A's game -> 404 (no existence leak)
  const crossMove = await moveHandler(
    jsonReq(
      'https://edge.local/game-move',
      { gameId: GAME_1, column: 1, expectedPly: 0 },
      { token: 'token.user.b' },
    ),
  );
  assertEquals(crossMove.status, 404);

  const crossAbandon = await abandonHandler(
    jsonReq('https://edge.local/game-abandon', { gameId: GAME_1 }, { token: 'token.user.b' }),
  );
  assertEquals(crossAbandon.status, 404);

  // User A valid move advances ply from 0 -> 2
  const move1 = await moveHandler(
    jsonReq(
      'https://edge.local/game-move',
      { gameId: GAME_1, column: 1, expectedPly: 0 },
      { token: 'token.user.a' },
    ),
  );
  assertEquals(move1.status, 200);
  const move1Json = await move1.json();
  assertEquals(move1Json.data.moves.length, 2);

  // Replaying expectedPly=0 fails with 409 STALE_GAME_STATE
  const replay = await moveHandler(
    jsonReq(
      'https://edge.local/game-move',
      { gameId: GAME_1, column: 2, expectedPly: 0 },
      { token: 'token.user.a' },
    ),
  );
  assertEquals(replay.status, 409);

  // User A abandons game -> status='abandoned'
  const abandoned = await abandonHandler(
    jsonReq('https://edge.local/game-abandon', { gameId: GAME_1 }, { token: 'token.user.a' }),
  );
  assertEquals(abandoned.status, 200);
  const abandonedJson = await abandoned.json();
  assertEquals(abandonedJson.data.status, 'abandoned');

  // Rate limit maps to 429
  setRateLimited(true);
  const limited = await createHandler(
    jsonReq('https://edge.local/game-create', { difficulty: 'easy' }, { token: 'token.user.a' }),
  );
  assertEquals(limited.status, 429);
  setRateLimited(false);

  // Internal DB error returns sanitized 500 without leaking raw error details
  setInternalFailure(true);
  const internal = await createHandler(
    jsonReq('https://edge.local/game-create', { difficulty: 'easy' }, { token: 'token.user.a' }),
  );
  assertEquals(internal.status, 500);
  const errText = await internal.text();
  assert(!errText.includes('postgres_internal'), 'Raw DB error leaked in HTTP response');
});

Deno.test('HttpEngineClient signs requests with HMAC-SHA256 matching Python engine verification vector', async () => {
  const secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const body = '{"board":[[0,0,0,0,0,0,0]],"column":4,"difficulty":"easy"}';
  const sig = await signEnginePayload(secret, '1700000000', body);
  // Exact digest verified against Python `engine/service/security.py:compute_hmac_signature`
  assertEquals(sig, '11a5ca92ea1deaaff66d8c2de14e8f20f342351c04107a33add13f55d942c521');
  assertEquals(sig.length, 64);

  const captured: Record<string, string> = {};
  const client = new HttpEngineClient({
    baseUrl: 'http://127.0.0.1:8787',
    hmacSecret: secret,
    fetchImpl: async (_input, init) => {
      const h = new Headers(init?.headers);
      h.forEach((v, k) => {
        captured[k.toLowerCase()] = v;
      });
      return new Response(
        JSON.stringify({
          board: emptyBoard(),
          userMove: { player: 1, column: 4, row: 6 },
          computerMove: { player: 2, column: 3, row: 6 },
          status: 'in_progress',
          result: null,
          winningCells: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });

  const turn = await client.playTurn({ board: emptyBoard(), column: 4, difficulty: 'easy' });
  assertEquals(turn.userMove.column, 4);
  assert(Boolean(captured['x-engine-timestamp']), 'Timestamp header set');
  assertEquals(captured['x-engine-signature']?.length, 64);
});

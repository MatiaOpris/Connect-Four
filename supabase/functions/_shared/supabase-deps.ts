import { createClient } from '@supabase/supabase-js';
import type { AuthTokenVerifier } from './auth.ts';
import type { DbGameRow, Difficulty, GameResult, MoveRecordDto } from './contract.ts';
import { HttpEngineClient } from './engine-client.ts';
import type { EdgeHandlerDependencies, GameRepository } from './game-service.ts';
import { ApiError } from './http.ts';

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value;
}

function mapRpcError(errorMessage: string): never {
  if (errorMessage.includes('RATE_LIMIT_EXCEEDED')) {
    throw new ApiError(429, 'RATE_LIMITED', 'Too many games created; please wait a moment');
  }
  if (errorMessage.includes('GAME_NOT_FOUND')) {
    throw new ApiError(404, 'GAME_NOT_FOUND', 'Game session not found');
  }
  if (
    errorMessage.includes('STALE_OR_FINISHED_GAME') ||
    errorMessage.includes('GAME_ALREADY_COMPLETED')
  ) {
    throw new ApiError(409, 'STALE_GAME_STATE', 'Game session is already finished or out of date');
  }
  throw new Error(errorMessage);
}

export function buildProductionEdgeDependencies(): EdgeHandlerDependencies {
  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const engineUrl = requiredEnv('ENGINE_URL');
  const engineSecret = requiredEnv('ENGINE_HMAC_SECRET');

  const anonClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const auth: AuthTokenVerifier = {
    async verifyBearerToken(jwt: string) {
      const { data, error } = await anonClient.auth.getUser(jwt);
      if (error || !data.user) {
        throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
      }
      return { userId: data.user.id };
    },
  };

  const repo: GameRepository = {
    async createGame(userId: string, difficulty: Difficulty): Promise<DbGameRow> {
      const { data, error } = await serviceClient.rpc('rpc_create_game', {
        p_user_id: userId,
        p_difficulty: difficulty,
      });
      if (error || !data) {
        mapRpcError(error?.message ?? 'Failed to create game');
      }
      return data as DbGameRow;
    },

    async getOwnedGame(userId: string, gameId: string): Promise<DbGameRow | null> {
      const { data, error } = await serviceClient
        .from('games')
        .select('*')
        .eq('id', gameId)
        .eq('user_id', userId)
        .maybeSingle();
      if (error) {
        throw new Error(error.message);
      }
      return (data as DbGameRow | null) ?? null;
    },

    async applyTurn(params: {
      userId: string;
      gameId: string;
      expectedPly: number;
      boardState: number[][];
      newMoves: MoveRecordDto[];
      status: 'in_progress' | 'completed';
      result: GameResult | null;
    }): Promise<DbGameRow> {
      const { data, error } = await serviceClient.rpc('rpc_apply_turn', {
        p_user_id: params.userId,
        p_game_id: params.gameId,
        p_expected_ply: params.expectedPly,
        p_board_state: params.boardState,
        p_new_moves: params.newMoves,
        p_status: params.status,
        p_result: params.result,
      });
      if (error || !data) {
        mapRpcError(error?.message ?? 'Failed to apply move');
      }
      return data as DbGameRow;
    },

    async abandonGame(userId: string, gameId: string): Promise<DbGameRow> {
      const { data, error } = await serviceClient.rpc('rpc_abandon_game', {
        p_user_id: userId,
        p_game_id: gameId,
      });
      if (error || !data) {
        mapRpcError(error?.message ?? 'Failed to abandon game');
      }
      return data as DbGameRow;
    },
  };

  const engine = new HttpEngineClient({
    baseUrl: engineUrl,
    hmacSecret: engineSecret,
  });

  return {
    auth,
    repo,
    engine,
    allowedOriginsCsv: Deno.env.get('ALLOWED_ORIGINS') ?? undefined,
  };
}

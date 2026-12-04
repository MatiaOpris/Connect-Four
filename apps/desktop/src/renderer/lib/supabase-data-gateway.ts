import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import {
  DIFFICULTIES,
  type BoardGrid,
  type Difficulty,
  type DifficultyStats,
  type GameResult,
  type GameSession,
  type GameStatus,
  type MoveRecord,
  type UserProfile,
  type UserStatistics,
  type WinningCell,
} from '@shared/game-types';
import type { DesktopSecureBridge } from '@shared/ipc-contract';
import type { AppBackendGateway, GamesGateway, ProfileGateway } from './backend-types';
import { createSupabaseAuthGateway } from './supabase-auth-gateway';
import { createDesktopSupabaseClient, type PublicSupabaseConfig } from './supabase-client';
import { UsernameSchema } from './validation';

interface DbGameRecord {
  id: string;
  user_id: string;
  difficulty: Difficulty;
  result: GameResult | null;
  status: GameStatus;
  moves: MoveRecord[];
  board_state: BoardGrid;
  started_at: string;
  completed_at: string | null;
}

export interface DbUserStatsViewRow {
  user_id: string;
  total_games: number;
  wins: number;
  losses: number;
  forfeits: number;
  draws: number;
  win_rate: number | string;
  by_difficulty: Record<
    Difficulty,
    {
      played: number;
      wins: number;
      losses: number;
      forfeits: number;
      draws: number;
    }
  >;
}

export function computeWinningCellsFromBoard(
  board: BoardGrid,
  result: GameResult | null,
): WinningCell[] {
  const target = result === 'user_win' ? 1 : result === 'computer_win' ? 2 : 0;
  if (target === 0 || board.length !== 6) return [];

  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r]?.[c + i] === target)) {
        return [0, 1, 2, 3].map((i) => ({ row: r, col: c + i }));
      }
    }
  }
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 7; c++) {
      if ([0, 1, 2, 3].every((i) => board[r + i]?.[c] === target)) {
        return [0, 1, 2, 3].map((i) => ({ row: r + i, col: c }));
      }
    }
  }
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r + i]?.[c + i] === target)) {
        return [0, 1, 2, 3].map((i) => ({ row: r + i, col: c + i }));
      }
    }
  }
  for (let r = 3; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r - i]?.[c + i] === target)) {
        return [0, 1, 2, 3].map((i) => ({ row: r - i, col: c + i }));
      }
    }
  }
  return [];
}

function mapDbGameRecord(row: DbGameRecord): GameSession {
  return {
    id: row.id,
    userId: row.user_id,
    difficulty: row.difficulty,
    status: row.status,
    result: row.result,
    board: row.board_state,
    moves: row.moves ?? [],
    winningCells: computeWinningCellsFromBoard(row.board_state, row.result),
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

export function createEmptyUserStatistics(): UserStatistics {
  const makeBucket = (difficulty: Difficulty): DifficultyStats => ({
    difficulty,
    played: 0,
    wins: 0,
    losses: 0,
    forfeits: 0,
    draws: 0,
    winRate: 0,
  });

  return {
    totalGames: 0,
    wins: 0,
    losses: 0,
    forfeits: 0,
    draws: 0,
    winRate: 0,
    byDifficulty: {
      easy: makeBucket('easy'),
      medium: makeBucket('medium'),
      hard: makeBucket('hard'),
      godlike: makeBucket('godlike'),
    },
  };
}

export function mapDbStatsRowToUserStatistics(row: DbUserStatsViewRow | null): UserStatistics {
  if (!row) {
    return createEmptyUserStatistics();
  }

  const byDifficulty = {} as Record<Difficulty, DifficultyStats>;
  for (const diff of DIFFICULTIES) {
    const raw = row.by_difficulty?.[diff] ?? {
      played: 0,
      wins: 0,
      losses: 0,
      forfeits: 0,
      draws: 0,
    };
    const played = Number(raw.played ?? 0);
    const wins = Number(raw.wins ?? 0);
    byDifficulty[diff] = {
      difficulty: diff,
      played,
      wins,
      losses: Number(raw.losses ?? 0),
      forfeits: Number(raw.forfeits ?? 0),
      draws: Number(raw.draws ?? 0),
      winRate: played > 0 ? Number(((100 * wins) / played).toFixed(2)) : 0,
    };
  }

  return {
    totalGames: Number(row.total_games ?? 0),
    wins: Number(row.wins ?? 0),
    losses: Number(row.losses ?? 0),
    forfeits: Number(row.forfeits ?? 0),
    draws: Number(row.draws ?? 0),
    winRate: Number(Number(row.win_rate ?? 0).toFixed(2)),
    byDifficulty,
  };
}

async function invokeEdgeFunction<TResponse>(
  supabase: SupabaseClient,
  functionName: string,
  body: Record<string, unknown>,
): Promise<TResponse> {
  const { data, error } = await supabase.functions.invoke<{
    data?: TResponse;
    error?: { code?: string; message?: string };
  }>(functionName, {
    method: 'POST',
    body,
  });

  if (error) {
    if (error instanceof FunctionsHttpError) {
      try {
        const errPayload = (await error.context.json()) as {
          error?: { message?: string };
        };
        if (errPayload?.error?.message) {
          throw new Error(errPayload.error.message);
        }
      } catch (inner) {
        if (inner instanceof Error && inner.message !== error.message) {
          throw inner;
        }
      }
    }
    throw new Error(error.message || `Server action ${functionName} failed`);
  }

  if (!data || !data.data) {
    throw new Error(data?.error?.message ?? 'Malformed response from game server');
  }
  return data.data;
}

export function createSupabaseProfileGateway(supabase: SupabaseClient): ProfileGateway {
  return {
    async getProfile(): Promise<UserProfile> {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session?.user) {
        throw new Error('Not authenticated');
      }
      const authUser = sessionData.session.user;

      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, avatar_url, created_at')
        .eq('id', authUser.id)
        .single();

      if (error || !data) {
        throw new Error(error?.message ?? 'Unable to load player profile');
      }

      return {
        id: data.id as string,
        username: data.username as string,
        email: authUser.email ?? '',
        avatarUrl: (data.avatar_url as string | null) ?? null,
        createdAt: data.created_at as string,
      };
    },

    async updateUsername(rawUsername: string): Promise<UserProfile> {
      const username = UsernameSchema.parse(rawUsername);
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session?.user) {
        throw new Error('Not authenticated');
      }
      const authUser = sessionData.session.user;

      const { data, error } = await supabase
        .from('profiles')
        .update({ username })
        .eq('id', authUser.id)
        .select('id, username, avatar_url, created_at')
        .single();

      if (error) {
        if (error.code === '23505' || error.message.toLowerCase().includes('unique')) {
          throw new Error('That username is already taken. Choose another handle.');
        }
        throw new Error(error.message);
      }

      return {
        id: data.id as string,
        username: data.username as string,
        email: authUser.email ?? '',
        avatarUrl: (data.avatar_url as string | null) ?? null,
        createdAt: data.created_at as string,
      };
    },
  };
}

export function createSupabaseGamesGateway(supabase: SupabaseClient): GamesGateway {
  return {
    async createGame(difficulty: Difficulty): Promise<GameSession> {
      return await invokeEdgeFunction<GameSession>(supabase, 'game-create', { difficulty });
    },

    async makeMove({ gameId, column, expectedPly }): Promise<GameSession> {
      return await invokeEdgeFunction<GameSession>(supabase, 'game-move', {
        gameId,
        column,
        expectedPly,
      });
    },

    async abandonGame(gameId: string): Promise<GameSession> {
      return await invokeEdgeFunction<GameSession>(supabase, 'game-abandon', { gameId });
    },

    async getActiveGame(): Promise<GameSession | null> {
      const { data, error } = await supabase
        .from('games')
        .select('*')
        .eq('status', 'in_progress')
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      return data ? mapDbGameRecord(data as DbGameRecord) : null;
    },

    async listRecentGames(limit = 50): Promise<GameSession[]> {
      const { data, error } = await supabase
        .from('games')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(limit);

      if (error) {
        throw new Error(error.message);
      }
      return ((data as DbGameRecord[] | null) ?? []).map(mapDbGameRecord);
    },

    async getUserStatistics(): Promise<UserStatistics> {
      const { data, error } = await supabase.from('user_stats').select('*').maybeSingle();
      if (error) {
        throw new Error(error.message);
      }
      return mapDbStatsRowToUserStatistics((data as DbUserStatsViewRow | null) ?? null);
    },
  };
}

export function createProductionSupabaseGateway(
  config: PublicSupabaseConfig,
  opts?: { bridge?: DesktopSecureBridge; fetchImpl?: typeof fetch },
): AppBackendGateway {
  const supabase = createDesktopSupabaseClient(config, opts);
  return {
    auth: createSupabaseAuthGateway(supabase),
    profile: createSupabaseProfileGateway(supabase),
    games: createSupabaseGamesGateway(supabase),
  };
}

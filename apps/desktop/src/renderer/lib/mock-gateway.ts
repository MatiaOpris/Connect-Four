import type {
  BoardGrid,
  CellValue,
  Difficulty,
  GameResult,
  GameSession,
  UserProfile,
  WinningCell,
} from '@shared/game-types';
import type {
  AppBackendGateway,
  AuthChangeEvent,
  AuthSessionUser,
} from '@/lib/backend-types';
import { calculateStatisticsFromGames } from '@/lib/stats-calculator';

function createEmptyBoard(): BoardGrid {
  return Array.from({ length: 6 }, () => Array<CellValue>(7).fill(0));
}

function findFour(board: BoardGrid, player: 1 | 2): WinningCell[] {
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r]?.[c + i] === player)) {
        return [0, 1, 2, 3].map((i) => ({ row: r, col: c + i }));
      }
    }
  }
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 7; c++) {
      if ([0, 1, 2, 3].every((i) => board[r + i]?.[c] === player)) {
        return [0, 1, 2, 3].map((i) => ({ row: r + i, col: c }));
      }
    }
  }
  return [];
}

/**
 * Deterministic in-memory gateway used strictly for isolated UI unit tests.
 * Never used in production (production exclusively uses Supabase Auth + Edge Functions).
 */
export function createInMemoryTestGateway(opts?: {
  initialUser?: AuthSessionUser | null;
  initialUsername?: string;
  initialGames?: GameSession[];
}): AppBackendGateway {
  let currentUser: AuthSessionUser | null =
    opts?.initialUser === undefined
      ? { id: '11111111-1111-4111-8111-111111111111', email: 'player@example.com', emailConfirmed: true }
      : opts.initialUser;

  let profile: UserProfile = {
    id: currentUser?.id ?? '11111111-1111-4111-8111-111111111111',
    username: opts?.initialUsername ?? 'ArcadePlayer',
    email: currentUser?.email ?? 'player@example.com',
    avatarUrl: null,
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  const games = new Map<string, GameSession>();
  for (const g of opts?.initialGames ?? []) {
    games.set(g.id, structuredClone(g));
  }

  const listeners = new Set<(event: AuthChangeEvent, user: AuthSessionUser | null) => void>();
  const notify = (event: AuthChangeEvent) => {
    for (const fn of listeners) fn(event, currentUser);
  };

  let seq = 1;

  return {
    auth: {
      async getCurrentUser() {
        return currentUser;
      },
      onAuthStateChange(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      async signInWithPassword({ email, password }) {
        if (password === 'wrong-password') {
          throw new Error('Invalid login credentials');
        }
        currentUser = {
          id: '11111111-1111-4111-8111-111111111111',
          email,
          emailConfirmed: true,
        };
        profile = { ...profile, email };
        notify('SIGNED_IN');
        return currentUser;
      },
      async signUp({ username, email }) {
        profile = { ...profile, username, email };
        return { requiresEmailVerification: true, email };
      },
      async verifyEmailOtp({ email, token }) {
        if (token === '000000') {
          throw new Error('Invalid verification code');
        }
        currentUser = {
          id: '11111111-1111-4111-8111-111111111111',
          email,
          emailConfirmed: true,
        };
        notify('SIGNED_IN');
        return currentUser;
      },
      async exchangeAuthCode() {
        currentUser = {
          id: '11111111-1111-4111-8111-111111111111',
          email: profile.email,
          emailConfirmed: true,
        };
        notify('SIGNED_IN');
        return currentUser;
      },
      async requestPasswordReset() {
        return;
      },
      async updatePassword() {
        notify('USER_UPDATED');
      },
      async signOut() {
        currentUser = null;
        notify('SIGNED_OUT');
      },
      async getSessionStorageStatus() {
        return { persistentEncryptionAvailable: true, backend: 'os-keychain' };
      },
    },

    profile: {
      async getProfile() {
        return structuredClone(profile);
      },
      async updateUsername(username: string) {
        if (username.toLowerCase() === 'taken_handle') {
          throw new Error('Username is already taken');
        }
        profile = { ...profile, username };
        return structuredClone(profile);
      },
    },

    games: {
      async createGame(difficulty: Difficulty) {
        for (const existing of games.values()) {
          if (existing.status === 'in_progress') {
            existing.status = 'abandoned';
            existing.completedAt = new Date().toISOString();
          }
        }
        const id = `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
        const session: GameSession = {
          id,
          userId: profile.id,
          difficulty,
          status: 'in_progress',
          result: null,
          board: createEmptyBoard(),
          moves: [],
          winningCells: [],
          startedAt: new Date().toISOString(),
          completedAt: null,
        };
        games.set(id, session);
        return structuredClone(session);
      },

      async makeMove({ gameId, column, expectedPly }) {
        const game = games.get(gameId);
        if (!game) throw new Error('Game not found');
        if (game.moves.length !== expectedPly) throw new Error('Stale game state');
        const colIdx = column - 1;
        if (game.board[0]?.[colIdx] !== 0) {
          throw new Error('Selected column is full');
        }

        let userRow = 6;
        for (let r = 5; r >= 0; r--) {
          if (game.board[r]![colIdx] === 0) {
            game.board[r]![colIdx] = 1;
            userRow = r + 1;
            break;
          }
        }
        game.moves.push({
          ply: game.moves.length + 1,
          player: 1,
          column,
          row: userRow,
        });

        const userWin = findFour(game.board, 1);
        if (userWin.length === 4) {
          game.status = 'completed';
          game.result = 'user_win' as GameResult;
          game.winningCells = userWin;
          game.completedAt = new Date().toISOString();
          return structuredClone(game);
        }

        // Deterministic reply in rightmost open column not equal to column if possible
        const replyColIdx = [6, 5, 4, 3, 2, 1, 0].find((c) => game.board[0]![c] === 0);
        if (replyColIdx !== undefined) {
          let compRow = 6;
          for (let r = 5; r >= 0; r--) {
            if (game.board[r]![replyColIdx] === 0) {
              game.board[r]![replyColIdx] = 2;
              compRow = r + 1;
              break;
            }
          }
          game.moves.push({
            ply: game.moves.length + 1,
            player: 2,
            column: replyColIdx + 1,
            row: compRow,
          });
        }

        return structuredClone(game);
      },

      async abandonGame(gameId: string) {
        const game = games.get(gameId);
        if (!game) throw new Error('Game not found');
        game.status = 'abandoned';
        game.completedAt = new Date().toISOString();
        return structuredClone(game);
      },

      async getActiveGame() {
        for (const g of games.values()) {
          if (g.status === 'in_progress') return structuredClone(g);
        }
        return null;
      },

      async listRecentGames(limit = 50) {
        return Array.from(games.values())
          .slice()
          .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
          .slice(0, limit)
          .map((g) => structuredClone(g));
      },

      async getUserStatistics() {
        return calculateStatisticsFromGames(Array.from(games.values()));
      },
    },
  };
}

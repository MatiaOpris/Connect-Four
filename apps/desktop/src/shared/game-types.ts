export const DIFFICULTIES = ['easy', 'medium', 'hard', 'godlike'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type GameStatus = 'in_progress' | 'completed' | 'abandoned';
export type GameResult = 'user_win' | 'computer_win' | 'draw';
export type CellValue = 0 | 1 | 2;

/** 6 rows (0 = top, 5 = bottom) x 7 columns (0 = A, 6 = G) */
export type BoardGrid = CellValue[][];

export interface MoveRecord {
  ply: number;
  player: 1 | 2;
  column: number; // 1..7 (matches engine convention)
  row: number; // 1..6 (1 = top, 6 = bottom, matches engine convention)
}

export interface WinningCell {
  row: number; // 0..5
  col: number; // 0..6
}

export interface GameSession {
  id: string;
  userId: string;
  difficulty: Difficulty;
  status: GameStatus;
  result: GameResult | null;
  board: BoardGrid;
  moves: MoveRecord[];
  winningCells: WinningCell[];
  startedAt: string;
  completedAt: string | null;
}

export interface DifficultyStats {
  difficulty: Difficulty;
  played: number;
  wins: number;
  losses: number;
  forfeits: number;
  draws: number;
  winRate: number;
}

export interface UserStatistics {
  totalGames: number;
  wins: number;
  losses: number;
  forfeits: number;
  draws: number;
  winRate: number;
  byDifficulty: Record<Difficulty, DifficultyStats>;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  avatarUrl: string | null;
  createdAt: string;
}

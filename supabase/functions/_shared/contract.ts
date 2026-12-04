export type Difficulty = 'easy' | 'medium' | 'hard' | 'godlike';
export type GameStatus = 'in_progress' | 'completed' | 'abandoned';
export type GameResult = 'user_win' | 'computer_win' | 'draw';

export interface MoveRecordDto {
  ply: number;
  player: 1 | 2;
  column: number;
  row: number;
}

export interface WinningCellDto {
  row: number;
  col: number;
}

export interface DbGameRow {
  id: string;
  user_id: string;
  difficulty: Difficulty;
  result: GameResult | null;
  status: GameStatus;
  moves: MoveRecordDto[];
  board_state: number[][];
  started_at: string;
  completed_at: string | null;
}

export interface GameSessionDto {
  id: string;
  userId: string;
  difficulty: Difficulty;
  status: GameStatus;
  result: GameResult | null;
  board: number[][];
  moves: MoveRecordDto[];
  winningCells: WinningCellDto[];
  startedAt: string;
  completedAt: string | null;
}

export function locateWinningCells(board: number[][], result: GameResult | null): WinningCellDto[] {
  const player = result === 'user_win' ? 1 : result === 'computer_win' ? 2 : 0;
  if (player === 0 || board.length !== 6) {
    return [];
  }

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
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r + i]?.[c + i] === player)) {
        return [0, 1, 2, 3].map((i) => ({ row: r + i, col: c + i }));
      }
    }
  }
  for (let r = 3; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      if ([0, 1, 2, 3].every((i) => board[r - i]?.[c + i] === player)) {
        return [0, 1, 2, 3].map((i) => ({ row: r - i, col: c + i }));
      }
    }
  }
  return [];
}

export function mapDbGameToDto(
  row: DbGameRow,
  explicitWinningCells?: WinningCellDto[],
): GameSessionDto {
  return {
    id: row.id,
    userId: row.user_id,
    difficulty: row.difficulty,
    status: row.status,
    result: row.result,
    board: row.board_state,
    moves: row.moves,
    winningCells: explicitWinningCells ?? locateWinningCells(row.board_state, row.result),
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

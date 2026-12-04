import {
  DIFFICULTIES,
  type Difficulty,
  type DifficultyStats,
  type GameSession,
  type UserStatistics,
} from '@shared/game-types';

function emptyDifficultyStats(difficulty: Difficulty): DifficultyStats {
  return {
    difficulty,
    played: 0,
    wins: 0,
    losses: 0,
    forfeits: 0,
    draws: 0,
    winRate: 0,
  };
}

/**
 * Pure client-side statistics aggregator guaranteed to match `public.user_stats` SQL view:
 * - Includes completed games (`status === 'completed'`)
 * - Includes forfeited games with >= 1 move (`status === 'abandoned' && moves.length >= 1`) as losses
 * - Excludes 0-move abandoned drafts and active `in_progress` games
 */
export function calculateStatisticsFromGames(games: readonly GameSession[]): UserStatistics {
  const byDifficulty: Record<Difficulty, DifficultyStats> = {
    easy: emptyDifficultyStats('easy'),
    medium: emptyDifficultyStats('medium'),
    hard: emptyDifficultyStats('hard'),
    godlike: emptyDifficultyStats('godlike'),
  };

  let totalGames = 0;
  let wins = 0;
  let losses = 0;
  let forfeits = 0;
  let draws = 0;

  for (const game of games) {
    const isForfeit = game.status === 'abandoned' && game.moves.length >= 1;
    const isCompleted = game.status === 'completed';
    if (!isCompleted && !isForfeit) {
      continue;
    }

    const bucket = byDifficulty[game.difficulty];
    totalGames += 1;
    bucket.played += 1;

    if (isCompleted && game.result === 'user_win') {
      wins += 1;
      bucket.wins += 1;
    } else if (isForfeit) {
      losses += 1;
      forfeits += 1;
      bucket.losses += 1;
      bucket.forfeits += 1;
    } else if (isCompleted && game.result === 'computer_win') {
      losses += 1;
      bucket.losses += 1;
    } else if (isCompleted && game.result === 'draw') {
      draws += 1;
      bucket.draws += 1;
    }
  }

  for (const diff of DIFFICULTIES) {
    const b = byDifficulty[diff];
    b.winRate = b.played > 0 ? Number(((100 * b.wins) / b.played).toFixed(2)) : 0;
  }

  const winRate = totalGames > 0 ? Number(((100 * wins) / totalGames).toFixed(2)) : 0;

  return {
    totalGames,
    wins,
    losses,
    forfeits,
    draws,
    winRate,
    byDifficulty,
  };
}

export interface WinRateTrendPoint {
  matchNumber: number;
  cumulativeWinRate: number;
  outcomeLabel: string;
}

export function buildCumulativeWinRateTrend(games: readonly GameSession[]): WinRateTrendPoint[] {
  const eligible = games
    .filter((g) => g.status === 'completed' || (g.status === 'abandoned' && g.moves.length >= 1))
    .slice()
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());

  let runningWins = 0;
  return eligible.map((game, idx) => {
    const matchNumber = idx + 1;
    const won = game.status === 'completed' && game.result === 'user_win';
    if (won) runningWins += 1;
    const outcomeLabel = won
      ? 'Win'
      : game.status === 'abandoned'
        ? 'Forfeit'
        : game.result === 'draw'
          ? 'Draw'
          : 'Loss';
    return {
      matchNumber,
      cumulativeWinRate: Number(((100 * runningWins) / matchNumber).toFixed(1)),
      outcomeLabel,
    };
  });
}

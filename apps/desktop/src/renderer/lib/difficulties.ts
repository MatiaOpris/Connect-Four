import type { Difficulty } from '@shared/game-types';

export interface DifficultyMetadata {
  id: Difficulty;
  label: string;
  tagline: string;
  description: string;
  algorithmSummary: string;
  tierRating: 1 | 2 | 3 | 4;
  badgeClass: string;
  borderAccentClass: string;
  glowClass: string;
}

export const DIFFICULTY_CATALOG: Record<Difficulty, DifficultyMetadata> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    tagline: 'Relaxed warm-up',
    description:
      'Drops pieces into uniformly random open columns without tactical lookahead. Ideal for learning board patterns and testing combinations.',
    algorithmSummary: 'Uniform random valid-column selection',
    tierRating: 1,
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    borderAccentClass: 'hover:border-emerald-400/50 data-[selected=true]:border-emerald-400',
    glowClass: 'from-emerald-500/15 via-transparent to-transparent',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    tagline: 'Opportunistic reactive play',
    description:
      'Checks localized adjacency cues near corner formations and otherwise selects unpredictable open columns.',
    algorithmSummary: 'Edge-localized adjacency check + stochastic fallback',
    tierRating: 2,
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    borderAccentClass: 'hover:border-sky-400/50 data-[selected=true]:border-sky-400',
    glowClass: 'from-sky-500/15 via-transparent to-transparent',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    tagline: 'Tactical threat defender',
    description:
      'Actively scans every column for immediate four-in-a-row threats—blocking your winning alignments first and seizing immediate wins when open.',
    algorithmSummary: '1-ply threat blocking & immediate win detection',
    tierRating: 3,
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    borderAccentClass: 'hover:border-violet-400/50 data-[selected=true]:border-violet-400',
    glowClass: 'from-violet-500/15 via-transparent to-transparent',
  },
  godlike: {
    id: 'godlike',
    label: 'Godlike',
    tagline: 'Minimax tactical engine',
    description:
      'Combines immediate threat interception and win capture with a depth-2 Alpha-Beta pruned Minimax search and window-scoring heuristic.',
    algorithmSummary: 'Minimax search with Alpha-Beta pruning + window evaluation',
    tierRating: 4,
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    borderAccentClass: 'hover:border-rose-400/60 data-[selected=true]:border-rose-400',
    glowClass: 'from-rose-500/20 via-amber-500/5 to-transparent',
  },
};

export const DIFFICULTY_LIST: DifficultyMetadata[] = [
  DIFFICULTY_CATALOG.easy,
  DIFFICULTY_CATALOG.medium,
  DIFFICULTY_CATALOG.hard,
  DIFFICULTY_CATALOG.godlike,
];

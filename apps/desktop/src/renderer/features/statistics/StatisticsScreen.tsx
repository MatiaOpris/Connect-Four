import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Difficulty, GameSession, UserStatistics } from '@shared/game-types';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getMatchResultPresentation } from '@/features/dashboard/DashboardScreen';
import { DIFFICULTY_CATALOG, DIFFICULTY_LIST } from '@/lib/difficulties';
import { buildCumulativeWinRateTrend } from '@/lib/stats-calculator';
import { cn, formatDateTime, formatDuration, formatPercentage } from '@/lib/utils';

interface StatisticsScreenProps {
  stats: UserStatistics | undefined;
  games: GameSession[] | undefined;
  isLoading: boolean;
}

export function StatisticsScreen({ stats, games, isLoading }: StatisticsScreenProps) {
  const [filterDiff, setFilterDiff] = React.useState<'all' | Difficulty>('all');

  const filteredGames = React.useMemo(() => {
    const list = (games ?? []).filter((g) => g.status !== 'in_progress');
    if (filterDiff === 'all') return list;
    return list.filter((g) => g.difficulty === filterDiff);
  }, [filterDiff, games]);

  const outcomePieData = React.useMemo(() => {
    if (!stats) return [];
    return [
      { name: 'Wins', value: stats.wins, color: '#34d399' },
      { name: 'Losses', value: stats.losses, color: '#fb7185' },
      { name: 'Draws', value: stats.draws, color: '#94a3b8' },
    ].filter((d) => d.value > 0);
  }, [stats]);

  const difficultyBarData = React.useMemo(() => {
    if (!stats) return [];
    return DIFFICULTY_LIST.map((meta) => {
      const b = stats.byDifficulty[meta.id];
      return {
        name: meta.label,
        Wins: b.wins,
        Losses: b.losses,
        Draws: b.draws,
      };
    });
  }, [stats]);

  const trendData = React.useMemo(() => buildCumulativeWinRateTrend(games ?? []), [games]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          Statistics &amp; Match History
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Aggregated directly from your verified match records across every difficulty tier.
        </p>
      </div>

      {/* Top Summary Strip */}
      {isLoading || !stats ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <SummaryBox label="Win Percentage" value={formatPercentage(stats.winRate)} highlight />
          <SummaryBox label="Total Wins" value={String(stats.wins)} />
          <SummaryBox
            label="Total Losses"
            value={String(stats.losses)}
            note={stats.forfeits > 0 ? `${stats.forfeits} forfeit(s)` : undefined}
          />
          <SummaryBox label="Total Draws" value={String(stats.draws)} />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Outcome Distribution</CardTitle>
            <CardDescription>Overall career wins, losses, and draws</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {!stats || stats.totalGames === 0 ? (
              <EmptyChartPlaceholder text="Complete a match to unlock outcome distribution." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={outcomePieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                  >
                    {outcomePieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Results by Difficulty Tier</CardTitle>
            <CardDescription>Stacked match outcomes from Easy to Godlike</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {!stats || stats.totalGames === 0 ? (
              <EmptyChartPlaceholder text="Play matches across difficulty tiers to compare performance." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={difficultyBarData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Wins" stackId="a" fill="#34d399" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Losses" stackId="a" fill="#fb7185" />
                  <Bar dataKey="Draws" stackId="a" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Win Rate Progression + Per-Difficulty Table */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Cumulative Win-Rate Trend</CardTitle>
            <CardDescription>Career win percentage progression over time</CardDescription>
          </CardHeader>
          <CardContent className="h-60">
            {trendData.length === 0 ? (
              <EmptyChartPlaceholder text="No completed matches yet." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="matchNumber" stroke="#94a3b8" fontSize={12} />
                  <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="cumulativeWinRate"
                    name="Win %"
                    stroke="#fbbf24"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#fbbf24' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Difficulty Breakdown</CardTitle>
            <CardDescription>Exact games, wins, losses, draws, and win rate</CardDescription>
          </CardHeader>
          <CardContent>
            {!stats ? (
              <Skeleton className="h-48" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-muted-foreground">
                      <th className="pb-2.5 font-medium">Difficulty</th>
                      <th className="pb-2.5 font-medium">Games</th>
                      <th className="pb-2.5 font-medium">Wins</th>
                      <th className="pb-2.5 font-medium">Losses</th>
                      <th className="pb-2.5 font-medium">Draws</th>
                      <th className="pb-2.5 text-right font-medium">Win %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono">
                    {DIFFICULTY_LIST.map((meta) => {
                      const row = stats.byDifficulty[meta.id];
                      return (
                        <tr key={meta.id}>
                          <td className="py-3 font-sans font-semibold text-foreground">
                            {meta.label}
                          </td>
                          <td className="py-3">{row.played}</td>
                          <td className="py-3 text-emerald-300">{row.wins}</td>
                          <td className="py-3 text-rose-300">{row.losses}</td>
                          <td className="py-3 text-slate-300">{row.draws}</td>
                          <td className="py-3 text-right font-semibold text-amber-200">
                            {formatPercentage(row.winRate)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Filterable Game History Table */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle>Match History Log</CardTitle>
            <CardDescription>Chronological record with timestamps and durations</CardDescription>
          </div>

          <Tabs
            value={filterDiff}
            onValueChange={(val) => setFilterDiff(val as 'all' | Difficulty)}
          >
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="easy">Easy</TabsTrigger>
              <TabsTrigger value="medium">Medium</TabsTrigger>
              <TabsTrigger value="hard">Hard</TabsTrigger>
              <TabsTrigger value="godlike">Godlike</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : filteredGames.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No completed matches match the selected difficulty filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs" data-testid="history-table">
                <thead>
                  <tr className="border-b border-white/10 text-muted-foreground">
                    <th className="pb-3 font-medium">Date &amp; Time</th>
                    <th className="pb-3 font-medium">Difficulty</th>
                    <th className="pb-3 font-medium">Result</th>
                    <th className="pb-3 font-medium">Moves</th>
                    <th className="pb-3 text-right font-medium">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredGames.map((game) => {
                    const outcome = getMatchResultPresentation(game);
                    const diffMeta = DIFFICULTY_CATALOG[game.difficulty];
                    return (
                      <tr key={game.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 font-mono text-muted-foreground">
                          {formatDateTime(game.completedAt ?? game.startedAt)}
                        </td>
                        <td className="py-3">
                          <span
                            className={cn(
                              'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                              diffMeta.badgeClass,
                            )}
                          >
                            {diffMeta.label}
                          </span>
                        </td>
                        <td className="py-3">
                          <Badge variant={outcome.variant}>{outcome.label}</Badge>
                        </td>
                        <td className="py-3 font-mono">{game.moves.length}</td>
                        <td className="py-3 text-right font-mono text-muted-foreground">
                          {formatDuration(game.startedAt, game.completedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryBox({
  label,
  value,
  note,
  highlight,
}: {
  label: string;
  value: string;
  note?: string;
  highlight?: boolean;
}) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-2 font-mono text-2xl font-bold',
          highlight ? 'text-amber-300' : 'text-foreground',
        )}
      >
        {value}
      </p>
      {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
    </Card>
  );
}

function EmptyChartPlaceholder({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-muted-foreground">
      {text}
    </div>
  );
}

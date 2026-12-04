import React from 'react';
import {
  BarChart3,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Play,
  Settings,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface AppShellProps {
  username: string;
  email: string;
  activeGameId: string | null;
  onSignOut: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/setup', label: 'New Match', icon: Gamepad2 },
  { to: '/statistics', label: 'Statistics', icon: BarChart3 },
  { to: '/profile', label: 'Profile & Settings', icon: Settings },
] as const;

export function AppShell({
  username,
  email,
  activeGameId,
  onSignOut,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const [isOffline, setIsOffline] = React.useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [signingOut, setSigningOut] = React.useState(false);

  React.useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="relative flex min-h-screen bg-background text-foreground">
      {/* Subtle Midnight Arcade ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-amber-500/[0.06] blur-3xl" />
        <div className="absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-rose-500/[0.06] blur-3xl" />
      </div>

      {/* Left Sidebar Rail */}
      <aside className="relative z-20 flex w-64 shrink-0 flex-col border-r border-white/10 bg-slate-950/65 px-4 py-6 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 shadow-glow">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-base font-bold tracking-tight text-foreground">
              Connect Four
            </p>
            <p className="text-[11px] font-medium uppercase tracking-widest text-amber-300/80">
              Midnight Arcade
            </p>
          </div>
        </div>

        <nav aria-label="Main navigation" className="mt-8 flex flex-1 flex-col gap-1.5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30'
                    : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}

          {activeGameId && (
            <button
              type="button"
              onClick={() => navigate(`/game/${activeGameId}`)}
              className="mt-4 flex items-center justify-between rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-left text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
            >
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Match in Progress
              </span>
              <Play className="h-3.5 w-3.5" />
            </button>
          )}
        </nav>

        <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-3 px-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/30 bg-amber-400/15 font-display text-sm font-bold text-amber-200">
              {username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{username}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-muted-foreground hover:text-rose-300"
            disabled={signingOut}
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" />
            {signingOut ? 'Signing out…' : 'Sign Out'}
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {isOffline && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 border-b border-amber-400/30 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-200"
          >
            <WifiOff className="h-3.5 w-3.5" />
            Network connection unavailable. Authoritative moves require connectivity.
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-8 py-8">{children}</main>
      </div>
    </div>
  );
}

import { Terminal, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export function ConfigurationRequiredScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <Card className="w-full max-w-xl border-amber-400/30">
        <CardHeader>
          <div className="flex items-center justify-between">
            <Badge variant="warning">Environment Setup Required</Badge>
            <Wrench className="h-5 w-5 text-amber-400" />
          </div>
          <CardTitle className="pt-2 text-2xl">Configure Supabase Connection</CardTitle>
          <CardDescription>
            Connect Four requires <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in your <code>.env</code> file before
            authentication and authoritative gameplay can start.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-muted-foreground">
          <div className="rounded-xl border border-white/10 bg-slate-950/90 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
            <p className="flex items-center gap-2 text-amber-300">
              <Terminal className="h-3.5 w-3.5" />
              <span>Quick local setup</span>
            </p>
            <p className="mt-2">1. cp .env.example .env</p>
            <p>2. npx supabase start &amp;&amp; npx supabase db reset</p>
            <p>3. Copy API URL &amp; anon/publishable key into .env</p>
            <p>4. npm run dev</p>
          </div>
          <p>
            See <code>README.md</code> for full local and hosted Supabase instructions. Never place{' '}
            <code>SUPABASE_SERVICE_ROLE_KEY</code> or <code>ENGINE_HMAC_SECRET</code> in{' '}
            <code>VITE_*</code> variables.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

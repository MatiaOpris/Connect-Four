import React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useGateway } from '@/lib/backend-types';
import { cn } from '@/lib/utils';
import {
  evaluatePasswordStrength,
  ForgotPasswordSchema,
  RegisterSchema,
  ResetPasswordSchema,
  SignInSchema,
  VerifyOtpSchema,
} from '@/lib/validation';

export type AuthViewMode =
  | 'signin'
  | 'register'
  | 'verify-email'
  | 'forgot-password'
  | 'reset-password';

interface AuthScreenProps {
  initialMode?: AuthViewMode;
  onAuthenticated: () => void;
}

const HERO_PREVIEW_GRID: ReadonlyArray<ReadonlyArray<0 | 1 | 2>> = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0],
  [0, 0, 1, 2, 0, 0, 0],
  [0, 1, 2, 1, 2, 0, 0],
  [1, 2, 2, 1, 1, 2, 0],
];

export function AuthScreen({ initialMode = 'signin', onAuthenticated }: AuthScreenProps) {
  const { auth } = useGateway();
  const [mode, setMode] = React.useState<AuthViewMode>(initialMode);
  const [pendingEmail, setPendingEmail] = React.useState('');
  const [otpPurpose, setOtpPurpose] = React.useState<'signup' | 'recovery'>('signup');
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [infoBanner, setInfoBanner] = React.useState<string | null>(null);

  React.useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const switchMode = (next: AuthViewMode) => {
    setServerError(null);
    setInfoBanner(null);
    setMode(next);
  };

  return (
    <div className="relative grid min-h-screen grid-cols-1 bg-background text-foreground lg:grid-cols-12">
      {/* Ambient backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-24 top-0 h-96 w-96 rounded-full bg-amber-500/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-[30rem] w-[30rem] rounded-full bg-rose-500/10 blur-3xl" />
      </div>

      {/* Left Decorative Hero Panel */}
      <section className="relative hidden flex-col justify-between border-r border-white/10 bg-slate-950/70 p-12 lg:col-span-5 lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-slate-950 shadow-glow">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-lg font-bold tracking-tight">Connect Four</p>
            <p className="text-xs font-medium uppercase tracking-widest text-amber-300/80">
              Midnight Arcade Desktop
            </p>
          </div>
        </div>

        <div className="my-auto space-y-6 py-8">
          <Badge variant="default" className="w-fit">
            Authoritative Classic Engine
          </Badge>
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Four in a row.{' '}
            <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-rose-400 bg-clip-text text-transparent">
              Zero compromises.
            </span>
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
            Challenge four distinct computer tiers backed by server-verified moves, persistent match
            analytics, and OS-encrypted desktop sessions.
          </p>

          {/* Miniature Decorative Connect Four Showcase */}
          <div
            aria-hidden="true"
            className="w-fit rounded-2xl border border-white/10 bg-slate-900/90 p-3.5 shadow-arcade"
          >
            <div className="grid grid-cols-7 gap-2">
              {HERO_PREVIEW_GRID.flatMap((row, r) =>
                row.map((cell, c) => {
                  const winDiag =
                    (r === 5 && c === 0) ||
                    (r === 4 && c === 1) ||
                    (r === 3 && c === 2) ||
                    (r === 2 && c === 3);
                  return (
                    <div
                      key={`${r}-${c}`}
                      className="h-7 w-7 rounded-full border border-slate-800 bg-slate-950 p-0.5"
                    >
                      {cell !== 0 && (
                        <div
                          className={cn(
                            'h-full w-full rounded-full',
                            cell === 1
                              ? 'bg-gradient-to-br from-amber-300 to-amber-500'
                              : 'bg-gradient-to-br from-rose-400 to-pink-600',
                            winDiag && 'ring-2 ring-white',
                          )}
                        />
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Protected by Supabase Auth, Row Level Security &amp; Electron safeStorage</span>
        </div>
      </section>

      {/* Right Interactive Auth Form Panel */}
      <section className="relative z-10 flex items-center justify-center p-6 sm:p-12 lg:col-span-7">
        <Card className="w-full max-w-md border-white/15">
          {mode === 'signin' && (
            <SignInPanel
              auth={auth}
              serverError={serverError}
              infoBanner={infoBanner}
              setServerError={setServerError}
              onSwitchMode={switchMode}
              onAuthenticated={onAuthenticated}
            />
          )}

          {mode === 'register' && (
            <RegisterPanel
              auth={auth}
              serverError={serverError}
              setServerError={setServerError}
              onSwitchMode={switchMode}
              onRegisteredNeedsOtp={(email) => {
                setPendingEmail(email);
                setOtpPurpose('signup');
                setServerError(null);
                setInfoBanner(
                  `We sent a 6-digit verification code to ${email}. Enter it below to activate your account.`,
                );
                setMode('verify-email');
              }}
              onAuthenticated={onAuthenticated}
            />
          )}

          {mode === 'verify-email' && (
            <VerifyOtpPanel
              auth={auth}
              defaultEmail={pendingEmail}
              purpose={otpPurpose}
              serverError={serverError}
              infoBanner={infoBanner}
              setServerError={setServerError}
              onBack={() => switchMode('signin')}
              onVerified={() => {
                if (otpPurpose === 'recovery') {
                  setServerError(null);
                  setInfoBanner('Verification succeeded. Choose a strong new password below.');
                  setMode('reset-password');
                } else {
                  onAuthenticated();
                }
              }}
            />
          )}

          {mode === 'forgot-password' && (
            <ForgotPasswordPanel
              auth={auth}
              serverError={serverError}
              setServerError={setServerError}
              onBack={() => switchMode('signin')}
              onSent={(email) => {
                setPendingEmail(email);
                setOtpPurpose('recovery');
                setServerError(null);
                setInfoBanner(
                  `If an account exists for ${email}, a 6-digit recovery code has been sent.`,
                );
                setMode('verify-email');
              }}
            />
          )}

          {mode === 'reset-password' && (
            <ResetPasswordPanel
              auth={auth}
              serverError={serverError}
              infoBanner={infoBanner}
              setServerError={setServerError}
              onCompleted={() => {
                onAuthenticated();
              }}
            />
          )}
        </Card>
      </section>
    </div>
  );
}

function StatusAlerts({
  error,
  info,
}: {
  error: string | null;
  info: string | null;
}) {
  return (
    <>
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200"
        >
          {error}
        </div>
      )}
      {info && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <span>{info}</span>
        </div>
      )}
    </>
  );
}

function SignInPanel({
  auth,
  serverError,
  infoBanner,
  setServerError,
  onSwitchMode,
  onAuthenticated,
}: {
  auth: ReturnType<typeof useGateway>['auth'];
  serverError: string | null;
  infoBanner: string | null;
  setServerError: (msg: string | null) => void;
  onSwitchMode: (mode: AuthViewMode) => void;
  onAuthenticated: () => void;
}) {
  const form = useForm<z.infer<typeof SignInSchema>>({
    resolver: zodResolver(SignInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await auth.signInWithPassword(values);
      onAuthenticated();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  });

  return (
    <>
      <CardHeader>
        <CardTitle className="text-2xl">Welcome back</CardTitle>
        <CardDescription>Sign in with your email and password to continue.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <StatusAlerts error={serverError} info={infoBanner} />

          <div className="space-y-1.5">
            <Label htmlFor="signin-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="signin-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                className="pl-9"
                {...form.register('email')}
              />
            </div>
            {form.formState.errors.email && (
              <p className="text-xs text-rose-400">{form.formState.errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="signin-password">Password</Label>
              <button
                type="button"
                onClick={() => onSwitchMode('forgot-password')}
                className="text-xs font-medium text-amber-300 hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="signin-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                className="pl-9"
                {...form.register('password')}
              />
            </div>
            {form.formState.errors.password && (
              <p className="text-xs text-rose-400">{form.formState.errors.password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Signing in…' : 'Sign In'}
          </Button>

          <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
            <span>New to Connect Four?</span>
            <button
              type="button"
              onClick={() => onSwitchMode('register')}
              className="font-semibold text-amber-300 hover:underline"
            >
              Create an account
            </button>
          </div>
        </form>
      </CardContent>
    </>
  );
}

function RegisterPanel({
  auth,
  serverError,
  setServerError,
  onSwitchMode,
  onRegisteredNeedsOtp,
  onAuthenticated,
}: {
  auth: ReturnType<typeof useGateway>['auth'];
  serverError: string | null;
  setServerError: (msg: string | null) => void;
  onSwitchMode: (mode: AuthViewMode) => void;
  onRegisteredNeedsOtp: (email: string) => void;
  onAuthenticated: () => void;
}) {
  const form = useForm<z.infer<typeof RegisterSchema>>({
    resolver: zodResolver(RegisterSchema),
    defaultValues: { username: '', email: '', password: '', confirmPassword: '' },
  });

  const watchedPassword = form.watch('password');
  const strength = evaluatePasswordStrength(watchedPassword);

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const result = await auth.signUp({
        username: values.username,
        email: values.email,
        password: values.password,
      });
      if (result.requiresEmailVerification) {
        onRegisteredNeedsOtp(result.email);
      } else {
        onAuthenticated();
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to register account');
    }
  });

  return (
    <>
      <CardHeader>
        <CardTitle className="text-2xl">Create player profile</CardTitle>
        <CardDescription>
          Register with email and password to track your matches and statistics.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <StatusAlerts error={serverError} info={null} />

          <div className="space-y-1.5">
            <Label htmlFor="reg-username">Username</Label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="reg-username"
                autoComplete="username"
                placeholder="midnight_ace"
                className="pl-9"
                {...form.register('username')}
              />
            </div>
            {form.formState.errors.username && (
              <p className="text-xs text-rose-400">{form.formState.errors.username.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="reg-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                className="pl-9"
                {...form.register('email')}
              />
            </div>
            {form.formState.errors.email && (
              <p className="text-xs text-rose-400">{form.formState.errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">Password</Label>
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 chars, upper, lower & digit"
              {...form.register('password')}
            />
            <div className="flex items-center justify-between pt-1">
              <div className="flex flex-1 gap-1 pr-3">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={cn(
                      'h-1.5 flex-1 rounded-full transition-colors',
                      strength.score >= bar
                        ? strength.score >= 3
                          ? 'bg-emerald-400'
                          : 'bg-amber-400'
                        : 'bg-white/10',
                    )}
                  />
                ))}
              </div>
              <span className="text-[11px] text-muted-foreground">{strength.label}</span>
            </div>
            {form.formState.errors.password && (
              <p className="text-xs text-rose-400">{form.formState.errors.password.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-confirm">Confirm Password</Label>
            <Input
              id="reg-confirm"
              type="password"
              autoComplete="new-password"
              placeholder="Repeat password"
              {...form.register('confirmPassword')}
            />
            {form.formState.errors.confirmPassword && (
              <p className="text-xs text-rose-400">
                {form.formState.errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Creating account…' : 'Create Account'}
          </Button>

          <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
            <span>Already registered?</span>
            <button
              type="button"
              onClick={() => onSwitchMode('signin')}
              className="font-semibold text-amber-300 hover:underline"
            >
              Sign in instead
            </button>
          </div>
        </form>
      </CardContent>
    </>
  );
}

function VerifyOtpPanel({
  auth,
  defaultEmail,
  purpose,
  serverError,
  infoBanner,
  setServerError,
  onBack,
  onVerified,
}: {
  auth: ReturnType<typeof useGateway>['auth'];
  defaultEmail: string;
  purpose: 'signup' | 'recovery';
  serverError: string | null;
  infoBanner: string | null;
  setServerError: (msg: string | null) => void;
  onBack: () => void;
  onVerified: () => void;
}) {
  const form = useForm<z.infer<typeof VerifyOtpSchema>>({
    resolver: zodResolver(VerifyOtpSchema),
    defaultValues: { email: defaultEmail, token: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await auth.verifyEmailOtp({
        email: values.email,
        token: values.token,
        type: purpose,
      });
      onVerified();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Invalid or expired verification code');
    }
  });

  return (
    <>
      <CardHeader>
        <CardTitle className="text-2xl">
          {purpose === 'recovery' ? 'Verify recovery code' : 'Verify your email'}
        </CardTitle>
        <CardDescription>
          Enter the 6-digit code sent to your inbox (or click the deep link in the email).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <StatusAlerts error={serverError} info={infoBanner} />

          <div className="space-y-1.5">
            <Label htmlFor="otp-email">Email</Label>
            <Input id="otp-email" type="email" {...form.register('email')} />
            {form.formState.errors.email && (
              <p className="text-xs text-rose-400">{form.formState.errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="otp-token">6-Digit Code</Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="otp-token"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                className="pl-9 font-mono tracking-[0.3em]"
                {...form.register('token')}
              />
            </div>
            {form.formState.errors.token && (
              <p className="text-xs text-rose-400">{form.formState.errors.token.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Verifying…' : 'Verify Code'}
          </Button>

          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Button>
        </form>
      </CardContent>
    </>
  );
}

function ForgotPasswordPanel({
  auth,
  serverError,
  setServerError,
  onBack,
  onSent,
}: {
  auth: ReturnType<typeof useGateway>['auth'];
  serverError: string | null;
  setServerError: (msg: string | null) => void;
  onBack: () => void;
  onSent: (email: string) => void;
}) {
  const form = useForm<z.infer<typeof ForgotPasswordSchema>>({
    resolver: zodResolver(ForgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await auth.requestPasswordReset(values.email);
      onSent(values.email);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to request password recovery');
    }
  });

  return (
    <>
      <CardHeader>
        <CardTitle className="text-2xl">Password recovery</CardTitle>
        <CardDescription>
          Enter your registered email address to receive a recovery code.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <StatusAlerts error={serverError} info={null} />

          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email</Label>
            <Input
              id="forgot-email"
              type="email"
              placeholder="you@example.com"
              {...form.register('email')}
            />
            {form.formState.errors.email && (
              <p className="text-xs text-rose-400">{form.formState.errors.email.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Sending recovery code…' : 'Send Recovery Code'}
          </Button>

          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Button>
        </form>
      </CardContent>
    </>
  );
}

function ResetPasswordPanel({
  auth,
  serverError,
  infoBanner,
  setServerError,
  onCompleted,
}: {
  auth: ReturnType<typeof useGateway>['auth'];
  serverError: string | null;
  infoBanner: string | null;
  setServerError: (msg: string | null) => void;
  onCompleted: () => void;
}) {
  const form = useForm<z.infer<typeof ResetPasswordSchema>>({
    resolver: zodResolver(ResetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await auth.updatePassword(values.password);
      onCompleted();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to update password');
    }
  });

  return (
    <>
      <CardHeader>
        <CardTitle className="text-2xl">Set new password</CardTitle>
        <CardDescription>Choose a strong password for your account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <StatusAlerts error={serverError} info={infoBanner} />

          <div className="space-y-1.5">
            <Label htmlFor="reset-password">New Password</Label>
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              {...form.register('password')}
            />
            {form.formState.errors.password && (
              <p className="text-xs text-rose-400">{form.formState.errors.password.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm">Confirm New Password</Label>
            <Input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              {...form.register('confirmPassword')}
            />
            {form.formState.errors.confirmPassword && (
              <p className="text-xs text-rose-400">
                {form.formState.errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Updating password…' : 'Save New Password'}
          </Button>
        </form>
      </CardContent>
    </>
  );
}

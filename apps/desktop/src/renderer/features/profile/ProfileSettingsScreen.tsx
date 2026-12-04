import React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, KeyRound, LogOut, Palette, ShieldCheck, Sliders, User } from 'lucide-react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import type { UserProfile } from '@shared/game-types';
import type { SecureStorageBackendStatus } from '@shared/ipc-contract';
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
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDateTime } from '@/lib/utils';
import { UpdateUsernameSchema } from '@/lib/validation';
import { type AnimationSpeed, type DiscPalette, useSettingsStore } from '@/stores/settings-store';

interface ProfileSettingsScreenProps {
  profile: UserProfile | undefined;
  storageStatus: SecureStorageBackendStatus | undefined;
  onUpdateUsername: (username: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function ProfileSettingsScreen({
  profile,
  storageStatus,
  onUpdateUsername,
  onSignOut,
}: ProfileSettingsScreenProps) {
  const {
    discPalette,
    animationSpeed,
    reducedMotion,
    confirmBeforeRestart,
    setDiscPalette,
    setAnimationSpeed,
    setReducedMotion,
    setConfirmBeforeRestart,
  } = useSettingsStore();

  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const form = useForm<z.infer<typeof UpdateUsernameSchema>>({
    resolver: zodResolver(UpdateUsernameSchema),
    values: { username: profile?.username ?? '' },
  });

  const handleSaveUsername = form.handleSubmit(async (values) => {
    setSaveError(null);
    setSaveMessage(null);
    try {
      await onUpdateUsername(values.username);
      setSaveMessage('Username updated.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not update username');
    }
  });

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">Profile &amp; Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your public player handle, board visual preferences, and desktop session security.
        </p>
      </div>

      {/* Player Identity Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <User className="h-5 w-5 text-amber-400" />
            <CardTitle>Player Identity</CardTitle>
          </div>
          <CardDescription>
            Your username appears on your dashboard. Email is managed by Supabase Auth.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Registered Email</Label>
              <Input id="profile-email" value={profile?.email ?? ''} readOnly disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-created">Member Since</Label>
              <Input
                id="profile-created"
                value={formatDateTime(profile?.createdAt)}
                readOnly
                disabled
              />
            </div>
          </div>

          <Separator />

          <form onSubmit={handleSaveUsername} noValidate className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="profile-username">Username</Label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Input
                  id="profile-username"
                  placeholder="player_handle"
                  {...form.register('username')}
                />
                <Button
                  type="submit"
                  disabled={form.formState.isSubmitting || !form.formState.isDirty}
                >
                  <Check className="h-4 w-4" />
                  {form.formState.isSubmitting ? 'Saving…' : 'Update Handle'}
                </Button>
              </div>
              {form.formState.errors.username && (
                <p className="text-xs text-rose-400">{form.formState.errors.username.message}</p>
              )}
              {saveError && (
                <p role="alert" className="text-xs text-rose-400">
                  {saveError}
                </p>
              )}
              {saveMessage && (
                <p role="status" className="text-xs text-emerald-300">
                  {saveMessage}
                </p>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Appearance & Gameplay Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Sliders className="h-5 w-5 text-amber-400" />
            <CardTitle>Gameplay &amp; Accessibility</CardTitle>
          </div>
          <CardDescription>Customize disc colors, drop physics, and restart prompts</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <p className="flex items-center gap-2 text-sm font-medium">
                <Palette className="h-4 w-4 text-sky-400" />
                Disc Color Palette
              </p>
              <p className="text-xs text-muted-foreground">
                Switch between Midnight Amber/Rose and high-contrast Sky/Vermilion.
              </p>
            </div>
            <Tabs
              value={discPalette}
              onValueChange={(v) => setDiscPalette(v as DiscPalette)}
            >
              <TabsList>
                <TabsTrigger value="classic">Classic</TabsTrigger>
                <TabsTrigger value="colorblind">Colorblind Safe</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <Separator />

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Disc Drop Speed</p>
              <p className="text-xs text-muted-foreground">
                Adjust spring animation tempo when pieces drop into the grid.
              </p>
            </div>
            <Tabs
              value={animationSpeed}
              onValueChange={(v) => setAnimationSpeed(v as AnimationSpeed)}
            >
              <TabsList>
                <TabsTrigger value="normal">Normal</TabsTrigger>
                <TabsTrigger value="fast">Fast</TabsTrigger>
                <TabsTrigger value="instant">Instant</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="reduced-motion-toggle" className="text-sm normal-case text-foreground">
                Reduced Motion
              </Label>
              <p className="text-xs text-muted-foreground">
                Disable spring physics and non-essential motion transitions.
              </p>
            </div>
            <Switch
              id="reduced-motion-toggle"
              checked={reducedMotion}
              onCheckedChange={setReducedMotion}
            />
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="confirm-restart-toggle" className="text-sm normal-case text-foreground">
                Confirm Before Forfeiting Active Match
              </Label>
              <p className="text-xs text-muted-foreground">
                Ask for confirmation before restarting a game that already has moves on the board.
              </p>
            </div>
            <Switch
              id="confirm-restart-toggle"
              checked={confirmBeforeRestart}
              onCheckedChange={setConfirmBeforeRestart}
            />
          </div>
        </CardContent>
      </Card>

      {/* Desktop Security & Session Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <CardTitle>Session &amp; Security</CardTitle>
            </div>
            <Badge
              variant={storageStatus?.persistentEncryptionAvailable ? 'success' : 'warning'}
            >
              <KeyRound className="h-3 w-3" />
              {storageStatus?.persistentEncryptionAvailable
                ? 'OS Keychain Encrypted'
                : 'Memory-Only Session'}
            </Badge>
          </div>
          <CardDescription>
            {storageStatus?.persistentEncryptionAvailable
              ? 'Refresh tokens are encrypted at rest via Electron safeStorage in your operating system keychain.'
              : 'OS credential encryption is unavailable in this environment; your session lives strictly in memory and clears on exit.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-end">
          <Button variant="destructive" onClick={() => void onSignOut()} data-testid="profile-signout-btn">
            <LogOut className="h-4 w-4" />
            Sign Out of Desktop App
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DesktopSecureBridge } from '@shared/ipc-contract';
import { createSecureSupabaseStorage } from './session-storage';

export interface PublicSupabaseConfig {
  url: string;
  publishableKey: string;
}

const PLACEHOLDER_MARKERS = [
  'your-supabase-anon-or-publishable-key-placeholder',
  'your-project-ref',
  'placeholder',
];

export function readPublicSupabaseConfig(): PublicSupabaseConfig | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const publishableKey =
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

  if (!url || !publishableKey) {
    return null;
  }
  if (PLACEHOLDER_MARKERS.some((m) => publishableKey.toLowerCase().includes(m))) {
    return null;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return { url, publishableKey };
}

export function createDesktopSupabaseClient(
  config: PublicSupabaseConfig,
  opts?: { bridge?: DesktopSecureBridge; fetchImpl?: typeof fetch },
): SupabaseClient {
  return createClient(config.url, config.publishableKey, {
    global: opts?.fetchImpl ? { fetch: opts.fetchImpl } : undefined,
    auth: {
      flowType: 'pkce',
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      storage: createSecureSupabaseStorage(opts?.bridge),
    },
  });
}

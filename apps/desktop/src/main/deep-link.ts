import { DeepLinkAuthPayloadSchema } from '@shared/ipc-contract';
import type { z } from 'zod';

export type ValidatedDeepLinkPayload = z.infer<typeof DeepLinkAuthPayloadSchema>;

/**
 * Strictly validates `connectfour://auth/callback?code=...&type=...` PKCE deep links.
 * Rejects any unexpected scheme, host, path, or untrusted parameter characters.
 */
export function parseTrustedAuthDeepLink(rawUrl: string): ValidatedDeepLinkPayload | null {
  if (typeof rawUrl !== 'string' || rawUrl.length > 1024) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'connectfour:') {
    return null;
  }
  if (parsedUrl.hostname !== 'auth' || parsedUrl.pathname !== '/callback') {
    return null;
  }

  const code = parsedUrl.searchParams.get('code') ?? undefined;
  const rawType = parsedUrl.searchParams.get('type') ?? undefined;
  if (!code) {
    return null;
  }

  const validated = DeepLinkAuthPayloadSchema.safeParse({
    code,
    ...(rawType ? { type: rawType } : {}),
  });

  return validated.success ? validated.data : null;
}

/**
 * Verifies an IPC message originated from our trusted application renderer frame.
 */
export function isTrustedRendererUrl(frameUrl: string | undefined, devServerUrl?: string): boolean {
  if (!frameUrl) {
    return false;
  }
  try {
    const parsed = new URL(frameUrl);
    if (parsed.protocol === 'app:' && parsed.hostname === 'renderer') {
      return true;
    }
    if (parsed.protocol === 'file:' && !devServerUrl) {
      return parsed.pathname.endsWith('/index.html');
    }
    if (devServerUrl) {
      const allowedDev = new URL(devServerUrl);
      return parsed.origin === allowedDev.origin;
    }
    return false;
  } catch {
    return false;
  }
}

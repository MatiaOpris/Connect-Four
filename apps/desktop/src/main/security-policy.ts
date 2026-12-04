import path from 'node:path';

export interface CspBuildOptions {
  supabaseUrl?: string;
  isDevServer: boolean;
}

/**
 * Builds a restrictive Content Security Policy for the Electron renderer.
 * - `script-src`: strictly `'self'` in packaged/production builds (`'unsafe-inline'` allowed only
 *   for Vite's React Fast Refresh preamble during local `electron-forge start`).
 * - `style-src`: `'self' 'unsafe-inline'` required for Framer Motion inline transform styles and
 *   Recharts SVG presentation attributes; external style origins remain forbidden.
 * - `object-src`, `base-uri`, `frame-ancestors`, `form-action`: all `'none'`.
 */
export function buildContentSecurityPolicy(opts: CspBuildOptions): string {
  const connectSources = new Set<string>(["'self'", 'app:']);

  if (opts.supabaseUrl) {
    try {
      const parsed = new URL(opts.supabaseUrl);
      connectSources.add(parsed.origin);
      const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      connectSources.add(`${wsProtocol}//${parsed.host}`);
    } catch {
      // Ignore malformed env var; fall back to self only
    }
  }

  if (opts.isDevServer) {
    connectSources.add('http://127.0.0.1:54321');
    connectSources.add('ws://127.0.0.1:54321');
    connectSources.add('http://localhost:5173');
    connectSources.add('ws://localhost:5173');
    connectSources.add('http://127.0.0.1:5173');
    connectSources.add('ws://127.0.0.1:5173');
  }

  const scriptSrc = opts.isDevServer ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'";

  return [
    "default-src 'self' app:",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: app:",
    "font-src 'self' data: app:",
    `connect-src ${Array.from(connectSources).join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}

/**
 * Navigation allowlist: blocks arbitrary navigation to external or untrusted origins.
 */
export function isAllowedNavigationTarget(targetUrl: string, devServerUrl?: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'app:' && parsed.hostname === 'renderer') {
      return true;
    }
    if (devServerUrl) {
      const devOrigin = new URL(devServerUrl).origin;
      return parsed.origin === devOrigin;
    }
    return false;
  } catch {
    return false;
  }
}

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/**
 * Resolves an `app://renderer/...` request path strictly within `rendererRootDir`.
 * Rejects path traversal (`..`), null bytes, or non-`renderer` hosts by returning `null`.
 */
export function resolveBundledAssetPath(
  rendererRootDir: string,
  rawRequestUrl: string,
): { filePath: string; contentType: string } | null {
  if (rawRequestUrl.includes('\0') || /(?:^|[\\/])\.{2}(?:[\\/]|$)|%2e/i.test(rawRequestUrl)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawRequestUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'app:' || parsed.hostname !== 'renderer') {
    return null;
  }

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  if (decodedPathname.includes('\0') || decodedPathname.includes('\\')) {
    return null;
  }

  const relativeTarget =
    decodedPathname === '/' || decodedPathname === '' ? 'index.html' : decodedPathname.replace(/^\/+/, '');

  const normalizedRoot = path.resolve(rendererRootDir);
  const candidatePath = path.resolve(normalizedRoot, relativeTarget);

  if (
    candidatePath !== path.join(normalizedRoot, 'index.html') &&
    !candidatePath.startsWith(normalizedRoot + path.sep)
  ) {
    return null;
  }

  const ext = path.extname(candidatePath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
  return { filePath: candidatePath, contentType };
}

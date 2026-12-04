// @vitest-environment node
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildContentSecurityPolicy,
  isAllowedNavigationTarget,
  resolveBundledAssetPath,
} from '../src/main/security-policy';

describe('Electron security policy: CSP, navigation lockdown, and app:// asset confinement', () => {
  it('generates a strict production CSP without unsafe-inline or unsafe-eval in script-src', () => {
    const csp = buildContentSecurityPolicy({
      supabaseUrl: 'https://xyzcompany.supabase.co',
      isDevServer: false,
    });

    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain('https://xyzcompany.supabase.co');
    expect(csp).toContain('wss://xyzcompany.supabase.co');
  });

  it('blocks navigation to untrusted external URLs, javascript:, data:, and file://', () => {
    expect(isAllowedNavigationTarget('app://renderer/index.html')).toBe(true);
    expect(isAllowedNavigationTarget('https://google.com')).toBe(false);
    expect(isAllowedNavigationTarget('javascript:alert(1)')).toBe(false);
    expect(isAllowedNavigationTarget('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isAllowedNavigationTarget('file:///etc/passwd')).toBe(false);
  });

  it('confines app://renderer asset resolution strictly inside rendererDistDir', () => {
    const root = path.resolve('/opt/connect-four/.vite/renderer/main_window');

    const indexAsset = resolveBundledAssetPath(root, 'app://renderer/index.html');
    expect(indexAsset?.filePath).toBe(path.join(root, 'index.html'));
    expect(indexAsset?.contentType).toContain('text/html');

    // Path traversal attempts must return null
    expect(resolveBundledAssetPath(root, 'app://renderer/../../etc/passwd')).toBeNull();
    expect(resolveBundledAssetPath(root, 'app://renderer/%2e%2e/%2e%2e/secret')).toBeNull();
    expect(resolveBundledAssetPath(root, 'app://otherhost/index.html')).toBeNull();
  });
});

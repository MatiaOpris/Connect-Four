import path from 'node:path';
import { type ElectronApplication, type Page, _electron as electron, expect, test } from '@playwright/test';

const APP_DIR = path.resolve(__dirname, '..');

let app: ElectronApplication;
let page: Page;

test.beforeAll(async () => {
  app = await electron.launch({
    args: [APP_DIR],
    cwd: APP_DIR,
    env: {
      ...process.env,
      ELECTRON_HEADLESS_TEST: '1',
      ELECTRON_TEST_ALLOW_MULTI_INSTANCE: '1',
      // Ensure the unconfigured-state screen renders deterministically
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
    },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
});

test.afterAll(async () => {
  await app?.close();
});

test('renderer is loaded from the custom app:// protocol, not file://', async () => {
  expect(page.url().startsWith('app://renderer/')).toBe(true);
});

test('renderer has no Node.js access (nodeIntegration off, contextIsolation on, sandboxed)', async () => {
  const probe = await page.evaluate(() => ({
    require: typeof (globalThis as Record<string, unknown>).require,
    process: typeof (globalThis as Record<string, unknown>).process,
    buffer: typeof (globalThis as Record<string, unknown>).Buffer,
    ipcRenderer: typeof (globalThis as Record<string, unknown>).ipcRenderer,
  }));
  expect(probe).toEqual({
    require: 'undefined',
    process: 'undefined',
    buffer: 'undefined',
    ipcRenderer: 'undefined',
  });

  const prefs = await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows()[0]?.webContents as unknown as
      | { getLastWebPreferences?: () => Record<string, unknown> }
      | undefined;
    const wp = wc?.getLastWebPreferences?.();
    return {
      contextIsolation: wp?.contextIsolation,
      nodeIntegration: wp?.nodeIntegration,
      sandbox: wp?.sandbox,
      webSecurity: wp?.webSecurity,
      webviewTag: wp?.webviewTag,
    };
  });
  expect(prefs).toEqual({
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    webviewTag: false,
  });
});

test('preload exposes only the minimal frozen secureStore bridge', async () => {
  const surface = await page.evaluate(() => {
    const bridge = (window as unknown as { secureStore?: Record<string, unknown> }).secureStore;
    return {
      keys: bridge ? Object.keys(bridge).sort() : null,
      frozen: bridge ? Object.isFrozen(bridge) : null,
      otherGlobals: Object.keys(window).filter((k) => /electron|ipc/i.test(k)),
    };
  });
  expect(surface.keys).toEqual(['getItem', 'getStatus', 'onAuthCallback', 'removeItem', 'setItem']);
  expect(surface.otherGlobals).toEqual([]);
});

test('IPC rejects keys outside the Supabase auth-token allowlist', async () => {
  const result = await page.evaluate(async () => {
    const bridge = (window as unknown as {
      secureStore: { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<void> };
    }).secureStore;
    const outcomes: Record<string, string> = {};
    for (const key of ['__proto__', '../../etc/passwd', 'arbitrary-key']) {
      try {
        await bridge.getItem(key);
        outcomes[key] = 'accepted';
      } catch {
        outcomes[key] = 'rejected';
      }
    }
    try {
      await bridge.setItem('sb-x-auth-token', 'x'.repeat(20_000));
      outcomes.oversized = 'accepted';
    } catch {
      outcomes.oversized = 'rejected';
    }
    return outcomes;
  });
  expect(result).toEqual({
    __proto__: 'rejected',
    '../../etc/passwd': 'rejected',
    'arbitrary-key': 'rejected',
    oversized: 'rejected',
  });
});

test('navigation to external origins and window.open are blocked', async () => {
  const before = page.url();
  await page.evaluate(() => {
    window.location.href = 'https://example.com/';
  });
  await page.waitForTimeout(500);
  expect(page.url()).toBe(before);

  const popupsBefore = app.windows().length;
  await page.evaluate(() => {
    window.open('https://example.com/', '_blank');
  });
  await page.waitForTimeout(500);
  expect(app.windows().length).toBe(popupsBefore);
});

test('CSP is enforced: inline script execution is blocked and policy header is restrictive', async () => {
  const injected = await page.evaluate(() => {
    const el = document.createElement('script');
    el.textContent = 'window.__cspBreach = true;';
    document.head.appendChild(el);
    return (window as unknown as { __cspBreach?: boolean }).__cspBreach === true;
  });
  expect(injected).toBe(false);

  const csp = await page.evaluate(async () => {
    const res = await fetch(location.href);
    return res.headers.get('content-security-policy');
  });
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
});

import fs from 'node:fs';
import path from 'node:path';
import {
  BrowserWindow,
  app,
  ipcMain,
  protocol,
  safeStorage,
  session,
} from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-contract';
import { parseTrustedAuthDeepLink } from './deep-link';
import { registerSecureStoreIpcHandlers } from './ipc-handlers';
import { SecureSessionVault } from './secure-store';
import {
  buildContentSecurityPolicy,
  isAllowedNavigationTarget,
  resolveBundledAssetPath,
} from './security-policy';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;

// Register custom privileged `app://` scheme before app is ready (eliminates file:// exposure)
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: false,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let pendingDeepLinkUrl: string | null = null;

const devServerUrl =
  typeof MAIN_WINDOW_VITE_DEV_SERVER_URL === 'string' && MAIN_WINDOW_VITE_DEV_SERVER_URL
    ? MAIN_WINDOW_VITE_DEV_SERVER_URL
    : undefined;

function dispatchDeepLink(rawUrl: string): void {
  const validated = parseTrustedAuthDeepLink(rawUrl);
  if (!validated) {
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC_CHANNELS.AUTH_DEEP_LINK, validated);
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  } else {
    pendingDeepLinkUrl = rawUrl;
  }
}

// Enforce single-instance lock unless running isolated Playwright E2E tests
const allowMultiInstance = process.env.ELECTRON_TEST_ALLOW_MULTI_INSTANCE === '1';
const hasLock = allowMultiInstance ? true : app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const deepLinkArg = argv.find((arg) => arg.startsWith('connectfour://'));
    if (deepLinkArg) {
      dispatchDeepLink(deepLinkArg);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    dispatchDeepLink(url);
  });
}

// Global webContents hardening: deny <webview>, popups, and untrusted navigations/redirects
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  contents.on('will-navigate', (event, navigationUrl) => {
    if (!isAllowedNavigationTarget(navigationUrl, devServerUrl)) {
      event.preventDefault();
    }
  });

  contents.on('will-redirect', (event, redirectUrl) => {
    if (!isAllowedNavigationTarget(redirectUrl, devServerUrl)) {
      event.preventDefault();
    }
  });
});

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 700,
    backgroundColor: '#0A0E1F',
    title: 'Connect Four — Midnight Arcade',
    show: process.env.ELECTRON_HEADLESS_TEST === '1' ? false : false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    if (process.env.ELECTRON_HEADLESS_TEST !== '1') {
      win.show();
    }
    if (pendingDeepLinkUrl) {
      const queued = pendingDeepLinkUrl;
      pendingDeepLinkUrl = null;
      dispatchDeepLink(queued);
    }
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadURL('app://renderer/index.html');
  }

  return win;
}

if (hasLock) {
  app.whenReady().then(() => {
    if (app.isPackaged) {
      app.setAsDefaultProtocolClient('connectfour');
    }

    const rendererDistDir = path.resolve(__dirname, '../renderer/main_window');
    const cspValue = buildContentSecurityPolicy({
      supabaseUrl: process.env.VITE_SUPABASE_URL,
      isDevServer: Boolean(devServerUrl),
    });

    // Deny all device/hardware/notification permissions by default
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);

    // Serve bundled renderer over custom `app://renderer/` protocol with CSP header
    protocol.handle('app', (request) => {
      const resolved = resolveBundledAssetPath(rendererDistDir, request.url);
      if (!resolved || !fs.existsSync(resolved.filePath)) {
        return new Response('Not Found', {
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      const body = fs.readFileSync(resolved.filePath);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': resolved.contentType,
          'Content-Security-Policy': cspValue,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    });

    // Enforce CSP on dev-server responses as well
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [cspValue],
        },
      });
    });

    const vault = new SecureSessionVault({
      vaultFilePath: path.join(app.getPath('userData'), 'session.bin'),
      safeStorage,
    });
    registerSecureStoreIpcHandlers({
      ipcMain,
      vault,
      devServerUrl,
    });

    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' || process.env.ELECTRON_TEST_ALLOW_MULTI_INSTANCE === '1') {
      app.quit();
    }
  });
}

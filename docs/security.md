# Security Architecture

## 1. Electron Desktop Hardening

- **Process Isolation**: `contextIsolation: true`, `nodeIntegration: false`, `nodeIntegrationInWorker: false`, `nodeIntegrationInSubFrames: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`.
- **Custom Protocol (`app://renderer/`)**: Production assets are served from a custom privileged scheme with path-traversal confinement (`..`, `%2e`, null bytes, and backslash paths rejected).
- **Content Security Policy (CSP)**:
  - Production: `default-src 'self' app:; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: app:; font-src 'self' data: app:; connect-src 'self' app: <SUPABASE_ORIGIN>; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`.
  - Self-hosted `@fontsource` fonts eliminate external font CDNs.
- **Navigation & Permission Lockdown**: `will-navigate`, `will-redirect`, `setWindowOpenHandler`, `will-attach-webview`, and `setPermissionRequestHandler` / `setPermissionCheckHandler` block all external origins, popups, webviews, and device permissions.
- **Electron Fuses (`forge.config.ts`)**: `RunAsNode: false`, `EnableCookieEncryption: true`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`.
- **Validated IPC**: Only 4 `ipcMain.handle` channels exist (`secure-store:get`, `set`, `remove`, `status`). Every call verifies `event.senderFrame.url` and parses inputs with strict Zod schemas.

## 2. Authentication & Desktop Session Security

- **Supabase Auth**: All password hashing, verification, JWT issuance, and refresh-token rotation are delegated to Supabase Auth (PKCE flow). No custom password auth or custom JWTs exist.
- **In-Memory Access Tokens + Encrypted Refresh Tokens**:
  - `apps/desktop/src/renderer/lib/session-storage.ts` keeps live `access_token`s in a private in-memory closure `Map` and redacts `access_token` (`expires_at: 0`) before persisting through IPC.
  - Main process encrypts the payload using `safeStorage.encryptString` (macOS Keychain / Windows DPAPI / Linux Secret Service) into `session.bin` with `0600` permissions.
  - If OS keychain encryption is unavailable (or Linux `basic_text` fallback is detected), persistence automatically degrades to **memory-only** mode.

## 3. Database & API Authorization

- **Row Level Security (`FORCE ROW LEVEL SECURITY`)**: Users can only `SELECT` their own `profiles`, `games`, and `user_stats` rows.
- **Least-Privilege Grants**: `authenticated` has `SELECT` on `games` (no `INSERT`/`UPDATE`/`DELETE`) and `UPDATE (username)` column-level grant only on `profiles`.
- **Server-Only RPCs**: `rpc_create_game`, `rpc_apply_turn`, and `rpc_abandon_game` are `SECURITY DEFINER` with `search_path = ''`, revoked from `PUBLIC`, `anon`, and `authenticated`, and granted exclusively to `service_role`.
- **Immutable Finished Games**: A `BEFORE UPDATE` trigger blocks any mutation once `status <> 'in_progress'`.
- **CSRF Assessment**: All API calls use `Authorization: Bearer <jwt>` headers via `supabase-js` rather than cookies, so browser-attached CSRF does not apply. As defense in depth, Edge Functions also validate `Origin`, require `POST` + `application/json`, and enforce an 8 KB body limit.
- **Engine Service Authentication**: Every Edge-to-Engine call is signed with `HMAC-SHA256(timestamp + "." + raw_body)` using `ENGINE_HMAC_SECRET`, verified in constant time with a ±60 s clock-skew window.
- **XSS Defense**: React JSX escaping only, ESLint forbids `dangerouslySetInnerHTML`, usernames are constrained by regex (`^[A-Za-z0-9_]{3,20}$`) at both Zod and PostgreSQL `CHECK` levels, and `avatar_url` is not client-writable.

# Connect Four — Midnight Arcade (Full-Stack Desktop Edition)

A modern, security-hardened full-stack Connect Four desktop application built with **Electron**, **React**, **TypeScript**, **Tailwind CSS**, **Supabase (Auth, PostgreSQL, Row Level Security, Edge Functions)**, and the **preserved original Python game engine** exposed through a stateless HMAC-authenticated **FastAPI** service.

---

## Features

- **Midnight Arcade Desktop UI**: Dark-mode React + Tailwind + shadcn/ui interface with Framer Motion spring physics for falling discs, keyboard support (`1–7` or `←`/`→` + `Enter`), winning-four highlight, colorblind-safe disc palette, and reduced-motion accessibility support.
- **Supabase Email/Password Authentication**: Registration, login, logout, 6-digit email OTP verification, PKCE deep-link callbacks (`connectfour://auth/callback`), password recovery, and password reset.
- **OS-Encrypted Desktop Session Persistence**: Access tokens stay in memory while refresh tokens are encrypted via Electron `safeStorage` (`session.bin`, mode `0600`) behind a strict, Zod-validated `contextBridge` IPC API.
- **Authoritative Server-Side Gameplay**: Every move is validated by Supabase Edge Functions (`game-create`, `game-move`, `game-abandon`), executed by the preserved Python engine (`easy`, `medium`, `hard`, `godlike`), and persisted atomically in PostgreSQL with optimistic locking.
- **Statistics & Match History**: Career KPIs, outcome distribution pie chart, per-difficulty stacked bar chart, cumulative win-rate trend line, filterable match history table, and username management.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Desktop** | Electron 35, Electron Forge 7 (Vite plugin + Fuses plugin), `@electron/fuses`, custom `app://` protocol |
| **Frontend** | React 18, TypeScript (strict), Vite 5, Tailwind CSS 3, shadcn/ui (Radix Primitives), Framer Motion, Lucide Icons, TanStack Query, Zustand, React Hook Form + Zod, Recharts, Self-hosted `@fontsource` fonts |
| **Backend & DB** | Supabase Auth, PostgreSQL 15 + RLS + `security_invoker` views + `service_role` RPCs, Supabase Edge Functions (Deno + Zod) |
| **Game Engine** | Preserved Python 3.11 engine (`engine/src/`), FastAPI + Pydantic v2 + Uvicorn (`engine/service/`), HMAC-SHA256 authentication |
| **Testing & QA** | `pytest` + `unittest`, Deno test, Vitest + React Testing Library + PGlite (real WASM PostgreSQL), pgTAP, Playwright (`_electron`), ESLint, Ruff |

---

## Architecture Overview

See the detailed architecture and design documents:
- [Architecture Overview](docs/architecture.md)
- [Security Architecture](docs/security.md)
- [Database Schema](docs/schema.md)
- [Game Engine Preservation Report](docs/engine-preservation.md)

---

## Project Structure

```text
Connect-Four/
├── apps/
│   └── desktop/                    # Electron Forge + React + TypeScript desktop app
│       ├── e2e/                    # Playwright Electron security E2E tests
│       ├── src/
│       │   ├── main/               # Electron main process, CSP, app:// protocol, safeStorage vault
│       │   ├── preload/            # Frozen contextBridge API (secureStore)
│       │   ├── renderer/           # React CSR app (auth, dashboard, game, statistics, profile)
│       │   └── shared/             # Shared TypeScript types & Zod IPC contracts
│       ├── tests/                  # Vitest unit, RTL, PGlite RLS, and security policy tests
│       ├── forge.config.ts         # Electron Forge packaging & Fuses configuration
│       └── playwright.config.ts
├── engine/
│   ├── src/                        # Preserved original Python Connect Four engine
│   ├── service/                    # Stateless FastAPI adapter, Pydantic schemas, HMAC verification
│   ├── tests/                      # Preservation, golden-master parity (500 states), & API security tests
│   ├── Dockerfile                  # Production container for the Python Engine Service
│   └── pyproject.toml
├── supabase/
│   ├── migrations/                 # PostgreSQL schema, RLS policies, user_stats view, atomic RPCs
│   ├── functions/                  # game-create, game-move, game-abandon Edge Functions + _shared/
│   ├── tests/                      # pgTAP SQL test suite
│   ├── config.toml
│   └── seed.sql
├── docs/                           # Architecture, security, schema, and engine documentation
├── .env.example                    # Environment variable template (no real secrets)
├── .gitignore
└── package.json                    # Monorepo workspace scripts
```

---

## Installation

### Prerequisites
- **Node.js** `>= 20` and **npm** `>= 10`
- **Python** `>= 3.11`
- **Docker Desktop** (required only for running the local Supabase stack via `npx supabase start`)

### 1. Clone & install dependencies

```bash
git clone <your-repo-url>
cd Connect-Four

# Install Node/Electron workspace dependencies (also installs local supabase & deno binaries)
npm install

# Create Python virtual environment and install the engine service
python3 -m venv .venv
.venv/bin/pip install -e "engine[dev]"
```

---

## Environment Variable Configuration

Copy `.env.example` to `.env` (and `apps/desktop/.env` if running Vite standalone) and populate the placeholders:

```bash
cp .env.example .env
```

| Variable | Scope | Description |
|---|---|---|
| `VITE_SUPABASE_URL` | Public (Renderer) | Supabase project API URL (e.g., `http://127.0.0.1:54321` locally) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public (Renderer) | Supabase anon / publishable key |
| `SUPABASE_URL` | Server (Edge Functions) | Supabase API URL |
| `SUPABASE_ANON_KEY` | Server (Edge Functions) | Supabase anon key for JWT verification |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret (Server only)** | Service-role key used strictly inside Edge Functions for `rpc_*` calls |
| `ENGINE_URL` | Server (Edge Functions) | URL of the Python Engine Service (`http://127.0.0.1:8787` locally) |
| `ENGINE_HMAC_SECRET` | **Secret (Server + Engine)** | 64-char hex secret (`openssl rand -hex 32`) for HMAC-SHA256 signing |
| `ENGINE_ENV` | Engine Service | `development` or `production` (disables `/docs` and `/openapi.json` in production) |

> **Security note:** Never place `SUPABASE_SERVICE_ROLE_KEY` or `ENGINE_HMAC_SECRET` in `VITE_*` variables or commit `.env` files.

---

## Supabase Setup & Database Migrations

### Local Development (Docker)

```bash
# 1. Start local Supabase (Auth, Postgres, Studio, Mailpit)
npx supabase start

# 2. Apply migrations and verify schema
npx supabase db reset

# 3. Copy the local API URL, anon key, and service_role key printed by `supabase status` into `.env`
npx supabase status

# 4. Serve Edge Functions locally with server secrets
npx supabase functions serve --env-file .env
```

### Hosted Supabase Project

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push
npx supabase secrets set ENGINE_URL=https://<your-engine-host> ENGINE_HMAC_SECRET=<your-64-hex-secret>
npx supabase functions deploy game-create game-move game-abandon
```

### Authentication Configuration

1. In Supabase Dashboard → **Authentication → Providers → Email**, ensure **Email** provider is enabled and **Confirm email** is enabled.
2. Under **Authentication → URL Configuration**:
   - **Site URL**: `connectfour://auth/callback`
   - **Redirect URLs**: add `connectfour://auth/callback`
3. Under **Authentication → Email Templates**, ensure **Confirm signup** and **Reset password** include `{{ .Token }}` so users can enter the 6-digit OTP code directly in the desktop app (or click the `connectfour://auth/callback` link).

---

## Running Locally (Development)

Start the Python Engine Service and the Electron desktop app together:

```bash
npm run dev
```

Or run each process in its own terminal:

```bash
# Terminal 1: Local Supabase + Edge Functions
npx supabase start
npx supabase functions serve --env-file .env

# Terminal 2: Python Engine Service
npm run dev:engine

# Terminal 3: Electron Desktop App
npm run dev:desktop
```

---

## Testing Instructions

Run all verification suites:

```bash
# 1. Python engine preservation (22 legacy tests + golden-master parity + FastAPI/HMAC security)
npm run test:engine

# 2. Supabase Edge Functions (Deno security, auth, validation, cross-user isolation, HMAC parity)
npm run test:edge

# 3. Desktop frontend, IPC contracts, safeStorage vault, SQL-to-TS parity, & real Postgres (PGlite) RLS
npm run test:desktop

# 4. TypeScript typecheck & ESLint / Ruff linters
npm run typecheck
npm run lint

# 5. Electron Playwright security E2E tests (builds production bundle and launches Electron)
npm run test:e2e

# 6. Optional pgTAP suite against running local Supabase Postgres (requires Docker)
npm run test:db:supabase
```

---

## Building the Desktop Application

```bash
# Package an unpacked app bundle with ASAR + Electron Fuses
npm run package

# Build platform distributables (DMG/ZIP on macOS, Squirrel on Windows, DEB on Linux)
npm run make
```

Packaged outputs are written to `apps/desktop/out/`.

---

## Security Architecture Highlights

- **Electron**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, custom `app://renderer/` protocol, restrictive CSP (`script-src 'self'`), navigation/popup/permission lockdown, and Electron Fuses enabled.
- **Session Storage**: Live `access_token` stays in memory only; `refresh_token` is encrypted via OS keychain (`electron.safeStorage`) with `0600` file permissions (automatically falls back to memory-only if OS encryption is unavailable).
- **Database**: `FORCE ROW LEVEL SECURITY` on `profiles` and `games`, column-level `UPDATE (username)` grant on `profiles`, immutable finished games trigger, and `service_role`-only atomic RPCs (`rpc_create_game`, `rpc_apply_turn`, `rpc_abandon_game`).
- **Backend & Engine**: JWT verified server-side (`user_id` derived solely from `sub`), strict Zod & Pydantic validation, optimistic ply locking, per-user rate limiting, and HMAC-SHA256 signed Edge-to-Engine communication.

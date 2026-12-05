# Architecture Overview

Connect Four — Midnight Arcade is a multi-tier desktop application designed around strict separation of concerns, authoritative server-side gameplay, and preservation of the original Python game engine.

## System Topology

```mermaid
flowchart LR
  subgraph Desktop["Electron Desktop App (apps/desktop)"]
    M["Main Process: app:// protocol, CSP, safeStorage vault, deep links"]
    P["Preload: frozen contextBridge (secureStore)"]
    R["Renderer: React 18, TypeScript, Tailwind, shadcn/ui, Framer Motion"]
    M <-->|"Allowlisted IPC + Zod"| P <--> R
  end

  R -->|"supabase-js (publishable key, PKCE)"| AUTH["Supabase Auth"]
  R -->|"RLS-guarded SELECT / username-only UPDATE"| DB[("PostgreSQL (profiles, games, user_stats)")]
  R -->|"functions.invoke + Bearer JWT"| EF["Supabase Edge Functions (Deno)"]
  EF -->|"Verify JWT -> derive user_id"| AUTH
  EF -->|"service_role atomic RPCs"| DB
  EF -->|"HMAC-SHA256 HTTPS"| ENG["Python Engine Service (FastAPI)"]
  ENG --> CORE["Preserved Python Engine (engine/src)"]
```

## Layer Responsibilities

1. **Electron Main & Preload (`apps/desktop/src/main`, `apps/desktop/src/preload`)**
   - Serves bundled renderer assets exclusively over the custom `app://renderer/` protocol (no `file://`).
   - Enforces a restrictive Content Security Policy (`script-src 'self'` in production), blocks arbitrary navigation/popups/webviews, and denies all hardware/device permissions.
   - Encrypts persisted refresh tokens via `electron.safeStorage` into `userData/session.bin` (`0600`).
2. **React Renderer (`apps/desktop/src/renderer`)**
   - Pure presentation and user interaction layer using Client-Side Rendering (CSR), TanStack Query for server state, Zustand for local UI preferences, and React Hook Form + Zod for input validation.
   - Never computes game outcomes or computer moves locally.
3. **Supabase Auth & PostgreSQL (`supabase/migrations`)**
   - Email/password authentication with PKCE and 6-digit OTP verification.
   - Authoritative `games` and `profiles` tables protected by Row Level Security, column-level privileges, immutability triggers, and `service_role`-only RPCs.
4. **Supabase Edge Functions (`supabase/functions`)**
   - `game-create`, `game-move`, and `game-abandon` authenticate callers via JWT, validate payloads with strict Zod schemas, enforce optimistic locking (`expected_ply`), and coordinate with the Python Engine Service.
5. **Python Engine Service (`engine/service` + `engine/src`)**
   - Stateless FastAPI service exposing `/v1/initial-board`, `/v1/state`, and `/v1/turn` behind HMAC-SHA256 verification.
   - Delegates 100% of game rules, move validation, win/draw detection, and AI strategies to the preserved `engine/src/` classes (`Board`, `BoardActions`, `ComputerStrategy`, `Services`).

# CloudeClaw Phase 0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build CloudeClaw Phase 0 — a local web app that manages multiple Claude Code CLI sessions in a tree, supporting parallel tasks, multi-project switching, and master-driven spawn. Phase 0 ships with real-time terminal streaming, persistent NDJSON storage with retention/compression, an MCP-driven spawn pipeline, and an `AgentAdapter` abstraction ready for Phase 0.5 Gemini support (D24).

**Architecture:** pnpm-managed monorepo with four packages — `shared` (types/contracts), `daemon` (Node.js service hosting WS / REST / MCP; owns authoritative SessionTree and NDJSON streams via `AgentAdapter`), `web` (React SPA observing daemon via WebSocket; xterm.js panes), `e2e` (Playwright). DaemonCore is agent-agnostic — every agent-specific concern collapses into `AgentAdapter`, with `ClaudeAgentAdapter` as Phase 0's only implementation.

**Tech Stack:** Node.js ≥ 20 + TypeScript (`strict: true`), pnpm workspaces, Biome (lint + format). Daemon: `ws`, `node-pty`, `@modelcontextprotocol/sdk`, `zod`. Frontend: React 18, Vite, Zustand, xterm.js + FitAddon + WebLinksAddon, Tailwind CSS. Tests: Vitest (unit + integration), Playwright (E2E).

---

## Reading Order

1. **Design spec** — `docs/superpowers/specs/2026-04-30-cloudeclaw-design.md` is the authoritative source for behaviour and decisions D1–D24. Read first.
2. **This plan** — read top-to-bottom once before starting Group 1; it enumerates every file the implementation will touch.
3. **Execute groups in order.** Each group is one PR-sized chunk. Tasks within a group follow strict TDD: failing test → minimal impl → green → commit.

## Roadmap

| Group | Theme | Demo when done |
|---|---|---|
| 1 | Project skeleton | `pnpm dev` boots daemon + web with empty UI; `pnpm test` runs |
| 2 | Shared contracts | Types compile; both packages import from `@cloudeclaw/shared` |
| 3 | Daemon services | Daemon stands alone: spawn fake / Claude session via curl + MCP smoke test; backlog + replay work; cleanup + compression run on schedule |
| 4 | Frontend skeleton | Web boots, ConnectionGate gates entry, empty Layout renders |
| 5 | Frontend components | All Phase 0 UI components present, wired against stubs/mocks |
| 6 | Wiring + hello world | End-to-end: open browser → spawn Claude → see stream → kill cascade → confirm cleanup |
| 7 | Quality gates | All test layers green; manual checklist + README done |

> Spec §10.2 items (cross-type spawn actually happening, `GeminiAgentAdapter`, v2/v3 features, webhook implementations) are explicitly **not** in this plan.

---

## File Structure

> Convention: tests are co-located as `*.test.ts` (Vitest auto-discovery). Each task in later groups will list the specific test files it adds.

### Monorepo root

| File | Responsibility |
|---|---|
| `package.json` | Root workspace; scripts (`dev`, `build`, `test`, `lint`, `e2e`) |
| `pnpm-workspace.yaml` | Declare `packages/*` |
| `tsconfig.base.json` | Shared TS config (`strict: true`, ES2022, bundler resolution) |
| `biome.json` | Lint + format rules (PD3) |
| `.gitignore` | Ignore `dist/`, `node_modules/`, etc. |
| `.nvmrc` | Pin Node version (≥ 20) |
| `README.md` | Install / run / dev / test instructions |

### `packages/shared/` — Shared types

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json` | Package config |
| `src/types/agent.ts` | `AgentType`, `ReportMode`, `SpawnSource`, `SpawnOptions` (no Node types), `CompletionSignal` |
| `src/types/session.ts` | `SessionNode`, status enum, `SpawnSource` |
| `src/types/project.ts` | `Project` |
| `src/types/settings.ts` | `SettingsSchema` (zod) |
| `src/events/wsEvents.ts` | WS event types (`session.created`, `session.statusChanged`, `stream.data`, `tree.snapshot`, `settings.updated`, …) |
| `src/events/restContracts.ts` | REST endpoint request/response types |
| `src/index.ts` | Barrel export |

### `packages/daemon/` — Backend Node.js daemon

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json` | Deps: `ws`, `node-pty`, `@modelcontextprotocol/sdk`, `zod`, `vitest` |
| `src/index.ts` | Entry: load config → init services → start HTTP server |
| `src/config/loadConfig.ts` | Read env + `auth.json` + `settings.json` |
| `src/config/paths.ts` | Resolve `~/.cloudeclaw/` paths (OS-aware) |
| `src/auth/TokenAuth.ts` | Token verification middleware (HTTP / WS / MCP) |
| `src/inbound/HttpServer.ts` | HTTP listener; mounts WS + REST + MCP |
| `src/inbound/WSGateway.ts` | WS subscriptions, broadcast, heartbeat, `last_seq` replay |
| `src/inbound/RestRouter.ts` | REST: `/api/sessions`, `/api/settings`, `/api/storage`, `/api/health` |
| `src/inbound/MCPServer.ts` | MCP server hosting `cloudeclaw_spawn`; tracks sessionId ↔ MCP connection |
| `src/core/SessionTree.ts` | Tree CRUD + indexes (parent/children, byProject) + event emit |
| `src/core/Spawner.ts` | `DaemonCore.spawn` — single entry for all spawn paths |
| `src/core/LifecycleMgr.ts` | Lifecycle state machine, idle detection, cascade kill DFS |
| `src/agents/AgentAdapter.ts` | `AgentAdapter` interface + `AgentProcess` + `AgentStream` (Node-typed: `Writable`/`Readable`/`exitPromise`); composes with shared types |
| `src/agents/registry.ts` | `agentType → AgentAdapter` factory map |
| `src/agents/FakeAgentAdapter.ts` | Test double for contract + integration tests |
| `src/agents/ClaudeAgentAdapter.ts` | Phase 0's only real adapter |
| `src/io/DiskWriter.ts` | Per-session NDJSON writer |
| `src/io/Backlog.ts` | In-memory ring buffer (default 50 KB) |
| `src/io/Replay.ts` | Resume from `last_seq` (memory first, disk fallback) |
| `src/io/CleanupSweeper.ts` | 5-minute interval retention sweeper |
| `src/io/CompressionService.ts` | 5-minute interval gzip for terminated sessions |
| `src/settings/Settings.ts` | Load/save `settings.json` + change notification |
| `src/persistence/TreePersistence.ts` | Debounced write to `tree.json` + reconcile on startup |
| `src/utils/logger.ts` | Simple logger (pino or hand-rolled) |
| `src/utils/sequences.ts` | Per-session seq counter |

### `packages/web/` — Frontend React SPA

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json` | Deps: `react`, `zustand`, `xterm`, `xterm-addon-fit`, `xterm-addon-web-links`, `tailwindcss` |
| `vite.config.ts` | Vite config; dev proxy to daemon |
| `index.html` | SPA root |
| `tailwind.config.ts`, `postcss.config.js` | Tailwind config (dark tokens) |
| `src/main.tsx` | Root mount |
| `src/App.tsx` | Top gate: ConnectionGate → Layout |
| `src/components/Layout.tsx` | Sidebar + MainArea grid |
| `src/components/ConnectionGate.tsx` | Token entry, connection status, reconnect UX |
| `src/components/Sidebar/Sidebar.tsx` | Sidebar container |
| `src/components/Sidebar/ProjectGroup.tsx` | Collapsible project group |
| `src/components/Sidebar/SessionNodeView.tsx` | Recursive tree node (with agent type icon) |
| `src/components/Sidebar/Footer.tsx` | Settings + Storage buttons |
| `src/components/MainArea/MainArea.tsx` | Main container |
| `src/components/MainArea/PaneGrid.tsx` | Auto-layout (1/2/3/4/5+) |
| `src/components/MainArea/Pane.tsx` | Single pane |
| `src/components/MainArea/TerminalView.tsx` | xterm.js wrapper |
| `src/components/Modals/SpawnModal.tsx` | Spawn form |
| `src/components/Modals/SettingsModal.tsx` | Settings form (D22 numeric inputs) |
| `src/components/Modals/StorageManagerModal.tsx` | Session list / delete |
| `src/components/Modals/KillCascadeConfirm.tsx` | Cascade confirm |
| `src/components/Toast.tsx` | Global toast surface |
| `src/stores/sessionStore.ts` | Tree state |
| `src/stores/projectStore.ts` | Project list |
| `src/stores/uiStore.ts` | Pinned panes, focus, sidebar collapse |
| `src/stores/connectionStore.ts` | WS connection state, token, last_seq |
| `src/stores/settingsStore.ts` | Settings sync |
| `src/services/wsClient.ts` | WS connection (reconnect, last_seq) |
| `src/services/restClient.ts` | Typed REST client |
| `src/hooks/useShortcuts.ts` | 7 keyboard shortcuts |
| `src/hooks/useTerminal.ts` | xterm lifecycle (mount/dispose, addons) |
| `src/utils/agentIcons.ts` | `agentType → icon` mapping |
| `src/styles/globals.css` | Tailwind base + dark theme |

### `packages/e2e/` — End-to-end tests

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json` | Deps: `@playwright/test` |
| `playwright.config.ts` | Headless Chromium; auto-start daemon + web |
| `tests/happy-path.spec.ts` | Connect → spawn → stream → pin → kill cascade → cleanup |
| `tests/error-path.spec.ts` | Bad token, missing cwd, daemon disconnect/reconnect |
| `fixtures/fake-claude.ts` | Fake `claude` binary (emits markers, exits) |

### Disk layout (created at runtime by daemon)

```
~/.cloudeclaw/
  sessions/<id>/
    stdout.ndjson   (or .ndjson.gz once compressed)
    stderr.ndjson
    meta.json
  settings.json
  tree.json
  auth.json         (optional; env var CLOUDECLAW_TOKEN takes precedence)
```

### Notable deviations from spec §15

- **MCP server file path**: spec §15 lists `packages/daemon/src/mcp/server.ts`. This plan places it at `packages/daemon/src/inbound/MCPServer.ts` instead, because architecturally MCP is one of the inbound surfaces alongside REST and WS (per spec §3.1 elements). Functionality is identical; only the directory differs.
- **`LifecycleMgr` file**: spec §15 doesn't enumerate this; plan adds `packages/daemon/src/core/LifecycleMgr.ts` to host idle detection + cascade kill.
- **`ProjectStore` file**: same — plan adds `packages/daemon/src/core/ProjectStore.ts`.

---

---

## Group 1 — Project skeleton

**Maps to spec:** §15 (paths & file locations); pure scaffolding, no app behaviour yet.

**Done when:**
- `pnpm install` succeeds; all four packages registered.
- `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm e2e` all return 0.
- `pnpm dev` boots both processes; browser at http://localhost:5173 shows `Hello CloudeClaw` on dark background; daemon logs `CloudeClaw daemon ready`.
- `git log --oneline` shows ~7 commits in this group.

### Task 1.1 — Initialize pnpm workspace

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `.nvmrc`
- Create: `.gitignore`

- [x] **Step 1: Verify pnpm is installed** (2026-04-30)

```bash
pnpm --version
```
Expected: a version string ≥ 9. If not installed: `npm install -g pnpm`.

- [x] **Step 2: Create `.nvmrc`** (2026-04-30)

```
20
```

- [x] **Step 3: Create `.gitignore`** (2026-04-30; appended to existing file that already had `.worktrees/`+`.claude/`; later commit `98b888c` added `coverage/`+`*.tsbuildinfo` per code-review feedback)

```
node_modules/
dist/
.cache/
*.log
.DS_Store
.env
.env.*
!.env.example
```

- [x] **Step 4: Create root `package.json`** (2026-04-30)

```json
{
  "name": "cloudeclaw",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=20", "pnpm": ">=9" },
  "scripts": {
    "lint": "biome check .",
    "format": "biome format --write .",
    "type-check": "pnpm -r exec tsc --noEmit",
    "test": "pnpm -r test",
    "build": "pnpm -r build",
    "dev": "echo 'configured in Task 1.7'",
    "e2e": "pnpm --filter @cloudeclaw/e2e test"
  },
  "packageManager": "pnpm@9.0.0"
}
```

- [x] **Step 5: Create `pnpm-workspace.yaml`** (2026-04-30)

```yaml
packages:
  - 'packages/*'
```

- [x] **Step 6: Run smoke check** (2026-04-30; pnpm 10.33.2 installed globally first)

```bash
pnpm install
```
Expected: completes without error; creates `pnpm-lock.yaml`.

- [x] **Step 7: Commit** (2026-04-30; SHA `d731ceb`)

```bash
git add .nvmrc .gitignore package.json pnpm-workspace.yaml pnpm-lock.yaml
git commit -m "chore: init pnpm workspace"
```

---

### Task 1.2 — TypeScript base config + Biome

**Files:**
- Create: `tsconfig.base.json`
- Create: `biome.json`
- Modify: `package.json` (devDependencies)

- [x] **Step 1: Install Biome + TypeScript at root** (2026-04-30; default `pnpm add` first pulled `@biomejs/biome@2.4.13` which broke against plan's `1.9.4` schema → controller pinned to `^1.9.4`. TypeScript resolved `^6.0.3`.)

```bash
pnpm add -D -w typescript @biomejs/biome
```

- [x] **Step 2: Create `tsconfig.base.json`** (2026-04-30; verbatim per plan — code-review noted `lib: ["ES2022","DOM"]` requires daemon to override at Task 1.4)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "isolatedModules": true,
    "resolveJsonModule": true,
    "verbatimModuleSyntax": true,
    "declaration": true,
    "sourceMap": true
  }
}
```

- [x] **Step 3: Create `biome.json`** (2026-04-30; verbatim per plan; schema URL stays `1.9.4`)

```json
{
  "$schema": "https://biomejs.dev/schemas/1.9.4/schema.json",
  "files": {
    "ignore": ["node_modules", "dist", "pnpm-lock.yaml", ".cloudeclaw"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "style": { "useImportType": "error", "noNonNullAssertion": "warn" },
      "suspicious": { "noExplicitAny": "error" }
    }
  },
  "javascript": {
    "formatter": { "quoteStyle": "single", "semicolons": "always" }
  }
}
```

- [x] **Step 4: Verify lint runs** (2026-04-30; actual output `Checked 3 files in 7ms. No fixes applied.` — Biome counts root config files; exit 0)

```bash
pnpm lint
```
Expected: `Checked 0 files.` (no source files to lint yet) and exit code 0.

- [x] **Step 5: Verify type-check passes** (2026-04-30; exit 0 — `No projects matched the filters`, expected)

```bash
pnpm type-check
```
Expected: exit code 0 (no packages yet, `pnpm -r` is a no-op).

- [x] **Step 6: Commit** (2026-04-30; SHA `de1afb4`)

```bash
git add tsconfig.base.json biome.json package.json pnpm-lock.yaml
git commit -m "chore: add TS strict base config and Biome"
```

---

### Task 1.3 — Scaffold `packages/shared`

**Files:**
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/index.ts`

- [x] **Step 1: Create `packages/shared/package.json`** (2026-04-30; code-review noted `exports` lacks `default` condition — to be added in Task 1.4)

```json
{
  "name": "@cloudeclaw/shared",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": { "types": "./src/index.ts", "import": "./src/index.ts" }
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "echo 'no tests in shared yet' && exit 0"
  }
}
```

- [x] **Step 2: Create `packages/shared/tsconfig.json`** (2026-04-30)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src/**/*"]
}
```

- [x] **Step 3: Create `packages/shared/src/index.ts`** (2026-04-30)

```typescript
export {};
```

(Real types arrive in Group 2.)

- [x] **Step 4: Install at workspace root** (2026-04-30; `packages/shared: {}` entry added)

```bash
pnpm install
```
Expected: `@cloudeclaw/shared` registered in lockfile.

- [x] **Step 5: Verify type-check passes** (2026-04-30; exit 0)

```bash
pnpm --filter @cloudeclaw/shared exec tsc --noEmit
```
Expected: no output (success, exit 0).

- [x] **Step 6: Commit** (2026-04-30; SHA `0db6250`)

```bash
git add packages/shared pnpm-lock.yaml
git commit -m "chore: scaffold @cloudeclaw/shared package"
```

---

### Task 1.4 — Scaffold `packages/daemon` with smoke test

**Files:**
- Create: `packages/daemon/package.json`
- Create: `packages/daemon/tsconfig.json`
- Create: `packages/daemon/vitest.config.ts`
- Create: `packages/daemon/src/index.ts`
- Create: `packages/daemon/src/main.ts`
- Create: `packages/daemon/src/index.test.ts`

- [x] **Step 1: Create `packages/daemon/package.json`** (2026-04-30; resolved vitest@2.1.9 / tsx@4.21.0 / @types/node@20.19.39)

```json
{
  "name": "@cloudeclaw/daemon",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "scripts": {
    "dev": "tsx watch src/main.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/main.js",
    "test": "vitest run"
  },
  "dependencies": {
    "@cloudeclaw/shared": "workspace:*"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "tsx": "^4.0.0",
    "vitest": "^2.0.0"
  }
}
```

- [x] **Step 2: Create `packages/daemon/tsconfig.json`** (2026-04-30; `lib: ["ES2022"]` no DOM as Task 1.2 review recommended)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist",
    "rootDir": "src",
    "lib": ["ES2022"],
    "types": ["node"]
  },
  "include": ["src/**/*"]
}
```

- [x] **Step 3: Create `packages/daemon/vitest.config.ts`** (2026-04-30; later commit `a354686` added `pool: 'vmThreads'` per code-review for Windows + node-pty compat)

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
```

- [x] **Step 4: Write the failing test** (2026-04-30)

`packages/daemon/src/index.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { greet } from './index.js';

describe('daemon entry', () => {
  it('returns the greeting string', () => {
    expect(greet()).toBe('CloudeClaw daemon ready');
  });
});
```

- [x] **Step 5: Install + run test, expect fail** (2026-04-30; observed `Error: Failed to load url ./index.js`)

```bash
pnpm install
pnpm --filter @cloudeclaw/daemon test
```
Expected: FAIL — module `./index.js` does not export `greet`.

- [x] **Step 6: Implement `src/index.ts`** (2026-04-30)

```typescript
export function greet(): string {
  return 'CloudeClaw daemon ready';
}
```

- [x] **Step 7: Implement `src/main.ts`** (2026-04-30)

```typescript
import { greet } from './index.js';

console.log(greet());
```

- [x] **Step 8: Run test, expect pass** (2026-04-30; 1 passed)

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: 1 passed.

- [x] **Step 9: Verify dev mode boots** (2026-04-30; logged `CloudeClaw daemon ready`, killed cleanly)

```bash
pnpm --filter @cloudeclaw/daemon dev
```
Expected: tsx watch starts; logs `CloudeClaw daemon ready`. Ctrl+C to stop.

- [x] **Step 10: Commit** (2026-04-30; SHA `27dc63d` for main; followed by `15abc9f` shared-exports default + `a354686` vmThreads pin)

```bash
git add packages/daemon pnpm-lock.yaml
git commit -m "chore: scaffold @cloudeclaw/daemon with smoke test"
```

---

### Task 1.5 — Scaffold `packages/web` with React + Vite + Tailwind

**Files:**
- Create: `packages/web/package.json`
- Create: `packages/web/tsconfig.json`
- Create: `packages/web/vite.config.ts`
- Create: `packages/web/vitest.config.ts`
- Create: `packages/web/index.html`
- Create: `packages/web/postcss.config.js`
- Create: `packages/web/tailwind.config.ts`
- Create: `packages/web/src/main.tsx`
- Create: `packages/web/src/App.tsx`
- Create: `packages/web/src/App.test.tsx`
- Create: `packages/web/src/styles/globals.css`
- Create: `packages/web/src/test-setup.ts`

- [x] **Step 1: Create `packages/web/package.json`** (2026-04-30; later commit `db14dbf` changed `build` script `tsc -b → tsc --noEmit` per code-review — `tsc -b` would fail without `composite`)

```json
{
  "name": "@cloudeclaw/web",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "dependencies": {
    "@cloudeclaw/shared": "workspace:*",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.5.0",
    "@testing-library/react": "^16.0.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "autoprefixer": "^10.4.0",
    "jsdom": "^25.0.0",
    "postcss": "^8.4.0",
    "tailwindcss": "^3.4.0",
    "vite": "^5.4.0",
    "vitest": "^2.0.0"
  }
}
```

- [x] **Step 2: Create `packages/web/tsconfig.json`** (2026-04-30)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client"]
  },
  "include": ["src/**/*"]
}
```

- [x] **Step 3: Create `packages/web/vite.config.ts`** (2026-04-30)

```typescript
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
      '/ws': { target: 'ws://localhost:8787', ws: true },
    },
  },
});
```

(Daemon port 8787 is a placeholder finalised in Group 3.)

- [x] **Step 4: Create `packages/web/index.html`** (2026-04-30)

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CloudeClaw</title>
  </head>
  <body class="bg-neutral-950 text-neutral-100">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [x] **Step 5: Tailwind setup** (2026-04-30; tailwind.config.ts + postcss.config.js + globals.css)

`packages/web/tailwind.config.ts`:

```typescript
import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {} },
} satisfies Config;
```

`packages/web/postcss.config.js`:

```javascript
export default {
  plugins: { tailwindcss: {}, autoprefixer: {} },
};
```

`packages/web/src/styles/globals.css`:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

- [x] **Step 6: Create `packages/web/src/App.tsx`** (2026-04-30; later commit `db14dbf` added `import type { JSX } from 'react'` for React-19 forward-safety)

```typescript
export function App(): JSX.Element {
  return <div className="p-8 text-2xl">Hello CloudeClaw</div>;
}
```

- [x] **Step 7: Create `packages/web/src/main.tsx`** (2026-04-30)

```typescript
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.js';
import './styles/globals.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');
ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [x] **Step 8: Vitest config + setup** (2026-04-30; vitest.config.ts also adds `pool: 'vmThreads'` per Task 1.4 review)

`packages/web/vitest.config.ts`:

```typescript
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
```

`packages/web/src/test-setup.ts`:

```typescript
import '@testing-library/jest-dom/vitest';
```

- [x] **Step 9: Write the failing test** (2026-04-30; written together with App.tsx — implicit red→green per plan note)

`packages/web/src/App.test.tsx`:

```typescript
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';

describe('App', () => {
  it('renders the placeholder greeting', () => {
    render(<App />);
    expect(screen.getByText('Hello CloudeClaw')).toBeInTheDocument();
  });
});
```

- [x] **Step 10: Install + run test** (2026-04-30; 1 passed)

```bash
pnpm install
pnpm --filter @cloudeclaw/web test
```
Expected: 1 passed.

- [x] **Step 11: Verify dev server boots** (2026-04-30; logged `Local: http://localhost:5173/`, killed cleanly)

```bash
pnpm --filter @cloudeclaw/web dev
```
Expected: Vite logs `Local: http://localhost:5173`. Open it → see `Hello CloudeClaw` on a dark background. Ctrl+C to stop.

- [x] **Step 12: Commit** (2026-04-30; SHA `0568ef7` main; `db14dbf` follow-up fixes)

```bash
git add packages/web pnpm-lock.yaml
git commit -m "chore: scaffold @cloudeclaw/web with React + Vite + Tailwind"
```

---

### Task 1.6 — Scaffold `packages/e2e` with Playwright

**Files:**
- Create: `packages/e2e/package.json`
- Create: `packages/e2e/tsconfig.json`
- Create: `packages/e2e/playwright.config.ts`
- Create: `packages/e2e/tests/smoke.spec.ts`

- [x] **Step 1: Create `packages/e2e/package.json`** (2026-04-30; deviation: also added `@types/node@^20.0.0` to satisfy `tsconfig.types: ["node", ...]`)

```json
{
  "name": "@cloudeclaw/e2e",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "playwright test",
    "test:ui": "playwright test --ui"
  },
  "devDependencies": {
    "@playwright/test": "^1.48.0"
  }
}
```

- [x] **Step 2: Create `packages/e2e/tsconfig.json`** (2026-04-30; later commit `3c379dd` added `noEmit: true` for self-documentation)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM"],
    "types": ["node", "@playwright/test"]
  },
  "include": ["tests/**/*", "playwright.config.ts"]
}
```

- [x] **Step 3: Create `packages/e2e/playwright.config.ts`** (2026-04-30; webServer config deferred to Group 6 per plan)

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { headless: true, baseURL: 'http://localhost:5173' },
  // Group 6 will add `webServer` config to auto-boot daemon + web.
});
```

- [x] **Step 4: Create placeholder spec** (2026-04-30; `test.skip` per plan)

`packages/e2e/tests/smoke.spec.ts`:

```typescript
import { expect, test } from '@playwright/test';

test.skip('group 1 placeholder', () => {
  // Real coverage lands in Group 6 (happy path) and Group 7 (error path).
  expect(true).toBe(true);
});
```

- [x] **Step 5: Install Playwright + browser** (2026-04-30; resolved `@playwright/test@1.59.1` within `^1.48.0`; Chromium downloaded to user cache outside repo)

```bash
pnpm install
pnpm --filter @cloudeclaw/e2e exec playwright install chromium
```

- [x] **Step 6: Run E2E** (2026-04-30; 1 skipped, exit 0)

```bash
pnpm --filter @cloudeclaw/e2e test
```
Expected: `1 skipped`, exit 0.

- [x] **Step 7: Commit** (2026-04-30; SHA `52b13ca` main; followed by `adcda27` gitignore + `3c379dd` cleanup)

```bash
git add packages/e2e pnpm-lock.yaml
git commit -m "chore: scaffold @cloudeclaw/e2e with Playwright"
```

---

### Task 1.7 — Root `pnpm dev` runs daemon + web together

**Files:**
- Modify: `package.json` (replace `dev` script)

- [x] **Step 1: Install `concurrently` at root** (2026-05-01; `concurrently@^9.2.1` added to root devDeps)

```bash
pnpm add -D -w concurrently
```

- [x] **Step 2: Replace `dev` script in root `package.json`** (2026-05-01)

Change the `dev` line from the placeholder echo to:

```json
"dev": "concurrently -n daemon,web -c blue,green \"pnpm --filter @cloudeclaw/daemon dev\" \"pnpm --filter @cloudeclaw/web dev\""
```

- [x] **Step 3: Smoke run** (2026-05-01; daemon logs `CloudeClaw daemon ready` exact match; web on 5174 because 5173 occupied — Vite fallback, expected behaviour, non-blocking)

```bash
pnpm dev
```
Expected:
- Both processes start.
- `[daemon]` logs `CloudeClaw daemon ready`.
- `[web]` logs Vite's `Local: http://localhost:5173`.
- Browser at http://localhost:5173 shows `Hello CloudeClaw` on dark background.
- Ctrl+C stops both cleanly.

- [x] **Step 4: Commit** (2026-05-01; SHA `e0b457b`)

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add root pnpm dev to run daemon + web concurrently"
```

---

---

## Group 2 — Shared contracts

**Maps to spec:** §4.1 (lightweight agent types; the full `AgentAdapter` lives in daemon), §5.1 (`SessionNode`), §5.3 (`Project`), §7.4 (`Settings`), §6.4 (REST endpoints), §3 (WS event surface).

**Done when:**
- `@cloudeclaw/shared` exports cross-package types for agent / session / project / settings, plus WS event types and REST contract schemas.
- `pnpm --filter @cloudeclaw/shared test` runs settings + REST schema tests; all pass.
- A daemon-side smoke test successfully imports `DEFAULT_SETTINGS` from `@cloudeclaw/shared`.

### Task 2.1 — Add zod and pure types (agent / session / project)

**Files:**
- Modify: `packages/shared/package.json`
- Create: `packages/shared/src/types/agent.ts`
- Create: `packages/shared/src/types/session.ts`
- Create: `packages/shared/src/types/project.ts`
- Modify: `packages/shared/src/index.ts`

- [x] **Step 1: Install zod** (2026-05-01; resolved to `zod@^4.4.1` — note v4 not v3)

```bash
pnpm --filter @cloudeclaw/shared add zod
```
Expected: `zod` added under `dependencies` in `packages/shared/package.json`.

- [x] **Step 2: Create `packages/shared/src/types/agent.ts`** (2026-05-01)

```typescript
export type AgentType = 'claude' | 'gemini';

export type ReportMode = 'auto' | 'manual';

export type SpawnSource = 'manual-ui' | 'mcp-tool' | 'inbound-api';

export interface SpawnOptions {
  agentType: AgentType;
  projectId: string;
  cwd: string;
  initialPrompt?: string;
  env?: Record<string, string>;
  parentSessionId?: string | null;
  reportMode: ReportMode;
  spawnSource: SpawnSource;
  title?: string;
}

export type CompletionSignal =
  | { kind: 'natural'; exitCode: number }
  | { kind: 'forced' }
  | { kind: 'crashed'; exitCode?: number; signal?: string };
```

- [x] **Step 3: Create `packages/shared/src/types/session.ts`** (2026-05-01; lint fixup `4556ca7` collapsed SessionStatus union to single line per Biome lineWidth=100)

```typescript
import type { AgentType, ReportMode, SpawnSource } from './agent.js';

export type SessionStatus =
  | 'starting'
  | 'running'
  | 'idle'
  | 'terminated'
  | 'crashed';

export interface SessionNode {
  id: string;
  parentId: string | null;
  projectId: string;
  agentType: AgentType;
  cwd: string;
  status: SessionStatus;
  exitCode?: number;
  pid?: number;
  reportMode: ReportMode;
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  title: string;
  spawnSource: SpawnSource;
  spawnSourceMeta?: Record<string, unknown>;
}
```

- [x] **Step 4: Create `packages/shared/src/types/project.ts`** (2026-05-01)

```typescript
export interface Project {
  id: string;
  name: string;
  rootPath: string;
  collapsed: boolean;
  createdAt: number;
}
```

- [x] **Step 5: Replace `packages/shared/src/index.ts`** (2026-05-01; pre-flight confirmed daemon does not import shared so dropping `greet` was safe)

```typescript
export * from './types/agent.js';
export * from './types/session.js';
export * from './types/project.js';
```

- [x] **Step 6: Verify type-check passes** (2026-05-01; exit 0)

```bash
pnpm --filter @cloudeclaw/shared exec tsc --noEmit
```
Expected: no output, exit 0.

- [x] **Step 7: Commit** (2026-05-01; SHA `09433ee`)

```bash
git add packages/shared pnpm-lock.yaml
git commit -m "feat(shared): add agent, session, project types and zod dependency"
```

---

### Task 2.2 — Settings schema with zod + tests

**Files:**
- Modify: `packages/shared/package.json` (add `vitest` devDep, update `test` script)
- Create: `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/types/settings.test.ts`
- Create: `packages/shared/src/types/settings.ts`
- Modify: `packages/shared/src/index.ts`

- [x] **Step 1: Add vitest devDep to shared** (2026-05-01; resolved to `vitest@^2.1.9`)

```bash
pnpm --filter @cloudeclaw/shared add -D vitest
```

- [x] **Step 2: Update `packages/shared/package.json` test script** (2026-05-01)

Change the `test` field from the placeholder echo to:

```json
"test": "vitest run"
```

- [x] **Step 3: Create `packages/shared/vitest.config.ts`** (2026-05-01; carry-forward applied — added `pool: 'vmThreads'` per Task 1.4 convention; final form below replaces original plan content)

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts'], pool: 'vmThreads' },
});
```

- [x] **Step 4: Write the failing test** (2026-05-01)

`packages/shared/src/types/settings.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SettingsSchema } from './settings.js';

describe('SettingsSchema', () => {
  it('parses a fully-specified valid object', () => {
    const result = SettingsSchema.parse({
      backlog: { bytesPerSession: 51200 },
      autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
      compression: { enabled: true, gzipAfterMinutes: 60 },
    });
    expect(result.backlog.bytesPerSession).toBe(51200);
  });

  it('rejects negative byte size', () => {
    expect(() =>
      SettingsSchema.parse({
        backlog: { bytesPerSession: -1 },
        autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
        compression: { enabled: true, gzipAfterMinutes: 60 },
      }),
    ).toThrow();
  });

  it('exposes spec defaults via DEFAULT_SETTINGS', () => {
    expect(DEFAULT_SETTINGS.backlog.bytesPerSession).toBe(51200);
    expect(DEFAULT_SETTINGS.autoCleanup.maxAgeDays).toBe(14);
    expect(DEFAULT_SETTINGS.compression.gzipAfterMinutes).toBe(60);
  });
});
```

- [x] **Step 5: Run test, expect fail** (2026-05-01; FAIL — module `./settings.js` not found, as expected)

```bash
pnpm --filter @cloudeclaw/shared test
```
Expected: FAIL — module `./settings.js` not found.

- [x] **Step 6: Create `packages/shared/src/types/settings.ts`** (2026-05-01)

```typescript
import { z } from 'zod';

export const SettingsSchema = z.object({
  backlog: z.object({
    bytesPerSession: z.number().int().min(1024),
  }),
  autoCleanup: z.object({
    enabled: z.boolean(),
    maxAgeDays: z.number().int().min(1),
    maxTotalSizeMb: z.number().int().min(1),
    streamLogMaxMb: z.number().int().min(1),
  }),
  compression: z.object({
    enabled: z.boolean(),
    gzipAfterMinutes: z.number().int().min(1),
  }),
});

export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({
  backlog: { bytesPerSession: 51200 },
  autoCleanup: { enabled: true, maxAgeDays: 14, maxTotalSizeMb: 2048, streamLogMaxMb: 64 },
  compression: { enabled: true, gzipAfterMinutes: 60 },
});
```

- [x] **Step 7: Update `packages/shared/src/index.ts`** (2026-05-01)

```typescript
export * from './types/agent.js';
export * from './types/session.js';
export * from './types/project.js';
export * from './types/settings.js';
```

- [x] **Step 8: Run test, expect pass** (2026-05-01; 3 passed)

```bash
pnpm --filter @cloudeclaw/shared test
```
Expected: 3 passed.

- [x] **Step 9: Commit** (2026-05-01; SHA `fb68f89`. Subsequent lint fixup `4556ca7` collapsed `SessionStatus` union and added `**/test-results`/`**/playwright-report`/`**/coverage` to `biome.json` ignore — surfaced when full `pnpm lint` was run during review.)

```bash
git add packages/shared pnpm-lock.yaml
git commit -m "feat(shared): add Settings zod schema with defaults and tests"
```

---

### Task 2.3 — WS event types

**Files:**
- Create: `packages/shared/src/events/wsEvents.ts`
- Modify: `packages/shared/src/index.ts`

- [x] **Step 1: Create `packages/shared/src/events/wsEvents.ts`** (2026-05-01)

```typescript
import type { Project } from '../types/project.js';
import type { SessionNode, SessionStatus } from '../types/session.js';
import type { Settings } from '../types/settings.js';

// Server → client events
export type ServerEvent =
  | { kind: 'tree.snapshot'; nodes: SessionNode[]; projects: Project[] }
  | { kind: 'session.created'; node: SessionNode }
  | { kind: 'session.statusChanged'; sessionId: string; status: SessionStatus; exitCode?: number }
  | { kind: 'session.deleted'; sessionId: string }
  | { kind: 'project.created'; project: Project }
  | { kind: 'project.updated'; project: Project }
  | { kind: 'project.deleted'; projectId: string }
  | {
      kind: 'stream.data';
      sessionId: string;
      channel: 'stdout' | 'stderr';
      seq: number;
      ts: number;
      data: string; // base64-encoded raw bytes
    }
  | { kind: 'settings.updated'; settings: Settings }
  | { kind: 'toast'; level: 'info' | 'warning' | 'error'; message: string }
  | { kind: 'pong' };

// Client → server messages
export type ClientMessage =
  | { kind: 'subscribe.stream'; sessionId: string; lastSeq?: number }
  | { kind: 'unsubscribe.stream'; sessionId: string }
  | { kind: 'ping' };
```

- [x] **Step 2: Update barrel** (2026-05-01)

`packages/shared/src/index.ts`:

```typescript
export * from './types/agent.js';
export * from './types/session.js';
export * from './types/project.js';
export * from './types/settings.js';
export * from './events/wsEvents.js';
```

- [x] **Step 3: Type-check** (2026-05-01; exit 0)

```bash
pnpm --filter @cloudeclaw/shared exec tsc --noEmit
```
Expected: exit 0.

- [x] **Step 4: Commit** (2026-05-01; SHA `4ccc3ca`)

```bash
git add packages/shared
git commit -m "feat(shared): add WS event discriminated unions"
```

---

### Task 2.4 — REST contracts + tests

**Files:**
- Create: `packages/shared/src/events/restContracts.test.ts`
- Create: `packages/shared/src/events/restContracts.ts`
- Modify: `packages/shared/src/index.ts`

- [x] **Step 1: Write the failing test** (2026-05-01; Biome later collapsed multi-line import to single line in fixup `1d31172`)

`packages/shared/src/events/restContracts.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import {
  CreateProjectRequestSchema,
  CreateSessionRequestSchema,
} from './restContracts.js';

describe('CreateSessionRequestSchema', () => {
  it('accepts a minimal valid request', () => {
    const parsed = CreateSessionRequestSchema.parse({
      agentType: 'claude',
      projectId: 'p1',
      cwd: '/tmp/work',
      reportMode: 'auto',
    });
    expect(parsed.agentType).toBe('claude');
  });

  it('rejects unknown agentType', () => {
    expect(() =>
      CreateSessionRequestSchema.parse({
        agentType: 'mystery',
        projectId: 'p1',
        cwd: '/tmp',
        reportMode: 'auto',
      }),
    ).toThrow();
  });

  it('rejects empty cwd', () => {
    expect(() =>
      CreateSessionRequestSchema.parse({
        agentType: 'claude',
        projectId: 'p1',
        cwd: '',
        reportMode: 'auto',
      }),
    ).toThrow();
  });
});

describe('CreateProjectRequestSchema', () => {
  it('requires non-empty name and rootPath', () => {
    expect(() => CreateProjectRequestSchema.parse({ name: '', rootPath: '/x' })).toThrow();
    expect(() => CreateProjectRequestSchema.parse({ name: 'x', rootPath: '' })).toThrow();
    expect(CreateProjectRequestSchema.parse({ name: 'x', rootPath: '/x' }).name).toBe('x');
  });
});
```

- [x] **Step 2: Run test, expect fail** (2026-05-01; FAIL — module `./restContracts.js` not found, as expected)

```bash
pnpm --filter @cloudeclaw/shared test
```
Expected: FAIL — module `./restContracts.js` not found.

- [x] **Step 3: Create `packages/shared/src/events/restContracts.ts`** (2026-05-01; `env` field initially written as plan said, then fixup `4edc12a` to v4 two-arg `z.record`; plan line 1289 amended in master)

```typescript
import { z } from 'zod';
import type { Project } from '../types/project.js';
import type { SessionStatus } from '../types/session.js';
import type { Settings } from '../types/settings.js';
// NOTE: `SettingsSchema` import dropped after the deepPartial() amendment —
// the nested .partial() form re-spells the schema inline, so the value
// import would be orphaned and Biome would flag it.

// POST /api/sessions
export const CreateSessionRequestSchema = z.object({
  agentType: z.enum(['claude', 'gemini']),
  projectId: z.string().min(1),
  cwd: z.string().min(1),
  initialPrompt: z.string().optional(),
  parentSessionId: z.string().nullable().optional(),
  reportMode: z.enum(['auto', 'manual']),
  title: z.string().optional(),
  // zod v4 requires two-arg z.record(K, V); the single-arg form is a TS type
  // error in v4 (compiles but produces an incorrect type). Resolved during
  // batch 2 implementation; see commit 4edc12a.
  env: z.record(z.string(), z.string()).optional(),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequestSchema>;
export interface CreateSessionResponse {
  sessionId: string;
}

// DELETE /api/sessions/:id  → 204 No Content (no body)

// GET /api/settings
export type GetSettingsResponse = Settings;

// PATCH /api/settings  (partial update)
// NOTE: written for zod v4 (resolved by Task 2.1). v4 removed `.deepPartial()`,
// so we expand each nested object explicitly with `.partial()` then wrap the
// outer object with `.partial()` too. Verified: parses `{}` and arbitrary
// partial subtrees successfully.
export const PatchSettingsRequestSchema = z
  .object({
    backlog: z.object({ bytesPerSession: z.number().int().min(1024) }).partial(),
    autoCleanup: z
      .object({
        enabled: z.boolean(),
        maxAgeDays: z.number().int().min(1),
        maxTotalSizeMb: z.number().int().min(1),
        streamLogMaxMb: z.number().int().min(1),
      })
      .partial(),
    compression: z
      .object({
        enabled: z.boolean(),
        gzipAfterMinutes: z.number().int().min(1),
      })
      .partial(),
  })
  .partial();
export type PatchSettingsRequest = z.infer<typeof PatchSettingsRequestSchema>;

// GET /api/storage/sessions
export interface StorageSessionEntry {
  sessionId: string;
  projectId: string;
  bytes: number;
  createdAt: number;
  endedAt?: number;
  status: SessionStatus;
}
export interface ListStorageSessionsResponse {
  entries: StorageSessionEntry[];
}

// POST /api/projects
export const CreateProjectRequestSchema = z.object({
  name: z.string().min(1),
  rootPath: z.string().min(1),
});
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;
export type CreateProjectResponse = Project;

// PATCH /api/projects/:id
export const PatchProjectRequestSchema = z.object({
  name: z.string().min(1).optional(),
  collapsed: z.boolean().optional(),
});
export type PatchProjectRequest = z.infer<typeof PatchProjectRequestSchema>;

// GET /api/health
export interface HealthResponse {
  status: 'ok';
  uptimeMs: number;
}
```

- [x] **Step 4: Update barrel** (2026-05-01)

`packages/shared/src/index.ts`:

```typescript
export * from './types/agent.js';
export * from './types/session.js';
export * from './types/project.js';
export * from './types/settings.js';
export * from './events/wsEvents.js';
export * from './events/restContracts.js';
```

- [x] **Step 5: Run test, expect pass** (2026-05-01; 7 passed: 3 settings + 4 restContracts)

```bash
pnpm --filter @cloudeclaw/shared test
```
Expected: all tests pass (3 settings + 4 restContracts = 7 passed).

- [x] **Step 6: Commit** (2026-05-01; SHA `8a4d444` main; followed by `4edc12a` zod v4 record fix + `1d31172` Biome format)

```bash
git add packages/shared
git commit -m "feat(shared): add REST contract schemas and tests"
```

---

### Task 2.5 — Downstream import smoke test

**Files:**
- Create: `packages/daemon/src/sharedImport.test.ts`

- [x] **Step 1: Write the test** (2026-05-01; Biome `organizeImports` later moved `vitest` import below the `@cloudeclaw/shared` imports — workspace packages sort before npm packages by default. Plan keeps the original order for readability; the committed file uses Biome order.)

`packages/daemon/src/sharedImport.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import type { ServerEvent, SessionNode } from '@cloudeclaw/shared';

describe('@cloudeclaw/shared cross-package import', () => {
  it('exposes DEFAULT_SETTINGS at runtime', () => {
    expect(DEFAULT_SETTINGS.backlog.bytesPerSession).toBe(51200);
  });

  it('lets us declare types from shared (compile-only)', () => {
    const node: SessionNode = {
      id: 'n1',
      parentId: null,
      projectId: 'p1',
      agentType: 'claude',
      cwd: '/tmp',
      status: 'running',
      reportMode: 'auto',
      createdAt: 0,
      title: '',
      spawnSource: 'manual-ui',
    };
    const evt: ServerEvent = { kind: 'session.created', node };
    expect(evt.kind).toBe('session.created');
  });
});
```

- [x] **Step 2: Run daemon tests, expect pass** (2026-05-01; 3 passed across 2 test files — existing `greet` 1 test + new sharedImport 2 tests. Plan wording "2 passed" was imprecise about test files vs test cases.)

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: 3 passed across 2 test files (existing `greet` + 2 new sharedImport tests).

- [x] **Step 3: Commit** (2026-05-01; SHA `bbedc2e`)

```bash
git add packages/daemon
git commit -m "test(daemon): smoke test for @cloudeclaw/shared imports"
```

---

---

## Group 3a — Daemon tracer-bullet

> **Strategy:** Get a minimum viable daemon running end-to-end with a fake agent before introducing real PTY / MCP / persistence. Group 3b layers production features on top.

**Maps to spec:** §3 (high-level architecture), §6.1 path A (UI spawn), §6.2 lifecycle basics (no idle detection yet), §7.1–7.3 (streaming, NDJSON, replay-from-memory), §9 (auth).

**Done when:**
- `pnpm dev` runs daemon; logs `[INFO] daemon listening on http://127.0.0.1:8787`.
- `curl -H "Authorization: Bearer $TOKEN" -X POST http://127.0.0.1:8787/api/sessions -H "content-type: application/json" -d '{"agentType":"claude","projectId":"p1","cwd":"<existing-dir>","reportMode":"auto"}'` returns `{"sessionId":"<uuid>"}`.
- A WS client (`ws://127.0.0.1:8787/ws?token=$TOKEN`) receives `session.created` then `stream.data` frames from the FakeAgentAdapter for that session.
- `curl -X DELETE -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/api/sessions/<id>` returns 204; WS sees `session.statusChanged` → `terminated`.
- `pnpm --filter @cloudeclaw/daemon test` is green.

**Note for Group 3b handoff:** §3a registers `FakeAgentAdapter` under `agentType: 'claude'` in `index.ts`. §3b's first task replaces that registration with the real `ClaudeAgentAdapter` (FakeAdapter remains in the codebase for tests).

### Task 3a.1 — Install daemon deps and add logger

**Files:**
- Modify: `packages/daemon/package.json`
- Create: `packages/daemon/src/utils/logger.ts`
- Create: `packages/daemon/src/utils/logger.test.ts`

- [x] **Step 1: Install runtime deps** (2026-05-01; resolved `ws@^8.20.0`, `uuid@^14.0.0`, `zod@^4.4.1`, `@types/ws@^8.18.1`, `@types/uuid@^11.0.0`. Note: `@types/uuid` is deprecated — uuid v14 ships its own types. Kept for Phase 0 since no code uses uuid yet; B3 implementer should remove it before introducing the first `import { v4 } from 'uuid'`.)

```bash
pnpm --filter @cloudeclaw/daemon add ws uuid zod
pnpm --filter @cloudeclaw/daemon add -D @types/ws @types/uuid
```

- [x] **Step 2: Write the failing test** (2026-05-01)

`packages/daemon/src/utils/logger.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from './logger.js';

describe('logger', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    logSpy.mockRestore();
  });

  it('emits an INFO line containing the message', () => {
    logger.info('hello world');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0]?.[0]).toContain('INFO');
    expect(logSpy.mock.calls[0]?.[0]).toContain('hello world');
  });

  it('serialises meta as JSON', () => {
    logger.info('with meta', { foo: 1 });
    expect(logSpy.mock.calls[0]?.[0]).toContain('"foo":1');
  });
});
```

- [x] **Step 3: Run test, expect fail** (2026-05-01; FAIL as expected)

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: cannot find `./logger.js`.

- [x] **Step 4: Implement `packages/daemon/src/utils/logger.ts`** (2026-05-01)

```typescript
type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL: LogLevel = (process.env.CLOUDECLAW_LOG_LEVEL as LogLevel) ?? 'info';
const LEVEL_ORDER: LogLevel[] = ['debug', 'info', 'warn', 'error'];

function shouldLog(level: LogLevel): boolean {
  return LEVEL_ORDER.indexOf(level) >= LEVEL_ORDER.indexOf(LEVEL);
}

function format(level: LogLevel, msg: string, meta?: Record<string, unknown>): string {
  const ts = new Date().toISOString();
  const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
  return `[${ts}] ${level.toUpperCase()} ${msg}${metaStr}`;
}

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('debug') && console.log(format('debug', msg, meta)),
  info: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('info') && console.log(format('info', msg, meta)),
  warn: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('warn') && console.warn(format('warn', msg, meta)),
  error: (msg: string, meta?: Record<string, unknown>) =>
    shouldLog('error') && console.error(format('error', msg, meta)),
};
```

- [x] **Step 5: Run test, expect pass** (2026-05-01; 5 daemon tests pass)

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: all tests pass.

- [x] **Step 6: Commit** (2026-05-01; SHA `e541790`)

```bash
git add packages/daemon pnpm-lock.yaml
git commit -m "feat(daemon): add logger utility and runtime deps (ws, uuid, zod)"
```

---

### Task 3a.2 — Config + paths

**Files:**
- Create: `packages/daemon/src/config/paths.ts`
- Create: `packages/daemon/src/config/loadConfig.ts`
- Create: `packages/daemon/src/config/loadConfig.test.ts`

- [x] **Step 1: Implement `paths.ts`** (2026-05-01)

`packages/daemon/src/config/paths.ts`:

```typescript
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Paths {
  root: string;
  sessions: string;
  settingsFile: string;
  treeFile: string;
  authFile: string;
}

export function resolvePaths(rootOverride?: string): Paths {
  const root = rootOverride ?? join(homedir(), '.cloudeclaw');
  return {
    root,
    sessions: join(root, 'sessions'),
    settingsFile: join(root, 'settings.json'),
    treeFile: join(root, 'tree.json'),
    authFile: join(root, 'auth.json'),
  };
}
```

- [x] **Step 2: Write the failing test** (2026-05-01; `delete process.env.X` requires `// biome-ignore lint/performance/noDelete:` suppression — see fixup `1b16b7a`. Do NOT replace `delete` with `process.env.X = undefined` — the latter sets the value to the string `'undefined'`.)

`packages/daemon/src/config/loadConfig.test.ts`:

```typescript
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from './loadConfig.js';

describe('loadConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-test-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.CLOUDECLAW_TOKEN;
    delete process.env.CLOUDECLAW_PORT;
  });

  it('reads token from CLOUDECLAW_TOKEN env', () => {
    process.env.CLOUDECLAW_TOKEN = 'env-secret';
    const cfg = loadConfig({ rootOverride: dir });
    expect(cfg.token).toBe('env-secret');
  });

  it('falls back to auth.json if env var absent', () => {
    writeFileSync(join(dir, 'auth.json'), JSON.stringify({ token: 'file-secret' }));
    const cfg = loadConfig({ rootOverride: dir });
    expect(cfg.token).toBe('file-secret');
  });

  it('throws if no token source is found', () => {
    expect(() => loadConfig({ rootOverride: dir })).toThrowError(/token/);
  });

  it('uses default port 8787 if env unset', () => {
    process.env.CLOUDECLAW_TOKEN = 'x';
    expect(loadConfig({ rootOverride: dir }).port).toBe(8787);
  });
});
```

- [x] **Step 3: Run, expect fail** (2026-05-01)

```bash
pnpm --filter @cloudeclaw/daemon test
```

- [x] **Step 4: Implement `loadConfig.ts`** (2026-05-01; Biome `useTemplate` later collapsed string concat in error message to template literal — see fixup `1b16b7a`. **Forward concern for B4 / Task 3a.9**: `Number(process.env.CLOUDECLAW_PORT ?? 8787)` returns `NaN` for `'abc'`; add `if (Number.isNaN(port)) throw …` guard before `httpServer.listen(port)`.)

`packages/daemon/src/config/loadConfig.ts`:

```typescript
import { readFileSync } from 'node:fs';
import { type Paths, resolvePaths } from './paths.js';

export interface DaemonConfig {
  token: string;
  port: number;
  host: string;
  paths: Paths;
}

export function loadConfig(opts?: { rootOverride?: string }): DaemonConfig {
  const paths = resolvePaths(opts?.rootOverride);
  const token = readToken(paths);
  if (!token) {
    throw new Error(
      'No token configured: set CLOUDECLAW_TOKEN env var or write { "token": "..." } to ' +
        paths.authFile,
    );
  }
  const port = Number(process.env.CLOUDECLAW_PORT ?? 8787);
  const host = process.env.CLOUDECLAW_HOST ?? '127.0.0.1';
  return { token, port, host, paths };
}

function readToken(paths: Paths): string | null {
  const env = process.env.CLOUDECLAW_TOKEN;
  if (env && env.length > 0) return env;
  try {
    const raw = readFileSync(paths.authFile, 'utf8');
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed.token === 'string' && parsed.token.length > 0 ? parsed.token : null;
  } catch {
    return null;
  }
}
```

- [x] **Step 5: Run, expect pass** (2026-05-01; 9 daemon tests pass)

- [x] **Step 6: Commit** (2026-05-01; SHA `d67dac8` main + `1b16b7a` Biome fixup)

```bash
git add packages/daemon
git commit -m "feat(daemon): add path resolver and config loader (env + auth.json)"
```

---

### Task 3a.3 — TokenAuth middleware

**Files:**
- Create: `packages/daemon/src/auth/TokenAuth.ts`
- Create: `packages/daemon/src/auth/TokenAuth.test.ts`

- [x] **Step 1: Write failing test** (2026-05-01)

`packages/daemon/src/auth/TokenAuth.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { verifyAuthHeader, verifyTokenQuery } from './TokenAuth.js';

describe('verifyAuthHeader', () => {
  it('accepts a correct Bearer token', () => {
    expect(verifyAuthHeader('Bearer secret', 'secret')).toBe(true);
  });
  it('rejects mismatched token', () => {
    expect(verifyAuthHeader('Bearer wrong', 'secret')).toBe(false);
  });
  it('rejects missing header', () => {
    expect(verifyAuthHeader(undefined, 'secret')).toBe(false);
  });
  it('rejects malformed header', () => {
    expect(verifyAuthHeader('secret', 'secret')).toBe(false);
  });
});

describe('verifyTokenQuery', () => {
  it('accepts ?token=secret', () => {
    expect(verifyTokenQuery('secret', 'secret')).toBe(true);
  });
  it('rejects mismatch', () => {
    expect(verifyTokenQuery('wrong', 'secret')).toBe(false);
  });
  it('rejects undefined', () => {
    expect(verifyTokenQuery(undefined, 'secret')).toBe(false);
  });
});
```

- [x] **Step 2: Run, expect fail** (2026-05-01)

- [x] **Step 3: Implement `TokenAuth.ts`** (2026-05-01)

```typescript
export function verifyAuthHeader(header: string | undefined, expected: string): boolean {
  if (!header) return false;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return false;
  return constantTimeEquals(token, expected);
}

export function verifyTokenQuery(token: string | undefined, expected: string): boolean {
  if (!token) return false;
  return constantTimeEquals(token, expected);
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}
```

- [x] **Step 4: Run, expect pass** (2026-05-01; 16 daemon tests pass)

- [x] **Step 5: Commit** (2026-05-01; SHA `87677ac`)

```bash
git add packages/daemon
git commit -m "feat(daemon): add Bearer/query token verification with constant-time compare"
```

---

### Task 3a.4 — AgentAdapter interface + FakeAgentAdapter + registry

**Files:**
- Create: `packages/daemon/src/agents/AgentAdapter.ts`
- Create: `packages/daemon/src/agents/FakeAgentAdapter.ts`
- Create: `packages/daemon/src/agents/FakeAgentAdapter.test.ts`
- Create: `packages/daemon/src/agents/registry.ts`
- Create: `packages/daemon/src/agents/registry.test.ts`

- [x] **Step 1: Implement `AgentAdapter.ts`** (2026-05-01)

```typescript
import type { Readable, Writable } from 'node:stream';
import type {
  AgentType,
  CompletionSignal,
  SpawnOptions,
} from '@cloudeclaw/shared';

export interface AgentProcess {
  pid: number;
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  exitPromise: Promise<{ code: number | null; signal: string | null }>;
}

export type AgentStream = Readable;

// Phase 0 Toolset is opaque; Phase 1+ defines real tool surface.
export interface CloudeClawToolset {
  spawnSession?: unknown;
}

export interface AgentAdapter {
  readonly type: AgentType;
  readonly displayName: string;
  readonly icon: string;

  spawn(opts: SpawnOptions): Promise<AgentProcess>;
  shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void>;

  /** Phase 0: optional, may be a no-op. Group 3b's ClaudeAdapter implements meaningfully. */
  registerTools?(tools: CloudeClawToolset): void;

  /** Phase 0: optional. Default implementations rely on `exitPromise` for completion detection. */
  detectCompletion?(stream: AgentStream): CompletionSignal | null;
}
```

- [x] **Step 2: Write the failing test for FakeAgentAdapter** (2026-05-01)

`packages/daemon/src/agents/FakeAgentAdapter.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from './FakeAgentAdapter.js';

describe('FakeAgentAdapter', () => {
  it('declares itself as agent type "claude" for use as a stand-in', () => {
    const adapter = new FakeAgentAdapter();
    expect(adapter.type).toBe('claude');
  });

  it('spawn() emits scripted stdout chunks then exits cleanly', async () => {
    const adapter = new FakeAgentAdapter({ chunkCount: 3, intervalMs: 5 });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: '/tmp',
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    const chunks: string[] = [];
    proc.stdout.on('data', (b: Buffer) => chunks.push(b.toString('utf8')));
    const result = await proc.exitPromise;
    expect(result.code).toBe(0);
    expect(chunks.length).toBe(3);
    expect(chunks[0]).toContain('fake');
  });

  it('shutdown(force) ends streams immediately', async () => {
    const adapter = new FakeAgentAdapter({ chunkCount: 100, intervalMs: 1000 });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: '/tmp',
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await adapter.shutdown(proc, 'force');
    const result = await proc.exitPromise;
    expect(result.signal).toBe('SIGTERM');
  });
});
```

- [x] **Step 3: Run, expect fail** (2026-05-01)

- [x] **Step 4: Implement `FakeAgentAdapter.ts`** (2026-05-01; plan body amended above to use `stdout.end()` + `(proc.stderr as PassThrough).end()` — original `proc.stdout.end()`/`proc.stderr.end()` would not compile because `AgentProcess.stdout/stderr` are typed `Readable` which has no `.end()`)

```typescript
import { PassThrough } from 'node:stream';
import type { SpawnOptions } from '@cloudeclaw/shared';
import type { AgentAdapter, AgentProcess, CloudeClawToolset } from './AgentAdapter.js';

export interface FakeAgentAdapterOptions {
  chunkCount?: number;
  intervalMs?: number;
}

let nextFakePid = -1000;

export class FakeAgentAdapter implements AgentAdapter {
  readonly type = 'claude';
  readonly displayName = 'Fake Agent';
  readonly icon = 'beaker';

  constructor(private opts: FakeAgentAdapterOptions = {}) {}

  async spawn(opts: SpawnOptions): Promise<AgentProcess> {
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const stdin = new PassThrough();
    const chunkCount = this.opts.chunkCount ?? 5;
    const intervalMs = this.opts.intervalMs ?? 100;

    let count = 0;
    let resolveExit!: (v: { code: number | null; signal: string | null }) => void;
    const exitPromise = new Promise<{ code: number | null; signal: string | null }>((r) => {
      resolveExit = r;
    });

    const interval = setInterval(() => {
      if (count >= chunkCount) {
        clearInterval(interval);
        stdout.end();
        stderr.end();
        resolveExit({ code: 0, signal: null });
        return;
      }
      stdout.write(`fake line ${count} (cwd=${opts.cwd})\n`);
      count += 1;
    }, intervalMs);

    // Allow shutdown() to interrupt
    (stdout as PassThrough & { _fakeInterval?: NodeJS.Timeout })._fakeInterval = interval;
    (stdout as PassThrough & { _fakeResolveExit?: (v: { code: number | null; signal: string | null }) => void })._fakeResolveExit = resolveExit;

    return {
      pid: nextFakePid--,
      stdin,
      stdout,
      stderr,
      exitPromise,
    };
  }

  async shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void> {
    const stdout = proc.stdout as PassThrough & {
      _fakeInterval?: NodeJS.Timeout;
      _fakeResolveExit?: (v: { code: number | null; signal: string | null }) => void;
    };
    if (stdout._fakeInterval) clearInterval(stdout._fakeInterval);
    // NOTE: AgentProcess.stdout/stderr are typed Readable (correct contract since
    // daemon only reads). FakeAdapter creates them as PassThrough so .end() works,
    // but the type assertion is required. Real PTY adapters (Group 3b) use
    // process.kill / signals instead of .end().
    stdout.end();
    (proc.stderr as PassThrough).end();
    stdout._fakeResolveExit?.({
      code: null,
      signal: mode === 'force' ? 'SIGTERM' : 'SIGINT',
    });
  }

  registerTools(_tools: CloudeClawToolset): void {
    // no-op for fake
  }
}
```

- [x] **Step 5: Run, expect pass** (2026-05-01)

- [x] **Step 6: Write registry test** (2026-05-01)

`packages/daemon/src/agents/registry.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from './FakeAgentAdapter.js';
import { createRegistry } from './registry.js';

describe('AgentRegistry', () => {
  it('returns the registered adapter for its type', () => {
    const registry = createRegistry();
    const fake = new FakeAgentAdapter();
    registry.register(fake);
    expect(registry.get('claude')).toBe(fake);
  });

  it('returns undefined for unregistered types', () => {
    const registry = createRegistry();
    expect(registry.get('gemini')).toBeUndefined();
  });

  it('list() returns all registered adapters', () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter());
    expect(registry.list().length).toBe(1);
  });
});
```

- [x] **Step 7: Implement `registry.ts`** (2026-05-01)

```typescript
import type { AgentType } from '@cloudeclaw/shared';
import type { AgentAdapter } from './AgentAdapter.js';

export interface AgentRegistry {
  register(adapter: AgentAdapter): void;
  get(type: AgentType): AgentAdapter | undefined;
  list(): AgentAdapter[];
}

export function createRegistry(): AgentRegistry {
  const adapters = new Map<AgentType, AgentAdapter>();
  return {
    register(adapter) {
      adapters.set(adapter.type, adapter);
    },
    get(type) {
      return adapters.get(type);
    },
    list() {
      return [...adapters.values()];
    },
  };
}
```

- [x] **Step 8: Run, expect pass** (2026-05-01; 22 daemon tests pass)

- [x] **Step 9: Commit** (2026-05-01; SHA `36c545f`)

```bash
git add packages/daemon
git commit -m "feat(daemon): AgentAdapter interface, FakeAgentAdapter, and registry"
```

---

### Task 3a.5 — Sequences + Backlog ring buffer

**Files:**
- Create: `packages/daemon/src/utils/sequences.ts`
- Create: `packages/daemon/src/utils/sequences.test.ts`
- Create: `packages/daemon/src/io/Backlog.ts`
- Create: `packages/daemon/src/io/Backlog.test.ts`

- [x] **Step 1: Sequences test** (2026-05-01)

`packages/daemon/src/utils/sequences.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { createSeqCounter } from './sequences.js';

describe('createSeqCounter', () => {
  it('starts at 1 and increments', () => {
    const seq = createSeqCounter();
    expect(seq.next()).toBe(1);
    expect(seq.next()).toBe(2);
  });

  it('peek does not advance', () => {
    const seq = createSeqCounter();
    seq.next();
    expect(seq.peek()).toBe(1);
    expect(seq.next()).toBe(2);
  });
});
```

- [x] **Step 2: Implement `sequences.ts`** (2026-05-01)

```typescript
export interface SeqCounter {
  next(): number;
  peek(): number;
}

export function createSeqCounter(start = 0): SeqCounter {
  let value = start;
  return {
    next: () => ++value,
    peek: () => value,
  };
}
```

- [x] **Step 3: Backlog test** (2026-05-01)

`packages/daemon/src/io/Backlog.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { Backlog } from './Backlog.js';

describe('Backlog', () => {
  it('stores entries up to the byte budget then drops oldest', () => {
    const bl = new Backlog(20);
    bl.append({ seq: 1, ts: 0, channel: 'stdout', data: Buffer.from('aaaaaaaaaa') }); // 10 bytes
    bl.append({ seq: 2, ts: 1, channel: 'stdout', data: Buffer.from('bbbbbbbbbb') }); // 10
    bl.append({ seq: 3, ts: 2, channel: 'stdout', data: Buffer.from('cc') }); // 2
    const entries = bl.since(0);
    expect(entries.length).toBe(2); // oldest dropped
    expect(entries[0]?.seq).toBe(2);
  });

  it('since(seq) returns entries strictly after seq', () => {
    const bl = new Backlog(1024);
    bl.append({ seq: 1, ts: 0, channel: 'stdout', data: Buffer.from('a') });
    bl.append({ seq: 2, ts: 0, channel: 'stdout', data: Buffer.from('b') });
    bl.append({ seq: 3, ts: 0, channel: 'stdout', data: Buffer.from('c') });
    expect(bl.since(1).map((e) => e.seq)).toEqual([2, 3]);
    expect(bl.since(3)).toEqual([]);
  });
});
```

- [x] **Step 4: Implement `Backlog.ts`** (2026-05-01)

```typescript
export interface BacklogEntry {
  seq: number;
  ts: number;
  channel: 'stdout' | 'stderr';
  data: Buffer;
}

export class Backlog {
  private entries: BacklogEntry[] = [];
  private bytes = 0;

  constructor(private readonly maxBytes: number) {}

  append(entry: BacklogEntry): void {
    this.entries.push(entry);
    this.bytes += entry.data.byteLength;
    while (this.bytes > this.maxBytes && this.entries.length > 0) {
      const dropped = this.entries.shift();
      if (dropped) this.bytes -= dropped.data.byteLength;
    }
  }

  since(seq: number): BacklogEntry[] {
    return this.entries.filter((e) => e.seq > seq);
  }

  size(): number {
    return this.entries.length;
  }
}
```

- [x] **Step 5: Run, expect pass** (2026-05-01; 26 daemon tests pass)

- [x] **Step 6: Commit** (2026-05-01; SHA `47ef13e`)

```bash
git add packages/daemon
git commit -m "feat(daemon): seq counter and Backlog ring buffer with tests"
```

---

### Task 3a.6 — SessionTree (in-memory)

**Files:**
- Create: `packages/daemon/src/core/SessionTree.ts`
- Create: `packages/daemon/src/core/SessionTree.test.ts`

- [x] **Step 1: Write failing test** (2026-05-01)

`packages/daemon/src/core/SessionTree.test.ts`:

```typescript
import type { SessionNode } from '@cloudeclaw/shared';
import { describe, expect, it, vi } from 'vitest';
import { SessionTree } from './SessionTree.js';

function makeNode(id: string, parentId: string | null = null): SessionNode {
  return {
    id,
    parentId,
    projectId: 'p1',
    agentType: 'claude',
    cwd: '/tmp',
    status: 'starting',
    reportMode: 'auto',
    createdAt: 0,
    title: id,
    spawnSource: 'manual-ui',
  };
}

describe('SessionTree', () => {
  it('add stores a node and emits "created"', () => {
    const tree = new SessionTree();
    const handler = vi.fn();
    tree.on('created', handler);
    tree.add(makeNode('a'));
    expect(tree.get('a')?.id).toBe('a');
    expect(handler).toHaveBeenCalledOnce();
  });

  it('update merges fields and emits "statusChanged" when status changes', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    const status = vi.fn();
    tree.on('statusChanged', status);
    tree.update('a', { status: 'running', startedAt: 100 });
    expect(tree.get('a')?.status).toBe('running');
    expect(tree.get('a')?.startedAt).toBe(100);
    expect(status).toHaveBeenCalledWith({ sessionId: 'a', status: 'running' });
  });

  it('childrenOf returns direct children', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    tree.add(makeNode('b', 'a'));
    tree.add(makeNode('c', 'a'));
    expect(tree.childrenOf('a').map((n) => n.id).sort()).toEqual(['b', 'c']);
  });

  it('descendantsOf returns all transitive children', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    tree.add(makeNode('b', 'a'));
    tree.add(makeNode('c', 'b'));
    expect(tree.descendantsOf('a').map((n) => n.id).sort()).toEqual(['b', 'c']);
  });

  it('remove deletes node and emits "deleted"', () => {
    const tree = new SessionTree();
    tree.add(makeNode('a'));
    const handler = vi.fn();
    tree.on('deleted', handler);
    tree.remove('a');
    expect(tree.get('a')).toBeUndefined();
    expect(handler).toHaveBeenCalledWith({ sessionId: 'a' });
  });
});
```

- [x] **Step 2: Run, expect fail** (2026-05-01)

- [x] **Step 3: Implement `SessionTree.ts`** (2026-05-01)

```typescript
import { EventEmitter } from 'node:events';
import type { SessionNode, SessionStatus } from '@cloudeclaw/shared';

interface Events {
  created: (node: SessionNode) => void;
  updated: (node: SessionNode) => void;
  statusChanged: (e: { sessionId: string; status: SessionStatus }) => void;
  deleted: (e: { sessionId: string }) => void;
}

export class SessionTree {
  private nodes = new Map<string, SessionNode>();
  private childrenIdx = new Map<string | null, Set<string>>();
  private emitter = new EventEmitter();

  on<K extends keyof Events>(event: K, listener: Events[K]): void {
    this.emitter.on(event, listener as (...args: unknown[]) => void);
  }

  add(node: SessionNode): void {
    if (this.nodes.has(node.id)) {
      throw new Error(`session ${node.id} already exists`);
    }
    this.nodes.set(node.id, node);
    this.indexAdd(node);
    this.emitter.emit('created', node);
  }

  update(id: string, patch: Partial<SessionNode>): SessionNode {
    const existing = this.nodes.get(id);
    if (!existing) throw new Error(`session ${id} not found`);
    const next: SessionNode = { ...existing, ...patch };
    this.nodes.set(id, next);
    this.emitter.emit('updated', next);
    if (patch.status && patch.status !== existing.status) {
      this.emitter.emit('statusChanged', { sessionId: id, status: patch.status });
    }
    return next;
  }

  remove(id: string): void {
    const node = this.nodes.get(id);
    if (!node) return;
    this.nodes.delete(id);
    this.indexRemove(node);
    this.emitter.emit('deleted', { sessionId: id });
  }

  get(id: string): SessionNode | undefined {
    return this.nodes.get(id);
  }

  all(): SessionNode[] {
    return [...this.nodes.values()];
  }

  childrenOf(parentId: string): SessionNode[] {
    const ids = this.childrenIdx.get(parentId);
    if (!ids) return [];
    return [...ids].map((id) => this.nodes.get(id)).filter((n): n is SessionNode => Boolean(n));
  }

  descendantsOf(parentId: string): SessionNode[] {
    const out: SessionNode[] = [];
    const stack: string[] = [parentId];
    while (stack.length > 0) {
      const id = stack.pop();
      if (!id) continue;
      for (const child of this.childrenOf(id)) {
        out.push(child);
        stack.push(child.id);
      }
    }
    return out;
  }

  private indexAdd(node: SessionNode): void {
    const set = this.childrenIdx.get(node.parentId) ?? new Set<string>();
    set.add(node.id);
    this.childrenIdx.set(node.parentId, set);
  }

  private indexRemove(node: SessionNode): void {
    this.childrenIdx.get(node.parentId)?.delete(node.id);
  }
}
```

- [x] **Step 4: Run, expect pass** (2026-05-01; 31 daemon tests pass)

- [x] **Step 5: Commit** (2026-05-01; SHA `072116a` plus pre-task `08bdb5f` removing `@types/uuid`)

```bash
git add packages/daemon
git commit -m "feat(daemon): in-memory SessionTree with parent/child indexes and events"
```

---

### Task 3a.7 — DiskWriter (NDJSON)

**Files:**
- Create: `packages/daemon/src/io/DiskWriter.ts`
- Create: `packages/daemon/src/io/DiskWriter.test.ts`

> **B3 amendments folded in (2026-05-01)** — discovered during implementation, kept inline as comments below:
> - Add `destroy(): Promise<void>` method + private `allStreams: Set<WriteStream>` tracker; needed because Windows holds file handles until `'close'` fires, blocking `rmSync` in test teardown.
> - `closeSession` upgraded from fire-and-forget `s.stdout.end()` to `await once('close', ...)` pattern; `sessions.delete(sessionId)` moved before the await; `allStreams.delete(stream)` after.
> - Test `afterEach` becomes `async` and calls `await writer.destroy()` before `rmSync`.
> - Drop the dead alias `const stat = readFileSync;` from the test (plan artefact).

- [x] **Step 1: Write failing test** (2026-05-01; dead `const stat = readFileSync;` line dropped)

`packages/daemon/src/io/DiskWriter.test.ts`:

```typescript
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DiskWriter } from './DiskWriter.js';

describe('DiskWriter', () => {
  let dir: string;
  let writer: DiskWriter;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-disk-'));
    writer = new DiskWriter(dir);
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('openSession creates the session directory', async () => {
    await writer.openSession('s1');
    const stat = readFileSync; // verify path exists by attempting read of meta
    // listing approach:
    const meta = JSON.parse(readFileSync(join(dir, 's1', 'meta.json'), 'utf8'));
    expect(meta.sessionId).toBe('s1');
  });

  it('appendStdout writes one NDJSON line and increments seq', async () => {
    await writer.openSession('s1');
    const seq1 = writer.appendStdout('s1', Buffer.from('hello'));
    const seq2 = writer.appendStdout('s1', Buffer.from('world'));
    await writer.flush('s1');
    const lines = readFileSync(join(dir, 's1', 'stdout.ndjson'), 'utf8').trim().split('\n');
    expect(lines.length).toBe(2);
    expect(seq1).toBe(1);
    expect(seq2).toBe(2);
    const first = JSON.parse(lines[0]!);
    expect(first.seq).toBe(1);
    expect(Buffer.from(first.data, 'base64').toString()).toBe('hello');
  });

  it('closeSession finalises endedAt in meta.json', async () => {
    await writer.openSession('s1');
    await writer.closeSession('s1');
    const meta = JSON.parse(readFileSync(join(dir, 's1', 'meta.json'), 'utf8'));
    expect(typeof meta.endedAt).toBe('number');
  });
});
```

- [x] **Step 2: Run, expect fail** (2026-05-01)

- [x] **Step 3: Implement `DiskWriter.ts`** (2026-05-01; impl adds `destroy()` + `allStreams` tracker + `await once('close')` in `closeSession` per B3 amendment above)

```typescript
import { mkdir, writeFile } from 'node:fs/promises';
import { type WriteStream, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { createSeqCounter, type SeqCounter } from '../utils/sequences.js';

interface SessionState {
  dir: string;
  stdout: WriteStream;
  stderr: WriteStream;
  seq: SeqCounter;
  meta: { sessionId: string; createdAt: number; endedAt?: number };
}

export class DiskWriter {
  private sessions = new Map<string, SessionState>();

  constructor(private readonly rootSessionsDir: string) {}

  async openSession(sessionId: string): Promise<void> {
    const dir = join(this.rootSessionsDir, sessionId);
    await mkdir(dir, { recursive: true });
    const state: SessionState = {
      dir,
      stdout: createWriteStream(join(dir, 'stdout.ndjson'), { flags: 'a' }),
      stderr: createWriteStream(join(dir, 'stderr.ndjson'), { flags: 'a' }),
      seq: createSeqCounter(),
      meta: { sessionId, createdAt: Date.now() },
    };
    this.sessions.set(sessionId, state);
    await this.persistMeta(state);
  }

  appendStdout(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stdout', chunk);
  }

  appendStderr(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stderr', chunk);
  }

  async flush(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    await new Promise<void>((resolve) => {
      s.stdout.write('', () => resolve());
    });
    await new Promise<void>((resolve) => {
      s.stderr.write('', () => resolve());
    });
  }

  async closeSession(sessionId: string): Promise<void> {
    const s = this.sessions.get(sessionId);
    if (!s) return;
    s.meta.endedAt = Date.now();
    await this.persistMeta(s);
    s.stdout.end();
    s.stderr.end();
    this.sessions.delete(sessionId);
  }

  private appendChannel(sessionId: string, channel: 'stdout' | 'stderr', chunk: Buffer): number {
    const s = this.sessions.get(sessionId);
    if (!s) throw new Error(`session ${sessionId} not open`);
    const seq = s.seq.next();
    const line = JSON.stringify({
      ts: Date.now(),
      seq,
      data: chunk.toString('base64'),
    });
    const stream = channel === 'stdout' ? s.stdout : s.stderr;
    stream.write(`${line}\n`);
    return seq;
  }

  private async persistMeta(s: SessionState): Promise<void> {
    await writeFile(join(s.dir, 'meta.json'), JSON.stringify(s.meta, null, 2));
  }
}
```

- [x] **Step 4: Run, expect pass** (2026-05-01; 34 daemon tests pass)

- [x] **Step 5: Commit** (2026-05-01; SHA `304eeab`)

```bash
git add packages/daemon
git commit -m "feat(daemon): DiskWriter with NDJSON streams and meta.json"
```

---

### Task 3a.8 — Spawner (composes adapter + tree + disk + backlog)

**Files:**
- Create: `packages/daemon/src/core/Spawner.ts`
- Create: `packages/daemon/src/core/Spawner.test.ts`

> **B3 amendments folded in (2026-05-01)**:
> - Test "spawn creates session" uses `intervalMs: 50` (NOT 1) — under vmThreads pool a 1ms interval can fire before `spawn()` returns, causing a race. Test 2 `intervalMs: 5` unchanged.
> - Test refactored: `dir` and `disk` hoisted to `beforeEach`/`afterEach`; `afterEach` is async and runs `await disk.destroy()` + `await new Promise(r => setTimeout(r, 20))` before `rmSync` — Windows file-handle release.
> - daemon `tsconfig.json` `compilerOptions.lib` upgraded `ES2022` → `ES2023` to type `Array.prototype.findLast` used in test 3.
> - Spawner `exitPromise.then(...)` now has a `.catch((err) => { logger.error(...); tree.update(id, {status:'crashed', endedAt}); procs.delete(id); })` (commit `c2687f6` after main impl) — prevents UnhandledPromiseRejection when real adapters reject.
> - Pre-task: `@types/uuid` removed from daemon devDeps (commit `08bdb5f`) — uuid v14 ships its own types.

- [x] **Step 1: Write failing test** (2026-05-01; intervalMs/disk-hoist amendments above)

`packages/daemon/src/core/Spawner.test.ts`:

```typescript
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerEvent } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { SessionTree } from './SessionTree.js';
import { Spawner } from './Spawner.js';

describe('Spawner', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-sp-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('spawn validates agentType is registered', async () => {
    const registry = createRegistry();
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    await expect(
      spawner.spawn({
        agentType: 'gemini',
        projectId: 'p',
        cwd: dir,
        reportMode: 'auto',
        spawnSource: 'manual-ui',
      }),
    ).rejects.toThrow(/not registered/);
  });

  it('spawn creates session, registers in tree, broadcasts created event', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    expect(typeof id).toBe('string');
    expect(tree.get(id)?.status).toBe('running');
    expect(events.find((e) => e.kind === 'session.created')).toBeTruthy();
  });

  it('spawn pipes stdout chunks via broadcast and disk', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 2, intervalMs: 5 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await vi.waitFor(() => {
      const data = events.filter((e) => e.kind === 'stream.data');
      expect(data.length).toBeGreaterThanOrEqual(2);
    });
    const final = await vi.waitFor(() => {
      const status = events.findLast?.((e) => e.kind === 'session.statusChanged');
      expect(status).toBeTruthy();
      return status;
    });
    expect((final as ServerEvent & { kind: 'session.statusChanged' }).status).toBe('terminated');
    void id;
  });

  it('kill marks session terminated', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 1000, intervalMs: 1000 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e: ServerEvent) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await spawner.kill(id, 'force');
    expect(tree.get(id)?.status === 'terminated' || tree.get(id)?.status === 'crashed').toBe(true);
  });
});
```

- [x] **Step 2: Run, expect fail** (2026-05-01)

- [x] **Step 3: Implement `Spawner.ts`** (2026-05-01; impl matches plan; added `.catch` on exitPromise per amendment above)

```typescript
import { existsSync } from 'node:fs';
import type { ServerEvent, SessionNode, SpawnOptions } from '@cloudeclaw/shared';
import { v4 as uuidv4 } from 'uuid';
import type { AgentProcess } from '../agents/AgentAdapter.js';
import type { AgentRegistry } from '../agents/registry.js';
import type { DiskWriter } from '../io/DiskWriter.js';
import { logger } from '../utils/logger.js';
import type { SessionTree } from './SessionTree.js';

export class SpawnError extends Error {
  constructor(message: string, public details?: Record<string, unknown>) {
    super(message);
    this.name = 'SpawnError';
  }
}

export interface SpawnerOpts {
  registry: AgentRegistry;
  tree: SessionTree;
  disk: DiskWriter;
  broadcast: (event: ServerEvent) => void;
}

export class Spawner {
  private procs = new Map<string, AgentProcess>();
  constructor(private readonly opts: SpawnerOpts) {}

  async spawn(opts: SpawnOptions): Promise<string> {
    const adapter = this.opts.registry.get(opts.agentType);
    if (!adapter) {
      throw new SpawnError('agentType not registered', { type: opts.agentType });
    }
    if (!existsSync(opts.cwd)) {
      throw new SpawnError('cwd does not exist', { cwd: opts.cwd });
    }

    const id = uuidv4();
    const node: SessionNode = {
      id,
      parentId: opts.parentSessionId ?? null,
      projectId: opts.projectId,
      agentType: opts.agentType,
      cwd: opts.cwd,
      status: 'starting',
      reportMode: opts.reportMode,
      createdAt: Date.now(),
      title: opts.title ?? `${opts.agentType}-${id.slice(0, 6)}`,
      spawnSource: opts.spawnSource,
    };
    this.opts.tree.add(node);

    let proc: AgentProcess;
    try {
      proc = await adapter.spawn(opts);
    } catch (err) {
      this.opts.tree.update(id, { status: 'crashed', endedAt: Date.now() });
      throw err;
    }
    this.procs.set(id, proc);

    await this.opts.disk.openSession(id);

    const updated = this.opts.tree.update(id, {
      status: 'running',
      pid: proc.pid,
      startedAt: Date.now(),
    });
    this.opts.broadcast({ kind: 'session.created', node: updated });

    proc.stdout.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStdout(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data',
        sessionId: id,
        channel: 'stdout',
        seq,
        ts: Date.now(),
        data: chunk.toString('base64'),
      });
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStderr(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data',
        sessionId: id,
        channel: 'stderr',
        seq,
        ts: Date.now(),
        data: chunk.toString('base64'),
      });
    });

    proc.exitPromise.then(async ({ code, signal }) => {
      const status = code === 0 ? 'terminated' : 'crashed';
      this.opts.tree.update(id, {
        status,
        exitCode: code ?? undefined,
        endedAt: Date.now(),
      });
      this.opts.broadcast({
        kind: 'session.statusChanged',
        sessionId: id,
        status,
        exitCode: code ?? undefined,
      });
      await this.opts.disk.closeSession(id);
      this.procs.delete(id);
      logger.info('session ended', { id, code, signal });
    });

    return id;
  }

  async kill(sessionId: string, mode: 'graceful' | 'force'): Promise<void> {
    const proc = this.procs.get(sessionId);
    const node = this.opts.tree.get(sessionId);
    if (!proc || !node) {
      throw new Error(`session ${sessionId} not found`);
    }
    const adapter = this.opts.registry.get(node.agentType);
    if (!adapter) return;
    await adapter.shutdown(proc, mode);
  }
}
```

- [x] **Step 4: Run, expect pass** (2026-05-01; 38 daemon tests pass)

- [x] **Step 5: Commit** (2026-05-01; SHA `3abf2d9` main + `c2687f6` exitPromise `.catch` fixup)

```bash
git add packages/daemon
git commit -m "feat(daemon): Spawner orchestrates adapter spawn + disk + tree + broadcast"
```

---

### Task 3a.9 — HttpServer + RestRouter

**Files:**
- Create: `packages/daemon/src/inbound/HttpServer.ts`
- Create: `packages/daemon/src/inbound/RestRouter.ts`
- Create: `packages/daemon/src/inbound/RestRouter.test.ts`

- [ ] **Step 1: Write failing test**

`packages/daemon/src/inbound/RestRouter.test.ts`:

```typescript
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CreateSessionResponse } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { HttpServer } from './HttpServer.js';

const TOKEN = 'unit-test-token';

describe('REST router', () => {
  let dir: string;
  let server: HttpServer;
  let baseUrl: string;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cloudeclaw-rest-'));
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: unknown[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e) => events.push(e),
    });
    server = new HttpServer({
      token: TOKEN,
      host: '127.0.0.1',
      port: 0,
      spawner,
      tree,
      startedAt: Date.now(),
    });
    const { port } = await server.start();
    baseUrl = `http://127.0.0.1:${port}`;
  });
  afterEach(async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('GET /api/health returns ok with uptimeMs', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; uptimeMs: number };
    expect(body.status).toBe('ok');
    expect(typeof body.uptimeMs).toBe('number');
  });

  it('rejects requests with bad token (401)', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { authorization: 'Bearer wrong' },
    });
    expect(res.status).toBe(401);
  });

  it('POST /api/sessions returns sessionId for valid request', async () => {
    const res = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        agentType: 'claude',
        projectId: 'p',
        cwd: dir,
        reportMode: 'auto',
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as CreateSessionResponse;
    expect(typeof body.sessionId).toBe('string');
  });

  it('POST /api/sessions with invalid body returns 400', async () => {
    const res = await fetch(`${baseUrl}/api/sessions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ agentType: 'mystery' }),
    });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `RestRouter.ts`**

```typescript
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CreateSessionRequestSchema,
  type CreateSessionResponse,
  type HealthResponse,
} from '@cloudeclaw/shared';
import { verifyAuthHeader } from '../auth/TokenAuth.js';
import type { Spawner } from '../core/Spawner.js';

export interface RestDeps {
  token: string;
  spawner: Spawner;
  startedAt: number;
}

export async function handleRest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: RestDeps,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/')) return false;

  if (!verifyAuthHeader(req.headers.authorization, deps.token)) {
    sendJson(res, 401, { error: 'unauthorized' });
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    const body: HealthResponse = { status: 'ok', uptimeMs: Date.now() - deps.startedAt };
    sendJson(res, 200, body);
    return true;
  }

  if (req.method === 'POST' && url.pathname === '/api/sessions') {
    const raw = await readBody(req);
    const parsed = CreateSessionRequestSchema.safeParse(parseJson(raw));
    if (!parsed.success) {
      sendJson(res, 400, { error: 'bad request', issues: parsed.error.issues });
      return true;
    }
    try {
      const sessionId = await deps.spawner.spawn({
        ...parsed.data,
        spawnSource: 'manual-ui',
      });
      const body: CreateSessionResponse = { sessionId };
      sendJson(res, 200, body);
    } catch (err) {
      sendJson(res, 422, { error: (err as Error).message });
    }
    return true;
  }

  const sessionMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)$/);
  if (req.method === 'DELETE' && sessionMatch) {
    const id = sessionMatch[1] ?? '';
    try {
      await deps.spawner.kill(id, 'graceful');
      res.writeHead(204).end();
    } catch (err) {
      sendJson(res, 404, { error: (err as Error).message });
    }
    return true;
  }

  sendJson(res, 404, { error: 'not found' });
  return true;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

function parseJson(raw: string): unknown {
  if (raw.length === 0) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
```

- [ ] **Step 4: Implement `HttpServer.ts`**

```typescript
import { type Server, createServer } from 'node:http';
import type { SessionTree } from '../core/SessionTree.js';
import type { Spawner } from '../core/Spawner.js';
import { logger } from '../utils/logger.js';
import { handleRest } from './RestRouter.js';

export interface HttpServerOpts {
  token: string;
  host: string;
  port: number;
  spawner: Spawner;
  tree: SessionTree;
  startedAt: number;
}

export class HttpServer {
  private server: Server | null = null;

  constructor(private readonly opts: HttpServerOpts) {}

  async start(): Promise<{ port: number }> {
    return new Promise((resolve, reject) => {
      const server = createServer(async (req, res) => {
        try {
          const handled = await handleRest(req, res, {
            token: this.opts.token,
            spawner: this.opts.spawner,
            startedAt: this.opts.startedAt,
          });
          if (!handled) {
            res.writeHead(404, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: 'not found' }));
          }
        } catch (err) {
          logger.error('request failed', { err: (err as Error).message });
          if (!res.headersSent) {
            res.writeHead(500, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: 'internal' }));
          }
        }
      });
      server.on('error', reject);
      server.listen(this.opts.port, this.opts.host, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : this.opts.port;
        this.server = server;
        resolve({ port });
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
    this.server = null;
  }
}
```

- [ ] **Step 5: Run, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): HttpServer + REST routes for /api/health and /api/sessions"
```

---

### Task 3a.10 — WSGateway

**Files:**
- Create: `packages/daemon/src/inbound/WSGateway.ts`
- Create: `packages/daemon/src/inbound/WSGateway.test.ts`

- [ ] **Step 1: Write failing test**

`packages/daemon/src/inbound/WSGateway.test.ts`:

```typescript
import { type Server, createServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { WSGateway } from './WSGateway.js';

const TOKEN = 'ws-token';

async function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

describe('WSGateway', () => {
  let server: Server;
  let gateway: WSGateway;
  let port: number;
  beforeEach(async () => {
    server = createServer();
    gateway = new WSGateway({ token: TOKEN });
    gateway.attach(server);
    port = await listen(server);
  });
  afterEach(async () => {
    gateway.close();
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('rejects connection without token', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise<void>((resolve) => ws.on('close', () => resolve()));
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it('accepts ?token=correct and replays broadcasts', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${TOKEN}`);
    await new Promise<void>((resolve) => ws.on('open', resolve));
    const messages: unknown[] = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));

    gateway.broadcast({ kind: 'toast', level: 'info', message: 'hello' });
    await new Promise((r) => setTimeout(r, 20));
    expect(messages).toContainEqual({ kind: 'toast', level: 'info', message: 'hello' });
    ws.close();
  });

  it('responds to ping with pong', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${TOKEN}`);
    await new Promise<void>((resolve) => ws.on('open', resolve));
    const messages: unknown[] = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));

    ws.send(JSON.stringify({ kind: 'ping' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(messages).toContainEqual({ kind: 'pong' });
    ws.close();
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `WSGateway.ts`**

```typescript
import type { Server } from 'node:http';
import type { ClientMessage, ServerEvent } from '@cloudeclaw/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { verifyTokenQuery } from '../auth/TokenAuth.js';
import { logger } from '../utils/logger.js';

export interface WSGatewayOpts {
  token: string;
}

export class WSGateway {
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();

  constructor(private readonly opts: WSGatewayOpts) {}

  attach(server: Server): void {
    this.wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      const token = url.searchParams.get('token') ?? undefined;
      if (!verifyTokenQuery(token, this.opts.token)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.wss?.emit('connection', ws, req);
      });
    });
    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      ws.on('close', () => this.clients.delete(ws));
      ws.on('message', (data) => {
        let msg: ClientMessage;
        try {
          msg = JSON.parse(data.toString()) as ClientMessage;
        } catch {
          return;
        }
        this.handleClientMessage(ws, msg);
      });
    });
  }

  broadcast(event: ServerEvent): void {
    const data = JSON.stringify(event);
    for (const ws of this.clients) {
      if (ws.readyState === ws.OPEN) ws.send(data);
    }
  }

  close(): void {
    for (const ws of this.clients) ws.close();
    this.clients.clear();
    this.wss?.close();
  }

  private handleClientMessage(ws: WebSocket, msg: ClientMessage): void {
    switch (msg.kind) {
      case 'ping':
        ws.send(JSON.stringify({ kind: 'pong' } satisfies ServerEvent));
        return;
      case 'subscribe.stream':
      case 'unsubscribe.stream':
        // Phase 0: all clients receive all stream.data events.
        // Group 3b adds per-session subscription filtering + last_seq replay.
        return;
      default: {
        const _exhaust: never = msg;
        logger.warn('unknown ws message', { msg: _exhaust });
      }
    }
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): WSGateway with token-gated /ws, ping/pong, broadcast"
```

---

### Task 3a.11 — Wire everything in `index.ts` + manual smoke test

**Files:**
- Modify: `packages/daemon/src/main.ts`
- Modify: `packages/daemon/src/index.ts`
- Modify: `packages/daemon/src/index.test.ts` (the existing greet test stays or migrates)

- [ ] **Step 1: Replace `packages/daemon/src/index.ts`**

```typescript
import { mkdir } from 'node:fs/promises';
import { FakeAgentAdapter } from './agents/FakeAgentAdapter.js';
import { createRegistry } from './agents/registry.js';
import { loadConfig } from './config/loadConfig.js';
import { SessionTree } from './core/SessionTree.js';
import { Spawner } from './core/Spawner.js';
import { HttpServer } from './inbound/HttpServer.js';
import { WSGateway } from './inbound/WSGateway.js';
import { DiskWriter } from './io/DiskWriter.js';
import { logger } from './utils/logger.js';

export async function startDaemon(opts?: { rootOverride?: string }): Promise<{ stop: () => Promise<void>; port: number }> {
  const config = loadConfig({ rootOverride: opts?.rootOverride });
  await mkdir(config.paths.sessions, { recursive: true });

  const registry = createRegistry();
  // Phase 0 §3a: register FakeAgentAdapter as "claude". Group 3b replaces with ClaudeAgentAdapter.
  registry.register(new FakeAgentAdapter());

  const tree = new SessionTree();
  const disk = new DiskWriter(config.paths.sessions);
  const startedAt = Date.now();

  const ws = new WSGateway({ token: config.token });
  const spawner = new Spawner({
    registry,
    tree,
    disk,
    broadcast: (event) => ws.broadcast(event),
  });

  const http = new HttpServer({
    token: config.token,
    host: config.host,
    port: config.port,
    spawner,
    tree,
    startedAt,
  });
  const { port } = await http.start();
  // attach WS to the same server instance is in Group 3b; for §3a WS uses its own server on port+1.
  // Simpler: WS shares the http server. Refactor HttpServer to expose its server, or build it here.
  // For §3a we run two separate ports to keep the code small; finalised in Group 3b.
  const wsServer = (await import('node:http')).createServer();
  ws.attach(wsServer);
  await new Promise<void>((r) => wsServer.listen(port + 1, config.host, () => r()));

  logger.info(`daemon listening on http://${config.host}:${port}`);
  logger.info(`websocket listening on ws://${config.host}:${port + 1}/ws`);

  return {
    port,
    stop: async () => {
      await http.stop();
      ws.close();
      await new Promise<void>((r) => wsServer.close(() => r()));
    },
  };
}

// Re-export greet for the legacy smoke test until Group 3b removes it.
export function greet(): string {
  return 'CloudeClaw daemon ready';
}
```

- [ ] **Step 2: Replace `packages/daemon/src/main.ts`**

```typescript
import { startDaemon } from './index.js';
import { logger } from './utils/logger.js';

startDaemon().catch((err: Error) => {
  logger.error('failed to start daemon', { error: err.message });
  process.exit(1);
});
```

- [ ] **Step 3: Run all daemon tests**

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: all green.

- [ ] **Step 4: Manual smoke test — Health**

In one terminal:
```bash
CLOUDECLAW_TOKEN=devtoken pnpm --filter @cloudeclaw/daemon dev
```
In another:
```bash
curl -H "Authorization: Bearer devtoken" http://127.0.0.1:8787/api/health
```
Expected: `{"status":"ok","uptimeMs":<number>}`

- [ ] **Step 5: Manual smoke test — Spawn fake session**

```bash
curl -X POST -H "Authorization: Bearer devtoken" -H "content-type: application/json" \
  -d '{"agentType":"claude","projectId":"p1","cwd":"'$PWD'","reportMode":"auto"}' \
  http://127.0.0.1:8787/api/sessions
```
Expected: `{"sessionId":"<uuid>"}`. The daemon log shows session created; it ends after FakeAdapter's chunk count.

- [ ] **Step 6: Manual smoke test — WS stream (use a one-liner Node snippet)**

```bash
node -e "const WS=require('ws'); const ws=new WS('ws://127.0.0.1:8788/ws?token=devtoken'); ws.on('message',m=>console.log(JSON.parse(m))); ws.on('open',()=>{ws.send(JSON.stringify({kind:'ping'}))});" &
```
Then trigger a spawn (Step 5). Watch the WS subscriber log `session.created`, several `stream.data`, and `session.statusChanged`.

- [ ] **Step 7: Manual smoke test — DELETE session**

```bash
curl -X DELETE -H "Authorization: Bearer devtoken" http://127.0.0.1:8787/api/sessions/<uuid>
```
Expected: 204; WS subscriber sees `session.statusChanged` → `terminated`.

- [ ] **Step 8: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): wire HttpServer + WSGateway + Spawner in index.ts"
```

---

---

## Group 3b — Daemon production hardening

> **Strategy:** Layer real PTY + MCP + persistence + cleanup on top of §3a's tracer bullet. End state matches every daemon behaviour required by spec §3, §6, §7.

**Maps to spec:** §3 (full architecture), §4.2 (`ClaudeAgentAdapter`), §6.1 path B (MCP spawn), §6.2 lifecycle (idle + crashed), §6.3 cascade kill, §6.4 inbound API hooks, §7.3–7.6 (replay / settings / sweeper / compression), §11 (error handling).

**Done when:**
- HTTP and WS share a single port.
- `POST /api/sessions` with `agentType: 'claude'` actually spawns a real `claude` process (or mock CLI for tests).
- A `claude` process can call MCP tool `cloudeclaw_spawn`; the new child appears in the tree with correct `parentSessionId`.
- `PATCH /api/settings` persists to `~/.cloudeclaw/settings.json`; CleanupSweeper / CompressionService pick up new values next tick.
- After daemon restart, sessions tree reconciles from `tree.json` (running/starting nodes are marked `crashed`).
- DELETE on a parent kills all descendants in DFS order.
- Idle sessions show `idle` status after threshold; resume to `running` on next stdout chunk.
- WS reconnect with `last_seq` replays missed `stream.data` from memory backlog (hot) or disk (cold).
- After `gzipAfterMinutes` elapses on terminated sessions, `stdout.ndjson.gz` exists.
- `GET /api/projects`, `POST/PATCH/DELETE /api/projects/:id`, `GET /api/storage/sessions`, `DELETE /api/storage/sessions/:id` all behave per `restContracts.ts`.
- `pnpm --filter @cloudeclaw/daemon test` is green.

### Task 3b.1 — Unify HTTP and WS on a single port

**Files:**
- Modify: `packages/daemon/src/inbound/HttpServer.ts`
- Modify: `packages/daemon/src/inbound/WSGateway.ts` (no logic change; constructor signature stays)
- Modify: `packages/daemon/src/index.ts`
- Modify: `packages/daemon/src/inbound/RestRouter.test.ts` (already works; verify still green)
- Modify: `packages/daemon/src/inbound/WSGateway.test.ts` (rewrite to attach gateway to HttpServer's exposed server)

- [ ] **Step 1: Add `getServer()` to HttpServer**

In `HttpServer.ts`, add a method:

```typescript
getServer(): Server | null {
  return this.server;
}
```

- [ ] **Step 2: Update WSGateway test to attach to HttpServer**

Replace `packages/daemon/src/inbound/WSGateway.test.ts` with:

```typescript
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { HttpServer } from './HttpServer.js';
import { WSGateway } from './WSGateway.js';

const TOKEN = 'ws-token';

describe('WSGateway (shares port with HttpServer)', () => {
  let dir: string;
  let server: HttpServer;
  let gateway: WSGateway;
  let baseUrl: string;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cc-ws-'));
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    server = new HttpServer({
      token: TOKEN, host: '127.0.0.1', port: 0,
      spawner, tree, startedAt: Date.now(),
    });
    const { port } = await server.start();
    gateway = new WSGateway({ token: TOKEN });
    gateway.attach(server.getServer()!);
    baseUrl = `ws://127.0.0.1:${port}`;
  });
  afterEach(async () => {
    gateway.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('rejects connection without token', async () => {
    const ws = new WebSocket(`${baseUrl}/ws`);
    await new Promise<void>((resolve) => ws.on('close', () => resolve()));
    expect(ws.readyState).toBe(WebSocket.CLOSED);
  });

  it('accepts ?token=correct and replays broadcasts', async () => {
    const ws = new WebSocket(`${baseUrl}/ws?token=${TOKEN}`);
    await new Promise<void>((resolve) => ws.on('open', resolve));
    const messages: unknown[] = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    gateway.broadcast({ kind: 'toast', level: 'info', message: 'hello' });
    await new Promise((r) => setTimeout(r, 20));
    expect(messages).toContainEqual({ kind: 'toast', level: 'info', message: 'hello' });
    ws.close();
  });

  it('responds to ping with pong', async () => {
    const ws = new WebSocket(`${baseUrl}/ws?token=${TOKEN}`);
    await new Promise<void>((resolve) => ws.on('open', resolve));
    const messages: unknown[] = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    ws.send(JSON.stringify({ kind: 'ping' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(messages).toContainEqual({ kind: 'pong' });
    ws.close();
  });
});
```

- [ ] **Step 3: Run tests, expect pass**

```bash
pnpm --filter @cloudeclaw/daemon test
```

- [ ] **Step 4: Update `index.ts`**

Replace the §3a "two-port" wire-up with:

```typescript
const http = new HttpServer({ token, host, port, spawner, tree, startedAt });
const { port: actualPort } = await http.start();
const ws = new WSGateway({ token });
ws.attach(http.getServer()!);
logger.info(`daemon listening on http://${host}:${actualPort} (HTTP + WS /ws)`);
```

(Remove the second `createServer()` and `port + 1` logic.)

- [ ] **Step 5: Smoke test**

```bash
CLOUDECLAW_TOKEN=devtoken pnpm --filter @cloudeclaw/daemon dev
```
Then: `curl -H "Authorization: Bearer devtoken" http://127.0.0.1:8787/api/health` → `{status:"ok",...}`.
And: `node -e "const W=require('ws');const s=new W('ws://127.0.0.1:8787/ws?token=devtoken');s.on('open',()=>console.log('ok'));"` → `ok`.

- [ ] **Step 6: Commit**

```bash
git add packages/daemon
git commit -m "refactor(daemon): unify HTTP and WS on single port"
```

---

### Task 3b.2 — Settings service (load / save / watch)

**Files:**
- Create: `packages/daemon/src/settings/Settings.ts`
- Create: `packages/daemon/src/settings/Settings.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/settings/Settings.test.ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsService } from './Settings.js';

describe('SettingsService', () => {
  let dir: string;
  let path: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-set-'));
    path = join(dir, 'settings.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('returns DEFAULT_SETTINGS when file is absent and writes it', async () => {
    const svc = await SettingsService.load(path);
    expect(svc.current()).toEqual(DEFAULT_SETTINGS);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(DEFAULT_SETTINGS);
  });

  it('loads existing valid file', async () => {
    const custom = { ...DEFAULT_SETTINGS, backlog: { bytesPerSession: 99999 } };
    writeFileSync(path, JSON.stringify(custom));
    const svc = await SettingsService.load(path);
    expect(svc.current().backlog.bytesPerSession).toBe(99999);
  });

  it('rejects invalid file by reverting to defaults and rewriting', async () => {
    writeFileSync(path, JSON.stringify({ broken: true }));
    const svc = await SettingsService.load(path);
    expect(svc.current()).toEqual(DEFAULT_SETTINGS);
  });

  it('patch() merges partial update and persists', async () => {
    const svc = await SettingsService.load(path);
    const handler = vi.fn();
    svc.on('changed', handler);
    await svc.patch({ compression: { gzipAfterMinutes: 30 } });
    expect(svc.current().compression.gzipAfterMinutes).toBe(30);
    expect(svc.current().backlog.bytesPerSession).toBe(DEFAULT_SETTINGS.backlog.bytesPerSession);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `Settings.ts`**

```typescript
import { EventEmitter } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from '@cloudeclaw/shared';
import { logger } from '../utils/logger.js';

export class SettingsService {
  private emitter = new EventEmitter();

  private constructor(private value: Settings, private readonly path: string) {}

  static async load(path: string): Promise<SettingsService> {
    let value: Settings = DEFAULT_SETTINGS;
    try {
      const raw = await readFile(path, 'utf8');
      const parsed = SettingsSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        value = parsed.data;
      } else {
        logger.warn('settings.json invalid, reverting to defaults', {
          issues: parsed.error.issues,
        });
      }
    } catch {
      // missing file: persist defaults
    }
    const svc = new SettingsService(value, path);
    await svc.persist();
    return svc;
  }

  current(): Settings {
    return this.value;
  }

  async patch(partial: DeepPartial<Settings>): Promise<Settings> {
    const merged = deepMerge(this.value, partial) as Settings;
    const validated = SettingsSchema.parse(merged);
    this.value = validated;
    await this.persist();
    this.emitter.emit('changed', validated);
    return validated;
  }

  on(event: 'changed', listener: (s: Settings) => void): void {
    this.emitter.on(event, listener);
  }

  private async persist(): Promise<void> {
    await writeFile(this.path, JSON.stringify(this.value, null, 2));
  }
}

type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;

function deepMerge<T>(base: T, patch: DeepPartial<T>): T {
  if (typeof base !== 'object' || base === null) return (patch as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, val] of Object.entries(patch as Record<string, unknown>)) {
    if (val === undefined) continue;
    if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
      out[key] = deepMerge(out[key] ?? {}, val as DeepPartial<unknown>);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Add settings REST routes**

Update `packages/daemon/src/inbound/RestRouter.ts`:

```typescript
import { PatchSettingsRequestSchema, type GetSettingsResponse } from '@cloudeclaw/shared';
import type { SettingsService } from '../settings/Settings.js';

// extend RestDeps:
export interface RestDeps {
  token: string;
  spawner: Spawner;
  startedAt: number;
  settings: SettingsService; // §3b.2
}

// inside handleRest, before the 404 fallback, add:
if (req.method === 'GET' && url.pathname === '/api/settings') {
  const body: GetSettingsResponse = deps.settings.current();
  sendJson(res, 200, body);
  return true;
}
if (req.method === 'PATCH' && url.pathname === '/api/settings') {
  const raw = await readBody(req);
  const parsed = PatchSettingsRequestSchema.safeParse(parseJson(raw));
  if (!parsed.success) {
    sendJson(res, 400, { error: 'bad request', issues: parsed.error.issues });
    return true;
  }
  const updated = await deps.settings.patch(parsed.data);
  sendJson(res, 200, updated);
  return true;
}
```

Update `HttpServerOpts` (in `HttpServer.ts`) to include `settings: SettingsService` and forward to `handleRest`. Forward broadcast: when SettingsService emits `'changed'`, broadcast `{ kind: 'settings.updated', settings }` over WS (handled in §3b.13 wire-up).

- [ ] **Step 6: Add settings REST integration test**

`packages/daemon/src/settings/Settings.routes.test.ts`:

```typescript
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { HttpServer } from '../inbound/HttpServer.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { SettingsService } from './Settings.js';

const TOKEN = 'set-routes';

describe('settings REST', () => {
  let dir: string;
  let server: HttpServer;
  let baseUrl: string;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cc-set-r-'));
    const settings = await SettingsService.load(join(dir, 'settings.json'));
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    server = new HttpServer({
      token: TOKEN, host: '127.0.0.1', port: 0,
      spawner, tree, settings, startedAt: Date.now(),
    });
    const { port } = await server.start();
    baseUrl = `http://127.0.0.1:${port}`;
  });
  afterEach(async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('GET returns current settings', async () => {
    const res = await fetch(`${baseUrl}/api/settings`, { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(DEFAULT_SETTINGS);
  });

  it('PATCH updates and persists', async () => {
    const res = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ compression: { gzipAfterMinutes: 5 } }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as typeof DEFAULT_SETTINGS;
    expect(body.compression.gzipAfterMinutes).toBe(5);
    const onDisk = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    expect(onDisk.compression.gzipAfterMinutes).toBe(5);
  });
});
```

- [ ] **Step 7: Run, expect pass**

- [ ] **Step 8: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): SettingsService + REST GET/PATCH /api/settings + tests"
```

---

### Task 3b.3 — TreePersistence (debounced write + reconcile)

**Files:**
- Create: `packages/daemon/src/persistence/TreePersistence.ts`
- Create: `packages/daemon/src/persistence/TreePersistence.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/persistence/TreePersistence.test.ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionNode } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionTree } from '../core/SessionTree.js';
import { TreePersistence } from './TreePersistence.js';

function node(id: string, status: SessionNode['status']): SessionNode {
  return {
    id,
    parentId: null,
    projectId: 'p',
    agentType: 'claude',
    cwd: '/tmp',
    status,
    reportMode: 'auto',
    createdAt: 0,
    title: id,
    spawnSource: 'manual-ui',
  };
}

describe('TreePersistence', () => {
  let dir: string;
  let path: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-tree-'));
    path = join(dir, 'tree.json');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('debounces and writes node snapshot', async () => {
    const tree = new SessionTree();
    const persistence = new TreePersistence({ tree, path, debounceMs: 5 });
    persistence.start();
    tree.add(node('a', 'starting'));
    tree.add(node('b', 'running'));
    await new Promise((r) => setTimeout(r, 30));
    const snapshot = JSON.parse(readFileSync(path, 'utf8')) as { nodes: SessionNode[] };
    expect(snapshot.nodes.map((n) => n.id).sort()).toEqual(['a', 'b']);
    persistence.stop();
  });

  it('reconcile loads nodes and marks running/starting as crashed', async () => {
    writeFileSync(
      path,
      JSON.stringify({
        nodes: [node('a', 'running'), node('b', 'starting'), node('c', 'terminated')],
      }),
    );
    const tree = new SessionTree();
    await TreePersistence.reconcile({ tree, path });
    expect(tree.get('a')?.status).toBe('crashed');
    expect(tree.get('b')?.status).toBe('crashed');
    expect(tree.get('c')?.status).toBe('terminated');
  });

  it('reconcile is a no-op when file missing', async () => {
    const tree = new SessionTree();
    await TreePersistence.reconcile({ tree, path });
    expect(tree.all().length).toBe(0);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `TreePersistence.ts`**

```typescript
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import type { SessionNode } from '@cloudeclaw/shared';
import { logger } from '../utils/logger.js';
import type { SessionTree } from '../core/SessionTree.js';

export interface TreePersistenceOpts {
  tree: SessionTree;
  path: string;
  debounceMs?: number;
}

export class TreePersistence {
  private timer: NodeJS.Timeout | null = null;
  private subscriptions: Array<() => void> = [];

  constructor(private readonly opts: TreePersistenceOpts) {}

  start(): void {
    const debounce = this.opts.debounceMs ?? 200;
    const schedule = () => {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.flush(), debounce);
    };
    this.opts.tree.on('created', schedule);
    this.opts.tree.on('updated', schedule);
    this.opts.tree.on('deleted', schedule);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async flush(): Promise<void> {
    const snapshot = { nodes: this.opts.tree.all() };
    await writeFile(this.opts.path, JSON.stringify(snapshot, null, 2));
  }

  static async reconcile(opts: { tree: SessionTree; path: string }): Promise<void> {
    if (!existsSync(opts.path)) return;
    const raw = await readFile(opts.path, 'utf8');
    const parsed = JSON.parse(raw) as { nodes: SessionNode[] };
    for (const n of parsed.nodes) {
      const status =
        n.status === 'running' || n.status === 'starting' || n.status === 'idle'
          ? 'crashed'
          : n.status;
      opts.tree.add({ ...n, status });
    }
    logger.info('tree reconciled from disk', { count: parsed.nodes.length });
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): TreePersistence with debounced writes and crash-on-restart reconcile"
```

---

### Task 3b.4 — ClaudeAgentAdapter

**Files:**
- Modify: `packages/daemon/package.json` (add `node-pty`)
- Create: `packages/daemon/src/agents/ClaudeAgentAdapter.ts`
- Create: `packages/daemon/src/agents/ClaudeAgentAdapter.test.ts`

- [ ] **Step 1: Install node-pty**

```bash
pnpm --filter @cloudeclaw/daemon add node-pty
```
(Native binary; pnpm fetches prebuilt for current platform.)

- [ ] **Step 2: Failing test (uses fake binary, not real `claude`)**

```typescript
// packages/daemon/src/agents/ClaudeAgentAdapter.test.ts
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ClaudeAgentAdapter } from './ClaudeAgentAdapter.js';

describe('ClaudeAgentAdapter', () => {
  let dir: string;
  let fakeBin: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-claude-'));
    // Cross-platform fake: a Node script we invoke as the "claude" binary.
    fakeBin = join(dir, 'fake-claude.cjs');
    writeFileSync(
      fakeBin,
      `#!/usr/bin/env node
process.stdout.write('hello from fake-claude in ' + process.cwd() + '\\n');
setTimeout(() => process.exit(0), 50);
`,
    );
    chmodSync(fakeBin, 0o755);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('spawns the configured binary in the requested cwd and emits stdout', async () => {
    const adapter = new ClaudeAgentAdapter({ binary: 'node', baseArgs: [fakeBin] });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    const chunks: string[] = [];
    proc.stdout.on('data', (b: Buffer) => chunks.push(b.toString('utf8')));
    const exit = await proc.exitPromise;
    expect(exit.code).toBe(0);
    expect(chunks.join('')).toContain('hello from fake-claude');
    expect(chunks.join('')).toContain(dir.replace(/\\/g, '/'));
  });

  it('shutdown(force) sends SIGKILL', async () => {
    const longRun = join(dir, 'long.cjs');
    writeFileSync(longRun, 'setInterval(()=>{},1000);');
    const adapter = new ClaudeAgentAdapter({ binary: 'node', baseArgs: [longRun] });
    const proc = await adapter.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await adapter.shutdown(proc, 'force');
    const exit = await proc.exitPromise;
    expect(exit.signal === 'SIGKILL' || exit.code !== 0).toBe(true);
  });
});
```

- [ ] **Step 3: Run, expect fail**

- [ ] **Step 4: Implement `ClaudeAgentAdapter.ts`**

```typescript
import type { Readable, Writable } from 'node:stream';
import { PassThrough } from 'node:stream';
import { spawn as spawnPty, type IPty } from 'node-pty';
import type { SpawnOptions } from '@cloudeclaw/shared';
import type { AgentAdapter, AgentProcess, CloudeClawToolset } from './AgentAdapter.js';

export interface ClaudeAgentAdapterOpts {
  binary?: string;     // override for tests
  baseArgs?: string[]; // override for tests
  mcpEndpoint?: string; // set by Group 3b.5 wire-up
}

export class ClaudeAgentAdapter implements AgentAdapter {
  readonly type = 'claude';
  readonly displayName = 'Claude Code';
  readonly icon = 'sparkles';

  constructor(private readonly opts: ClaudeAgentAdapterOpts = {}) {}

  async spawn(opts: SpawnOptions): Promise<AgentProcess> {
    const binary = this.opts.binary ?? 'claude';
    const args = [...(this.opts.baseArgs ?? [])];
    if (opts.initialPrompt) args.push(opts.initialPrompt);

    const env: Record<string, string> = {
      ...(process.env as Record<string, string>),
      ...(opts.env ?? {}),
    };
    if (this.opts.mcpEndpoint) env.CLOUDECLAW_MCP_URL = this.opts.mcpEndpoint;

    const pty = spawnPty(binary, args, {
      cwd: opts.cwd,
      env,
      cols: 120,
      rows: 32,
      name: 'xterm-color',
    });

    const stdout = new PassThrough();
    const stderr = new PassThrough(); // node-pty merges streams; stderr stays empty for now
    const stdin = makeStdinPipe(pty);

    pty.onData((data) => {
      stdout.write(Buffer.from(data, 'utf8'));
    });

    const exitPromise = new Promise<{ code: number | null; signal: string | null }>(
      (resolve) => {
        pty.onExit(({ exitCode, signal }) => {
          stdout.end();
          stderr.end();
          resolve({ code: exitCode ?? null, signal: signal ?? null });
        });
      },
    );

    return {
      pid: pty.pid,
      stdin,
      stdout,
      stderr,
      exitPromise,
      // attach pty so shutdown can reach it
      ...({ _pty: pty } as { _pty: IPty }),
    } as AgentProcess;
  }

  async shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void> {
    const pty = (proc as AgentProcess & { _pty?: IPty })._pty;
    if (!pty) return;
    if (mode === 'force') {
      pty.kill('SIGKILL');
    } else {
      pty.kill();
      // give 5s for graceful exit; if still alive, force
      setTimeout(() => {
        try {
          pty.kill('SIGKILL');
        } catch {
          // already exited
        }
      }, 5000);
    }
  }

  registerTools(_tools: CloudeClawToolset): void {
    // Wiring is via env CLOUDECLAW_MCP_URL above. Tools are exposed through MCPServer in 3b.5.
  }
}

function makeStdinPipe(pty: IPty): Writable {
  const writable = new (require('node:stream').Writable)({
    write(chunk: Buffer, _enc: string, cb: () => void) {
      pty.write(chunk.toString('utf8'));
      cb();
    },
  });
  return writable;
}
```

- [ ] **Step 5: Run, expect pass**

- [ ] **Step 6: Update `index.ts` to register ClaudeAdapter instead of FakeAdapter**

```typescript
// In startDaemon(), replace the registry.register(new FakeAgentAdapter()) line with:
import { ClaudeAgentAdapter } from './agents/ClaudeAgentAdapter.js';
// ...
registry.register(new ClaudeAgentAdapter());
```

(`FakeAgentAdapter` stays for tests.)

- [ ] **Step 7: Commit**

```bash
git add packages/daemon pnpm-lock.yaml
git commit -m "feat(daemon): ClaudeAgentAdapter via node-pty + register as default"
```

---

### Task 3b.5 — MCPServer with `cloudeclaw_spawn` tool

**Files:**
- Modify: `packages/daemon/package.json` (add `@modelcontextprotocol/sdk`)
- Create: `packages/daemon/src/inbound/MCPServer.ts`
- Create: `packages/daemon/src/inbound/MCPServer.test.ts`
- Modify: `packages/daemon/src/inbound/HttpServer.ts` (mount MCP)
- Modify: `packages/daemon/src/agents/ClaudeAgentAdapter.ts` (use mcpEndpoint)

- [ ] **Step 1: Install MCP SDK**

```bash
pnpm --filter @cloudeclaw/daemon add @modelcontextprotocol/sdk
```

- [ ] **Step 2: Failing test**

```typescript
// packages/daemon/src/inbound/MCPServer.test.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { MCPServer } from './MCPServer.js';

describe('MCPServer', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-mcp-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('cloudeclaw_spawn calls Spawner.spawn with parentSessionId from connection context', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawnSpy = vi.fn();
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: () => undefined,
    });
    const orig = spawner.spawn.bind(spawner);
    spawner.spawn = async (opts) => {
      spawnSpy(opts);
      return orig(opts);
    };

    const mcp = new MCPServer({ spawner, token: 't' });
    const sessionId = await mcp.invokeSpawnTool({
      parentSessionId: 'parent-123',
      input: { agentType: 'claude', projectId: 'p', cwd: dir, reportMode: 'auto' },
    });
    expect(typeof sessionId).toBe('string');
    expect(spawnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        parentSessionId: 'parent-123',
        spawnSource: 'mcp-tool',
      }),
    );
  });
});
```

- [ ] **Step 3: Run, expect fail**

- [ ] **Step 4: Implement `MCPServer.ts`**

```typescript
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type { Spawner } from '../core/Spawner.js';
import { logger } from '../utils/logger.js';

export interface MCPServerOpts {
  spawner: Spawner;
  token: string;
}

interface ConnectionContext {
  parentSessionId: string | null;
}

export class MCPServer {
  private connections = new Map<string, ConnectionContext>();

  constructor(private readonly opts: MCPServerOpts) {}

  attach(server: Server): void {
    server.on('request', async (req, res) => {
      if (!req.url?.startsWith('/mcp')) return;
      await this.handle(req, res);
    });
  }

  /**
   * Test seam: invoke the spawn tool directly without going through HTTP.
   * Production callers go through the SDK transport in `attach`.
   */
  async invokeSpawnTool(args: {
    parentSessionId: string | null;
    input: {
      agentType: 'claude' | 'gemini';
      projectId: string;
      cwd: string;
      reportMode: 'auto' | 'manual';
      initialPrompt?: string;
    };
  }): Promise<string> {
    return this.opts.spawner.spawn({
      ...args.input,
      parentSessionId: args.parentSessionId,
      spawnSource: 'mcp-tool',
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://x');
    const token = url.searchParams.get('token');
    const session = url.searchParams.get('session');
    if (token !== this.opts.token) {
      res.writeHead(401).end();
      return;
    }
    const ctx: ConnectionContext = { parentSessionId: session };

    const mcp = new McpServer({ name: 'cloudeclaw', version: '0.1.0' });
    mcp.tool(
      'cloudeclaw_spawn',
      {
        agentType: z.enum(['claude', 'gemini']),
        projectId: z.string().min(1),
        cwd: z.string().min(1),
        reportMode: z.enum(['auto', 'manual']),
        initialPrompt: z.string().optional(),
      },
      async (input) => {
        const sessionId = await this.invokeSpawnTool({
          parentSessionId: ctx.parentSessionId,
          input,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify({ sessionId }) }],
        };
      },
    );

    const transport = new StreamableHTTPServerTransport({});
    await mcp.connect(transport);
    transport.handleRequest(req, res);
    logger.debug('mcp connection', { parentSessionId: ctx.parentSessionId });
  }
}
```

- [ ] **Step 5: Mount MCP in HttpServer**

Update `packages/daemon/src/inbound/HttpServer.ts`:

```typescript
import type { MCPServer } from './MCPServer.js';

// HttpServerOpts (cumulative after §3b.5):
export interface HttpServerOpts {
  token: string;
  host: string;
  port: number;
  spawner: Spawner;
  tree: SessionTree;
  startedAt: number;
  settings: SettingsService; // §3b.2
  mcp: MCPServer;            // §3b.5
}

// In start(), after server.listen() resolves:
server.listen(this.opts.port, this.opts.host, () => {
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : this.opts.port;
  this.server = server;
  this.opts.mcp.attach(server);
  resolve({ port });
});
```

(`getServer()` from §3b.1 stays. `handleRest` already received `settings` via §3b.2; now also receives `mcp` indirectly because `mcp.attach(server)` listens to upgrade events.)

- [ ] **Step 6: Add `sessionId` to `SpawnOptions` and propagate to adapter**

Update `packages/shared/src/types/agent.ts`:

```typescript
export interface SpawnOptions {
  agentType: AgentType;
  projectId: string;
  cwd: string;
  initialPrompt?: string;
  env?: Record<string, string>;
  parentSessionId?: string | null;
  reportMode: ReportMode;
  spawnSource: SpawnSource;
  title?: string;
  /** §3b.5: filled in by Spawner after UUID generation; passed through to AgentAdapter.spawn so MCP env can carry the session's own id. */
  sessionId?: string;
}
```

Update `packages/daemon/src/core/Spawner.ts` `spawn()`:

```typescript
const id = uuidv4();
// ... existing tree.add ...
let proc: AgentProcess;
try {
  proc = await adapter.spawn({ ...opts, sessionId: id });
} catch (err) { /* existing */ }
```

Update `packages/daemon/src/agents/ClaudeAgentAdapter.ts` `spawn()` env block:

```typescript
const env: Record<string, string> = {
  ...(process.env as Record<string, string>),
  ...(opts.env ?? {}),
};
if (this.opts.mcpEndpoint && opts.sessionId) {
  env.CLOUDECLAW_MCP_URL = this.opts.mcpEndpoint.replace('<session>', opts.sessionId);
}
```

(`mcpEndpoint` is set in §3b.13 wire-up to `http://<host>:<port>/mcp?token=<token>&session=<session>`; the placeholder `<session>` is substituted per spawn.)

- [ ] **Step 7: Run all tests, expect pass**

- [ ] **Step 8: Commit**

```bash
git add packages/daemon packages/shared pnpm-lock.yaml
git commit -m "feat(daemon): MCP server with cloudeclaw_spawn tool and per-connection parent tracking"
```

---

### Task 3b.6 — Cascade kill in LifecycleMgr

**Files:**
- Create: `packages/daemon/src/core/LifecycleMgr.ts`
- Create: `packages/daemon/src/core/LifecycleMgr.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/core/LifecycleMgr.test.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { LifecycleMgr } from './LifecycleMgr.js';
import { SessionTree } from './SessionTree.js';
import { Spawner } from './Spawner.js';

describe('LifecycleMgr.killCascade', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-life-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('kills root and all descendants in DFS order', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 1000, intervalMs: 1000 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    const lifecycle = new LifecycleMgr({ tree, spawner });

    const a = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    const b = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
      parentSessionId: a,
    });
    const c = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
      parentSessionId: b,
    });

    await lifecycle.killCascade(a, 'force');
    expect(['terminated', 'crashed']).toContain(tree.get(a)!.status);
    expect(['terminated', 'crashed']).toContain(tree.get(b)!.status);
    expect(['terminated', 'crashed']).toContain(tree.get(c)!.status);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `LifecycleMgr.ts`**

```typescript
import type { SessionTree } from './SessionTree.js';
import type { Spawner } from './Spawner.js';

export interface LifecycleMgrOpts {
  tree: SessionTree;
  spawner: Spawner;
}

export class LifecycleMgr {
  constructor(private readonly opts: LifecycleMgrOpts) {}

  async killCascade(rootId: string, mode: 'graceful' | 'force'): Promise<void> {
    const root = this.opts.tree.get(rootId);
    if (!root) return;
    const descendants = this.opts.tree.descendantsOf(rootId);
    // DFS leaf-first: descendants are returned in BFS order; reverse to leaf-first
    const ordered = [...descendants].reverse();
    ordered.push(root);
    for (const node of ordered) {
      if (node.status === 'terminated' || node.status === 'crashed') continue;
      try {
        await this.opts.spawner.kill(node.id, mode);
      } catch {
        // best-effort
      }
    }
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Wire into REST DELETE handler**

Update `packages/daemon/src/inbound/RestRouter.ts`:

```typescript
import type { LifecycleMgr } from '../core/LifecycleMgr.js';

// RestDeps (cumulative after §3b.6):
export interface RestDeps {
  token: string;
  spawner: Spawner;
  startedAt: number;
  settings: SettingsService;
  lifecycle: LifecycleMgr;       // §3b.6
}

// Replace the DELETE /api/sessions/:id handler from §3a.9:
if (req.method === 'DELETE' && sessionMatch) {
  const id = sessionMatch[1] ?? '';
  if (!deps.spawner.has(id) && !deps.lifecycle.tree.get(id)) {
    sendJson(res, 404, { error: 'not found' });
    return true;
  }
  await deps.lifecycle.killCascade(id, 'graceful');
  res.writeHead(204).end();
  return true;
}
```

(Note: this assumes `Spawner.has(id)` exists — add a trivial `has(id: string): boolean` returning `this.procs.has(id)`. Alternatively look up in `deps.tree`. The existing 404 path in §3a.9 still applies for unknown ids.)

Also update `HttpServer` to thread `lifecycle` into `RestDeps`:

```typescript
// HttpServerOpts (cumulative):
export interface HttpServerOpts {
  // ... earlier fields ...
  lifecycle: LifecycleMgr;
}

// inside start() handler:
const handled = await handleRest(req, res, {
  token: this.opts.token,
  spawner: this.opts.spawner,
  lifecycle: this.opts.lifecycle,
  settings: this.opts.settings,
  startedAt: this.opts.startedAt,
});
```

- [ ] **Step 6: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): LifecycleMgr.killCascade and DELETE /api/sessions cascade behaviour"
```

---

### Task 3b.7 — LifecycleMgr idle detection

**Files:**
- Modify: `packages/daemon/src/core/LifecycleMgr.ts`
- Modify: `packages/daemon/src/core/LifecycleMgr.test.ts`
- Modify: `packages/daemon/src/core/Spawner.ts` (notify lifecycle on data + stdin)

- [ ] **Step 1: Add failing test**

Append to `LifecycleMgr.test.ts`:

```typescript
describe('LifecycleMgr idle detection', () => {
  it('marks session idle after threshold without data', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: string[] = [];
    tree.on('statusChanged', (e) => events.push(e.status));
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    const lifecycle = new LifecycleMgr({ tree, spawner, idleMs: 30 });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    lifecycle.observe(id);
    await new Promise((r) => setTimeout(r, 60));
    expect(tree.get(id)?.status).toBe('idle');
  });

  it('returns to running on data nudge', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 0, intervalMs: 1 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({ registry, tree, disk, broadcast: () => undefined });
    const lifecycle = new LifecycleMgr({ tree, spawner, idleMs: 30 });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    lifecycle.observe(id);
    await new Promise((r) => setTimeout(r, 60));
    expect(tree.get(id)?.status).toBe('idle');
    lifecycle.nudge(id);
    expect(tree.get(id)?.status).toBe('running');
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Extend `LifecycleMgr.ts`**

```typescript
export interface LifecycleMgrOpts {
  tree: SessionTree;
  spawner: Spawner;
  idleMs?: number;
}

export class LifecycleMgr {
  private timers = new Map<string, NodeJS.Timeout>();
  constructor(private readonly opts: LifecycleMgrOpts) {}

  observe(sessionId: string): void {
    this.scheduleIdleTimer(sessionId);
  }

  nudge(sessionId: string): void {
    const node = this.opts.tree.get(sessionId);
    if (!node) return;
    if (node.status === 'idle') {
      this.opts.tree.update(sessionId, { status: 'running' });
    }
    this.scheduleIdleTimer(sessionId);
  }

  forget(sessionId: string): void {
    const t = this.timers.get(sessionId);
    if (t) clearTimeout(t);
    this.timers.delete(sessionId);
  }

  // killCascade as before...

  private scheduleIdleTimer(sessionId: string): void {
    const existing = this.timers.get(sessionId);
    if (existing) clearTimeout(existing);
    const ms = this.opts.idleMs ?? 30_000;
    const timer = setTimeout(() => {
      const node = this.opts.tree.get(sessionId);
      if (!node) return;
      if (node.status === 'running') {
        this.opts.tree.update(sessionId, { status: 'idle' });
      }
    }, ms);
    this.timers.set(sessionId, timer);
  }
}
```

- [ ] **Step 4: Wire Spawner to LifecycleMgr**

Update `packages/daemon/src/core/Spawner.ts`:

```typescript
import type { LifecycleMgr } from './LifecycleMgr.js';

// SpawnerOpts (cumulative after §3b.7):
export interface SpawnerOpts {
  registry: AgentRegistry;
  tree: SessionTree;
  disk: DiskWriter;
  broadcast: (event: ServerEvent) => void;
  // §3b.7: optional at construction; can be attached later for circular-dep convenience
  lifecycle?: LifecycleMgr;
}

export class Spawner {
  private procs = new Map<string, AgentProcess>();
  private lifecycle?: LifecycleMgr;

  constructor(private readonly opts: SpawnerOpts) {
    this.lifecycle = opts.lifecycle;
  }

  /** §3b.7: wire after construction (LifecycleMgr needs Spawner to construct, so order is Spawner → LifecycleMgr → attachLifecycle). */
  attachLifecycle(lifecycle: LifecycleMgr): void {
    this.lifecycle = lifecycle;
  }

  async spawn(opts: SpawnOptions): Promise<string> {
    // ... existing setup until proc is created ...
    // After tree.update to running:
    this.lifecycle?.observe(id);

    proc.stdout.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStdout(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data', sessionId: id, channel: 'stdout',
        seq, ts: Date.now(), data: chunk.toString('base64'),
      });
      this.lifecycle?.nudge(id);
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      const seq = this.opts.disk.appendStderr(id, chunk);
      this.opts.broadcast({
        kind: 'stream.data', sessionId: id, channel: 'stderr',
        seq, ts: Date.now(), data: chunk.toString('base64'),
      });
      this.lifecycle?.nudge(id);
    });

    proc.exitPromise.then(async ({ code, signal }) => {
      this.lifecycle?.forget(id);
      // ... existing exit logic ...
    });
    return id;
  }

  // kill() unchanged
}
```

- [ ] **Step 5: Run tests, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): idle detection in LifecycleMgr; Spawner integrates nudges"
```

---

### Task 3b.8 — Replay: WS subscribe with `last_seq` + per-session filter

**Files:**
- Modify: `packages/daemon/src/inbound/WSGateway.ts`
- Create: `packages/daemon/src/io/Replay.ts`
- Create: `packages/daemon/src/io/Replay.test.ts`
- Modify: `packages/daemon/src/core/Spawner.ts` (push to per-session backlog map)

- [ ] **Step 1: Replay test**

```typescript
// packages/daemon/src/io/Replay.test.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Backlog } from './Backlog.js';
import { DiskWriter } from './DiskWriter.js';
import { Replay } from './Replay.js';

describe('Replay.since', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-replay-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('uses memory backlog when seq is within range', async () => {
    const writer = new DiskWriter(dir);
    await writer.openSession('s');
    const backlog = new Backlog(1024);
    const seq1 = writer.appendStdout('s', Buffer.from('a'));
    backlog.append({ seq: seq1, ts: 0, channel: 'stdout', data: Buffer.from('a') });
    const seq2 = writer.appendStdout('s', Buffer.from('b'));
    backlog.append({ seq: seq2, ts: 0, channel: 'stdout', data: Buffer.from('b') });
    const replay = new Replay({ rootSessionsDir: dir });
    const entries = await replay.since('s', 1, backlog);
    expect(entries.map((e) => Buffer.from(e.data, 'base64').toString())).toEqual(['b']);
    await writer.closeSession('s');
  });

  it('falls back to disk when seq is older than backlog', async () => {
    const writer = new DiskWriter(dir);
    await writer.openSession('s');
    writer.appendStdout('s', Buffer.from('a'));
    writer.appendStdout('s', Buffer.from('b'));
    writer.appendStdout('s', Buffer.from('c'));
    await writer.closeSession('s');
    // empty backlog (post-restart scenario)
    const empty = new Backlog(1024);
    const replay = new Replay({ rootSessionsDir: dir });
    const entries = await replay.since('s', 1, empty);
    expect(entries.length).toBe(2);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `Replay.ts`**

```typescript
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Backlog } from './Backlog.js';

export interface ReplayEntry {
  seq: number;
  ts: number;
  channel: 'stdout' | 'stderr';
  data: string; // base64
}

export class Replay {
  constructor(private readonly opts: { rootSessionsDir: string }) {}

  async since(sessionId: string, seq: number, backlog: Backlog): Promise<ReplayEntry[]> {
    const memEntries = backlog.since(seq);
    if (memEntries.length > 0 && memEntries[0]!.seq === seq + 1) {
      return memEntries.map((e) => ({
        seq: e.seq,
        ts: e.ts,
        channel: e.channel,
        data: e.data.toString('base64'),
      }));
    }
    return this.fromDisk(sessionId, seq);
  }

  private async fromDisk(sessionId: string, seq: number): Promise<ReplayEntry[]> {
    const out: ReplayEntry[] = [];
    for (const channel of ['stdout', 'stderr'] as const) {
      const path = join(this.opts.rootSessionsDir, sessionId, `${channel}.ndjson`);
      if (!existsSync(path)) continue;
      const raw = await readFile(path, 'utf8');
      for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        const obj = JSON.parse(line) as { seq: number; ts: number; data: string };
        if (obj.seq > seq) {
          out.push({ seq: obj.seq, ts: obj.ts, channel, data: obj.data });
        }
      }
    }
    return out.sort((a, b) => a.seq - b.seq);
  }
}
```

- [ ] **Step 4: WSGateway per-session subscribe + last_seq replay**

Update `packages/daemon/src/inbound/WSGateway.ts`:

```typescript
import type { Backlog } from '../io/Backlog.js';
import type { Replay } from '../io/Replay.js';

export interface WSGatewayOpts {
  token: string;
  replay: Replay;                                     // §3b.8
  getBacklog: (sessionId: string) => Backlog | undefined;  // §3b.8
}

interface Subscription {
  sessionIds: Set<string>;
  lastSeq: Map<string, number>;
}

export class WSGateway {
  private wss: WebSocketServer | null = null;
  private clients = new Map<WebSocket, Subscription>();

  constructor(private readonly opts: WSGatewayOpts) {}

  attach(server: Server): void {
    this.wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      const token = url.searchParams.get('token') ?? undefined;
      if (!verifyTokenQuery(token, this.opts.token)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.wss?.emit('connection', ws, req);
      });
    });
    this.wss.on('connection', (ws) => {
      this.clients.set(ws, { sessionIds: new Set(), lastSeq: new Map() });
      ws.on('close', () => this.clients.delete(ws));
      ws.on('message', (data) => {
        let msg: ClientMessage;
        try {
          msg = JSON.parse(data.toString()) as ClientMessage;
        } catch {
          return;
        }
        void this.handleClientMessage(ws, msg);
      });
    });
  }

  broadcast(event: ServerEvent): void {
    const data = JSON.stringify(event);
    for (const [ws, sub] of this.clients) {
      if (ws.readyState !== ws.OPEN) continue;
      // stream.data is filtered per subscription; everything else is global
      if (event.kind === 'stream.data') {
        if (!sub.sessionIds.has(event.sessionId)) continue;
        sub.lastSeq.set(event.sessionId, event.seq);
      }
      ws.send(data);
    }
  }

  close(): void {
    for (const ws of this.clients.keys()) ws.close();
    this.clients.clear();
    this.wss?.close();
  }

  private async handleClientMessage(ws: WebSocket, msg: ClientMessage): Promise<void> {
    const sub = this.clients.get(ws);
    if (!sub) return;
    switch (msg.kind) {
      case 'ping':
        ws.send(JSON.stringify({ kind: 'pong' } satisfies ServerEvent));
        return;
      case 'subscribe.stream': {
        sub.sessionIds.add(msg.sessionId);
        if (msg.lastSeq !== undefined) {
          const backlog = this.opts.getBacklog(msg.sessionId);
          const entries = backlog
            ? await this.opts.replay.since(msg.sessionId, msg.lastSeq, backlog)
            : [];
          for (const entry of entries) {
            ws.send(
              JSON.stringify({
                kind: 'stream.data',
                sessionId: msg.sessionId,
                channel: entry.channel,
                seq: entry.seq,
                ts: entry.ts,
                data: entry.data,
              } satisfies ServerEvent),
            );
            sub.lastSeq.set(msg.sessionId, entry.seq);
          }
        }
        return;
      }
      case 'unsubscribe.stream':
        sub.sessionIds.delete(msg.sessionId);
        sub.lastSeq.delete(msg.sessionId);
        return;
      default: {
        const _exhaust: never = msg;
        logger.warn('unknown ws message', { msg: _exhaust });
      }
    }
  }
}
```

- [ ] **Step 5: Spawner keeps per-session Backlog map**

Update `Spawner.ts` (cumulative after §3b.8):

```typescript
import { Backlog } from '../io/Backlog.js';
import type { SettingsService } from '../settings/Settings.js';

// SpawnerOpts (cumulative):
export interface SpawnerOpts {
  registry: AgentRegistry;
  tree: SessionTree;
  disk: DiskWriter;
  broadcast: (event: ServerEvent) => void;
  lifecycle?: LifecycleMgr;
  settings: SettingsService;             // §3b.8 — needed to size backlogs
  backlogs: Map<string, Backlog>;        // §3b.8 — shared with WSGateway via getBacklog
}

// In Spawner.spawn(), before piping streams:
const backlogBytes = this.opts.settings.current().backlog.bytesPerSession;
const backlog = new Backlog(backlogBytes);
this.opts.backlogs.set(id, backlog);

proc.stdout.on('data', (chunk: Buffer) => {
  const seq = this.opts.disk.appendStdout(id, chunk);
  backlog.append({ seq, ts: Date.now(), channel: 'stdout', data: chunk });
  this.opts.broadcast({
    kind: 'stream.data', sessionId: id, channel: 'stdout',
    seq, ts: Date.now(), data: chunk.toString('base64'),
  });
  this.lifecycle?.nudge(id);
});
proc.stderr.on('data', (chunk: Buffer) => {
  const seq = this.opts.disk.appendStderr(id, chunk);
  backlog.append({ seq, ts: Date.now(), channel: 'stderr', data: chunk });
  this.opts.broadcast({
    kind: 'stream.data', sessionId: id, channel: 'stderr',
    seq, ts: Date.now(), data: chunk.toString('base64'),
  });
  this.lifecycle?.nudge(id);
});

// Note: Phase 0 keeps Backlog around after exit so late reconnects can replay; deletion is
// handled by CleanupSweeper when the session itself is dropped.
```

- [ ] **Step 6: Run all tests, expect pass**

- [ ] **Step 7: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): WS per-session subscribe + last_seq replay (memory + disk)"
```

---

### Task 3b.9 — CleanupSweeper + disk-full handling (spec §11)

**Files:**
- Create: `packages/daemon/src/io/CleanupSweeper.ts`
- Create: `packages/daemon/src/io/CleanupSweeper.test.ts`
- Modify: `packages/daemon/src/io/DiskWriter.ts` (add `paused` state + ENOSPC handling)
- Modify: `packages/daemon/src/io/DiskWriter.test.ts` (add pause-on-error case)

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/io/CleanupSweeper.test.ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionTree } from '../core/SessionTree.js';
import { CleanupSweeper } from './CleanupSweeper.js';

describe('CleanupSweeper', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-cln-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('removes terminated sessions older than maxAgeDays', async () => {
    const tree = new SessionTree();
    const now = Date.now();
    const oldId = 'old';
    const freshId = 'fresh';
    mkdirSync(join(dir, oldId));
    writeFileSync(join(dir, oldId, 'meta.json'), JSON.stringify({ sessionId: oldId, createdAt: 0 }));
    mkdirSync(join(dir, freshId));
    writeFileSync(join(dir, freshId, 'meta.json'), JSON.stringify({ sessionId: freshId, createdAt: now }));
    tree.add({
      id: oldId, parentId: null, projectId: 'p', agentType: 'claude', cwd: '/', status: 'terminated',
      reportMode: 'auto', createdAt: 0, endedAt: now - 100 * 24 * 3600 * 1000,
      title: 'old', spawnSource: 'manual-ui',
    });
    tree.add({
      id: freshId, parentId: null, projectId: 'p', agentType: 'claude', cwd: '/', status: 'terminated',
      reportMode: 'auto', createdAt: now, endedAt: now,
      title: 'fresh', spawnSource: 'manual-ui',
    });

    const sweeper = new CleanupSweeper({
      tree,
      sessionsDir: dir,
      getSettings: () => DEFAULT_SETTINGS,
    });
    await sweeper.runOnce();

    expect(existsSync(join(dir, oldId))).toBe(false);
    expect(existsSync(join(dir, freshId))).toBe(true);
    expect(tree.get(oldId)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `CleanupSweeper.ts`**

```typescript
import { rm, stat } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Settings } from '@cloudeclaw/shared';
import type { SessionTree } from '../core/SessionTree.js';
import { logger } from '../utils/logger.js';

export interface CleanupSweeperOpts {
  tree: SessionTree;
  sessionsDir: string;
  getSettings: () => Settings;
  intervalMs?: number;
}

export class CleanupSweeper {
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly opts: CleanupSweeperOpts) {}

  start(): void {
    const ms = this.opts.intervalMs ?? 5 * 60_000;
    this.timer = setInterval(() => void this.runOnce(), ms);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async runOnce(): Promise<void> {
    const cfg = this.opts.getSettings().autoCleanup;
    if (!cfg.enabled) return;
    const now = Date.now();
    const ageCutoff = now - cfg.maxAgeDays * 24 * 3600 * 1000;

    // 1. Drop nodes older than maxAgeDays
    for (const node of this.opts.tree.all()) {
      if (
        (node.status === 'terminated' || node.status === 'crashed') &&
        node.endedAt !== undefined &&
        node.endedAt < ageCutoff
      ) {
        await this.dropSession(node.id);
      }
    }

    // 2. Cap total size: remove oldest terminated until under limit
    const limit = cfg.maxTotalSizeMb * 1024 * 1024;
    let total = await this.totalBytes();
    if (total > limit) {
      const ordered = this.opts.tree
        .all()
        .filter(
          (n) =>
            (n.status === 'terminated' || n.status === 'crashed') && n.endedAt !== undefined,
        )
        .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
      for (const node of ordered) {
        if (total <= limit) break;
        const sz = await this.sessionBytes(node.id);
        await this.dropSession(node.id);
        total -= sz;
      }
    }

    logger.debug('cleanup pass complete');
  }

  private async dropSession(sessionId: string): Promise<void> {
    const dir = join(this.opts.sessionsDir, sessionId);
    if (existsSync(dir)) await rm(dir, { recursive: true, force: true });
    this.opts.tree.remove(sessionId);
  }

  private async sessionBytes(sessionId: string): Promise<number> {
    const dir = join(this.opts.sessionsDir, sessionId);
    if (!existsSync(dir)) return 0;
    let total = 0;
    for (const f of readdirSync(dir)) {
      const s = await stat(join(dir, f));
      total += s.size;
    }
    return total;
  }

  private async totalBytes(): Promise<number> {
    if (!existsSync(this.opts.sessionsDir)) return 0;
    let total = 0;
    for (const id of readdirSync(this.opts.sessionsDir)) {
      total += await this.sessionBytes(id);
    }
    return total;
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Extend DiskWriter with pause + ENOSPC handling**

Update `packages/daemon/src/io/DiskWriter.ts`:

```typescript
import { EventEmitter } from 'node:events';
// ... existing imports ...

export class DiskWriter {
  private sessions = new Map<string, SessionState>();
  private emitter = new EventEmitter();
  private paused = false;

  constructor(private readonly rootSessionsDir: string) {}

  on(event: 'paused' | 'resumed', listener: () => void): void {
    this.emitter.on(event, listener);
  }

  isPaused(): boolean {
    return this.paused;
  }

  resume(): void {
    if (this.paused) {
      this.paused = false;
      this.emitter.emit('resumed');
    }
  }

  // ... openSession unchanged ...

  appendStdout(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stdout', chunk);
  }
  appendStderr(sessionId: string, chunk: Buffer): number {
    return this.appendChannel(sessionId, 'stderr', chunk);
  }

  private appendChannel(sessionId: string, channel: 'stdout' | 'stderr', chunk: Buffer): number {
    const s = this.sessions.get(sessionId);
    if (!s) throw new Error(`session ${sessionId} not open`);
    const seq = s.seq.next();
    if (this.paused) {
      // already in degraded mode: skip disk; caller still pushes to in-memory backlog and broadcasts
      return seq;
    }
    const line = JSON.stringify({ ts: Date.now(), seq, data: chunk.toString('base64') });
    const stream = channel === 'stdout' ? s.stdout : s.stderr;
    try {
      stream.write(`${line}\n`);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOSPC') {
        this.paused = true;
        this.emitter.emit('paused');
      } else {
        throw err;
      }
    }
    return seq;
  }

  // ... flush, closeSession, persistMeta unchanged ...
}
```

- [ ] **Step 6: Add DiskWriter pause test**

Append to `packages/daemon/src/io/DiskWriter.test.ts`:

```typescript
it('paused after a write throws ENOSPC; subsequent writes skip disk', async () => {
  await writer.openSession('s1');
  // monkey-patch write stream to throw ENOSPC once
  const state = (writer as unknown as { sessions: Map<string, { stdout: { write: (s: string) => void } }> }).sessions.get('s1')!;
  const original = state.stdout.write.bind(state.stdout);
  let thrown = false;
  state.stdout.write = (s: string) => {
    if (!thrown) {
      thrown = true;
      const e = new Error('no space') as NodeJS.ErrnoException;
      e.code = 'ENOSPC';
      throw e;
    }
    return original(s);
  };
  let pausedSeen = false;
  writer.on('paused', () => { pausedSeen = true; });
  writer.appendStdout('s1', Buffer.from('x'));
  expect(pausedSeen).toBe(true);
  expect(writer.isPaused()).toBe(true);
  // subsequent write returns seq but doesn't throw
  const seq = writer.appendStdout('s1', Buffer.from('y'));
  expect(seq).toBeGreaterThan(0);
});
```

- [ ] **Step 7: Add `emergencyCleanup()` to CleanupSweeper**

Append to `CleanupSweeper.ts`:

```typescript
async emergencyCleanup(): Promise<void> {
  // Aggressive: remove half of terminated/crashed sessions starting from oldest endedAt.
  const candidates = this.opts.tree
    .all()
    .filter((n) => (n.status === 'terminated' || n.status === 'crashed') && n.endedAt !== undefined)
    .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
  const target = Math.max(1, Math.floor(candidates.length / 2));
  for (const node of candidates.slice(0, target)) {
    await this.dropSession(node.id);
  }
}
```

- [ ] **Step 8: Add emergencyCleanup test**

Append to `CleanupSweeper.test.ts`:

```typescript
it('emergencyCleanup drops half of terminated sessions', async () => {
  const tree = new SessionTree();
  const now = Date.now();
  for (let i = 0; i < 4; i++) {
    const id = `s${i}`;
    mkdirSync(join(dir, id));
    writeFileSync(join(dir, id, 'meta.json'), '{}');
    tree.add({
      id, parentId: null, projectId: 'p', agentType: 'claude', cwd: '/', status: 'terminated',
      reportMode: 'auto', createdAt: now - i * 1000, endedAt: now - i * 1000,
      title: id, spawnSource: 'manual-ui',
    });
  }
  const sweeper = new CleanupSweeper({
    tree,
    sessionsDir: dir,
    getSettings: () => DEFAULT_SETTINGS,
  });
  await sweeper.emergencyCleanup();
  expect(tree.all().length).toBeLessThan(4);
});
```

- [ ] **Step 9: Wire DiskWriter pause → CleanupSweeper.emergencyCleanup → resume**

This wire-up lives in `index.ts` (final wire-up in §3b.13). Documenting here the contract:

```typescript
// inside startDaemon() during §3b.13:
disk.on('paused', () => {
  void (async () => {
    logger.warn('disk paused; running emergency cleanup');
    await sweeper.emergencyCleanup();
    disk.resume();
    logger.info('disk resumed after emergency cleanup');
    ws.broadcast({ kind: 'toast', level: 'warning', message: 'Disk full; auto-cleanup ran' });
  })();
});
```

(The corresponding `Spawner.spawn` flow already pushes chunks to in-memory `backlog` and broadcasts unconditionally; only the disk write is skipped while paused — matching spec §11.)

- [ ] **Step 10: Run all daemon tests, expect pass**

- [ ] **Step 11: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): CleanupSweeper + DiskWriter pause/resume on ENOSPC (spec §11)"
```

---

### Task 3b.10 — CompressionService

**Files:**
- Create: `packages/daemon/src/io/CompressionService.ts`
- Create: `packages/daemon/src/io/CompressionService.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/io/CompressionService.test.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionTree } from '../core/SessionTree.js';
import { CompressionService } from './CompressionService.js';

describe('CompressionService', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-cmp-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('gzips terminated session NDJSON files older than threshold', async () => {
    const tree = new SessionTree();
    const id = 's1';
    const now = Date.now();
    mkdirSync(join(dir, id));
    writeFileSync(join(dir, id, 'stdout.ndjson'), '{"seq":1,"ts":0,"data":"aGVsbG8="}\n');
    writeFileSync(join(dir, id, 'stderr.ndjson'), '');
    tree.add({
      id, parentId: null, projectId: 'p', agentType: 'claude', cwd: '/', status: 'terminated',
      reportMode: 'auto', createdAt: now - 7200_000,
      endedAt: now - 7200_000, // 2 hours ago, > 60 min default
      title: id, spawnSource: 'manual-ui',
    });

    const svc = new CompressionService({
      tree,
      sessionsDir: dir,
      getSettings: () => DEFAULT_SETTINGS,
    });
    await svc.runOnce();
    expect(existsSync(join(dir, id, 'stdout.ndjson.gz'))).toBe(true);
    expect(existsSync(join(dir, id, 'stdout.ndjson'))).toBe(false);
    const raw = gunzipSync(readFileSync(join(dir, id, 'stdout.ndjson.gz')));
    expect(raw.toString()).toContain('"seq":1');
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `CompressionService.ts`**

```typescript
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Settings } from '@cloudeclaw/shared';
import type { SessionTree } from '../core/SessionTree.js';

export interface CompressionServiceOpts {
  tree: SessionTree;
  sessionsDir: string;
  getSettings: () => Settings;
  intervalMs?: number;
}

export class CompressionService {
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly opts: CompressionServiceOpts) {}

  start(): void {
    const ms = this.opts.intervalMs ?? 5 * 60_000;
    this.timer = setInterval(() => void this.runOnce(), ms);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async runOnce(): Promise<void> {
    const cfg = this.opts.getSettings().compression;
    if (!cfg.enabled) return;
    const cutoff = Date.now() - cfg.gzipAfterMinutes * 60_000;
    for (const node of this.opts.tree.all()) {
      if (node.status !== 'terminated' && node.status !== 'crashed') continue;
      if (node.endedAt === undefined || node.endedAt > cutoff) continue;
      await this.compressSession(node.id);
    }
  }

  private async compressSession(sessionId: string): Promise<void> {
    for (const channel of ['stdout', 'stderr'] as const) {
      const src = join(this.opts.sessionsDir, sessionId, `${channel}.ndjson`);
      const dst = `${src}.gz`;
      if (!existsSync(src) || existsSync(dst)) continue;
      const raw = await readFile(src);
      await writeFile(dst, gzipSync(raw));
      await rm(src);
    }
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): CompressionService gzips terminated session logs"
```

---

### Task 3b.11 — Project REST endpoints

**Files:**
- Create: `packages/daemon/src/core/ProjectStore.ts`
- Create: `packages/daemon/src/core/ProjectStore.test.ts`
- Modify: `packages/daemon/src/inbound/RestRouter.ts`

- [ ] **Step 1: ProjectStore test**

```typescript
// packages/daemon/src/core/ProjectStore.test.ts
import { describe, expect, it } from 'vitest';
import { ProjectStore } from './ProjectStore.js';

describe('ProjectStore', () => {
  it('create assigns id and stores project', () => {
    const store = new ProjectStore();
    const p = store.create({ name: 'A', rootPath: '/x' });
    expect(p.id).toMatch(/.+/);
    expect(store.list().length).toBe(1);
  });

  it('update merges fields', () => {
    const store = new ProjectStore();
    const p = store.create({ name: 'A', rootPath: '/x' });
    const updated = store.update(p.id, { name: 'B', collapsed: true });
    expect(updated.name).toBe('B');
    expect(updated.collapsed).toBe(true);
  });

  it('remove deletes', () => {
    const store = new ProjectStore();
    const p = store.create({ name: 'A', rootPath: '/x' });
    store.remove(p.id);
    expect(store.list().length).toBe(0);
  });
});
```

- [ ] **Step 2: Implement `ProjectStore.ts`**

```typescript
import { EventEmitter } from 'node:events';
import type { Project } from '@cloudeclaw/shared';
import { v4 as uuidv4 } from 'uuid';

export class ProjectStore {
  private projects = new Map<string, Project>();
  private emitter = new EventEmitter();

  on(event: 'created' | 'updated' | 'deleted', listener: (p: Project | { id: string }) => void): void {
    this.emitter.on(event, listener);
  }

  create(input: { name: string; rootPath: string }): Project {
    const project: Project = {
      id: uuidv4(),
      name: input.name,
      rootPath: input.rootPath,
      collapsed: false,
      createdAt: Date.now(),
    };
    this.projects.set(project.id, project);
    this.emitter.emit('created', project);
    return project;
  }

  update(id: string, patch: Partial<Pick<Project, 'name' | 'collapsed'>>): Project {
    const existing = this.projects.get(id);
    if (!existing) throw new Error(`project ${id} not found`);
    const next = { ...existing, ...patch };
    this.projects.set(id, next);
    this.emitter.emit('updated', next);
    return next;
  }

  remove(id: string): void {
    if (!this.projects.has(id)) return;
    this.projects.delete(id);
    this.emitter.emit('deleted', { id });
  }

  list(): Project[] {
    return [...this.projects.values()];
  }

  get(id: string): Project | undefined {
    return this.projects.get(id);
  }
}
```

- [ ] **Step 3: Wire endpoints in RestRouter**

Update `packages/daemon/src/inbound/RestRouter.ts`:

```typescript
import {
  CreateProjectRequestSchema,
  PatchProjectRequestSchema,
} from '@cloudeclaw/shared';
import type { ProjectStore } from '../core/ProjectStore.js';

// RestDeps (cumulative after §3b.11):
export interface RestDeps {
  token: string;
  spawner: Spawner;
  startedAt: number;
  settings: SettingsService;        // §3b.2
  lifecycle: LifecycleMgr;          // §3b.6
  projects: ProjectStore;           // §3b.11
}

// inside handleRest (insert after the /api/sessions handlers, before the 404 fallback):
if (req.method === 'GET' && url.pathname === '/api/projects') {
  sendJson(res, 200, deps.projects.list());
  return true;
}
if (req.method === 'POST' && url.pathname === '/api/projects') {
  const raw = await readBody(req);
  const parsed = CreateProjectRequestSchema.safeParse(parseJson(raw));
  if (!parsed.success) {
    sendJson(res, 400, { error: 'bad request', issues: parsed.error.issues });
    return true;
  }
  const project = deps.projects.create(parsed.data);
  sendJson(res, 200, project);
  return true;
}
const projectMatch = url.pathname.match(/^\/api\/projects\/([^/]+)$/);
if (req.method === 'PATCH' && projectMatch) {
  const id = projectMatch[1] ?? '';
  const raw = await readBody(req);
  const parsed = PatchProjectRequestSchema.safeParse(parseJson(raw));
  if (!parsed.success) {
    sendJson(res, 400, { error: 'bad request', issues: parsed.error.issues });
    return true;
  }
  try {
    const updated = deps.projects.update(id, parsed.data);
    sendJson(res, 200, updated);
  } catch {
    sendJson(res, 404, { error: 'not found' });
  }
  return true;
}
if (req.method === 'DELETE' && projectMatch) {
  deps.projects.remove(projectMatch[1] ?? '');
  res.writeHead(204).end();
  return true;
}
```

Also broadcast `project.created` / `project.updated` / `project.deleted` over WS (subscribe to `ProjectStore` events in §3b.13 wire-up).

- [ ] **Step 4: Run all tests, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): ProjectStore + REST CRUD endpoints"
```

---

### Task 3b.12 — Storage REST endpoints

**Files:**
- Modify: `packages/daemon/src/inbound/RestRouter.ts`
- Create: `packages/daemon/src/inbound/storageRoutes.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/daemon/src/inbound/storageRoutes.test.ts
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ListStorageSessionsResponse } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAgentAdapter } from '../agents/FakeAgentAdapter.js';
import { createRegistry } from '../agents/registry.js';
import { ProjectStore } from '../core/ProjectStore.js';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { HttpServer } from './HttpServer.js';

const TOKEN = 'storage-token';

describe('storage REST routes', () => {
  let dir: string;
  let server: HttpServer;
  let baseUrl: string;
  let createdSessionId: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'cc-storage-'));
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 2, intervalMs: 5 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const projects = new ProjectStore();
    const spawner = new Spawner({
      registry, tree, disk,
      broadcast: () => undefined,
    } as never);
    createdSessionId = await spawner.spawn({
      agentType: 'claude', projectId: 'p', cwd: dir,
      reportMode: 'auto', spawnSource: 'manual-ui',
    });
    // wait for fake adapter to terminate so storage delete is allowed
    await new Promise((r) => setTimeout(r, 80));
    server = new HttpServer({
      token: TOKEN, host: '127.0.0.1', port: 0,
      spawner, tree, projects, sessionsDir: dir,
      startedAt: Date.now(),
    } as never);
    const { port } = await server.start();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('GET /api/storage/sessions lists sessions with sizes', async () => {
    const res = await fetch(`${baseUrl}/api/storage/sessions`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ListStorageSessionsResponse;
    const entry = body.entries.find((e) => e.sessionId === createdSessionId);
    expect(entry).toBeDefined();
    expect(entry!.bytes).toBeGreaterThan(0);
  });

  it('DELETE /api/storage/sessions/:id removes terminated session dir', async () => {
    const res = await fetch(`${baseUrl}/api/storage/sessions/${createdSessionId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.status).toBe(204);
    expect(existsSync(join(dir, createdSessionId))).toBe(false);
  });
});
```

- [ ] **Step 2: Add handlers to RestRouter**

Update `packages/daemon/src/inbound/RestRouter.ts`:

```typescript
import { existsSync, readdirSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ListStorageSessionsResponse, StorageSessionEntry } from '@cloudeclaw/shared';

// RestDeps (cumulative after §3b.12):
export interface RestDeps {
  token: string;
  spawner: Spawner;
  startedAt: number;
  settings: SettingsService;
  lifecycle: LifecycleMgr;
  projects: ProjectStore;
  sessionsDir: string;            // §3b.12 — needed to walk session directories
  tree: SessionTree;              // §3b.12 — already passed via HttpServerOpts; expose to RestDeps
}

// inside handleRest (after project routes, before the 404 fallback):
if (req.method === 'GET' && url.pathname === '/api/storage/sessions') {
  const entries: StorageSessionEntry[] = [];
  for (const node of deps.tree.all()) {
    const sessionDir = join(deps.sessionsDir, node.id);
    let bytes = 0;
    if (existsSync(sessionDir)) {
      for (const f of readdirSync(sessionDir)) {
        try {
          const s = await stat(join(sessionDir, f));
          bytes += s.size;
        } catch {
          /* file vanished mid-walk */
        }
      }
    }
    entries.push({
      sessionId: node.id,
      projectId: node.projectId,
      bytes,
      createdAt: node.createdAt,
      endedAt: node.endedAt,
      status: node.status,
    });
  }
  const body: ListStorageSessionsResponse = { entries };
  sendJson(res, 200, body);
  return true;
}

const storageMatch = url.pathname.match(/^\/api\/storage\/sessions\/([^/]+)$/);
if (req.method === 'DELETE' && storageMatch) {
  const id = storageMatch[1] ?? '';
  const node = deps.tree.get(id);
  if (!node) {
    sendJson(res, 404, { error: 'not found' });
    return true;
  }
  if (node.status === 'running' || node.status === 'starting' || node.status === 'idle') {
    sendJson(res, 409, { error: 'session is active; kill it before deleting storage' });
    return true;
  }
  const sessionDir = join(deps.sessionsDir, id);
  if (existsSync(sessionDir)) await rm(sessionDir, { recursive: true, force: true });
  deps.tree.remove(id);
  res.writeHead(204).end();
  return true;
}
```

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): storage REST endpoints (list + delete) with active-session guard"
```

---

### Task 3b.13 — Final wire-up and comprehensive smoke test

**Files:**
- Modify: `packages/daemon/src/index.ts`
- Optional: `scripts/smoke-test.mjs` (helper for manual testing)

- [ ] **Step 1: Replace `index.ts` with the full wire-up**

```typescript
import { mkdir } from 'node:fs/promises';
import { ClaudeAgentAdapter } from './agents/ClaudeAgentAdapter.js';
import { createRegistry } from './agents/registry.js';
import { loadConfig } from './config/loadConfig.js';
import { LifecycleMgr } from './core/LifecycleMgr.js';
import { ProjectStore } from './core/ProjectStore.js';
import { SessionTree } from './core/SessionTree.js';
import { Spawner } from './core/Spawner.js';
import { HttpServer } from './inbound/HttpServer.js';
import { MCPServer } from './inbound/MCPServer.js';
import { WSGateway } from './inbound/WSGateway.js';
import { CleanupSweeper } from './io/CleanupSweeper.js';
import { CompressionService } from './io/CompressionService.js';
import { DiskWriter } from './io/DiskWriter.js';
import { Replay } from './io/Replay.js';
import { TreePersistence } from './persistence/TreePersistence.js';
import { SettingsService } from './settings/Settings.js';
import { logger } from './utils/logger.js';

export async function startDaemon(opts?: { rootOverride?: string }): Promise<{
  stop: () => Promise<void>;
  port: number;
}> {
  const config = loadConfig({ rootOverride: opts?.rootOverride });
  await mkdir(config.paths.sessions, { recursive: true });

  const settings = await SettingsService.load(config.paths.settingsFile);
  const tree = new SessionTree();
  await TreePersistence.reconcile({ tree, path: config.paths.treeFile });
  const persistence = new TreePersistence({ tree, path: config.paths.treeFile });
  persistence.start();

  const projects = new ProjectStore();
  const disk = new DiskWriter(config.paths.sessions);
  const startedAt = Date.now();

  const registry = createRegistry();
  const mcpEndpoint = `http://${config.host}:${config.port}/mcp?token=${config.token}&session=<session>`;
  registry.register(new ClaudeAgentAdapter({ mcpEndpoint }));

  const wsBacklogs = new Map<string, import('./io/Backlog.js').Backlog>();
  const replay = new Replay({ rootSessionsDir: config.paths.sessions });
  const ws = new WSGateway({
    token: config.token,
    replay,
    getBacklog: (id) => wsBacklogs.get(id),
  });

  const spawner = new Spawner({
    registry,
    tree,
    disk,
    broadcast: (event) => ws.broadcast(event),
    settings,
    backlogs: wsBacklogs,
  });
  const lifecycle = new LifecycleMgr({ tree, spawner });
  spawner.attachLifecycle(lifecycle);

  const mcp = new MCPServer({ spawner, token: config.token });

  const http = new HttpServer({
    token: config.token,
    host: config.host,
    port: config.port,
    spawner,
    lifecycle,
    tree,
    projects,
    settings,
    sessionsDir: config.paths.sessions,
    startedAt,
    mcp,
  });
  const { port } = await http.start();
  ws.attach(http.getServer()!);

  const sweeper = new CleanupSweeper({
    tree,
    sessionsDir: config.paths.sessions,
    getSettings: () => settings.current(),
  });
  sweeper.start();

  const compression = new CompressionService({
    tree,
    sessionsDir: config.paths.sessions,
    getSettings: () => settings.current(),
  });
  compression.start();

  logger.info(`daemon listening on http://${config.host}:${port} (HTTP + WS + MCP)`);

  return {
    port,
    stop: async () => {
      sweeper.stop();
      compression.stop();
      persistence.stop();
      await http.stop();
      ws.close();
    },
  };
}
```

All constructor signatures (`SpawnerOpts`, `WSGatewayOpts`, `HttpServerOpts`, `RestDeps`) accumulate dependencies across §3b.2 → §3b.12; each task documents the exact additions in its body. The wire-up here just composes them.

Additionally:
- After `SettingsService` emits `'changed'`, broadcast `{ kind: 'settings.updated', settings }`.
- Subscribe `ProjectStore` events (`created`/`updated`/`deleted`) and broadcast the matching WS events.
- Wire `disk.on('paused', …)` to `sweeper.emergencyCleanup()` then `disk.resume()` (per §3b.9 Step 9).

- [ ] **Step 2: Run all daemon tests**

```bash
pnpm --filter @cloudeclaw/daemon test
```
Expected: all green.

- [ ] **Step 3: Manual smoke — Settings persistence**

```bash
CLOUDECLAW_TOKEN=devtoken pnpm --filter @cloudeclaw/daemon dev
# in another terminal:
curl -H "Authorization: Bearer devtoken" -X PATCH \
  -H "content-type: application/json" \
  -d '{"compression":{"gzipAfterMinutes":1}}' \
  http://127.0.0.1:8787/api/settings
cat ~/.cloudeclaw/settings.json | grep gzipAfterMinutes
```
Expected: file shows `1`.

- [ ] **Step 4: Manual smoke — Real claude session + cascade kill**

```bash
# spawn parent (assumes `claude` is on PATH; otherwise use FakeAgentAdapter for now)
PARENT=$(curl -s -X POST -H "Authorization: Bearer devtoken" -H "content-type: application/json" \
  -d '{"agentType":"claude","projectId":"p","cwd":"'$PWD'","reportMode":"auto"}' \
  http://127.0.0.1:8787/api/sessions | jq -r .sessionId)
# spawn child via REST (would also work via MCP from inside claude)
CHILD=$(curl -s -X POST -H "Authorization: Bearer devtoken" -H "content-type: application/json" \
  -d '{"agentType":"claude","projectId":"p","cwd":"'$PWD'","reportMode":"auto","parentSessionId":"'$PARENT'"}' \
  http://127.0.0.1:8787/api/sessions | jq -r .sessionId)
# kill parent → child should also terminate
curl -X DELETE -H "Authorization: Bearer devtoken" http://127.0.0.1:8787/api/sessions/$PARENT
```
Expected: WS subscriber sees `session.statusChanged` for both parent and child, both moving to `terminated`.

- [ ] **Step 5: Manual smoke — Restart reconcile**

Stop daemon (Ctrl+C). Spawn a session that's still running, then `kill -9` the daemon process. Restart: `pnpm dev`. The previously running session should now show status `crashed` in `tree.json` and over WS `tree.snapshot`.

- [ ] **Step 6: Commit**

```bash
git add packages/daemon
git commit -m "feat(daemon): full Phase 0 daemon wire-up (Settings, MCP, lifecycle, sweepers, persistence)"
```

---

---

## Group 4 — Frontend skeleton

> **Strategy:** Build the structural shell of the SPA — services (REST, WS), Zustand stores, ConnectionGate, and an empty Layout. No real terminal panes or modals yet; those land in Group 5.

**Maps to spec:** §8.1 (tech stack), §8.2 (component tree top), §8.3 (5 stores), §9.2 (token), §11 (token failure / WS disconnect UI).

**Done when:**
- `pnpm --filter @cloudeclaw/web dev` boots; Vite serves at http://localhost:5173.
- ConnectionGate displays a token input when no token; on submit, attempts `GET /api/health` to validate; on success, shows the empty Layout (placeholder Sidebar + MainArea + Toast root).
- `pnpm --filter @cloudeclaw/web test` is green.
- Toast surface renders global `toast` events from WS.
- All 5 Zustand stores exist with `applyEvent(ev)` (or equivalent) for relevant WS events.

### Task 4.1 — Install frontend deps + REST client

**Files:**
- Modify: `packages/web/package.json` (add `zustand`, xterm packages)
- Create: `packages/web/src/services/restClient.ts`
- Create: `packages/web/src/services/restClient.test.ts`

- [ ] **Step 1: Install runtime deps**

```bash
pnpm --filter @cloudeclaw/web add zustand xterm xterm-addon-fit xterm-addon-web-links
pnpm --filter @cloudeclaw/web add -D @types/web
```

- [ ] **Step 2: Failing test**

`packages/web/src/services/restClient.test.ts`:

```typescript
import { describe, expect, it, vi } from 'vitest';
import { RestClient } from './restClient.js';

describe('RestClient', () => {
  it('attaches Authorization header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', uptimeMs: 1 }), { status: 200 }),
    );
    const client = new RestClient({ baseUrl: '/api', token: 'tk', fetch: fetchMock });
    await client.health();
    expect(fetchMock).toHaveBeenCalled();
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init as RequestInit).headers).toMatchObject({
      authorization: 'Bearer tk',
    });
  });

  it('throws CloudeClawApiError on non-2xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }),
    );
    const client = new RestClient({ baseUrl: '/api', token: 'wrong', fetch: fetchMock });
    await expect(client.health()).rejects.toThrowError(/401/);
  });

  it('createSession posts JSON body and returns sessionId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ sessionId: 'abc' }), { status: 200 }),
    );
    const client = new RestClient({ baseUrl: '/api', token: 'tk', fetch: fetchMock });
    const res = await client.createSession({
      agentType: 'claude',
      projectId: 'p',
      cwd: '/tmp',
      reportMode: 'auto',
    });
    expect(res.sessionId).toBe('abc');
    const [, init] = fetchMock.mock.calls[0]!;
    expect((init as RequestInit).method).toBe('POST');
    expect((init as RequestInit).body).toContain('"agentType":"claude"');
  });
});
```

- [ ] **Step 3: Run, expect fail**

- [ ] **Step 4: Implement `restClient.ts`**

```typescript
import type {
  CreateProjectRequest,
  CreateProjectResponse,
  CreateSessionRequest,
  CreateSessionResponse,
  GetSettingsResponse,
  HealthResponse,
  ListStorageSessionsResponse,
  PatchProjectRequest,
  PatchSettingsRequest,
  Project,
} from '@cloudeclaw/shared';

export class CloudeClawApiError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
    this.name = 'CloudeClawApiError';
  }
}

export interface RestClientOpts {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
}

export class RestClient {
  private fetchImpl: typeof fetch;
  constructor(private readonly opts: RestClientOpts) {
    this.fetchImpl = opts.fetch ?? fetch.bind(globalThis);
  }

  health(): Promise<HealthResponse> {
    return this.request<HealthResponse>('GET', '/health');
  }

  createSession(body: CreateSessionRequest): Promise<CreateSessionResponse> {
    return this.request('POST', '/sessions', body);
  }

  deleteSession(sessionId: string): Promise<void> {
    return this.request('DELETE', `/sessions/${encodeURIComponent(sessionId)}`);
  }

  listProjects(): Promise<Project[]> {
    return this.request('GET', '/projects');
  }

  createProject(body: CreateProjectRequest): Promise<CreateProjectResponse> {
    return this.request('POST', '/projects', body);
  }

  patchProject(id: string, body: PatchProjectRequest): Promise<Project> {
    return this.request('PATCH', `/projects/${encodeURIComponent(id)}`, body);
  }

  deleteProject(id: string): Promise<void> {
    return this.request('DELETE', `/projects/${encodeURIComponent(id)}`);
  }

  getSettings(): Promise<GetSettingsResponse> {
    return this.request('GET', '/settings');
  }

  patchSettings(body: PatchSettingsRequest): Promise<GetSettingsResponse> {
    return this.request('PATCH', '/settings', body);
  }

  listStorage(): Promise<ListStorageSessionsResponse> {
    return this.request('GET', '/storage/sessions');
  }

  deleteStorageSession(id: string): Promise<void> {
    return this.request('DELETE', `/storage/sessions/${encodeURIComponent(id)}`);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.opts.token}`,
    };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await this.fetchImpl(`${this.opts.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return undefined as T;
    if (!res.ok) {
      let parsed: unknown;
      try {
        parsed = await res.json();
      } catch {
        parsed = await res.text();
      }
      throw new CloudeClawApiError(`HTTP ${res.status}`, res.status, parsed);
    }
    return (await res.json()) as T;
  }
}
```

- [ ] **Step 5: Run, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/web pnpm-lock.yaml
git commit -m "feat(web): typed RestClient + zustand/xterm deps"
```

---

### Task 4.2 — WS client (basic; reconnect deferred to Group 6)

**Files:**
- Create: `packages/web/src/services/wsClient.ts`
- Create: `packages/web/src/services/wsClient.test.ts`

- [ ] **Step 1: Failing test**

`packages/web/src/services/wsClient.test.ts`:

```typescript
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WSClient } from './wsClient.js';

class FakeSocket {
  static last: FakeSocket;
  readyState = 0; // CONNECTING
  url: string;
  onopen: (() => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  sent: string[] = [];
  constructor(url: string) {
    this.url = url;
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.({ code: 1000, reason: 'manual' });
  }
}

describe('WSClient', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('connect() opens socket with token in query', () => {
    const client = new WSClient({ url: 'ws://x/ws', token: 'tk' });
    client.connect();
    expect(FakeSocket.last.url).toBe('ws://x/ws?token=tk');
  });

  it('subscribe() receives parsed events', () => {
    const client = new WSClient({ url: 'ws://x/ws', token: 'tk' });
    const events: unknown[] = [];
    client.subscribe((e) => events.push(e));
    client.connect();
    FakeSocket.last.readyState = 1;
    FakeSocket.last.onopen?.();
    FakeSocket.last.onmessage?.({
      data: JSON.stringify({ kind: 'pong' }),
    } as MessageEvent);
    expect(events).toEqual([{ kind: 'pong' }]);
  });

  it('send() sends JSON when open; queues when not', () => {
    const client = new WSClient({ url: 'ws://x/ws', token: 'tk' });
    client.connect();
    // Not yet open: queued
    client.send({ kind: 'ping' });
    expect(FakeSocket.last.sent).toEqual([]);
    FakeSocket.last.readyState = 1;
    FakeSocket.last.onopen?.();
    expect(FakeSocket.last.sent).toEqual([JSON.stringify({ kind: 'ping' })]);
    // Now open: direct send
    client.send({ kind: 'ping' });
    expect(FakeSocket.last.sent.length).toBe(2);
  });

  it('disconnect() closes socket and prevents further sends', () => {
    const client = new WSClient({ url: 'ws://x/ws', token: 'tk' });
    client.connect();
    FakeSocket.last.readyState = 1;
    FakeSocket.last.onopen?.();
    client.disconnect();
    expect(FakeSocket.last.readyState).toBe(3);
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `wsClient.ts`**

```typescript
import type { ClientMessage, ServerEvent } from '@cloudeclaw/shared';

export type ConnectionPhase = 'idle' | 'connecting' | 'open' | 'closed' | 'failed';

export interface WSClientOpts {
  url: string;
  token: string;
}

type Listener = (event: ServerEvent) => void;
type PhaseListener = (phase: ConnectionPhase) => void;

export class WSClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private phaseListeners = new Set<PhaseListener>();
  private outbox: ClientMessage[] = [];
  private phase: ConnectionPhase = 'idle';
  private explicitClose = false;

  constructor(private readonly opts: WSClientOpts) {}

  connect(): void {
    this.explicitClose = false;
    this.setPhase('connecting');
    const url = `${this.opts.url}?token=${encodeURIComponent(this.opts.token)}`;
    this.socket = new WebSocket(url);
    this.socket.onopen = () => {
      this.setPhase('open');
      for (const msg of this.outbox.splice(0)) this.send(msg);
    };
    this.socket.onmessage = (e) => {
      try {
        const event = JSON.parse(typeof e.data === 'string' ? e.data : '') as ServerEvent;
        for (const fn of this.listeners) fn(event);
      } catch {
        // malformed; ignore
      }
    };
    this.socket.onclose = () => {
      this.setPhase(this.explicitClose ? 'closed' : 'failed');
    };
    this.socket.onerror = () => {
      this.setPhase('failed');
    };
  }

  disconnect(): void {
    this.explicitClose = true;
    this.socket?.close();
  }

  send(msg: ClientMessage): void {
    if (!this.socket || this.socket.readyState !== this.socket.OPEN) {
      this.outbox.push(msg);
      return;
    }
    this.socket.send(JSON.stringify(msg));
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onPhase(fn: PhaseListener): () => void {
    this.phaseListeners.add(fn);
    fn(this.phase);
    return () => this.phaseListeners.delete(fn);
  }

  getPhase(): ConnectionPhase {
    return this.phase;
  }

  private setPhase(p: ConnectionPhase): void {
    this.phase = p;
    for (const fn of this.phaseListeners) fn(p);
  }
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): WSClient with subscribe/send/phase tracking (no reconnect yet)"
```

---

### Task 4.3 — `connectionStore`

**Files:**
- Create: `packages/web/src/stores/connectionStore.ts`
- Create: `packages/web/src/stores/connectionStore.test.ts`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/stores/connectionStore.test.ts
import { beforeEach, describe, expect, it } from 'vitest';
import { useConnectionStore } from './connectionStore.js';

describe('connectionStore', () => {
  beforeEach(() => {
    useConnectionStore.getState().clear();
    localStorage.clear();
  });

  it('persists token to localStorage', () => {
    useConnectionStore.getState().setToken('abc');
    const raw = localStorage.getItem('cloudeclaw-connection');
    expect(raw).toBeTruthy();
    expect(raw).toContain('abc');
  });

  it('clear() empties token and resets phase', () => {
    useConnectionStore.getState().setToken('abc');
    useConnectionStore.getState().setPhase('open');
    useConnectionStore.getState().clear();
    expect(useConnectionStore.getState().token).toBeNull();
    expect(useConnectionStore.getState().phase).toBe('idle');
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `connectionStore.ts`**

```typescript
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ConnectionPhase } from '../services/wsClient.js';

interface ConnectionState {
  token: string | null;
  phase: ConnectionPhase;
  attempt: number;
  setToken: (t: string | null) => void;
  setPhase: (p: ConnectionPhase) => void;
  setAttempt: (n: number) => void;
  clear: () => void;
}

export const useConnectionStore = create<ConnectionState>()(
  persist(
    (set) => ({
      token: null,
      phase: 'idle',
      attempt: 0,
      setToken: (token) => set({ token }),
      setPhase: (phase) => set({ phase }),
      setAttempt: (attempt) => set({ attempt }),
      clear: () => set({ token: null, phase: 'idle', attempt: 0 }),
    }),
    {
      name: 'cloudeclaw-connection',
      partialize: (s) => ({ token: s.token }),
    },
  ),
);
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): connectionStore with persisted token"
```

---

### Task 4.4 — `sessionStore` / `projectStore` / `uiStore` / `settingsStore`

**Files:**
- Create: `packages/web/src/stores/sessionStore.ts`
- Create: `packages/web/src/stores/sessionStore.test.ts`
- Create: `packages/web/src/stores/projectStore.ts`
- Create: `packages/web/src/stores/projectStore.test.ts`
- Create: `packages/web/src/stores/uiStore.ts`
- Create: `packages/web/src/stores/uiStore.test.ts`
- Create: `packages/web/src/stores/settingsStore.ts`
- Create: `packages/web/src/stores/settingsStore.test.ts`

- [ ] **Step 1: sessionStore test**

```typescript
// packages/web/src/stores/sessionStore.test.ts
import type { SessionNode } from '@cloudeclaw/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSessionStore } from './sessionStore.js';

const node = (id: string, parentId: string | null = null): SessionNode => ({
  id,
  parentId,
  projectId: 'p1',
  agentType: 'claude',
  cwd: '/tmp',
  status: 'running',
  reportMode: 'auto',
  createdAt: 0,
  title: id,
  spawnSource: 'manual-ui',
});

describe('sessionStore', () => {
  beforeEach(() => useSessionStore.getState().reset());

  it('tree.snapshot replaces all nodes', () => {
    useSessionStore
      .getState()
      .applyEvent({ kind: 'tree.snapshot', nodes: [node('a'), node('b')], projects: [] });
    expect(Object.keys(useSessionStore.getState().nodes).sort()).toEqual(['a', 'b']);
  });

  it('session.created adds a node', () => {
    useSessionStore.getState().applyEvent({ kind: 'session.created', node: node('a') });
    expect(useSessionStore.getState().nodes['a']).toBeDefined();
  });

  it('session.statusChanged updates status', () => {
    useSessionStore.getState().applyEvent({ kind: 'session.created', node: node('a') });
    useSessionStore
      .getState()
      .applyEvent({ kind: 'session.statusChanged', sessionId: 'a', status: 'idle' });
    expect(useSessionStore.getState().nodes['a']?.status).toBe('idle');
  });

  it('session.deleted removes a node', () => {
    useSessionStore.getState().applyEvent({ kind: 'session.created', node: node('a') });
    useSessionStore.getState().applyEvent({ kind: 'session.deleted', sessionId: 'a' });
    expect(useSessionStore.getState().nodes['a']).toBeUndefined();
  });
});
```

- [ ] **Step 2: Implement `sessionStore.ts`**

```typescript
import type { ServerEvent, SessionNode } from '@cloudeclaw/shared';
import { create } from 'zustand';

interface SessionState {
  nodes: Record<string, SessionNode>;
  selectedId: string | null;
  applyEvent: (event: ServerEvent) => void;
  setSelected: (id: string | null) => void;
  reset: () => void;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  nodes: {},
  selectedId: null,
  applyEvent: (event) => {
    switch (event.kind) {
      case 'tree.snapshot':
        set({ nodes: Object.fromEntries(event.nodes.map((n) => [n.id, n])) });
        return;
      case 'session.created':
        set((s) => ({ nodes: { ...s.nodes, [event.node.id]: event.node } }));
        return;
      case 'session.statusChanged': {
        const existing = get().nodes[event.sessionId];
        if (!existing) return;
        set((s) => ({
          nodes: {
            ...s.nodes,
            [event.sessionId]: {
              ...existing,
              status: event.status,
              exitCode: event.exitCode ?? existing.exitCode,
            },
          },
        }));
        return;
      }
      case 'session.deleted': {
        const next = { ...get().nodes };
        delete next[event.sessionId];
        set({ nodes: next });
        return;
      }
      default:
        return;
    }
  },
  setSelected: (id) => set({ selectedId: id }),
  reset: () => set({ nodes: {}, selectedId: null }),
}));
```

- [ ] **Step 3: projectStore test + impl**

`packages/web/src/stores/projectStore.test.ts`:

```typescript
import type { Project } from '@cloudeclaw/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useProjectStore } from './projectStore.js';

const project = (id: string): Project => ({
  id,
  name: `Project ${id}`,
  rootPath: `/p/${id}`,
  collapsed: false,
  createdAt: 0,
});

describe('projectStore', () => {
  beforeEach(() => useProjectStore.getState().reset());

  it('tree.snapshot populates list', () => {
    useProjectStore.getState().applyEvent({
      kind: 'tree.snapshot',
      nodes: [],
      projects: [project('p1'), project('p2')],
    });
    expect(useProjectStore.getState().list().length).toBe(2);
  });

  it('project.created appends', () => {
    useProjectStore.getState().applyEvent({ kind: 'project.created', project: project('p1') });
    expect(useProjectStore.getState().byId['p1']).toBeDefined();
  });

  it('project.deleted removes', () => {
    useProjectStore.getState().applyEvent({ kind: 'project.created', project: project('p1') });
    useProjectStore.getState().applyEvent({ kind: 'project.deleted', projectId: 'p1' });
    expect(useProjectStore.getState().byId['p1']).toBeUndefined();
  });
});
```

`packages/web/src/stores/projectStore.ts`:

```typescript
import type { Project, ServerEvent } from '@cloudeclaw/shared';
import { create } from 'zustand';

interface ProjectState {
  byId: Record<string, Project>;
  activeId: string | null;
  list: () => Project[];
  setActive: (id: string | null) => void;
  applyEvent: (event: ServerEvent) => void;
  reset: () => void;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  byId: {},
  activeId: null,
  list: () => Object.values(get().byId).sort((a, b) => a.createdAt - b.createdAt),
  setActive: (id) => set({ activeId: id }),
  applyEvent: (event) => {
    switch (event.kind) {
      case 'tree.snapshot':
        set({ byId: Object.fromEntries(event.projects.map((p) => [p.id, p])) });
        return;
      case 'project.created':
      case 'project.updated':
        set((s) => ({ byId: { ...s.byId, [event.project.id]: event.project } }));
        return;
      case 'project.deleted': {
        const next = { ...get().byId };
        delete next[event.projectId];
        set({ byId: next });
        return;
      }
      default:
        return;
    }
  },
  reset: () => set({ byId: {}, activeId: null }),
}));
```

- [ ] **Step 4: uiStore test + impl**

`packages/web/src/stores/uiStore.test.ts`:

```typescript
import { beforeEach, describe, expect, it } from 'vitest';
import { useUIStore } from './uiStore.js';

describe('uiStore', () => {
  beforeEach(() => useUIStore.getState().reset());

  it('pinSession adds to pinned list and sets focus', () => {
    useUIStore.getState().pinSession('a');
    expect(useUIStore.getState().pinnedSessionIds).toEqual(['a']);
    expect(useUIStore.getState().focusedSessionId).toBe('a');
  });

  it('unpinSession removes and refocuses to last remaining', () => {
    useUIStore.getState().pinSession('a');
    useUIStore.getState().pinSession('b');
    useUIStore.getState().unpinSession('b');
    expect(useUIStore.getState().pinnedSessionIds).toEqual(['a']);
    expect(useUIStore.getState().focusedSessionId).toBe('a');
  });

  it('toggleSidebar flips collapsed flag', () => {
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);
  });
});
```

`packages/web/src/stores/uiStore.ts`:

```typescript
import { create } from 'zustand';

interface UIState {
  pinnedSessionIds: string[];
  focusedSessionId: string | null;
  sidebarCollapsed: boolean;
  pinSession: (id: string, opts?: { focus?: boolean }) => void;
  unpinSession: (id: string) => void;
  setFocus: (id: string | null) => void;
  toggleSidebar: () => void;
  reset: () => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  pinnedSessionIds: [],
  focusedSessionId: null,
  sidebarCollapsed: false,
  pinSession: (id, opts = { focus: true }) => {
    const pinned = get().pinnedSessionIds;
    if (!pinned.includes(id)) {
      set({ pinnedSessionIds: [...pinned, id] });
    }
    if (opts.focus !== false) set({ focusedSessionId: id });
  },
  unpinSession: (id) => {
    const next = get().pinnedSessionIds.filter((x) => x !== id);
    const focusedNext = get().focusedSessionId === id ? (next[next.length - 1] ?? null) : get().focusedSessionId;
    set({ pinnedSessionIds: next, focusedSessionId: focusedNext });
  },
  setFocus: (id) => set({ focusedSessionId: id }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  reset: () =>
    set({ pinnedSessionIds: [], focusedSessionId: null, sidebarCollapsed: false }),
}));
```

- [ ] **Step 5: settingsStore test + impl**

`packages/web/src/stores/settingsStore.test.ts`:

```typescript
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from './settingsStore.js';

describe('settingsStore', () => {
  beforeEach(() => useSettingsStore.getState().reset());

  it('starts at DEFAULT_SETTINGS', () => {
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('settings.updated event replaces value', () => {
    useSettingsStore.getState().applyEvent({
      kind: 'settings.updated',
      settings: { ...DEFAULT_SETTINGS, backlog: { bytesPerSession: 1024 } },
    });
    expect(useSettingsStore.getState().settings.backlog.bytesPerSession).toBe(1024);
  });
});
```

`packages/web/src/stores/settingsStore.ts`:

```typescript
import { DEFAULT_SETTINGS, type ServerEvent, type Settings } from '@cloudeclaw/shared';
import { create } from 'zustand';

interface SettingsState {
  settings: Settings;
  applyEvent: (event: ServerEvent) => void;
  reset: () => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: DEFAULT_SETTINGS,
  applyEvent: (event) => {
    if (event.kind === 'settings.updated') set({ settings: event.settings });
  },
  reset: () => set({ settings: DEFAULT_SETTINGS }),
}));
```

- [ ] **Step 6: Run all store tests, expect pass**

```bash
pnpm --filter @cloudeclaw/web test
```

- [ ] **Step 7: Commit**

```bash
git add packages/web
git commit -m "feat(web): add session/project/ui/settings Zustand stores with WS event handlers"
```

---

### Task 4.5 — ConnectionGate component

**Files:**
- Create: `packages/web/src/components/ConnectionGate.tsx`
- Create: `packages/web/src/components/ConnectionGate.test.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/ConnectionGate.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConnectionStore } from '../stores/connectionStore.js';
import { ConnectionGate } from './ConnectionGate.js';

const fetchMock = vi.fn();

describe('ConnectionGate', () => {
  beforeEach(() => {
    useConnectionStore.getState().clear();
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows token input when no token saved', () => {
    render(
      <ConnectionGate apiBaseUrl="/api">
        <div>inside</div>
      </ConnectionGate>,
    );
    expect(screen.getByLabelText(/token/i)).toBeInTheDocument();
    expect(screen.queryByText('inside')).toBeNull();
  });

  it('on submit, calls /api/health then renders children', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok', uptimeMs: 1 }), { status: 200 }),
    );
    render(
      <ConnectionGate apiBaseUrl="/api">
        <div>inside</div>
      </ConnectionGate>,
    );
    fireEvent.change(screen.getByLabelText(/token/i), { target: { value: 'tk' } });
    fireEvent.click(screen.getByRole('button', { name: /connect/i }));
    await waitFor(() => expect(screen.getByText('inside')).toBeInTheDocument());
  });

  it('on 401, shows invalid token error', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
    render(
      <ConnectionGate apiBaseUrl="/api">
        <div>inside</div>
      </ConnectionGate>,
    );
    fireEvent.change(screen.getByLabelText(/token/i), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: /connect/i }));
    await waitFor(() => expect(screen.getByText(/invalid token/i)).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Run, expect fail**

- [ ] **Step 3: Implement `ConnectionGate.tsx`**

```typescript
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { RestClient } from '../services/restClient.js';
import { useConnectionStore } from '../stores/connectionStore.js';

interface Props {
  apiBaseUrl: string;
  children: ReactNode;
}

export function ConnectionGate({ apiBaseUrl, children }: Props): JSX.Element {
  const token = useConnectionStore((s) => s.token);
  const setToken = useConnectionStore((s) => s.setToken);
  const setPhase = useConnectionStore((s) => s.setPhase);
  const phase = useConnectionStore((s) => s.phase);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      setPhase('connecting');
      const client = new RestClient({ baseUrl: apiBaseUrl, token });
      try {
        await client.health();
        if (!cancelled) setPhase('open');
      } catch (e) {
        if (cancelled) return;
        setPhase('failed');
        if (e instanceof Error && e.message.includes('401')) {
          setError('Invalid token');
          setToken(null);
          setDraft(''); // §7.3 E2E asserts the input clears after a bad token
        } else {
          setError(e instanceof Error ? e.message : 'connection failed');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, apiBaseUrl, setPhase, setToken]);

  function onSubmit(e: FormEvent): void {
    e.preventDefault();
    setError(null);
    setToken(draft);
  }

  if (token && phase === 'open') return <>{children}</>;

  return (
    <div className="flex h-screen items-center justify-center bg-neutral-950">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-4 rounded-lg border border-neutral-800 bg-neutral-900 p-6"
      >
        <h1 className="text-xl font-semibold">Connect to CloudeClaw</h1>
        <label className="block text-sm">
          <span className="mb-1 block text-neutral-400">Token</span>
          <input
            type="password"
            aria-label="token"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-neutral-100"
            autoFocus
          />
        </label>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {phase === 'connecting' ? (
          <p className="text-sm text-neutral-400">Connecting…</p>
        ) : null}
        <button
          type="submit"
          disabled={!draft || phase === 'connecting'}
          className="w-full rounded bg-blue-600 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Connect
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): ConnectionGate with token input and /api/health validation"
```

---

### Task 4.6 — Layout component (placeholders + Toast)

**Files:**
- Create: `packages/web/src/components/Layout.tsx`
- Create: `packages/web/src/components/Toast.tsx`
- Create: `packages/web/src/components/Layout.test.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Layout.test.tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Layout } from './Layout.js';

describe('Layout', () => {
  it('renders sidebar and main area placeholders', () => {
    render(<Layout />);
    expect(screen.getByTestId('sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('main-area')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Implement `Layout.tsx`**

```typescript
import { Toast } from './Toast.js';

export function Layout(): JSX.Element {
  return (
    <div className="flex h-screen bg-neutral-950 text-neutral-100">
      <aside
        data-testid="sidebar"
        className="w-72 shrink-0 border-r border-neutral-800 p-4"
      >
        <p className="text-sm text-neutral-500">Sidebar (Group 5)</p>
      </aside>
      <main data-testid="main-area" className="flex-1 p-4">
        <p className="text-sm text-neutral-500">Main area (Group 5)</p>
      </main>
      <Toast />
    </div>
  );
}
```

- [ ] **Step 3: Implement `Toast.tsx`**

```typescript
import { useEffect, useState } from 'react';

interface ToastEntry {
  id: number;
  level: 'info' | 'warning' | 'error';
  message: string;
}

let nextId = 1;
const subscribers = new Set<(t: ToastEntry) => void>();

export function pushToast(level: ToastEntry['level'], message: string): void {
  const t = { id: nextId++, level, message };
  for (const fn of subscribers) fn(t);
}

export function Toast(): JSX.Element {
  const [items, setItems] = useState<ToastEntry[]>([]);

  useEffect(() => {
    const handler = (t: ToastEntry) => {
      setItems((prev) => [...prev, t]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, 5000);
    };
    subscribers.add(handler);
    return () => {
      subscribers.delete(handler);
    };
  }, []);

  if (items.length === 0) return <></>;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 flex flex-col gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          className={`rounded px-3 py-2 text-sm text-white shadow ${
            t.level === 'error'
              ? 'bg-red-600'
              : t.level === 'warning'
                ? 'bg-yellow-600'
                : 'bg-blue-600'
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): Layout shell with Sidebar/MainArea placeholders and Toast surface"
```

---

### Task 4.7 — Wire `App.tsx` and manual smoke test

**Files:**
- Modify: `packages/web/src/App.tsx`
- Modify: `packages/web/src/App.test.tsx` (replace placeholder test)

- [ ] **Step 1: Replace `App.tsx`**

```typescript
import { useEffect } from 'react';
import { ConnectionGate } from './components/ConnectionGate.js';
import { Layout } from './components/Layout.js';
import { pushToast } from './components/Toast.js';
import { WSClient } from './services/wsClient.js';
import { useConnectionStore } from './stores/connectionStore.js';
import { useProjectStore } from './stores/projectStore.js';
import { useSessionStore } from './stores/sessionStore.js';
import { useSettingsStore } from './stores/settingsStore.js';

const API_BASE_URL = '/api';
const WS_URL = (() => {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
})();

export function App(): JSX.Element {
  const token = useConnectionStore((s) => s.token);

  useEffect(() => {
    if (!token) return;
    const client = new WSClient({ url: WS_URL, token });
    const unsub = client.subscribe((event) => {
      useSessionStore.getState().applyEvent(event);
      useProjectStore.getState().applyEvent(event);
      useSettingsStore.getState().applyEvent(event);
      if (event.kind === 'toast') pushToast(event.level, event.message);
    });
    client.connect();
    return () => {
      unsub();
      client.disconnect();
    };
  }, [token]);

  return (
    <ConnectionGate apiBaseUrl={API_BASE_URL}>
      <Layout />
    </ConnectionGate>
  );
}
```

- [ ] **Step 2: Update `App.test.tsx`**

```typescript
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App.js';
import { useConnectionStore } from './stores/connectionStore.js';

describe('App', () => {
  it('renders the ConnectionGate when no token', () => {
    useConnectionStore.getState().clear();
    render(<App />);
    expect(screen.getByLabelText(/token/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run all web tests**

```bash
pnpm --filter @cloudeclaw/web test
```
Expected: all green.

- [ ] **Step 4: Manual smoke test (against running daemon)**

In one terminal:
```bash
CLOUDECLAW_TOKEN=devtoken pnpm dev
```

In a browser, open http://localhost:5173:
- ConnectionGate appears with token input.
- Enter `devtoken`, click Connect → empty Layout appears with `Sidebar (Group 5)` / `Main area (Group 5)` placeholders.
- Enter `wrong`, click Connect → `Invalid token` error displayed; token cleared.

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): wire App with ConnectionGate, WSClient, and store dispatch"
```

---

---

## Group 5a — Frontend components (sidebar + tree + terminal + grid)

> **Strategy:** Build the always-visible UI surface (sidebar tree + main pane grid). Group 5b layers modals and shortcuts on top.

**Maps to spec:** §8.2 (component tree), §8.3 (stores wiring), §8.4 (PaneGrid auto layouts), §8.5 (xterm.js integration), §11 (PTY-crashed banner).

**Done when:**
- Sidebar shows the project list (collapsible) and recursive session tree with agent type icons + status colour chips.
- Clicking a session pin/focuses it.
- PaneGrid renders 1/2/3/4/5+ panes with the correct auto layout.
- TerminalView mounts an xterm instance, attaches addons, displays incoming `stream.data` (replayed + live).
- Crashed sessions show a red banner above the terminal.
- `pnpm --filter @cloudeclaw/web test` is green.

### Task 5a.1 — agentIcons + Sidebar shell + Footer

**Files:**
- Create: `packages/web/src/utils/agentIcons.ts`
- Create: `packages/web/src/utils/agentIcons.test.ts`
- Create: `packages/web/src/components/Sidebar/Sidebar.tsx`
- Create: `packages/web/src/components/Sidebar/Footer.tsx`
- Modify: `packages/web/src/components/Layout.tsx` (use new Sidebar)

- [ ] **Step 1: agentIcons test + impl**

`packages/web/src/utils/agentIcons.test.ts`:

```typescript
import { describe, expect, it } from 'vitest';
import { agentIcon, agentLabel } from './agentIcons.js';

describe('agentIcons', () => {
  it('returns icon for known agentType', () => {
    expect(agentIcon('claude')).toBe('✦');
    expect(agentIcon('gemini')).toBe('✧');
  });
  it('falls back to generic for unknown', () => {
    expect(agentIcon('mystery' as never)).toBe('•');
  });
  it('agentLabel maps to display string', () => {
    expect(agentLabel('claude')).toBe('Claude');
  });
});
```

`packages/web/src/utils/agentIcons.ts`:

```typescript
import type { AgentType } from '@cloudeclaw/shared';

const ICONS: Record<AgentType, string> = {
  claude: '✦',
  gemini: '✧',
};

const LABELS: Record<AgentType, string> = {
  claude: 'Claude',
  gemini: 'Gemini',
};

export function agentIcon(type: AgentType | string): string {
  return ICONS[type as AgentType] ?? '•';
}

export function agentLabel(type: AgentType | string): string {
  return LABELS[type as AgentType] ?? type;
}
```

- [ ] **Step 2: Sidebar test**

`packages/web/src/components/Sidebar/Sidebar.test.tsx`:

```typescript
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sidebar } from './Sidebar.js';

describe('Sidebar', () => {
  it('renders empty state when no projects', () => {
    render(<Sidebar />);
    expect(screen.getByText(/no projects yet/i)).toBeInTheDocument();
  });

  it('renders Settings and Storage buttons', () => {
    render(<Sidebar />);
    expect(screen.getByRole('button', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /storage/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Implement `Sidebar.tsx`**

```typescript
import { useProjectStore } from '../../stores/projectStore.js';
import { Footer } from './Footer.js';

export function Sidebar(): JSX.Element {
  const projects = useProjectStore((s) => s.list());

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-neutral-800">
      <div className="flex-1 overflow-y-auto p-3">
        {projects.length === 0 ? (
          <p className="text-sm text-neutral-500">No projects yet.</p>
        ) : (
          <ul className="space-y-2" data-testid="project-list">
            {/* ProjectGroup renders here in 5a.2 */}
          </ul>
        )}
      </div>
      <Footer />
    </aside>
  );
}
```

- [ ] **Step 4: Implement `Footer.tsx`**

```typescript
interface FooterProps {
  onSettings?: () => void;
  onStorage?: () => void;
}

export function Footer({ onSettings, onStorage }: FooterProps = {}): JSX.Element {
  return (
    <div className="flex gap-2 border-t border-neutral-800 p-3">
      <button
        type="button"
        onClick={onSettings}
        className="flex-1 rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
      >
        Settings
      </button>
      <button
        type="button"
        onClick={onStorage}
        className="flex-1 rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800"
      >
        Storage
      </button>
    </div>
  );
}
```

- [ ] **Step 5: Update `Layout.tsx` to use new Sidebar**

```typescript
import { MainAreaPlaceholder } from './MainArea/MainAreaPlaceholder.js';
import { Sidebar } from './Sidebar/Sidebar.js';
import { Toast } from './Toast.js';

export function Layout(): JSX.Element {
  return (
    <div className="flex h-screen bg-neutral-950 text-neutral-100">
      <Sidebar />
      <main data-testid="main-area" className="flex-1 p-4">
        <MainAreaPlaceholder />
      </main>
      <Toast />
    </div>
  );
}
```

(Create `packages/web/src/components/MainArea/MainAreaPlaceholder.tsx` returning `<p className="text-sm text-neutral-500">Pane grid (5a.5)</p>`. It will be replaced by `MainArea` proper in task 5a.5.)

- [ ] **Step 6: Run all web tests, expect pass**

- [ ] **Step 7: Commit**

```bash
git add packages/web
git commit -m "feat(web): agentIcons, Sidebar shell, Footer, MainArea placeholder"
```

---

### Task 5a.2 — ProjectGroup (collapsible)

**Files:**
- Create: `packages/web/src/components/Sidebar/ProjectGroup.tsx`
- Create: `packages/web/src/components/Sidebar/ProjectGroup.test.tsx`
- Modify: `packages/web/src/components/Sidebar/Sidebar.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Sidebar/ProjectGroup.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import type { Project } from '@cloudeclaw/shared';
import { describe, expect, it, vi } from 'vitest';
import { ProjectGroup } from './ProjectGroup.js';

const project: Project = {
  id: 'p1',
  name: 'Demo',
  rootPath: '/x',
  collapsed: false,
  createdAt: 0,
};

describe('ProjectGroup', () => {
  it('shows project name and root path', () => {
    render(<ProjectGroup project={project} childCount={3} onToggle={() => undefined} />);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByText('/x')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('clicking +/- calls onToggle', () => {
    const onToggle = vi.fn();
    render(<ProjectGroup project={project} childCount={0} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole('button', { name: /toggle/i }));
    expect(onToggle).toHaveBeenCalledWith('p1');
  });

  it('does not render children when collapsed=true', () => {
    render(
      <ProjectGroup project={{ ...project, collapsed: true }} childCount={1} onToggle={() => undefined}>
        <span data-testid="child">x</span>
      </ProjectGroup>,
    );
    expect(screen.queryByTestId('child')).toBeNull();
  });
});
```

- [ ] **Step 2: Implement `ProjectGroup.tsx`**

```typescript
import type { Project } from '@cloudeclaw/shared';
import type { ReactNode } from 'react';

interface Props {
  project: Project;
  childCount: number;
  onToggle: (projectId: string) => void;
  children?: ReactNode;
}

export function ProjectGroup({ project, childCount, onToggle, children }: Props): JSX.Element {
  return (
    <li className="rounded border border-neutral-800">
      <div className="flex items-center gap-2 px-2 py-1">
        <button
          type="button"
          aria-label="toggle"
          onClick={() => onToggle(project.id)}
          className="text-neutral-400 hover:text-neutral-200"
        >
          {project.collapsed ? '+' : '−'}
        </button>
        <div className="flex-1 min-w-0">
          <div className="truncate text-sm">{project.name}</div>
          <div className="truncate text-[10px] text-neutral-500">{project.rootPath}</div>
        </div>
        <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400">
          {childCount}
        </span>
      </div>
      {!project.collapsed && childCount > 0 ? (
        <ul className="border-t border-neutral-800 p-1">{children}</ul>
      ) : null}
    </li>
  );
}
```

- [ ] **Step 3: Wire into `Sidebar.tsx`**

Update `packages/web/src/components/Sidebar/Sidebar.tsx` to subscribe to `sessionStore` at the top (so children re-render on session adds), then map over projects:

```typescript
import { useProjectStore } from '../../stores/projectStore.js';
import { useSessionStore } from '../../stores/sessionStore.js';
import { Footer } from './Footer.js';
import { ProjectGroup } from './ProjectGroup.js';

export function Sidebar(): JSX.Element {
  const projects = useProjectStore((s) => s.list());
  const allNodes = useSessionStore((s) => s.nodes);
  const applyProjectEvent = useProjectStore((s) => s.applyEvent);

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-neutral-800">
      <div className="flex-1 overflow-y-auto p-3">
        {projects.length === 0 ? (
          <p className="text-sm text-neutral-500">No projects yet.</p>
        ) : (
          <ul className="space-y-2" data-testid="project-list">
            {projects.map((project) => {
              const sessionsForProject = Object.values(allNodes).filter(
                (n) => n.projectId === project.id && n.parentId === null,
              );
              return (
                <ProjectGroup
                  key={project.id}
                  project={project}
                  childCount={sessionsForProject.length}
                  onToggle={() =>
                    applyProjectEvent({
                      kind: 'project.updated',
                      project: { ...project, collapsed: !project.collapsed },
                    })
                  }
                >
                  {/* SessionNodeView wired in 5a.3 */}
                </ProjectGroup>
              );
            })}
          </ul>
        )}
      </div>
      <Footer />
    </aside>
  );
}
```

(Real wiring of `onToggle` to a daemon PATCH happens via REST client in Group 6.3; for now we mutate the store directly to make the UI responsive.)

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): ProjectGroup with +/- collapse and child count"
```

---

### Task 5a.3 — SessionNodeView (recursive tree)

**Files:**
- Create: `packages/web/src/components/Sidebar/SessionNodeView.tsx`
- Create: `packages/web/src/components/Sidebar/SessionNodeView.test.tsx`
- Modify: `packages/web/src/components/Sidebar/Sidebar.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Sidebar/SessionNodeView.test.tsx
import type { SessionNode } from '@cloudeclaw/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SessionNodeView } from './SessionNodeView.js';

const node = (overrides: Partial<SessionNode> = {}): SessionNode => ({
  id: 'a',
  parentId: null,
  projectId: 'p',
  agentType: 'claude',
  cwd: '/tmp',
  status: 'running',
  reportMode: 'auto',
  createdAt: 0,
  title: 'My session',
  spawnSource: 'manual-ui',
  ...overrides,
});

describe('SessionNodeView', () => {
  it('renders title, agent icon, status colour', () => {
    render(<SessionNodeView node={node()} childrenNodes={[]} onSelect={() => undefined} />);
    expect(screen.getByText('My session')).toBeInTheDocument();
    expect(screen.getByText('✦')).toBeInTheDocument(); // claude icon
    expect(screen.getByTestId('status-dot')).toHaveClass('bg-emerald-500'); // running = green
  });

  it('uses red dot for crashed', () => {
    render(<SessionNodeView node={node({ status: 'crashed' })} childrenNodes={[]} onSelect={() => undefined} />);
    expect(screen.getByTestId('status-dot')).toHaveClass('bg-red-500');
  });

  it('clicking row calls onSelect with id and meta-key flag', () => {
    const onSelect = vi.fn();
    render(<SessionNodeView node={node()} childrenNodes={[]} onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId('node-row'), { metaKey: true });
    expect(onSelect).toHaveBeenCalledWith('a', { withMeta: true });
  });

  it('renders nested children recursively', () => {
    const child = node({ id: 'b', parentId: 'a', title: 'Child' });
    render(<SessionNodeView node={node()} childrenNodes={[child]} onSelect={() => undefined} />);
    expect(screen.getByText('Child')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Implement `SessionNodeView.tsx`**

```typescript
import type { SessionNode, SessionStatus } from '@cloudeclaw/shared';
import { agentIcon } from '../../utils/agentIcons.js';

interface Props {
  node: SessionNode;
  childrenNodes: SessionNode[];
  onSelect: (id: string, opts: { withMeta: boolean }) => void;
  depth?: number;
}

const STATUS_COLOR: Record<SessionStatus, string> = {
  starting: 'bg-amber-500',
  running: 'bg-emerald-500',
  idle: 'bg-neutral-500',
  terminated: 'bg-neutral-600',
  crashed: 'bg-red-500',
};

export function SessionNodeView({ node, childrenNodes, onSelect, depth = 0 }: Props): JSX.Element {
  return (
    <li>
      <button
        type="button"
        data-testid="node-row"
        onClick={(e) => onSelect(node.id, { withMeta: e.metaKey || e.ctrlKey })}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-neutral-800"
      >
        <span
          data-testid="status-dot"
          className={`inline-block h-2 w-2 rounded-full ${STATUS_COLOR[node.status]}`}
        />
        <span className="text-neutral-400">{agentIcon(node.agentType)}</span>
        <span className="flex-1 truncate">{node.title}</span>
      </button>
      {childrenNodes.length > 0 ? (
        <ul>
          {childrenNodes.map((child) => (
            <SessionNodeView
              key={child.id}
              node={child}
              childrenNodes={[]}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
```

(For Phase 0, `childrenNodes` is computed by parent at one level; deep nesting can iterate by re-recursing from Sidebar. Group 6 may extract a `useSessionChildren(parentId)` hook.)

- [ ] **Step 3: Wire into Sidebar**

In `Sidebar.tsx`, inside `<ProjectGroup>`, render a recursive function over root sessions:

```typescript
// helper inside Sidebar.tsx
function renderTree(sessions: SessionNode[], allSessions: SessionNode[], onSelect: ...): JSX.Element {
  return (
    <>
      {sessions.map((s) => (
        <SessionNodeView
          key={s.id}
          node={s}
          childrenNodes={allSessions.filter((c) => c.parentId === s.id)}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}
```

Wire `onSelect` to call `uiStore.pinSession(id, { focus: !opts.withMeta })`.

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): SessionNodeView recursive tree node with status dot and agent icon"
```

---

### Task 5a.4 — useTerminal hook + TerminalView

**Files:**
- Create: `packages/web/src/hooks/useTerminal.ts`
- Create: `packages/web/src/components/MainArea/TerminalView.tsx`
- Create: `packages/web/src/components/MainArea/TerminalView.test.tsx`

- [ ] **Step 1: Failing test (xterm fully mocked; we only verify lifecycle)**

```typescript
// packages/web/src/components/MainArea/TerminalView.test.tsx
import { render, screen } from '@testing-library/react';
import type { SessionNode } from '@cloudeclaw/shared';
import { describe, expect, it, vi } from 'vitest';
import { TerminalView } from './TerminalView.js';

vi.mock('../../hooks/useTerminal.js', () => ({
  useTerminal: vi.fn(() => ({ containerRef: { current: null } })),
}));

const node = (status: SessionNode['status']): SessionNode => ({
  id: 's',
  parentId: null,
  projectId: 'p',
  agentType: 'claude',
  cwd: '/',
  status,
  reportMode: 'auto',
  createdAt: 0,
  title: 'T',
  spawnSource: 'manual-ui',
});

describe('TerminalView', () => {
  it('renders terminal container for running session', () => {
    render(<TerminalView node={node('running')} />);
    expect(screen.getByTestId('xterm-container')).toBeInTheDocument();
    expect(screen.queryByText(/crashed/i)).toBeNull();
  });

  it('shows red banner for crashed session', () => {
    render(<TerminalView node={{ ...node('crashed'), exitCode: 1 }} />);
    expect(screen.getByText(/crashed/i)).toBeInTheDocument();
    expect(screen.getByText(/exit 1/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Implement `useTerminal.ts`**

```typescript
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import 'xterm/css/xterm.css';
import { useEffect, useRef } from 'react';

export interface UseTerminalOpts {
  sessionId: string;
  /** Subscribes to incoming `stream.data` payloads (base64); returns unsubscribe. */
  subscribeStream: (sessionId: string, onData: (b64: string) => void) => () => void;
}

export function useTerminal({ sessionId, subscribeStream }: UseTerminalOpts): {
  containerRef: React.RefObject<HTMLDivElement>;
} {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      fontFamily: '"JetBrains Mono", monospace',
      fontSize: 14,
      theme: { background: '#0a0a0a', foreground: '#fafafa' },
      convertEol: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(containerRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const ro = new ResizeObserver(() => fit.fit());
    ro.observe(containerRef.current);

    const unsub = subscribeStream(sessionId, (b64) => {
      const bytes = atob(b64);
      term.write(bytes);
    });

    return () => {
      unsub();
      ro.disconnect();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [sessionId, subscribeStream]);

  return { containerRef };
}
```

- [ ] **Step 3: Implement `TerminalView.tsx`**

```typescript
import type { SessionNode } from '@cloudeclaw/shared';
import { useTerminal } from '../../hooks/useTerminal.js';

interface Props {
  node: SessionNode;
  /** Dependency injection for tests; default subscribes via global wsClient (wired in Group 6). */
  subscribeStream?: (sessionId: string, onData: (b64: string) => void) => () => void;
}

const NOOP_SUBSCRIBE = (_id: string, _onData: (b64: string) => void) => () => undefined;

export function TerminalView({ node, subscribeStream = NOOP_SUBSCRIBE }: Props): JSX.Element {
  const { containerRef } = useTerminal({
    sessionId: node.id,
    subscribeStream,
  });
  const crashed = node.status === 'crashed';

  return (
    <div className="flex h-full flex-col">
      {crashed ? (
        <div className="border-b border-red-500/40 bg-red-950/40 px-3 py-1 text-xs text-red-300">
          Crashed (exit {node.exitCode ?? '?'})
        </div>
      ) : null}
      <div data-testid="xterm-container" ref={containerRef} className="flex-1" />
    </div>
  );
}
```

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): useTerminal hook and TerminalView with crash banner"
```

---

### Task 5a.5 — Pane + PaneGrid (auto layout)

**Files:**
- Create: `packages/web/src/components/MainArea/Pane.tsx`
- Create: `packages/web/src/components/MainArea/PaneGrid.tsx`
- Create: `packages/web/src/components/MainArea/PaneGrid.test.tsx`
- Modify: `packages/web/src/components/Layout.tsx` (use PaneGrid instead of placeholder)

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/MainArea/PaneGrid.test.tsx
import type { SessionNode } from '@cloudeclaw/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PaneGrid } from './PaneGrid.js';

const node = (id: string): SessionNode => ({
  id,
  parentId: null,
  projectId: 'p',
  agentType: 'claude',
  cwd: '/',
  status: 'running',
  reportMode: 'auto',
  createdAt: 0,
  title: id,
  spawnSource: 'manual-ui',
});

describe('PaneGrid', () => {
  it('renders empty state with no panes', () => {
    render(<PaneGrid nodes={[]} focusedId={null} />);
    expect(screen.getByText(/pin a session/i)).toBeInTheDocument();
  });

  it('layout="full" for 1 pane', () => {
    render(<PaneGrid nodes={[node('a')]} focusedId="a" />);
    expect(screen.getByTestId('pane-grid')).toHaveAttribute('data-layout', 'full');
  });

  it('layout="halves" for 2 panes', () => {
    render(<PaneGrid nodes={[node('a'), node('b')]} focusedId="a" />);
    expect(screen.getByTestId('pane-grid')).toHaveAttribute('data-layout', 'halves');
  });

  it('layout="2plus1" for 3 panes', () => {
    render(<PaneGrid nodes={[node('a'), node('b'), node('c')]} focusedId="a" />);
    expect(screen.getByTestId('pane-grid')).toHaveAttribute('data-layout', '2plus1');
  });

  it('layout="quad" for 4', () => {
    render(<PaneGrid nodes={[node('a'), node('b'), node('c'), node('d')]} focusedId="a" />);
    expect(screen.getByTestId('pane-grid')).toHaveAttribute('data-layout', 'quad');
  });

  it('layout="scroll" for 5+', () => {
    render(
      <PaneGrid
        nodes={[node('a'), node('b'), node('c'), node('d'), node('e')]}
        focusedId="a"
      />,
    );
    expect(screen.getByTestId('pane-grid')).toHaveAttribute('data-layout', 'scroll');
  });
});
```

- [ ] **Step 2: Implement `Pane.tsx`**

```typescript
import type { SessionNode } from '@cloudeclaw/shared';
import { agentIcon } from '../../utils/agentIcons.js';
import { TerminalView } from './TerminalView.js';

interface Props {
  node: SessionNode;
  focused: boolean;
  onFocus: (id: string) => void;
  onUnpin: (id: string) => void;
  subscribeStream?: (sessionId: string, onData: (b64: string) => void) => () => void;
}

export function Pane({ node, focused, onFocus, onUnpin, subscribeStream }: Props): JSX.Element {
  return (
    <div
      onClick={() => onFocus(node.id)}
      className={`flex h-full flex-col overflow-hidden rounded border ${
        focused ? 'border-blue-500' : 'border-neutral-800'
      }`}
    >
      <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-900 px-2 py-1 text-xs">
        <span className="flex items-center gap-2 truncate">
          <span className="text-neutral-400">{agentIcon(node.agentType)}</span>
          <span className="truncate">{node.title}</span>
          <span className="text-neutral-500">{node.status}</span>
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onUnpin(node.id);
          }}
          aria-label="unpin"
          className="text-neutral-500 hover:text-neutral-200"
        >
          ✕
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        <TerminalView node={node} subscribeStream={subscribeStream} />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Implement `PaneGrid.tsx`**

```typescript
import type { SessionNode } from '@cloudeclaw/shared';
import { useUIStore } from '../../stores/uiStore.js';
import { Pane } from './Pane.js';

interface Props {
  nodes: SessionNode[];
  focusedId: string | null;
  subscribeStream?: (sessionId: string, onData: (b64: string) => void) => () => void;
}

type Layout = 'empty' | 'full' | 'halves' | '2plus1' | 'quad' | 'scroll';

function pickLayout(count: number): Layout {
  if (count === 0) return 'empty';
  if (count === 1) return 'full';
  if (count === 2) return 'halves';
  if (count === 3) return '2plus1';
  if (count === 4) return 'quad';
  return 'scroll';
}

const CLASSES: Record<Layout, string> = {
  empty: 'flex h-full items-center justify-center',
  full: 'h-full',
  halves: 'grid h-full grid-cols-2 gap-2',
  '2plus1': 'grid h-full grid-cols-2 grid-rows-2 gap-2',
  quad: 'grid h-full grid-cols-2 grid-rows-2 gap-2',
  scroll: 'flex h-full flex-col gap-2 overflow-y-auto',
};

export function PaneGrid({ nodes, focusedId, subscribeStream }: Props): JSX.Element {
  const layout = pickLayout(nodes.length);
  const setFocus = useUIStore((s) => s.setFocus);
  const unpin = useUIStore((s) => s.unpinSession);

  if (layout === 'empty') {
    return (
      <div data-testid="pane-grid" data-layout={layout} className={CLASSES[layout]}>
        <p className="text-sm text-neutral-500">Pin a session from the sidebar to view it here.</p>
      </div>
    );
  }

  return (
    <div data-testid="pane-grid" data-layout={layout} className={CLASSES[layout]}>
      {nodes.map((node, idx) => {
        // 2plus1: first pane spans rows 1–2 of column 1
        const className = layout === '2plus1' && idx === 0 ? 'row-span-2' : '';
        const minHeight = layout === 'scroll' ? 'min-h-[280px]' : '';
        return (
          <div key={node.id} className={`${className} ${minHeight}`.trim()}>
            <Pane
              node={node}
              focused={focusedId === node.id}
              onFocus={setFocus}
              onUnpin={unpin}
              subscribeStream={subscribeStream}
            />
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 4: Update `Layout.tsx` to use PaneGrid**

```typescript
import { useSessionStore } from '../stores/sessionStore.js';
import { useUIStore } from '../stores/uiStore.js';
import { PaneGrid } from './MainArea/PaneGrid.js';
import { Sidebar } from './Sidebar/Sidebar.js';
import { Toast } from './Toast.js';

export function Layout(): JSX.Element {
  const pinnedIds = useUIStore((s) => s.pinnedSessionIds);
  const focusedId = useUIStore((s) => s.focusedSessionId);
  const nodes = useSessionStore((s) => s.nodes);
  const pinnedNodes = pinnedIds.map((id) => nodes[id]).filter((n): n is NonNullable<typeof n> => Boolean(n));
  return (
    <div className="flex h-screen bg-neutral-950 text-neutral-100">
      <Sidebar />
      <main data-testid="main-area" className="flex-1 p-2">
        <PaneGrid nodes={pinnedNodes} focusedId={focusedId} />
      </main>
      <Toast />
    </div>
  );
}
```

(Delete `MainAreaPlaceholder.tsx` from 5a.1.)

- [ ] **Step 5: Run all web tests, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/web
git commit -m "feat(web): PaneGrid with auto layout (1/2/3/4/5+) and Pane wrapper"
```

---

---

## Group 5b — Frontend modals, overlays, and shortcuts

> **Strategy:** Add the four spec'd modals, two keyboard overlays (⌘P session picker, ⌘⇧P command palette), and wire the seven keyboard shortcuts. Modal lifecycle is managed by a slice on `uiStore`.

**Maps to spec:** §8.2 (Modals subtree), §8.6 (7 shortcuts), §11 (Spawn fail UI in SpawnModal).

**Done when:**
- ⌘K opens SpawnModal; submit creates a session via REST.
- ⌘, opens SettingsModal; submit persists via PATCH /api/settings.
- ⌘B toggles sidebar collapse.
- ⌘W unpins focused pane.
- ⌘P opens SessionPicker; arrow keys + Enter focuses a pinned/added session.
- ⌘⇧P opens CommandPalette; Enter executes the selected command.
- Footer Storage button opens StorageManagerModal; rows show bytes; delete works.
- Right-clicking (or context-menu button) on a session offers Kill; opens KillCascadeConfirm; submit deletes via REST.
- All web tests green.

### Task 5b.1 — Modal slice on uiStore + ModalShell + SpawnModal

**Files:**
- Modify: `packages/web/src/stores/uiStore.ts`
- Modify: `packages/web/src/stores/uiStore.test.ts` (add modal cases)
- Create: `packages/web/src/components/Modals/ModalShell.tsx`
- Create: `packages/web/src/components/Modals/SpawnModal.tsx`
- Create: `packages/web/src/components/Modals/SpawnModal.test.tsx`

- [ ] **Step 1: Extend uiStore with modal slice**

Update `packages/web/src/stores/uiStore.ts`:

```typescript
import { create } from 'zustand';

export type ModalKind =
  | 'spawn'
  | 'settings'
  | 'storage'
  | 'kill-cascade'
  | 'session-picker'
  | 'command-palette';

interface UIState {
  pinnedSessionIds: string[];
  focusedSessionId: string | null;
  sidebarCollapsed: boolean;
  openModal: ModalKind | null;
  modalPayload: { sessionId?: string } | null;

  pinSession: (id: string, opts?: { focus?: boolean }) => void;
  unpinSession: (id: string) => void;
  setFocus: (id: string | null) => void;
  toggleSidebar: () => void;
  showModal: (kind: ModalKind, payload?: { sessionId?: string }) => void;
  closeModal: () => void;
  reset: () => void;
}

export const useUIStore = create<UIState>((set, get) => ({
  pinnedSessionIds: [],
  focusedSessionId: null,
  sidebarCollapsed: false,
  openModal: null,
  modalPayload: null,

  pinSession: (id, opts = { focus: true }) => {
    const pinned = get().pinnedSessionIds;
    if (!pinned.includes(id)) set({ pinnedSessionIds: [...pinned, id] });
    if (opts.focus !== false) set({ focusedSessionId: id });
  },
  unpinSession: (id) => {
    const next = get().pinnedSessionIds.filter((x) => x !== id);
    const focusedNext =
      get().focusedSessionId === id ? (next[next.length - 1] ?? null) : get().focusedSessionId;
    set({ pinnedSessionIds: next, focusedSessionId: focusedNext });
  },
  setFocus: (id) => set({ focusedSessionId: id }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  showModal: (kind, payload) => set({ openModal: kind, modalPayload: payload ?? null }),
  closeModal: () => set({ openModal: null, modalPayload: null }),
  reset: () =>
    set({
      pinnedSessionIds: [],
      focusedSessionId: null,
      sidebarCollapsed: false,
      openModal: null,
      modalPayload: null,
    }),
}));
```

(This replaces the `uiStore.ts` from §4.4 entirely — fields and methods accumulated.)

Append a test:

```typescript
it('showModal sets open state with payload; closeModal clears', () => {
  useUIStore.getState().showModal('kill-cascade', { sessionId: 'a' });
  expect(useUIStore.getState().openModal).toBe('kill-cascade');
  expect(useUIStore.getState().modalPayload?.sessionId).toBe('a');
  useUIStore.getState().closeModal();
  expect(useUIStore.getState().openModal).toBeNull();
});
```

- [ ] **Step 2: Implement `ModalShell.tsx`**

```typescript
import { type ReactNode, useEffect } from 'react';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export function ModalShell({ title, onClose, children }: Props): JSX.Element {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
        className="w-full max-w-lg rounded-lg border border-neutral-800 bg-neutral-900 p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" aria-label="close" onClick={onClose} className="text-neutral-400 hover:text-neutral-100">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: SpawnModal failing test**

```typescript
// packages/web/src/components/Modals/SpawnModal.test.tsx
import type { Project } from '@cloudeclaw/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectStore } from '../../stores/projectStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { SpawnModal } from './SpawnModal.js';

const project: Project = { id: 'p1', name: 'Demo', rootPath: '/demo', collapsed: false, createdAt: 0 };

const fakeClient = {
  createSession: vi.fn(),
};

describe('SpawnModal', () => {
  beforeEach(() => {
    useUIStore.getState().reset();
    useProjectStore.getState().reset();
    useProjectStore.getState().applyEvent({ kind: 'tree.snapshot', nodes: [], projects: [project] });
    useUIStore.getState().showModal('spawn');
    fakeClient.createSession.mockReset();
  });
  afterEach(() => useUIStore.getState().reset());

  it('renders nothing when modal not open', () => {
    useUIStore.getState().closeModal();
    const { container } = render(<SpawnModal client={fakeClient as never} />);
    expect(container.firstChild).toBeNull();
  });

  it('submits createSession with form values', async () => {
    fakeClient.createSession.mockResolvedValue({ sessionId: 'new' });
    render(<SpawnModal client={fakeClient as never} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/cwd/i), { target: { value: '/work' } });
    fireEvent.click(screen.getByRole('button', { name: /spawn/i }));
    await waitFor(() => {
      expect(fakeClient.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ agentType: 'claude', projectId: 'p1', cwd: '/work', reportMode: 'auto' }),
      );
    });
    expect(useUIStore.getState().openModal).toBeNull();
  });

  it('shows inline error on rejection', async () => {
    fakeClient.createSession.mockRejectedValue(new Error('HTTP 422 cwd does not exist'));
    render(<SpawnModal client={fakeClient as never} />);
    fireEvent.change(screen.getByLabelText(/cwd/i), { target: { value: '/missing' } });
    fireEvent.click(screen.getByRole('button', { name: /spawn/i }));
    await waitFor(() => {
      expect(screen.getByText(/cwd does not exist/i)).toBeInTheDocument();
    });
    expect(useUIStore.getState().openModal).toBe('spawn'); // still open
  });
});
```

- [ ] **Step 4: Implement `SpawnModal.tsx`**

```typescript
import type { AgentType } from '@cloudeclaw/shared';
import { type FormEvent, useState } from 'react';
import type { RestClient } from '../../services/restClient.js';
import { useProjectStore } from '../../stores/projectStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { ModalShell } from './ModalShell.js';

const AVAILABLE_AGENT_TYPES: AgentType[] = ['claude']; // Phase 0.5 adds 'gemini'

interface Props {
  client: Pick<RestClient, 'createSession'>;
}

export function SpawnModal({ client }: Props): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'spawn');
  const close = useUIStore((s) => s.closeModal);
  const projects = useProjectStore((s) => s.list());

  const [agentType, setAgentType] = useState<AgentType>('claude');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [cwd, setCwd] = useState(projects[0]?.rootPath ?? '');
  const [reportMode, setReportMode] = useState<'auto' | 'manual'>('auto');
  const [title, setTitle] = useState('');
  const [initialPrompt, setInitialPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await client.createSession({
        agentType,
        projectId,
        cwd,
        reportMode,
        title: title || undefined,
        initialPrompt: initialPrompt || undefined,
      });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'spawn failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title="Spawn Session" onClose={close}>
      <form onSubmit={onSubmit} className="space-y-3 text-sm">
        <Field label="Agent">
          <select
            value={agentType}
            onChange={(e) => setAgentType(e.target.value as AgentType)}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          >
            {AVAILABLE_AGENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Project">
          <select
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              const p = projects.find((p) => p.id === e.target.value);
              if (p) setCwd(p.rootPath);
            }}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="cwd">
          <input
            aria-label="cwd"
            value={cwd}
            onChange={(e) => setCwd(e.target.value)}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          />
        </Field>

        <Field label="Title (optional)">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          />
        </Field>

        <Field label="Initial prompt (optional)">
          <textarea
            value={initialPrompt}
            onChange={(e) => setInitialPrompt(e.target.value)}
            rows={3}
            className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
          />
        </Field>

        <Field label="Report mode">
          <div className="flex gap-3">
            {(['auto', 'manual'] as const).map((m) => (
              <label key={m} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="reportMode"
                  value={m}
                  checked={reportMode === m}
                  onChange={() => setReportMode(m)}
                />
                {m}
              </label>
            ))}
          </div>
        </Field>

        {error ? <p className="text-red-400">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={close} className="rounded border border-neutral-700 px-3 py-1">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !projectId || !cwd}
            className="rounded bg-blue-600 px-3 py-1 text-white disabled:opacity-50"
          >
            {submitting ? 'Spawning…' : 'Spawn'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <label className="block">
      <span className="mb-1 block text-neutral-400">{label}</span>
      {children}
    </label>
  );
}
```

- [ ] **Step 5: Run tests, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/web
git commit -m "feat(web): modal slice on uiStore + ModalShell + SpawnModal"
```

---

### Task 5b.2 — SettingsModal

**Files:**
- Create: `packages/web/src/components/Modals/SettingsModal.tsx`
- Create: `packages/web/src/components/Modals/SettingsModal.test.tsx`

- [ ] **Step 1: Failing test (sketch)**

```typescript
// packages/web/src/components/Modals/SettingsModal.test.tsx
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../../stores/settingsStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { SettingsModal } from './SettingsModal.js';

const fakeClient = { patchSettings: vi.fn() };

describe('SettingsModal', () => {
  beforeEach(() => {
    useUIStore.getState().reset();
    useSettingsStore.getState().reset();
    useUIStore.getState().showModal('settings');
    fakeClient.patchSettings.mockReset();
  });

  it('shows current settings as numeric inputs', () => {
    render(<SettingsModal client={fakeClient as never} />);
    expect(screen.getByLabelText(/bytes per session/i)).toHaveValue(
      DEFAULT_SETTINGS.backlog.bytesPerSession,
    );
    expect(screen.getByLabelText(/gzip after minutes/i)).toHaveValue(
      DEFAULT_SETTINGS.compression.gzipAfterMinutes,
    );
  });

  it('submits patched values via PATCH', async () => {
    fakeClient.patchSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
    render(<SettingsModal client={fakeClient as never} />);
    fireEvent.change(screen.getByLabelText(/bytes per session/i), { target: { value: '8192' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(fakeClient.patchSettings).toHaveBeenCalledWith(
        expect.objectContaining({ backlog: { bytesPerSession: 8192 } }),
      ),
    );
  });
});
```

- [ ] **Step 2: Implement `SettingsModal.tsx`**

```typescript
import { type FormEvent, useState } from 'react';
import type { RestClient } from '../../services/restClient.js';
import { useSettingsStore } from '../../stores/settingsStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { ModalShell } from './ModalShell.js';

interface Props {
  client: Pick<RestClient, 'patchSettings'>;
}

export function SettingsModal({ client }: Props): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'settings');
  const close = useUIStore((s) => s.closeModal);
  const current = useSettingsStore((s) => s.settings);

  const [backlog, setBacklog] = useState(current.backlog.bytesPerSession);
  const [maxAgeDays, setMaxAgeDays] = useState(current.autoCleanup.maxAgeDays);
  const [maxTotalSizeMb, setMaxTotalSizeMb] = useState(current.autoCleanup.maxTotalSizeMb);
  const [streamLogMaxMb, setStreamLogMaxMb] = useState(current.autoCleanup.streamLogMaxMb);
  const [autoCleanupEnabled, setAutoCleanupEnabled] = useState(current.autoCleanup.enabled);
  const [gzipAfterMinutes, setGzipAfterMinutes] = useState(current.compression.gzipAfterMinutes);
  const [compressionEnabled, setCompressionEnabled] = useState(current.compression.enabled);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await client.patchSettings({
        backlog: { bytesPerSession: backlog },
        autoCleanup: {
          enabled: autoCleanupEnabled,
          maxAgeDays,
          maxTotalSizeMb,
          streamLogMaxMb,
        },
        compression: { enabled: compressionEnabled, gzipAfterMinutes },
      });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'save failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title="Settings" onClose={close}>
      <form onSubmit={onSubmit} className="space-y-4 text-sm">
        <Section title="Backlog">
          <NumberField label="Bytes per session" value={backlog} onChange={setBacklog} min={1024} />
        </Section>

        <Section title="Auto cleanup">
          <Checkbox label="Enabled" checked={autoCleanupEnabled} onChange={setAutoCleanupEnabled} />
          <NumberField label="Max age (days)" value={maxAgeDays} onChange={setMaxAgeDays} min={1} />
          <NumberField label="Max total size (MB)" value={maxTotalSizeMb} onChange={setMaxTotalSizeMb} min={1} />
          <NumberField label="Per-stream log max (MB)" value={streamLogMaxMb} onChange={setStreamLogMaxMb} min={1} />
        </Section>

        <Section title="Compression">
          <Checkbox label="Enabled" checked={compressionEnabled} onChange={setCompressionEnabled} />
          <NumberField label="Gzip after (minutes)" value={gzipAfterMinutes} onChange={setGzipAfterMinutes} min={1} />
        </Section>

        <Section title="Agents">
          {/* Spec §10.1 #20: agent 區塊預留. Phase 0 only ships Claude with no per-agent
              settings; Phase 0.5+ will populate this fieldset (e.g. Gemini API key, idle
              threshold per agent, etc.). */}
          <p className="text-xs text-neutral-500">
            Per-agent settings will appear here as more adapters are added.
          </p>
        </Section>

        {error ? <p className="text-red-400">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={close} className="rounded border border-neutral-700 px-3 py-1">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded bg-blue-600 px-3 py-1 text-white disabled:opacity-50"
          >
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <fieldset className="space-y-2 rounded border border-neutral-800 p-3">
      <legend className="px-1 text-xs uppercase text-neutral-500">{title}</legend>
      {children}
    </fieldset>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
}): JSX.Element {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-neutral-300">{label}</span>
      <input
        aria-label={label}
        type="number"
        value={value}
        min={min}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-32 rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-right"
      />
    </label>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (b: boolean) => void;
}): JSX.Element {
  return (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
```

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/web
git commit -m "feat(web): SettingsModal with numeric inputs (D22)"
```

---

### Task 5b.3 — StorageManagerModal

**Files:**
- Create: `packages/web/src/components/Modals/StorageManagerModal.tsx`
- Create: `packages/web/src/components/Modals/StorageManagerModal.test.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Modals/StorageManagerModal.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '../../stores/uiStore.js';
import { StorageManagerModal } from './StorageManagerModal.js';

const fakeClient = {
  listStorage: vi.fn(),
  deleteStorageSession: vi.fn(),
};

describe('StorageManagerModal', () => {
  beforeEach(() => {
    useUIStore.getState().reset();
    useUIStore.getState().showModal('storage');
    fakeClient.listStorage.mockReset();
    fakeClient.deleteStorageSession.mockReset();
  });

  it('lists sessions with sizes', async () => {
    fakeClient.listStorage.mockResolvedValue({
      entries: [
        { sessionId: 'a', projectId: 'p', bytes: 2048, createdAt: 0, status: 'terminated' },
        { sessionId: 'b', projectId: 'p', bytes: 1024 * 1024, createdAt: 0, status: 'terminated' },
      ],
    });
    render(<StorageManagerModal client={fakeClient as never} />);
    expect(await screen.findByText('a')).toBeInTheDocument();
    expect(screen.getByText(/2.0 KB/)).toBeInTheDocument();
    expect(screen.getByText(/1.0 MB/)).toBeInTheDocument();
  });

  it('delete row calls deleteStorageSession', async () => {
    fakeClient.listStorage
      .mockResolvedValueOnce({
        entries: [{ sessionId: 'a', projectId: 'p', bytes: 2048, createdAt: 0, status: 'terminated' }],
      })
      .mockResolvedValueOnce({ entries: [] });
    fakeClient.deleteStorageSession.mockResolvedValue(undefined);
    render(<StorageManagerModal client={fakeClient as never} />);
    await screen.findByText('a');
    fireEvent.click(screen.getByRole('button', { name: /delete a/i }));
    await waitFor(() => expect(fakeClient.deleteStorageSession).toHaveBeenCalledWith('a'));
  });
});
```

- [ ] **Step 2: Implement `StorageManagerModal.tsx`**

```typescript
import type { ListStorageSessionsResponse } from '@cloudeclaw/shared';
import { useEffect, useState } from 'react';
import type { RestClient } from '../../services/restClient.js';
import { useUIStore } from '../../stores/uiStore.js';
import { ModalShell } from './ModalShell.js';

interface Props {
  client: Pick<RestClient, 'listStorage' | 'deleteStorageSession'>;
}

export function StorageManagerModal({ client }: Props): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'storage');
  const close = useUIStore((s) => s.closeModal);
  const [data, setData] = useState<ListStorageSessionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh(): Promise<void> {
    try {
      const next = await client.listStorage();
      setData(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'load failed');
    }
  }

  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  if (!open) return null;

  async function onDelete(id: string): Promise<void> {
    try {
      await client.deleteStorageSession(id);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'delete failed');
    }
  }

  return (
    <ModalShell title="Storage" onClose={close}>
      {error ? <p className="text-red-400">{error}</p> : null}
      <div className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr>
              <th className="py-1">Session</th>
              <th>Status</th>
              <th className="text-right">Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.entries.map((e) => (
              <tr key={e.sessionId} className="border-t border-neutral-800">
                <td className="py-1 font-mono text-xs">{e.sessionId}</td>
                <td>{e.status}</td>
                <td className="text-right">{formatBytes(e.bytes)}</td>
                <td className="text-right">
                  <button
                    type="button"
                    aria-label={`delete ${e.sessionId}`}
                    onClick={() => void onDelete(e.sessionId)}
                    className="rounded border border-red-700 px-2 py-0.5 text-xs text-red-300 hover:bg-red-900/30"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.entries.length === 0 ? (
          <p className="py-3 text-center text-sm text-neutral-500">No sessions stored.</p>
        ) : null}
      </div>
    </ModalShell>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
```

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/web
git commit -m "feat(web): StorageManagerModal lists sessions and supports manual delete"
```

---

### Task 5b.4 — KillCascadeConfirm

**Files:**
- Create: `packages/web/src/components/Modals/KillCascadeConfirm.tsx`
- Create: `packages/web/src/components/Modals/KillCascadeConfirm.test.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Modals/KillCascadeConfirm.test.tsx
import type { SessionNode } from '@cloudeclaw/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionStore } from '../../stores/sessionStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { KillCascadeConfirm } from './KillCascadeConfirm.js';

const fakeClient = { deleteSession: vi.fn() };

const node = (id: string, parentId: string | null = null): SessionNode => ({
  id, parentId, projectId: 'p', agentType: 'claude', cwd: '/', status: 'running',
  reportMode: 'auto', createdAt: 0, title: id, spawnSource: 'manual-ui',
});

describe('KillCascadeConfirm', () => {
  beforeEach(() => {
    useUIStore.getState().reset();
    useSessionStore.getState().reset();
    useSessionStore.getState().applyEvent({
      kind: 'tree.snapshot',
      nodes: [node('a'), node('b', 'a'), node('c', 'b')],
      projects: [],
    });
    useUIStore.getState().showModal('kill-cascade', { sessionId: 'a' });
    fakeClient.deleteSession.mockReset();
  });

  it('shows descendant count', () => {
    render(<KillCascadeConfirm client={fakeClient as never} />);
    expect(screen.getByText(/2 descendant/i)).toBeInTheDocument();
  });

  it('confirm calls deleteSession and closes modal', async () => {
    fakeClient.deleteSession.mockResolvedValue(undefined);
    render(<KillCascadeConfirm client={fakeClient as never} />);
    fireEvent.click(screen.getByRole('button', { name: /kill/i }));
    await waitFor(() => expect(fakeClient.deleteSession).toHaveBeenCalledWith('a'));
    expect(useUIStore.getState().openModal).toBeNull();
  });
});
```

- [ ] **Step 2: Implement `KillCascadeConfirm.tsx`**

```typescript
import { useState } from 'react';
import type { RestClient } from '../../services/restClient.js';
import { useSessionStore } from '../../stores/sessionStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { agentLabel } from '../../utils/agentIcons.js';
import { ModalShell } from './ModalShell.js';

interface Props {
  client: Pick<RestClient, 'deleteSession'>;
}

export function KillCascadeConfirm({ client }: Props): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'kill-cascade');
  const sessionId = useUIStore((s) => s.modalPayload?.sessionId);
  const close = useUIStore((s) => s.closeModal);
  const nodes = useSessionStore((s) => s.nodes);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !sessionId) return null;

  const target = nodes[sessionId];
  if (!target) return null;

  const descendants = collectDescendants(sessionId, nodes);
  const breakdown = countAgentTypes([target, ...descendants]);

  async function onConfirm(): Promise<void> {
    setSubmitting(true);
    try {
      await client.deleteSession(sessionId);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'kill failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={`Kill "${target.title}"?`} onClose={close}>
      <div className="space-y-3 text-sm">
        <p>
          {descendants.length} descendant{descendants.length === 1 ? '' : 's'} will also be killed.
        </p>
        <ul className="rounded border border-neutral-800 p-2 text-xs">
          {Object.entries(breakdown).map(([type, count]) => (
            <li key={type}>
              {agentLabel(type)}: {count}
            </li>
          ))}
        </ul>
        {error ? <p className="text-red-400">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={close} className="rounded border border-neutral-700 px-3 py-1">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={submitting}
            className="rounded bg-red-600 px-3 py-1 text-white disabled:opacity-50"
          >
            {submitting ? 'Killing…' : 'Kill'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function collectDescendants(rootId: string, nodes: Record<string, import('@cloudeclaw/shared').SessionNode>): import('@cloudeclaw/shared').SessionNode[] {
  const out: import('@cloudeclaw/shared').SessionNode[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id) continue;
    for (const n of Object.values(nodes)) {
      if (n.parentId === id) {
        out.push(n);
        stack.push(n.id);
      }
    }
  }
  return out;
}

function countAgentTypes(list: import('@cloudeclaw/shared').SessionNode[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of list) {
    out[n.agentType] = (out[n.agentType] ?? 0) + 1;
  }
  return out;
}
```

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/web
git commit -m "feat(web): KillCascadeConfirm with descendant count + agent breakdown"
```

---

### Task 5b.5 — SessionPicker + CommandPalette + useShortcuts

**Files:**
- Create: `packages/web/src/components/Overlays/SessionPicker.tsx`
- Create: `packages/web/src/components/Overlays/CommandPalette.tsx`
- Create: `packages/web/src/hooks/useShortcuts.ts`
- Create: `packages/web/src/hooks/useShortcuts.test.ts`

- [ ] **Step 1: useShortcuts test**

```typescript
// packages/web/src/hooks/useShortcuts.test.ts
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '../stores/uiStore.js';
import { useShortcuts } from './useShortcuts.js';

function dispatchKey(opts: KeyboardEventInit): void {
  window.dispatchEvent(new KeyboardEvent('keydown', { ...opts, bubbles: true }));
}

describe('useShortcuts', () => {
  beforeEach(() => useUIStore.getState().reset());

  it('Cmd+K opens spawn modal', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'k', metaKey: true });
    expect(useUIStore.getState().openModal).toBe('spawn');
  });

  it('Ctrl+K (windows) also opens spawn modal', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'k', ctrlKey: true });
    expect(useUIStore.getState().openModal).toBe('spawn');
  });

  it('Cmd+, opens settings modal', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: ',', metaKey: true });
    expect(useUIStore.getState().openModal).toBe('settings');
  });

  it('Cmd+B toggles sidebar', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'b', metaKey: true });
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);
    dispatchKey({ key: 'b', metaKey: true });
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it('Cmd+W unpins focused session', () => {
    useUIStore.getState().pinSession('a');
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'w', metaKey: true });
    expect(useUIStore.getState().pinnedSessionIds).toEqual([]);
  });

  it('Cmd+P opens session-picker overlay', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'p', metaKey: true });
    expect(useUIStore.getState().openModal).toBe('session-picker');
  });

  it('Cmd+Shift+P opens command palette', () => {
    renderHook(() => useShortcuts());
    dispatchKey({ key: 'p', metaKey: true, shiftKey: true });
    expect(useUIStore.getState().openModal).toBe('command-palette');
  });
});
```

- [ ] **Step 2: Implement `useShortcuts.ts`**

```typescript
import { useEffect } from 'react';
import { useUIStore } from '../stores/uiStore.js';

export function useShortcuts(): void {
  useEffect(() => {
    function handler(e: KeyboardEvent): void {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      const ui = useUIStore.getState();

      if (key === 'p' && e.shiftKey) {
        e.preventDefault();
        ui.showModal('command-palette');
        return;
      }
      if (key === 'p') {
        e.preventDefault();
        ui.showModal('session-picker');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        ui.showModal('spawn');
        return;
      }
      if (key === ',') {
        e.preventDefault();
        ui.showModal('settings');
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        ui.toggleSidebar();
        return;
      }
      if (key === 'w') {
        e.preventDefault();
        const focused = ui.focusedSessionId;
        if (focused) ui.unpinSession(focused);
        return;
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}
```

- [ ] **Step 3: Implement `SessionPicker.tsx` (filterable list of sessions)**

```typescript
import { useEffect, useMemo, useState } from 'react';
import { useSessionStore } from '../../stores/sessionStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { ModalShell } from '../Modals/ModalShell.js';

export function SessionPicker(): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'session-picker');
  const close = useUIStore((s) => s.closeModal);
  const pin = useUIStore((s) => s.pinSession);
  const nodes = useSessionStore((s) => s.nodes);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const items = useMemo(() => {
    const all = Object.values(nodes);
    if (!query) return all.slice(0, 20);
    const q = query.toLowerCase();
    return all.filter((n) => n.title.toLowerCase().includes(q) || n.id.includes(q)).slice(0, 20);
  }, [nodes, query]);

  useEffect(() => setActiveIdx(0), [query]);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => Math.min(i + 1, items.length - 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => Math.max(i - 1, 0));
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const target = items[activeIdx];
        if (target) {
          pin(target.id);
          close();
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIdx, pin, close]);

  if (!open) return null;

  return (
    <ModalShell title="Jump to session" onClose={close}>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter…"
        className="mb-2 w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-sm"
      />
      <ul className="max-h-72 space-y-1 overflow-y-auto text-sm">
        {items.map((n, idx) => (
          <li
            key={n.id}
            onMouseEnter={() => setActiveIdx(idx)}
            onClick={() => {
              pin(n.id);
              close();
            }}
            className={`cursor-pointer rounded px-2 py-1 ${
              idx === activeIdx ? 'bg-neutral-800' : 'hover:bg-neutral-800/60'
            }`}
          >
            <span className="truncate">{n.title}</span>
            <span className="ml-2 text-xs text-neutral-500">{n.status}</span>
          </li>
        ))}
        {items.length === 0 ? (
          <li className="px-2 py-1 text-neutral-500">No matches.</li>
        ) : null}
      </ul>
    </ModalShell>
  );
}
```

- [ ] **Step 4: Implement `CommandPalette.tsx` (hard-coded actions)**

```typescript
import { useMemo, useState } from 'react';
import { useUIStore } from '../../stores/uiStore.js';
import { ModalShell } from '../Modals/ModalShell.js';

interface Command {
  id: string;
  label: string;
  run: (ui: ReturnType<typeof useUIStore.getState>) => void;
}

const COMMANDS: Command[] = [
  { id: 'spawn', label: 'Spawn session…', run: (ui) => ui.showModal('spawn') },
  { id: 'settings', label: 'Open Settings', run: (ui) => ui.showModal('settings') },
  { id: 'storage', label: 'Open Storage', run: (ui) => ui.showModal('storage') },
  { id: 'sidebar', label: 'Toggle sidebar', run: (ui) => ui.toggleSidebar() },
  {
    id: 'unpin',
    label: 'Unpin focused session',
    run: (ui) => {
      const id = ui.focusedSessionId;
      if (id) ui.unpinSession(id);
    },
  },
];

export function CommandPalette(): JSX.Element | null {
  const open = useUIStore((s) => s.openModal === 'command-palette');
  const close = useUIStore((s) => s.closeModal);
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    if (!query) return COMMANDS;
    const q = query.toLowerCase();
    return COMMANDS.filter((c) => c.label.toLowerCase().includes(q));
  }, [query]);

  if (!open) return null;

  function run(cmd: Command): void {
    close();
    cmd.run(useUIStore.getState());
  }

  return (
    <ModalShell title="Command palette" onClose={close}>
      <input
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Type a command…"
        className="mb-2 w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1 text-sm"
      />
      <ul className="space-y-1 text-sm">
        {items.map((c) => (
          <li
            key={c.id}
            onClick={() => run(c)}
            className="cursor-pointer rounded px-2 py-1 hover:bg-neutral-800"
          >
            {c.label}
          </li>
        ))}
      </ul>
    </ModalShell>
  );
}
```

- [ ] **Step 5: Run, expect pass**

- [ ] **Step 6: Commit**

```bash
git add packages/web
git commit -m "feat(web): SessionPicker, CommandPalette, and 7 keyboard shortcuts"
```

---

### Task 5b.6 — Wire all modals + overlays into Layout + manual smoke

**Files:**
- Modify: `packages/web/src/components/Layout.tsx`
- Modify: `packages/web/src/App.tsx`

- [ ] **Step 1: Update `Layout.tsx`**

Render all modals + overlays at the end. Pass a single `client` prop (received from App).

```typescript
import type { RestClient } from '../services/restClient.js';
import { CommandPalette } from './Overlays/CommandPalette.js';
import { SessionPicker } from './Overlays/SessionPicker.js';
import { KillCascadeConfirm } from './Modals/KillCascadeConfirm.js';
import { SettingsModal } from './Modals/SettingsModal.js';
import { SpawnModal } from './Modals/SpawnModal.js';
import { StorageManagerModal } from './Modals/StorageManagerModal.js';
import { Sidebar } from './Sidebar/Sidebar.js';
import { PaneGrid } from './MainArea/PaneGrid.js';
import { Toast } from './Toast.js';
import { useUIStore } from '../stores/uiStore.js';
import { useSessionStore } from '../stores/sessionStore.js';

interface Props {
  client: RestClient;
}

export function Layout({ client }: Props): JSX.Element {
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const pinnedIds = useUIStore((s) => s.pinnedSessionIds);
  const focusedId = useUIStore((s) => s.focusedSessionId);
  // Select the function reference itself (stable across renders); call it inline.
  const showModal = useUIStore((s) => s.showModal);
  const nodes = useSessionStore((s) => s.nodes);
  const pinnedNodes = pinnedIds
    .map((id) => nodes[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n));

  return (
    <div className="flex h-screen bg-neutral-950 text-neutral-100">
      {sidebarCollapsed ? null : (
        <Sidebar
          onSettings={() => showModal('settings')}
          onStorage={() => showModal('storage')}
        />
      )}
      <main data-testid="main-area" className="flex-1 p-2">
        <PaneGrid nodes={pinnedNodes} focusedId={focusedId} />
      </main>
      <Toast />
      <SpawnModal client={client} />
      <SettingsModal client={client} />
      <StorageManagerModal client={client} />
      <KillCascadeConfirm client={client} />
      <SessionPicker />
      <CommandPalette />
    </div>
  );
}
```

Update `packages/web/src/components/Sidebar/Sidebar.tsx` to accept optional callbacks and forward them to `Footer`:

```typescript
interface SidebarProps {
  onSettings?: () => void;
  onStorage?: () => void;
}

export function Sidebar({ onSettings, onStorage }: SidebarProps = {}): JSX.Element {
  // ... existing useProjectStore / useSessionStore subscriptions from §5a.2 step 3 ...

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-neutral-800">
      {/* ... existing project list ... */}
      <Footer onSettings={onSettings} onStorage={onStorage} />
    </aside>
  );
}
```

(`Footer` already accepts `onSettings` / `onStorage` from §5a.1.)

- [ ] **Step 2: Update `App.tsx`**

```typescript
import { useEffect, useMemo } from 'react';
import { ConnectionGate } from './components/ConnectionGate.js';
import { Layout } from './components/Layout.js';
import { pushToast } from './components/Toast.js';
import { useShortcuts } from './hooks/useShortcuts.js';
import { RestClient } from './services/restClient.js';
import { WSClient } from './services/wsClient.js';
import { useConnectionStore } from './stores/connectionStore.js';
import { useProjectStore } from './stores/projectStore.js';
import { useSessionStore } from './stores/sessionStore.js';
import { useSettingsStore } from './stores/settingsStore.js';

const API_BASE_URL = '/api';
const WS_URL = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;

export function App(): JSX.Element {
  const token = useConnectionStore((s) => s.token);
  useShortcuts();

  const client = useMemo(
    () => new RestClient({ baseUrl: API_BASE_URL, token: token ?? '' }),
    [token],
  );

  useEffect(() => {
    if (!token) return;
    const wsClient = new WSClient({ url: WS_URL, token });
    const unsub = wsClient.subscribe((event) => {
      useSessionStore.getState().applyEvent(event);
      useProjectStore.getState().applyEvent(event);
      useSettingsStore.getState().applyEvent(event);
      if (event.kind === 'toast') pushToast(event.level, event.message);
    });
    wsClient.connect();
    return () => {
      unsub();
      wsClient.disconnect();
    };
  }, [token]);

  return (
    <ConnectionGate apiBaseUrl={API_BASE_URL}>
      <Layout client={client} />
    </ConnectionGate>
  );
}
```

- [ ] **Step 3: Run all web tests, expect pass**

- [ ] **Step 4: Manual smoke (against running daemon)**

In one terminal: `CLOUDECLAW_TOKEN=devtoken pnpm dev`. In browser:
- Connect with token.
- ⌘K → SpawnModal opens. Select Claude / project / cwd / submit → backend creates session; sidebar updates.
- Pinned panes appear (via WS broadcast).
- ⌘, → SettingsModal; bump `gzipAfterMinutes` from 60 to 1; Save → check `~/.cloudeclaw/settings.json`.
- Storage button → modal lists sessions with sizes.
- Right-click on a sidebar session (or click row → call killCascade via context menu / button) → KillCascadeConfirm shows descendant count.
- ⌘P → SessionPicker filters; Enter focuses.
- ⌘⇧P → CommandPalette runs commands.
- ⌘B → sidebar collapses / restores.
- ⌘W → focused pane unpins.

(Right-click context menu wiring on sidebar rows is left to Group 6's wiring task; use a temporary "Kill" button on hover for §5b smoke if not wired yet.)

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): wire all modals, overlays, and shortcuts into Layout"
```

---

---

## Group 6 — Wiring and hello world

> **Strategy:** Close the gaps between §3b's daemon and §5's frontend so the system actually does something end-to-end. Add WS reconnect, real stream subscription, collapse-sync, project CRUD UI, and the first Playwright happy path.

**Maps to spec:** §7.3 (replay/last_seq), §11 (WS disconnect / reconnect UX, spawn-failure), §10 (Phase 0 demo state).

**Done when:**
- Killing the daemon mid-session triggers a reconnect banner; restarting it resumes the WS with replayed `stream.data` from `last_seq`.
- TerminalView shows live `stream.data` from a spawned session.
- Toggling a project's collapse persists to the backend (PATCH).
- Hovering a session row reveals a Kill button → opens KillCascadeConfirm.
- Sidebar has an "Add project" button that creates a project via REST.
- Playwright happy-path test runs green: connect → add project → spawn → see stream → kill → empty sidebar.

### Task 6.1 — WS reconnect with heartbeat + ConnectionStatusBanner

**Files:**
- Modify: `packages/web/src/services/wsClient.ts`
- Modify: `packages/web/src/services/wsClient.test.ts` (add reconnect cases)
- Create: `packages/web/src/components/ConnectionStatusBanner.tsx`
- Modify: `packages/web/src/components/Layout.tsx` (render banner)
- Modify: `packages/web/src/App.tsx` (mirror WS phase into connectionStore)

- [ ] **Step 1: Replace `wsClient.ts` with reconnect + heartbeat-aware version**

Replace `packages/web/src/services/wsClient.ts` with:

```typescript
import type { ClientMessage, ServerEvent } from '@cloudeclaw/shared';

export type ConnectionPhase =
  | 'idle'
  | 'connecting'
  | 'open'
  | 'reconnecting'
  | 'closed'
  | 'failed';

export interface WSClientOpts {
  url: string;
  token: string;
  heartbeatMs?: number;        // default 30_000
  heartbeatTimeoutMs?: number; // default 5_000
  reconnect?: boolean;         // default true
  maxBackoffMs?: number;       // default 30_000
}

type Listener = (event: ServerEvent) => void;
type PhaseListener = (phase: ConnectionPhase, attempt: number) => void;
type StreamListener = (b64: string) => void;

interface StreamSubscription {
  listeners: Set<StreamListener>;
  lastSeq: number;
}

export class WSClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private phaseListeners = new Set<PhaseListener>();
  private streamSubs = new Map<string, StreamSubscription>();
  private outbox: ClientMessage[] = [];
  private phase: ConnectionPhase = 'idle';
  private attempt = 0;
  private explicitClose = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: WSClientOpts) {}

  connect(): void {
    this.explicitClose = false;
    this.openSocket();
  }

  disconnect(): void {
    this.explicitClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopHeartbeat();
    this.socket?.close();
  }

  send(msg: ClientMessage): void {
    if (!this.socket || this.socket.readyState !== this.socket.OPEN) {
      this.outbox.push(msg);
      return;
    }
    this.socket.send(JSON.stringify(msg));
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onPhase(fn: PhaseListener): () => void {
    this.phaseListeners.add(fn);
    fn(this.phase, this.attempt);
    return () => this.phaseListeners.delete(fn);
  }

  getPhase(): ConnectionPhase {
    return this.phase;
  }

  getAttempt(): number {
    return this.attempt;
  }

  /**
   * Subscribe to a session's `stream.data`. Sends `subscribe.stream` to the daemon
   * (with optional `lastSeq` to request replay) and re-subscribes automatically on
   * every reconnect with the latest seen `seq`.
   */
  subscribeStream(sessionId: string, onData: StreamListener, lastSeq?: number): () => void {
    let entry = this.streamSubs.get(sessionId);
    if (!entry) {
      entry = { listeners: new Set(), lastSeq: lastSeq ?? 0 };
      this.streamSubs.set(sessionId, entry);
    }
    entry.listeners.add(onData);
    if (lastSeq !== undefined) entry.lastSeq = lastSeq;
    this.send({ kind: 'subscribe.stream', sessionId, lastSeq: entry.lastSeq });
    return () => {
      const e = this.streamSubs.get(sessionId);
      if (!e) return;
      e.listeners.delete(onData);
      if (e.listeners.size === 0) {
        this.streamSubs.delete(sessionId);
        this.send({ kind: 'unsubscribe.stream', sessionId });
      }
    };
  }

  private openSocket(): void {
    this.setPhase(this.attempt > 0 ? 'reconnecting' : 'connecting');
    const url = `${this.opts.url}?token=${encodeURIComponent(this.opts.token)}`;
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.onopen = () => {
      this.attempt = 0;
      this.setPhase('open');
      this.startHeartbeat();
      // Re-send subscribe.stream for every active session with current lastSeq
      for (const [sessionId, sub] of this.streamSubs) {
        socket.send(
          JSON.stringify({
            kind: 'subscribe.stream',
            sessionId,
            lastSeq: sub.lastSeq,
          } satisfies ClientMessage),
        );
      }
      for (const msg of this.outbox.splice(0)) socket.send(JSON.stringify(msg));
    };

    socket.onmessage = (e) => {
      let event: ServerEvent;
      try {
        event = JSON.parse(typeof e.data === 'string' ? e.data : '') as ServerEvent;
      } catch {
        return;
      }
      if (event.kind === 'pong') {
        this.handlePong();
      }
      if (event.kind === 'stream.data') {
        const sub = this.streamSubs.get(event.sessionId);
        if (sub) {
          sub.lastSeq = event.seq;
          for (const fn of sub.listeners) fn(event.data);
        }
      }
      for (const fn of this.listeners) fn(event);
    };

    socket.onerror = () => {
      // onclose follows; phase transition handled there
    };

    socket.onclose = () => {
      this.stopHeartbeat();
      if (this.explicitClose) {
        this.setPhase('closed');
        return;
      }
      if (this.opts.reconnect === false) {
        this.setPhase('failed');
        return;
      }
      this.scheduleReconnect();
    };
  }

  private startHeartbeat(): void {
    const interval = this.opts.heartbeatMs ?? 30_000;
    const timeout = this.opts.heartbeatTimeoutMs ?? 5_000;
    this.heartbeatTimer = setInterval(() => {
      this.send({ kind: 'ping' });
      this.heartbeatTimeoutTimer = setTimeout(() => {
        // No pong within window → close socket; onclose will reconnect
        this.socket?.close();
      }, timeout);
    }, interval);
  }

  private handlePong(): void {
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.heartbeatTimeoutTimer) clearTimeout(this.heartbeatTimeoutTimer);
    this.heartbeatTimer = null;
    this.heartbeatTimeoutTimer = null;
  }

  private scheduleReconnect(): void {
    this.attempt += 1;
    const max = this.opts.maxBackoffMs ?? 30_000;
    const delay = Math.min(max, 1_000 * 2 ** (this.attempt - 1));
    this.setPhase('reconnecting');
    this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
  }

  private setPhase(p: ConnectionPhase): void {
    this.phase = p;
    for (const fn of this.phaseListeners) fn(p, this.attempt);
  }
}
```

(This supersedes the §4.2 minimal version. The earlier `subscribe`/`onPhase`/`send` API stays compatible; `subscribeStream`, reconnect, heartbeat, and the `(phase, attempt)` listener signature are new.)

- [ ] **Step 2: Add reconnect tests**

Append to `wsClient.test.ts`:

```typescript
it('schedules reconnect with exponential backoff', async () => {
  vi.useFakeTimers();
  const client = new WSClient({ url: 'ws://x/ws', token: 'tk', maxBackoffMs: 30_000 });
  client.connect();
  FakeSocket.last.readyState = 1;
  FakeSocket.last.onopen?.();
  // simulate unexpected close
  FakeSocket.last.readyState = 3;
  FakeSocket.last.onclose?.({ code: 1006, reason: 'lost' });
  expect(client.getPhase()).toBe('reconnecting');
  vi.advanceTimersByTime(1100);
  // a new socket should have been created
  expect(FakeSocket.last.url).toBe('ws://x/ws?token=tk');
  vi.useRealTimers();
});

it('heartbeat ping is sent and pong clears timeout', async () => {
  vi.useFakeTimers();
  const client = new WSClient({ url: 'ws://x/ws', token: 'tk', heartbeatMs: 100, heartbeatTimeoutMs: 50 });
  client.connect();
  FakeSocket.last.readyState = 1;
  FakeSocket.last.onopen?.();
  vi.advanceTimersByTime(110);
  expect(FakeSocket.last.sent).toContain(JSON.stringify({ kind: 'ping' }));
  FakeSocket.last.onmessage?.({ data: JSON.stringify({ kind: 'pong' }) } as MessageEvent);
  vi.advanceTimersByTime(60);
  expect(client.getPhase()).toBe('open');
  vi.useRealTimers();
});
```

- [ ] **Step 3: (Code already in Step 1; skip if tests now pass.)**

- [ ] **Step 4: Run wsClient tests, expect pass**

- [ ] **Step 5: Implement `ConnectionStatusBanner.tsx`**

```typescript
import { useConnectionStore } from '../stores/connectionStore.js';

export function ConnectionStatusBanner(): JSX.Element | null {
  const phase = useConnectionStore((s) => s.phase);
  const attempt = useConnectionStore((s) => s.attempt);
  if (phase === 'open' || phase === 'idle') return null;
  const label =
    phase === 'connecting'
      ? 'Connecting…'
      : phase === 'reconnecting'
        ? `Reconnecting (attempt ${attempt})…`
        : phase === 'failed'
          ? 'Daemon disconnected'
          : '';
  return (
    <div className="border-b border-yellow-700/50 bg-yellow-950/40 px-3 py-1 text-xs text-yellow-200">
      {label}
    </div>
  );
}
```

- [ ] **Step 6: Wire into Layout.tsx**

Render `<ConnectionStatusBanner />` at the top, above the flex row containing Sidebar and main.

- [ ] **Step 7: Wire phase + attempt into store in App.tsx**

Inside the `useEffect` that creates the `WSClient`, add a phase subscription:

```typescript
const unsubPhase = wsClient.onPhase((phase, attempt) => {
  useConnectionStore.getState().setPhase(phase);
  useConnectionStore.getState().setAttempt(attempt);
});
// ... later in the cleanup function:
return () => {
  unsub();
  unsubPhase();
  wsClient.disconnect();
};
```

(`onPhase` now takes a 2-arg callback per Step 1's `WSClient`. The initial call inside `onPhase` flushes the current phase + attempt synchronously, so the store is consistent immediately.)

- [ ] **Step 8: Manual smoke test**

Run `pnpm dev`. Connect in browser. Stop daemon (Ctrl+C in dev server) → banner shows "Reconnecting (attempt N)…". Restart daemon → banner disappears.

- [ ] **Step 9: Commit**

```bash
git add packages/web
git commit -m "feat(web): WS heartbeat + exponential backoff reconnect + status banner"
```

---

### Task 6.2 — Real `subscribe.stream` wiring + TerminalView live stream

**Files:**
- Modify: `packages/web/src/services/wsClient.ts`
- Modify: `packages/web/src/components/MainArea/TerminalView.tsx`
- Modify: `packages/web/src/App.tsx`

- [ ] **Step 1: `subscribeStream` is already in WSClient (from §6.1 Step 1)**

The `WSClient` rewritten in §6.1 already includes `subscribeStream(sessionId, onData, lastSeq?)` plus auto re-subscribe on reconnect. Nothing more to do in `wsClient.ts`.

- [ ] **Step 2: Add `WSClientContext` + `useWSClient`**

Create `packages/web/src/services/wsClientContext.ts`:

```typescript
import { createContext, useContext } from 'react';
import type { WSClient } from './wsClient.js';

const Ctx = createContext<WSClient | null>(null);
export const WSClientProvider = Ctx.Provider;

export function useWSClient(): WSClient {
  const client = useContext(Ctx);
  if (!client) throw new Error('useWSClient must be used inside <WSClientProvider>');
  return client;
}
```

- [ ] **Step 3: Provide `WSClient` from `App.tsx` and consume from `useTerminal`**

Update `packages/web/src/App.tsx` to keep the live `WSClient` in state and provide it through context (only when token + connection are ready):

```typescript
import { useEffect, useMemo, useState } from 'react';
import { ConnectionGate } from './components/ConnectionGate.js';
import { Layout } from './components/Layout.js';
import { pushToast } from './components/Toast.js';
import { useShortcuts } from './hooks/useShortcuts.js';
import { RestClient } from './services/restClient.js';
import { WSClient } from './services/wsClient.js';
import { WSClientProvider } from './services/wsClientContext.js';
import { useConnectionStore } from './stores/connectionStore.js';
import { useProjectStore } from './stores/projectStore.js';
import { useSessionStore } from './stores/sessionStore.js';
import { useSettingsStore } from './stores/settingsStore.js';

const API_BASE_URL = '/api';
const WS_URL = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`;

export function App(): JSX.Element {
  const token = useConnectionStore((s) => s.token);
  useShortcuts();

  const restClient = useMemo(
    () => new RestClient({ baseUrl: API_BASE_URL, token: token ?? '' }),
    [token],
  );

  const [wsClient, setWsClient] = useState<WSClient | null>(null);
  useEffect(() => {
    if (!token) {
      setWsClient(null);
      return;
    }
    const client = new WSClient({ url: WS_URL, token });
    const unsubEvents = client.subscribe((event) => {
      useSessionStore.getState().applyEvent(event);
      useProjectStore.getState().applyEvent(event);
      useSettingsStore.getState().applyEvent(event);
      if (event.kind === 'toast') pushToast(event.level, event.message);
    });
    const unsubPhase = client.onPhase((phase, attempt) => {
      useConnectionStore.getState().setPhase(phase);
      useConnectionStore.getState().setAttempt(attempt);
    });
    client.connect();
    setWsClient(client);
    return () => {
      unsubEvents();
      unsubPhase();
      client.disconnect();
      setWsClient(null);
    };
  }, [token]);

  return (
    <ConnectionGate apiBaseUrl={API_BASE_URL}>
      {wsClient ? (
        <WSClientProvider value={wsClient}>
          <Layout client={restClient} />
        </WSClientProvider>
      ) : null}
    </ConnectionGate>
  );
}
```

Update `packages/web/src/hooks/useTerminal.ts` to consume the context (drop the `subscribeStream` parameter):

```typescript
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import 'xterm/css/xterm.css';
import { useEffect, useRef } from 'react';
import { useWSClient } from '../services/wsClientContext.js';

export function useTerminal({ sessionId }: { sessionId: string }): {
  containerRef: React.RefObject<HTMLDivElement>;
} {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsClient = useWSClient();

  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      fontFamily: '"JetBrains Mono", monospace',
      fontSize: 14,
      theme: { background: '#0a0a0a', foreground: '#fafafa' },
      convertEol: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());
    term.open(containerRef.current);
    fit.fit();

    const ro = new ResizeObserver(() => fit.fit());
    ro.observe(containerRef.current);

    const unsub = wsClient.subscribeStream(sessionId, (b64) => {
      term.write(atob(b64));
    });

    return () => {
      unsub();
      ro.disconnect();
      term.dispose();
    };
  }, [sessionId, wsClient]);

  return { containerRef };
}
```

Update `packages/web/src/components/MainArea/TerminalView.tsx` to drop the `subscribeStream` prop:

```typescript
import type { SessionNode } from '@cloudeclaw/shared';
import { useTerminal } from '../../hooks/useTerminal.js';

export function TerminalView({ node }: { node: SessionNode }): JSX.Element {
  const { containerRef } = useTerminal({ sessionId: node.id });
  const crashed = node.status === 'crashed';
  return (
    <div className="flex h-full flex-col">
      {crashed ? (
        <div className="border-b border-red-500/40 bg-red-950/40 px-3 py-1 text-xs text-red-300">
          Crashed (exit {node.exitCode ?? '?'})
        </div>
      ) : null}
      <div data-testid="xterm-container" ref={containerRef} className="flex-1" />
    </div>
  );
}
```

Update `packages/web/src/components/MainArea/Pane.tsx` to remove the `subscribeStream` prop forwarding:

```typescript
// just drop the subscribeStream prop and the corresponding forwarding to TerminalView.
// All other props (node, focused, onFocus, onUnpin) remain unchanged.
<TerminalView node={node} />
```

Update `packages/web/src/components/MainArea/PaneGrid.tsx` to drop the `subscribeStream` prop forwarding to `Pane`.

- [ ] **Step 4: Verify against running daemon**

Spawn a session via SpawnModal. Pin it. Terminal should show fake adapter output (`fake line N (cwd=...)`).

- [ ] **Step 5: Adjust failing tests**

Update `packages/web/src/components/MainArea/TerminalView.test.tsx` to mock `useWSClient`:

```typescript
import { render, screen } from '@testing-library/react';
import type { SessionNode } from '@cloudeclaw/shared';
import { describe, expect, it, vi } from 'vitest';
import { TerminalView } from './TerminalView.js';

vi.mock('../../hooks/useTerminal.js', () => ({
  useTerminal: vi.fn(() => ({ containerRef: { current: null } })),
}));

const node = (status: SessionNode['status']): SessionNode => ({
  id: 's', parentId: null, projectId: 'p', agentType: 'claude', cwd: '/',
  status, reportMode: 'auto', createdAt: 0, title: 'T', spawnSource: 'manual-ui',
});

describe('TerminalView', () => {
  it('renders terminal container for running session', () => {
    render(<TerminalView node={node('running')} />);
    expect(screen.getByTestId('xterm-container')).toBeInTheDocument();
  });
  it('shows red banner for crashed session', () => {
    render(<TerminalView node={{ ...node('crashed'), exitCode: 1 }} />);
    expect(screen.getByText(/crashed/i)).toBeInTheDocument();
    expect(screen.getByText(/exit 1/i)).toBeInTheDocument();
  });
});
```

(Mocking `useTerminal` keeps these tests focused on rendering; the hook itself is exercised by the manual smoke test at Step 4 and by the Group 6 E2E. Tests that previously passed `subscribeStream` as a prop should drop that argument.)

- [ ] **Step 6: Commit**

```bash
git add packages/web
git commit -m "feat(web): real stream subscription with re-subscribe on reconnect (last_seq)"
```

---

### Task 6.3 — Project collapse PATCH sync

**Files:**
- Modify: `packages/web/src/components/Sidebar/Sidebar.tsx`
- Create: `packages/web/src/components/Sidebar/Sidebar.test.tsx` (new test for PATCH side effect)

- [ ] **Step 1: Add failing test**

```typescript
// packages/web/src/components/Sidebar/Sidebar.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectStore } from '../../stores/projectStore.js';
import { Sidebar } from './Sidebar.js';

const fakeClient = { patchProject: vi.fn() };

describe('Sidebar collapse', () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().applyEvent({
      kind: 'tree.snapshot',
      nodes: [],
      projects: [{ id: 'p1', name: 'A', rootPath: '/x', collapsed: false, createdAt: 0 }],
    });
    fakeClient.patchProject.mockReset();
    fakeClient.patchProject.mockResolvedValue({ id: 'p1', name: 'A', rootPath: '/x', collapsed: true, createdAt: 0 });
  });

  it('clicking +/- toggles collapse and PATCHes backend', async () => {
    render(<Sidebar client={fakeClient as never} />);
    fireEvent.click(screen.getByRole('button', { name: /toggle/i }));
    expect(fakeClient.patchProject).toHaveBeenCalledWith('p1', { collapsed: true });
  });
});
```

- [ ] **Step 2: Update `Sidebar.tsx`**

Accept `client?: Pick<RestClient, 'patchProject'>` prop. In the `onToggle` handler:
- Optimistically apply via store.
- Call `client.patchProject(id, { collapsed: <next> })`.
- On reject, revert + push toast.

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/web
git commit -m "feat(web): Sidebar persists project collapse via PATCH /api/projects/:id"
```

---

### Task 6.4 — Hover Kill button on session rows

**Files:**
- Modify: `packages/web/src/components/Sidebar/SessionNodeView.tsx`
- Modify: `packages/web/src/components/Sidebar/SessionNodeView.test.tsx`

- [ ] **Step 1: Add failing test**

Add a case:

```typescript
it('shows a kill button that opens KillCascadeConfirm', () => {
  const showModal = vi.spyOn(useUIStore.getState(), 'showModal');
  render(<SessionNodeView node={node()} childrenNodes={[]} onSelect={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: /kill/i }));
  expect(showModal).toHaveBeenCalledWith('kill-cascade', { sessionId: 'a' });
});
```

- [ ] **Step 2: Update `SessionNodeView.tsx`**

Add a kill button that's `opacity-0 group-hover:opacity-100` (Tailwind hover reveal) inside the row. On click, call `useUIStore.getState().showModal('kill-cascade', { sessionId: node.id })`. Skip rendering for `terminated`/`crashed` nodes.

```typescript
{node.status !== 'terminated' && node.status !== 'crashed' ? (
  <button
    type="button"
    aria-label={`kill ${node.id}`}
    onClick={(e) => {
      e.stopPropagation();
      useUIStore.getState().showModal('kill-cascade', { sessionId: node.id });
    }}
    className="ml-auto text-xs text-red-300 opacity-0 group-hover:opacity-100"
  >
    Kill
  </button>
) : null}
```

Wrap row in `<div className="group ...">` so `group-hover:` works.

- [ ] **Step 3: Run, expect pass**

- [ ] **Step 4: Commit**

```bash
git add packages/web
git commit -m "feat(web): hover-reveal Kill button on session rows"
```

---

### Task 6.5 — Add Project UX

**Files:**
- Modify: `packages/web/src/components/Sidebar/Sidebar.tsx`
- Create: `packages/web/src/components/Sidebar/AddProjectInline.tsx`
- Create: `packages/web/src/components/Sidebar/AddProjectInline.test.tsx`

- [ ] **Step 1: Failing test**

```typescript
// packages/web/src/components/Sidebar/AddProjectInline.test.tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AddProjectInline } from './AddProjectInline.js';

const fakeClient = { createProject: vi.fn() };

describe('AddProjectInline', () => {
  it('shows + button by default; expands to form on click', () => {
    render(<AddProjectInline client={fakeClient as never} />);
    fireEvent.click(screen.getByRole('button', { name: /add project/i }));
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/root path/i)).toBeInTheDocument();
  });

  it('submits createProject and collapses form', async () => {
    fakeClient.createProject.mockResolvedValue({
      id: 'p1', name: 'A', rootPath: '/x', collapsed: false, createdAt: 0,
    });
    render(<AddProjectInline client={fakeClient as never} />);
    fireEvent.click(screen.getByRole('button', { name: /add project/i }));
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'A' } });
    fireEvent.change(screen.getByLabelText(/root path/i), { target: { value: '/x' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(fakeClient.createProject).toHaveBeenCalledWith({ name: 'A', rootPath: '/x' }),
    );
    // form collapsed back
    expect(screen.queryByLabelText(/name/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Implement `AddProjectInline.tsx`**

```typescript
import { type FormEvent, useState } from 'react';
import type { RestClient } from '../../services/restClient.js';

interface Props {
  client: Pick<RestClient, 'createProject'>;
}

export function AddProjectInline({ client }: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [rootPath, setRootPath] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded border border-dashed border-neutral-700 px-2 py-1 text-xs text-neutral-400 hover:border-neutral-500"
      >
        + Add project
      </button>
    );
  }

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await client.createProject({ name, rootPath });
      setName('');
      setRootPath('');
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'create failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2 rounded border border-neutral-800 p-2 text-xs">
      <label className="block">
        <span className="block text-neutral-400">Name</span>
        <input
          aria-label="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
        />
      </label>
      <label className="block">
        <span className="block text-neutral-400">Root path</span>
        <input
          aria-label="root path"
          value={rootPath}
          onChange={(e) => setRootPath(e.target.value)}
          className="w-full rounded border border-neutral-700 bg-neutral-950 px-2 py-1"
        />
      </label>
      {error ? <p className="text-red-400">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded border border-neutral-700 px-2 py-1">
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || !name || !rootPath}
          className="rounded bg-blue-600 px-2 py-1 text-white disabled:opacity-50"
        >
          {submitting ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
```

- [ ] **Step 3: Wire into `Sidebar.tsx`**

Render `<AddProjectInline client={client} />` above the project list (or below, when list is non-empty).

- [ ] **Step 4: Run, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): inline Add Project form in sidebar"
```

---

### Task 6.6 — Playwright happy path E2E

**Files:**
- Modify: `packages/e2e/playwright.config.ts`
- Modify: `packages/daemon/src/index.ts` (honour `CLOUDECLAW_USE_FAKE_AGENT=1` for E2E)
- Replace: `packages/e2e/tests/happy-path.spec.ts`

- [ ] **Step 1: Daemon switch for fake agent**

In `index.ts`, replace the `ClaudeAgentAdapter` registration with:

```typescript
if (process.env.CLOUDECLAW_USE_FAKE_AGENT === '1') {
  registry.register(new FakeAgentAdapter());
} else {
  registry.register(new ClaudeAgentAdapter({ mcpEndpoint }));
}
```

(Imports `FakeAgentAdapter` already exist via the registry test file; export from `agents/FakeAgentAdapter.js` if needed.)

- [ ] **Step 2: Update Playwright config**

`packages/e2e/playwright.config.ts`:

```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { headless: true, baseURL: 'http://localhost:5173' },
  // Playwright ≥ 1.32 supports an array of webServer configs. We boot daemon and web
  // independently so each gets its own port readiness check.
  webServer: [
    {
      command: 'pnpm --filter @cloudeclaw/daemon dev',
      port: 8787,
      reuseExistingServer: false,
      env: {
        CLOUDECLAW_TOKEN: 'e2e-token',
        CLOUDECLAW_USE_FAKE_AGENT: '1',
      },
    },
    {
      command: 'pnpm --filter @cloudeclaw/web dev',
      port: 5173,
      reuseExistingServer: false,
    },
  ],
});
```

(If the project ever pins Playwright below 1.32 — which already supported the array form when this plan was written — switch `webServer` to a single command pointing at a `scripts/e2e-up.mjs` wrapper that uses `concurrently` to boot both packages with these env vars.)

- [ ] **Step 3: Write the E2E test**

`packages/e2e/tests/happy-path.spec.ts`:

```typescript
import { expect, test } from '@playwright/test';

const TOKEN = 'e2e-token';

test('happy path: connect → add project → spawn → see stream → kill', async ({ page }) => {
  await page.goto('/');

  // ConnectionGate
  await page.getByLabel(/token/i).fill(TOKEN);
  await page.getByRole('button', { name: /connect/i }).click();
  await expect(page.getByText(/no projects yet/i)).toBeVisible({ timeout: 10_000 });

  // Add project
  await page.getByRole('button', { name: /add project/i }).click();
  await page.getByLabel(/^name$/i).fill('E2E');
  await page.getByLabel(/root path/i).fill(process.cwd());
  await page.getByRole('button', { name: /save/i }).click();
  await expect(page.getByText('E2E')).toBeVisible();

  // Spawn via Cmd+K (Meta on Mac, Control on Win/Linux; Playwright keyboard supports either)
  await page.keyboard.press('Control+K');
  await expect(page.getByRole('dialog', { name: /spawn session/i })).toBeVisible();
  await page.getByRole('button', { name: /spawn/i }).click();

  // Session row appears
  const sessionRow = page.getByTestId('node-row').first();
  await expect(sessionRow).toBeVisible({ timeout: 10_000 });

  // Click to pin
  await sessionRow.click();

  // Terminal pane appears with content (FakeAgentAdapter writes "fake line ...")
  await expect(page.getByText(/fake line 0/)).toBeVisible({ timeout: 10_000 });

  // Hover kill
  await sessionRow.hover();
  await page.getByRole('button', { name: /^kill /i }).first().click();
  await page.getByRole('button', { name: /^kill$/i }).click();

  // Sidebar empties
  await expect(sessionRow).toHaveCount(0, { timeout: 10_000 });
});
```

- [ ] **Step 4: Run E2E**

```bash
pnpm e2e
```
Expected: 1 passed.

- [ ] **Step 5: Commit**

```bash
git add packages/e2e packages/daemon
git commit -m "test(e2e): happy-path Playwright spec exercising spawn → stream → kill"
```

---

---

## Group 7 — Quality gates

> **Strategy:** Lock the quality bar described in spec §12. Add the AgentAdapter contract test, end-to-end integration tests, the E2E error path, a manual test checklist, README, and coverage thresholds.

**Maps to spec:** §12 (full test strategy), §11 (error handling — verified at integration + E2E level).

**Done when:**
- `AgentAdapter` contract test runs FakeAdapter through the full Spawner pipeline + asserts no module outside `agents/` imports `ClaudeAgentAdapter`.
- Integration tests pass for: HTTP+WS spawn round-trip, Settings PATCH round-trip, retention enforcement on real disk.
- Playwright error-path spec passes.
- `docs/MANUAL-TESTS.md` exists with the manual checklist from spec §12.
- `README.md` covers install / run / dev / test / troubleshooting.
- `pnpm test:coverage` runs and reports against thresholds.

### Task 7.1 — AgentAdapter contract test + isolation lint

**Files:**
- Create: `packages/daemon/src/agents/AgentAdapter.contract.test.ts`
- Create: `packages/daemon/src/agents/agent-isolation.test.ts`

- [ ] **Step 1: Contract test using FakeAdapter through full Spawner**

```typescript
// packages/daemon/src/agents/AgentAdapter.contract.test.ts
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ServerEvent } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionTree } from '../core/SessionTree.js';
import { Spawner } from '../core/Spawner.js';
import { DiskWriter } from '../io/DiskWriter.js';
import { FakeAgentAdapter } from './FakeAgentAdapter.js';
import { createRegistry } from './registry.js';

/**
 * Contract: any adapter passing this suite can drive a Phase 0 session through Spawner
 * without DaemonCore needing to know about its specifics.
 */
describe('AgentAdapter contract', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cc-contract-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('emits stream.data, terminates, and writes NDJSON to disk', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 3, intervalMs: 5 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const events: ServerEvent[] = [];
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: (e) => events.push(e),
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });

    // Wait for terminated
    await vi.waitFor(() => {
      expect(tree.get(id)?.status).toBe('terminated');
    });

    // Disk has stdout content
    const file = readFileSync(join(dir, id, 'stdout.ndjson'), 'utf8');
    expect(file.trim().split('\n').length).toBeGreaterThanOrEqual(3);

    // Broadcasts happened
    expect(events.some((e) => e.kind === 'session.created')).toBe(true);
    expect(events.filter((e) => e.kind === 'stream.data').length).toBeGreaterThanOrEqual(3);
    expect(
      events.some((e) => e.kind === 'session.statusChanged' && e.status === 'terminated'),
    ).toBe(true);
  });

  it('shutdown returns the session to a terminal state', async () => {
    const registry = createRegistry();
    registry.register(new FakeAgentAdapter({ chunkCount: 1000, intervalMs: 1000 }));
    const tree = new SessionTree();
    const disk = new DiskWriter(dir);
    const spawner = new Spawner({
      registry,
      tree,
      disk,
      broadcast: () => undefined,
    });
    const id = await spawner.spawn({
      agentType: 'claude',
      projectId: 'p',
      cwd: dir,
      reportMode: 'auto',
      spawnSource: 'manual-ui',
    });
    await spawner.kill(id, 'force');
    await vi.waitFor(() => {
      const s = tree.get(id)?.status;
      expect(s === 'terminated' || s === 'crashed').toBe(true);
    });
  });
});
```

- [ ] **Step 2: Isolation lint test (no import of ClaudeAgentAdapter outside agents/)**

```typescript
// packages/daemon/src/agents/agent-isolation.test.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..'); // packages/daemon/src

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (full.endsWith('.ts') && !full.endsWith('.test.ts')) yield full;
  }
}

describe('agent isolation', () => {
  it('no file outside src/agents/ imports ClaudeAgentAdapter', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT)) {
      if (file.includes(`${join('src', 'agents')}${require('node:path').sep}`)) continue;
      const src = readFileSync(file, 'utf8');
      if (src.includes('ClaudeAgentAdapter')) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it('no file outside src/agents/ imports FakeAgentAdapter', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT)) {
      if (file.includes(`${join('src', 'agents')}${require('node:path').sep}`)) continue;
      const src = readFileSync(file, 'utf8');
      if (src.includes('FakeAgentAdapter')) offenders.push(file);
    }
    // index.ts is allowed (composition root); everything else must not.
    const filtered = offenders.filter((f) => !f.endsWith(`${require('node:path').sep}index.ts`));
    expect(filtered).toEqual([]);
  });
});
```

- [ ] **Step 3: Run, expect pass**

If the isolation tests fail, find the offending file and refactor (likely move the import behind the registry).

- [ ] **Step 4: Commit**

```bash
git add packages/daemon
git commit -m "test(daemon): AgentAdapter contract + isolation lint"
```

---

### Task 7.2 — Integration tests (HTTP+WS round-trip, Settings, retention)

**Files:**
- Create: `packages/daemon/src/__integration__/session-roundtrip.test.ts`
- Create: `packages/daemon/src/__integration__/settings-roundtrip.test.ts`
- Create: `packages/daemon/src/__integration__/retention.test.ts`

(All three follow the same pattern: spin up `startDaemon({ rootOverride: <tmp> })`, exercise via REST + WS, tear down.)

- [ ] **Step 1: session-roundtrip test**

```typescript
// packages/daemon/src/__integration__/session-roundtrip.test.ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startDaemon } from '../index.js';

const TOKEN = 'integration-token';

describe('session round-trip', () => {
  let root: string;
  let stop: (() => Promise<void>) | null = null;
  let port = 0;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'cc-int-'));
    writeFileSync(join(root, 'auth.json'), JSON.stringify({ token: TOKEN }));
    process.env.CLOUDECLAW_USE_FAKE_AGENT = '1';
    process.env.CLOUDECLAW_PORT = '0';
    const handle = await startDaemon({ rootOverride: root });
    stop = handle.stop;
    port = handle.port;
  });
  afterEach(async () => {
    await stop?.();
    rmSync(root, { recursive: true, force: true });
    delete process.env.CLOUDECLAW_USE_FAKE_AGENT;
    delete process.env.CLOUDECLAW_PORT;
  });

  it('POST /api/sessions emits session.created and stream.data over WS', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${TOKEN}`);
    await new Promise<void>((r) => ws.on('open', r));
    const events: unknown[] = [];
    ws.on('message', (m) => events.push(JSON.parse(m.toString())));

    const res = await fetch(`http://127.0.0.1:${port}/api/sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        agentType: 'claude',
        projectId: 'p',
        cwd: root,
        reportMode: 'auto',
      }),
    });
    expect(res.status).toBe(200);

    // Wait for stream events
    await new Promise<void>((resolve) => {
      const t = setInterval(() => {
        if (events.some((e: { kind?: string }) => e.kind === 'stream.data')) {
          clearInterval(t);
          resolve();
        }
      }, 25);
    });

    ws.close();
    expect(events.some((e: { kind?: string }) => e.kind === 'session.created')).toBe(true);
  });
});
```

- [ ] **Step 2: settings-roundtrip test**

```typescript
// packages/daemon/src/__integration__/settings-roundtrip.test.ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startDaemon } from '../index.js';

const TOKEN = 'integration-token';

describe('settings round-trip', () => {
  let root: string;
  let stop: (() => Promise<void>) | null = null;
  let port = 0;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'cc-set-int-'));
    writeFileSync(join(root, 'auth.json'), JSON.stringify({ token: TOKEN }));
    process.env.CLOUDECLAW_USE_FAKE_AGENT = '1';
    process.env.CLOUDECLAW_PORT = '0';
    const handle = await startDaemon({ rootOverride: root });
    stop = handle.stop;
    port = handle.port;
  });
  afterEach(async () => {
    await stop?.();
    rmSync(root, { recursive: true, force: true });
    delete process.env.CLOUDECLAW_USE_FAKE_AGENT;
    delete process.env.CLOUDECLAW_PORT;
  });

  it('PATCH /api/settings updates the file on disk', async () => {
    await fetch(`http://127.0.0.1:${port}/api/settings`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ compression: { gzipAfterMinutes: 5 } }),
    });
    const onDisk = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8'));
    expect(onDisk.compression.gzipAfterMinutes).toBe(5);
  });
});
```

- [ ] **Step 3: retention test**

```typescript
// packages/daemon/src/__integration__/retention.test.ts
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SETTINGS } from '@cloudeclaw/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CleanupSweeper } from '../io/CleanupSweeper.js';
import { SessionTree } from '../core/SessionTree.js';

describe('retention enforcement', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'cc-ret-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('expired terminated sessions are removed from disk and tree', async () => {
    const tree = new SessionTree();
    const id = 'old';
    mkdirSync(join(root, id));
    writeFileSync(join(root, id, 'meta.json'), '{}');
    tree.add({
      id, parentId: null, projectId: 'p', agentType: 'claude', cwd: '/', status: 'terminated',
      reportMode: 'auto', createdAt: 0,
      endedAt: Date.now() - 1000 * 60 * 60 * 24 * 365, // 1 year ago
      title: 'old', spawnSource: 'manual-ui',
    });
    const sweeper = new CleanupSweeper({
      tree,
      sessionsDir: root,
      getSettings: () => DEFAULT_SETTINGS,
    });
    await sweeper.runOnce();
    expect(existsSync(join(root, id))).toBe(false);
    expect(tree.get(id)).toBeUndefined();
  });
});
```

- [ ] **Step 4: Run all daemon tests, expect pass**

- [ ] **Step 5: Commit**

```bash
git add packages/daemon
git commit -m "test(daemon): integration round-trips for sessions, settings, retention"
```

---

### Task 7.3 — Playwright error path E2E

**Files:**
- Replace: `packages/e2e/tests/error-path.spec.ts`

- [ ] **Step 1: Write E2E error path**

```typescript
// packages/e2e/tests/error-path.spec.ts
import { expect, test } from '@playwright/test';

test('error path: bad token shows error and clears stored token', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/token/i).fill('definitely-wrong');
  await page.getByRole('button', { name: /connect/i }).click();
  await expect(page.getByText(/invalid token/i)).toBeVisible({ timeout: 5_000 });
  // input should be empty again (token cleared from store)
  await expect(page.getByLabel(/token/i)).toHaveValue('');
});

test('error path: missing cwd surfaces SpawnModal error', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/token/i).fill('e2e-token');
  await page.getByRole('button', { name: /connect/i }).click();
  // Add project pointing somewhere we'll override below
  await page.getByRole('button', { name: /add project/i }).click();
  await page.getByLabel(/^name$/i).fill('Bad');
  await page.getByLabel(/root path/i).fill('/definitely/does/not/exist');
  await page.getByRole('button', { name: /save/i }).click();
  // Spawn (Cmd+K)
  await page.keyboard.press('Control+K');
  await expect(page.getByRole('dialog', { name: /spawn session/i })).toBeVisible();
  await page.getByRole('button', { name: /spawn/i }).click();
  await expect(page.getByText(/cwd does not exist/i)).toBeVisible({ timeout: 5_000 });
});
```

- [ ] **Step 2: Run E2E**

```bash
pnpm e2e
```
Expected: 2 passed (happy + error).

- [ ] **Step 3: Commit**

```bash
git add packages/e2e
git commit -m "test(e2e): error-path Playwright spec (bad token, missing cwd)"
```

---

### Task 7.4 — Manual test checklist

**Files:**
- Create: `docs/MANUAL-TESTS.md`

- [ ] **Step 1: Write the checklist**

```markdown
# CloudeClaw — Manual Test Checklist (Phase 0)

> Run these before tagging a release. Each item is independent; tick as you go.

## Visual + density
- [ ] Dark theme contrast acceptable for sidebar text, terminal output, and modals.
- [ ] At least one terminal pane displays Chinese text correctly.
- [ ] Long single line in terminal wraps (or scrolls) cleanly.

## Layout + responsiveness
- [ ] Resize the browser window: PaneGrid reflows; terminals re-fit (no clipped output).
- [ ] Sidebar collapse / restore (⌘B) works; main area expands.

## Tree behaviour
- [ ] Spawn 10+ sessions across 2+ projects; sidebar handles the volume without lag.
- [ ] Status colours change as sessions transition (running → idle → terminated).
- [ ] Cascade kill (right parent) confirms count and removes whole subtree.

## Keyboard shortcuts
- [ ] ⌘K opens SpawnModal.
- [ ] ⌘P filters sessions; Enter focuses + pins.
- [ ] ⌘⇧P shows command palette; running a command behaves correctly.
- [ ] ⌘W unpins focused pane.
- [ ] ⌘, opens SettingsModal.
- [ ] ⌘B toggles sidebar.
- [ ] ⌘+click on a session pins without focusing.

## Persistence
- [ ] Edit settings → reload page → values persist.
- [ ] Spawn session → reload page → tree.snapshot rehydrates the session.
- [ ] Kill daemon mid-session → restart → previously-running session shows status `crashed`.

## Network resilience
- [ ] Stop daemon while connected → reconnect banner appears with attempt count.
- [ ] Restart daemon → banner disappears; pinned sessions resume streaming (last_seq replay).

## Storage + cleanup
- [ ] Storage modal lists session sizes accurately.
- [ ] Delete session from Storage modal removes its directory and tree entry.
- [ ] Set `gzipAfterMinutes` low (e.g., 1) → terminate a session → wait → `.ndjson.gz` appears on disk.
```

- [ ] **Step 2: Commit**

```bash
git add docs/MANUAL-TESTS.md
git commit -m "docs: manual test checklist for Phase 0"
```

---

### Task 7.5 — README + Quickstart

**Files:**
- Replace: `README.md`

- [ ] **Step 1: Write README**

```markdown
# CloudeClaw

A local web app that manages multiple AI CLI sessions (Phase 0: Claude Code) in a tree:
parallel tasks, multi-project switching, master-driven spawn — all observed in one place.

## Requirements

- Node.js ≥ 20
- pnpm ≥ 9
- `claude` on `PATH` (for non-fake usage). E2E tests use a fake adapter and don't need it.

## Install

```bash
pnpm install
```

## Configure

Set a token (used by the browser, REST, WS, and MCP):

```bash
export CLOUDECLAW_TOKEN="$(openssl rand -hex 16)"
```

Or write `~/.cloudeclaw/auth.json`:

```json
{ "token": "your-secret" }
```

## Run

```bash
pnpm dev
```

Open <http://localhost:5173>, paste your token, and you're in.

## Test

```bash
pnpm test         # unit + integration (Vitest, all packages)
pnpm e2e          # Playwright happy + error paths
pnpm test:coverage  # with coverage thresholds
pnpm lint         # Biome
pnpm type-check   # tsc --noEmit per package
```

## Layout

- `packages/shared` — types + zod schemas shared by daemon and web.
- `packages/daemon` — Node.js daemon (HTTP + WS + MCP, owns SessionTree + disk persistence).
- `packages/web` — React SPA (Vite + Tailwind + Zustand + xterm.js).
- `packages/e2e` — Playwright tests.

## Phase 0 vs later

Phase 0 ships Claude only via `ClaudeAgentAdapter`; the architecture is multi-agent ready.
Phase 0.5 will plug in `GeminiAgentAdapter` (see `docs/superpowers/specs/`).

## Troubleshooting

- **Connect fails with `Invalid token`**: the daemon reads the token at startup. Restart `pnpm dev` after changing it.
- **`claude` command not found**: install Claude Code CLI or run with `CLOUDECLAW_USE_FAKE_AGENT=1` for development.
- **WS reconnect spinner forever**: check `pnpm dev` output; daemon may have crashed. See `~/.cloudeclaw/sessions/<id>/meta.json` for last state.
- **Disk filling up**: open Storage modal or lower `autoCleanup.maxTotalSizeMb` in Settings.
```

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: README with quickstart and troubleshooting"
```

---

### Task 7.6 — Coverage thresholds

**Files:**
- Modify: `packages/daemon/vitest.config.ts`
- Modify: `packages/web/vitest.config.ts`
- Modify: `packages/shared/vitest.config.ts`
- Modify: `package.json` (root scripts)

- [ ] **Step 1: Daemon coverage config**

```typescript
// packages/daemon/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/main.ts', 'src/__integration__/**'],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
      },
    },
  },
});
```

- [ ] **Step 1b: Web coverage config**

```typescript
// packages/web/vitest.config.ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test-setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/test-setup.ts'],
      thresholds: {
        lines: 70,
        functions: 70,
        statements: 70,
      },
    },
  },
});
```

(Threshold is 70 for `web` instead of 80 because xterm/DOM-heavy components are covered manually + by E2E rather than unit; raising to 80 here would force brittle DOM tests.)

- [ ] **Step 1c: Shared coverage config**

```typescript
// packages/shared/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/index.ts'],
      thresholds: {
        lines: 90,
        functions: 90,
        statements: 90,
      },
    },
  },
});
```

(Shared is mostly types + a handful of zod schemas, easy to cover thoroughly — bumped to 90.)

- [ ] **Step 2: Add root script**

In root `package.json` add:

```json
"test:coverage": "pnpm -r exec vitest run --coverage"
```

- [ ] **Step 3: Run coverage**

```bash
pnpm test:coverage
```
Expected: each package reports coverage; thresholds met. If not, either add tests or relax the threshold for the offending package (defend the change in commit message).

- [ ] **Step 4: Commit**

```bash
git add packages/daemon packages/web packages/shared package.json pnpm-lock.yaml
git commit -m "test: enable coverage thresholds (80% services-level)"
```

---

## Plan complete

All seven groups are written. The plan is ready for self-review and user approval before execution.


# CloudeClaw — 設計規格（v1 / Phase 0）

**日期**：2026-04-30
**作者**：設計階段透過 superpowers brainstorming 與使用者共同完成
**狀態**：Phase 0 設計完成，待 writing-plans 進入實作計劃

---

## 1. 概述

### 1.1 一句話

CloudeClaw 是一個**本地 Web App**，用來同時管理多個 AI CLI agent session（Phase 0 = Claude Code；Phase 0.5+ 擴 Gemini CLI 等），支援平行任務、多專案切換、主從派工。

### 1.2 目標使用情境

1. **平行任務**：多個 agent 各自處理不同任務，使用者在同一介面觀察進度
2. **多專案切換**：每個 session 綁定一個專案目錄，可在數個專案間切換
3. **主從派工 + 樹狀**：主 agent 可 spawn 子 agent，子可再 spawn 孫，形成可觀察、可追蹤的層級

### 1.3 核心特色

- 每個 terminal 是真實 AI CLI 子進程；UI 只負責容器、管理、串接
- session 樹狀組織，UI 提供「左側樹 + 右側釘選多面板」的觀察方式
- 後端為常駐 daemon，UI 是觀察視窗，可隨時關閉再連回
- 後端持久化 stdout/stderr 到磁碟，提供瀏覽 / 刪除 / 保留策略
- 跨類型 spawn：Claude 可 spawn Gemini，反之亦然（Phase 0 只有 Claude，但介面就位）

---

## 2. 凍結決策一覽（D1–D24）

| ID | 決策 |
|---|---|
| D1 | 同時支援平行任務、多專案切換、主從派工三種使用情境 |
| D2 | 子 agent 必須可觀察、可追蹤其 terminal 內容 |
| D3 | 每個 session 是某個支援的 AI CLI agent 子進程（Phase 0 = Claude Code） |
| D4 | 平台採用本地 Web App（local server + 瀏覽器） |
| D5 | session 樹狀結構，任意深度巢狀，動態 10+ 規模 |
| D6 | spawn 雙路徑：使用者手動 + agent 透過 `AgentAdapter` 提供的工具介面 |
| D7 | 子任務完成後的回報模式（自動 / 手動）由 spawn 時選擇 |
| D8 | 採用 B 佈局：左側樹 + 右側釘選多面板（自動 grid） |
| D9 | 技術棧：前端 React、後端 Node.js |
| D10 | 分階段強化：v1 富側欄 → v2 切換畫布 → v3 + minimap |
| D11 | 多專案以折疊群組呈現於側欄；所有大項都有 +/- 控制 |
| D12 | 子 session 預設繼承父 cwd，spawn 時可覆寫 |
| D13 | spawn pipeline 抽象為泛用 inbound API；保留 Slack/Asana 擴充點 |
| D14 | 後端為常駐 daemon（手動啟動），UI 是觀察視窗 |
| D15 | Session stdout/stderr 串流寫磁碟，提供瀏覽 / 刪除 / 保留策略 UI |
| D16 | 部署形態：localhost-only + 必要時公網隧道 |
| D17 | 所有 inbound 端點要求共享密鑰 / API token 認證 |
| D18 | UI 採暗色主題、標準資訊密度（v1 不提供亮色切換） |
| D19 | 採用方案 C：分層遞進（Phase 0 → 1 → 2 → 3，每階段都可用） |
| D20 | Phase 0 即包含 Settings UI 與 backlogBytes / autoCleanup / compression 設定 |
| D21 | Phase 0 起即實作 CleanupSweeper 與 CompressionService |
| D22 | Settings UI 用數字輸入框（精確值），不用滑桿 |
| D23 | 支援多個 AI CLI agent；跨類型樹狀 spawn；SessionNode 以 icon 區分 agent type |
| D24 | 採 β 路線：Phase 0 Claude-only + `AgentAdapter` 抽象 day-one；Phase 0.5 加 `GeminiAgentAdapter` |

---

## 3. 高層架構

```
┌────────────────────────────────────────────────────────────────┐
│  瀏覽器（前端 SPA，React + Vite + TS）                          │
│  ┌─────────┐  ┌──────────────────────────────────────────────┐ │
│  │ Sidebar │  │ MainArea                                     │ │
│  │ (樹+專案)│ │  PaneGrid → Pane → TerminalView (xterm.js)   │ │
│  └─────────┘  └──────────────────────────────────────────────┘ │
│  Modals: Spawn / Settings / StorageManager / KillCascade       │
└────────────────────────────────────────────────────────────────┘
                       ▲                   ▲
              WebSocket (events,           HTTP REST (settings,
               terminal stream)             storage, healthcheck)
                       │                   │
┌────────────────────────────────────────────────────────────────┐
│  Daemon (Node.js)                                              │
│                                                                │
│  ┌──────────────┐  ┌────────────────┐  ┌───────────────────┐  │
│  │ TokenAuth    │  │ DaemonCore     │  │ InboundAPI        │  │
│  │ (middleware) │  │ - SessionTree  │  │ - WSGateway       │  │
│  └──────────────┘  │ - Spawner      │  │ - RestRouter      │  │
│                    │ - LifecycleMgr │  │ - MCPServer       │  │
│                    └─────┬──────────┘  │ - (future webhooks)│ │
│                          │             └───────────────────┘  │
│       ┌──────────────────┼─────────────────────┐               │
│       ▼                  ▼                     ▼               │
│  ┌──────────┐      ┌──────────┐         ┌──────────────┐       │
│  │ DiskWriter│ ◀── │ AgentAdapter (抽象)│ ─→ PTY 子進程 │       │
│  │ NDJSON +  │      │  ClaudeAgentAdapter│   (claude CLI)│      │
│  │ backlog   │      │  [GeminiAgentAdapter Phase 0.5]   │      │
│  └──────────┘      └──────────────────────────────────┘        │
│                                                                │
│  ┌────────────────┐  ┌──────────────────┐                     │
│  │ CleanupSweeper │  │ CompressionService│                    │
│  │ (週期 retention)│  │ (terminated → gz) │                    │
│  └────────────────┘  └──────────────────┘                     │
└────────────────────────────────────────────────────────────────┘
                          │
                          ▼
                ┌──────────────────────┐
                │  本機磁碟              │
                │  ~/.cloudeclaw/      │
                │   sessions/<id>/     │
                │     stdout.ndjson    │
                │     stderr.ndjson    │
                │     meta.json        │
                │   settings.json      │
                │   tree.json          │
                │   auth.json (選用)   │
                └──────────────────────┘
```

### 3.1 元件責任

- **DaemonCore**：權威性樹狀狀態、生命週期協調，**不直接知道任何 agent 種類**（透過 `AgentAdapter`）
- **AgentAdapter（抽象）**：把「這個 agent 怎麼啟、怎麼收訊、怎麼塞工具進去、怎麼算結束」收斂在一個介面內
- **InboundAPI**：所有外部觸發點（UI WS、REST、MCPServer、未來 webhook）的統一入口；都過 TokenAuth
- **MCPServer**：daemon 內建，hosts CloudeClaw 工具集供 agent 連接（Phase 0 用於 Claude；其他支援 MCP 的 agent 可共用同一 server）
- **DiskWriter**：每個 session 一組檔案，串流寫入；提供 backlog 重放（D20 預設 50KB）
- **CleanupSweeper / CompressionService**：背景任務，依 settings 套用保留 / 壓縮策略

---

## 4. 多 Agent 抽象（`AgentAdapter`）

### 4.1 介面定義（Phase 0 day-one 必到位）

```typescript
interface AgentAdapter {
  readonly type: AgentType;            // 'claude' | 'gemini' | ...
  readonly displayName: string;
  readonly icon: string;               // 給前端用的 icon 識別字

  spawn(opts: SpawnOptions): Promise<AgentProcess>;
  registerTools(tools: CloudeClawToolset): void;       // 把 spawn 等工具注入該 agent
  detectCompletion(stream: AgentStream): CompletionSignal;
  shutdown(proc: AgentProcess, mode: 'graceful' | 'force'): Promise<void>;
}

interface SpawnOptions {
  cwd: string;
  initialPrompt?: string;
  env?: Record<string, string>;
  parentSessionId?: string;
  reportMode: 'auto' | 'manual';
}

interface AgentProcess {
  pid: number;
  stdin: Writable;
  stdout: Readable;
  stderr: Readable;
  exitPromise: Promise<{ code: number; signal: string | null }>;
}
```

> **註：`registerTools` 的職責**：把 universal CloudeClaw 工具集（如 `cloudeclaw_spawn`）翻譯成該 agent 能消費的格式並完成 wiring。對 Claude，意即 spawn 時把 daemon 內建 MCP server 的連線資訊寫進 spawn config / argv；對 Gemini（Phase 0.5），透過 Gemini Extension / MCP 機制；對未來其他 agent，可能是 function declarations 等其他形式。

### 4.2 實作規範

**Phase 0 唯一實作**：`ClaudeAgentAdapter`
- spawn argv：`claude` 加上 cwd / initial prompt / env
- 工具注入：經 MCP server（CloudeClaw 自帶 MCP server 開放給 agent 連）
- completion detection：watch claude 自身結束訊號 + 約定的 marker

**Phase 0.5 計劃**：`GeminiAgentAdapter`
- spawn argv：`gemini` CLI（具體 flag 待 Phase 0.5 探勘）
- 工具注入：經 Gemini CLI 的 MCP / Extension 機制（撰寫時 Gemini CLI 已支援 MCP）
- completion detection：依 Gemini CLI 的輸出格式調整

### 4.3 隔離原則（Phase 0 收尾驗收條件）

- DaemonCore / SessionTree / DiskWriter / CleanupSweeper / 前端**任何元件**都不能直接 import `ClaudeAgentAdapter`
- 任何 agent 種類專屬的字串、條件分支、設定 schema，必須收斂在 `AgentAdapter` 實作內
- 通過則 Phase 0.5 加 Gemini = 「新檔案 + 一個下拉選項」量級

---

## 5. 資料模型與樹狀語意

### 5.1 Session 節點

```typescript
interface SessionNode {
  id: string;                    // uuid v4
  parentId: string | null;       // null = root
  projectId: string;             // 屬於哪個專案
  agentType: AgentType;          // 'claude' | 'gemini' | ...
  cwd: string;
  status: 'starting' | 'running' | 'idle' | 'terminated' | 'crashed';
  exitCode?: number;
  pid?: number;
  reportMode: 'auto' | 'manual';
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  title: string;                 // 顯示用，可由使用者命名或自動生成
  spawnSource: 'manual-ui' | 'mcp-tool' | 'inbound-api';
  spawnSourceMeta?: object;      // e.g. mcp 來源 sessionId
}
```

### 5.2 樹操作

- **新增節點**：spawn 完成後 append；發 WS 事件 `session.created`
- **狀態變化**：發 `session.statusChanged`
- **終止**：cascade 預設啟用（kill 父 → 連子孫一起 kill），UI 必須先確認
- **移動**：Phase 0 不支援 reparent
- **持久化**：每次變動異步寫回 `tree.json`（debounce 200ms）；daemon 重啟時從 `tree.json` reconcile

### 5.3 Project

```typescript
interface Project {
  id: string;
  name: string;
  rootPath: string;
  collapsed: boolean;
  createdAt: number;
}
```

- Phase 0 提供 add / rename / delete project 的 UI
- 新 session 必須屬於某個 project；新增 project 時可指定 rootPath

---

## 6. Spawn Pipeline 與生命週期

### 6.1 兩條 spawn 路徑

```
路徑 A：使用者從 UI spawn
  SpawnModal → POST /api/sessions
       ├─ TokenAuth
       ├─ Validate (cwd 存在、project 有效、agentType 已註冊)
       ├─ DaemonCore.spawn(opts)
       │    ├─ AgentAdapter.spawn(opts)
       │    ├─ DiskWriter.openSession(id)
       │    ├─ SessionTree.addNode(...)
       │    └─ WSGateway.broadcast('session.created')
       └─ 回應 sessionId

路徑 B：Agent 透過 MCP 工具 spawn
  Agent 呼叫 MCP 工具 cloudeclaw_spawn（透過 MCP 通道，非 stdout）
       ├─ MCPServer 接收，由 daemon 在 spawn 時建立的「sessionId ↔ MCP 連線」對應決定 parent sessionId
       ├─ 同上 DaemonCore.spawn 流程
       └─ 工具回傳 sessionId 給 agent
```

### 6.2 生命週期狀態機

```
starting ──spawn 成功──▶ running ──idle 偵測──▶ idle
            │                │                   │
            │                │                   ▼
            │                │              ──收到 stdin──▶ running
            │                │
            ▼                ▼
        crashed         terminated
```

- **starting**：spawn 剛發出、尚未確認 PTY 起來
- **running**：PTY 活著、正在輸出
- **idle**：PTY 活著、超過閾值（Phase 0 預設 30s）無輸出
- **terminated**：正常結束（exit 0 或使用者 kill）
- **crashed**：非預期退出 / 訊號異常

### 6.3 Cascade kill

- UI 端：KillCascadeConfirm modal 顯示影響範圍（子孫總數、各 agent 種類分布）
- 後端：DFS 收集子樹 → 對所有節點呼叫 `AgentAdapter.shutdown(proc, 'graceful')` → 等 5s 內未退則 `force`
- DiskWriter 仍寫入到結束時間，並標記 endedAt

### 6.4 Inbound API 抽象（D13）

所有 spawn 請求最終都走 `DaemonCore.spawn(opts)`。
Phase 0 對外端點：
- `POST /api/sessions`（UI）
- MCP tool `cloudeclaw_spawn`（agent）

Phase 1+ 預留（不在 Phase 0 實作）：
- `POST /webhook/slack/...`
- `POST /webhook/asana/...`

全部都過同一條 token 驗證 + 同一個 `DaemonCore.spawn`。

---

## 7. Terminal I/O 與磁碟持久化

### 7.1 串流模型

```
PTY stdout/stderr ──▶ AgentAdapter (僅做 agent-specific 解析)
                       ├─ 推 raw bytes 至 DiskWriter
                       ├─ 推到 in-memory backlog（環狀，預設 50 KB）
                       └─ broadcast 給 WS 訂閱者
```

### 7.2 磁碟格式

- 路徑：`~/.cloudeclaw/sessions/<id>/`
  - `stdout.ndjson` / `stderr.ndjson`：每行一個 JSON `{ "ts": <epoch_ms>, "seq": <n>, "data": "<base64>" }`
  - `meta.json`：session metadata
- 設計理由：可逐行讀、可 tail、可 gzip、不依賴解析狀態

### 7.3 重連 / 重播

- WS 客戶端訂閱時可帶 `last_seq`
- DaemonCore 從 in-memory backlog（命中率高）或從磁碟（fallback）取出 > last_seq 的事件補送

### 7.4 Settings（D20）

```json
{
  "backlog": { "bytesPerSession": 51200 },
  "autoCleanup": {
    "enabled": true,
    "maxAgeDays": 14,
    "maxTotalSizeMb": 2048,
    "streamLogMaxMb": 64
  },
  "compression": {
    "enabled": true,
    "gzipAfterMinutes": 60
  }
}
```

- Settings UI 提供數字輸入框（D22）
- 變更立即套用（CleanupSweeper / CompressionService 下次循環使用新值）

### 7.5 CleanupSweeper（D21）

- 每 5 分鐘掃一次：
  1. 移除 endedAt 早於 `maxAgeDays` 的 terminated session
  2. 若總佔用 > `maxTotalSizeMb`，依 endedAt 由舊到新刪
  3. 任何單一 stream log > `streamLogMaxMb`，截斷尾端並寫 marker

### 7.6 CompressionService（D21）

- 每 5 分鐘掃 terminated session：endedAt 早於 `gzipAfterMinutes` 但尚未壓縮 → gzip
- 壓縮後路徑：`stdout.ndjson.gz` / `stderr.ndjson.gz`

### 7.7 StorageManager UI

- 列出所有 session（依 project / status / 大小排序）
- 顯示每個 session 的大小與 endedAt
- 操作：手動刪除、批次選擇、開啟所在資料夾、套用保留策略

---

## 8. 前端架構

### 8.1 技術棧

- React 18 + Vite + TypeScript
- Zustand（5 個 store）
- xterm.js + FitAddon + WebLinksAddon
- Tailwind CSS（暗色主題）
- 原生 WebSocket（不用第三方 client）
- 字型：JetBrains Mono 14px

### 8.2 元件樹

```
App
├─ ConnectionGate (token + 連線狀態)
└─ Layout
   ├─ Sidebar
   │   ├─ ProjectGroup (折疊)
   │   │   └─ SessionNode (遞迴；含 agent type icon)
   │   └─ Footer
   │       ├─ SettingsButton
   │       └─ StorageButton
   ├─ MainArea
   │   └─ PaneGrid
   │       └─ Pane
   │           └─ TerminalView (xterm.js instance)
   └─ Modals
       ├─ SpawnModal (含 agent type 下拉)
       ├─ SettingsModal
       ├─ StorageManagerModal
       └─ KillCascadeConfirm
```

### 8.3 Zustand stores

| Store | 內容 |
|---|---|
| `sessionStore` | 樹（id → SessionNode map + parent/children 索引）、選取狀態 |
| `projectStore` | project list、目前 active project |
| `uiStore` | pinned panes、focus pane、layout mode、sidebar 收合狀態 |
| `connectionStore` | WS 連線狀態、token、last_seq |
| `settingsStore` | Settings 內容（與後端 settings.json 同步） |

### 8.4 PaneGrid 行為（自動配置）

| pane 數 | 配置 |
|---|---|
| 1 | 全幅 |
| 2 | 左右各半 |
| 3 | 左欄 2 個（上下堆疊）+ 右欄 1 個 |
| 4 | 2x2 |
| 5+ | 滾動（每 pane 最小高度保證） |

Phase 2 才補手動 split / 拖拉。

### 8.5 xterm.js 整合

- 每個 Pane 一個 xterm instance
- FitAddon + ResizeObserver 處理 resize
- WebLinksAddon 讓 URL 可點
- Pane unmount 時取消 WS 訂閱、dispose xterm
- TerminalView 介接 sessionStore 的 backlog + 即時 stream

### 8.6 快捷鍵（Phase 0）

> 表格以 macOS 標記：⌘ = Cmd。Windows / Linux 對應 Ctrl。

| 鍵 | 動作 |
|---|---|
| ⌘K | 開 SpawnModal |
| ⌘P | jump to session（fuzzy search 樹） |
| ⌘⇧P | 命令面板 |
| ⌘W | 取消釘選目前 pane |
| ⌘, | 開 SettingsModal |
| ⌘B | toggle sidebar |
| ⌘+click | 釘選但不聚焦 |

---

## 9. 認證與網路邊界

### 9.1 部署形態（D16）

- 預設綁 localhost
- 需要外部觸發時透過 ngrok / cloudflared 隧道（v1 範圍內由使用者自行設置）

### 9.2 Token（D17）

- 環境變數 `CLOUDECLAW_TOKEN` 或設定檔 `~/.cloudeclaw/auth.json`
- 所有 inbound（WS、REST、未來 webhook、MCP server）都驗
- 失敗 → 401，前端 ConnectionGate 顯示重輸入
- token 在 daemon 啟動時讀取；變更需重啟 daemon

---

## 10. Phase 0 Scope

### 10.1 必含項目（v1 完整可用）

**後端**
1. Daemon（Node.js），手動 `npm start` 常駐
2. WebSocket 主通道（樹事件 + 終端串流），token 驗證
3. REST API（settings、storage 管理、healthcheck）
4. SessionTree 模型 + tree.json 持久化
5. PTY 整合（透過 AgentAdapter）
6. **`AgentAdapter` 抽象層**（D24 day-one）
7. **`ClaudeAgentAdapter`**（Phase 0 唯一實作）
8. Spawn pipeline 雙路徑（UI / MCP），統一收斂於 DaemonCore.spawn
9. CloudeClaw 自帶 MCP server（給 agent 連的工具集）
10. DiskWriter（NDJSON + in-memory backlog 50KB）
11. CleanupSweeper
12. CompressionService
13. TokenAuth middleware

**前端（暗色 + 標準密度）**
14. ConnectionGate
15. Sidebar（多專案折疊群組、SessionNode 樹、+/- 控制、agent type icon）
16. PaneGrid（自動配置）
17. TerminalView（xterm.js）
18. SpawnModal（含 agent type 下拉，Phase 0 只有 claude 選項）
19. KillCascadeConfirm
20. SettingsModal（agent 區塊預留）
21. StorageManagerModal
22. 7 個 Phase 0 快捷鍵

### 10.2 不在 Phase 0（架構保留鉤子，但不做實作）

- `GeminiAgentAdapter` 實作 → Phase 0.5
- 跨類型 spawn 實際發生（Phase 0 只有同類型 = claude → claude）
- 切換空間畫布（v2）
- minimap（v3）
- 亮色 / 系統主題
- 手動 split / 自由拖放面板
- Slack / Asana inbound webhook 實作（API 抽象保留）
- 開機自動啟動 / 系統托盤
- session 分頁、視窗外抽出
- 多瀏覽器標籤同步衝突解決（最低限：last-write-wins）

---

## 11. 錯誤處理

| 失效模式 | 偵測 | 行為 | UI 表現 |
|---|---|---|---|
| WS 斷線 | heartbeat 60s 無回應 | exponential backoff（1s→2s→4s→…→30s 上限），重連帶 `last_seq` 重播 backlog | ConnectionGate 顯示 reconnecting + 嘗試次數 |
| PTY 崩潰 | child_process 非預期 exit | session 標記 `crashed`，保留所有歷史，停止 IO，提供 Respawn 按鈕 | TerminalView 紅色橫幅「Crashed (exit N)」 |
| Daemon 崩潰 | WS 完全斷 + healthcheck 失敗 | UI 進 disconnected 模式；daemon 重啟後從 tree.json reconcile 並推送 | 全域 Toast「Daemon disconnected」 |
| 磁碟滿 | write 失敗 / 預檢配額超限 | (1) 暫停寫盤，僅 in-memory backlog (2) 觸發 emergency cleanup（drop 最舊 terminated）(3) 仍失敗則僅警告 | Toast「Disk full, paused log writes」+ Storage UI 紅徽章 |
| Token 失敗 | inbound 401 | 拒絕連線；前端清除 token 留在 Gate | ConnectionGate「Invalid token」+ 重輸入 |
| Spawn 失敗（手動 / MCP） | cwd 不存在 / 權限不足 / agentType 未註冊 | 不建 session 節點，回 error 給呼叫端 | 手動：SpawnModal 內嵌錯誤訊息；MCP：父 session 終端看到 MCP 錯誤 + 全域 toast |

---

## 12. 測試策略

| 層級 | 範圍 | 工具 | Phase 0 必備 |
|---|---|---|---|
| Unit | SessionTree、CleanupSweeper、CompressionService、TokenAuth、MCP tool handlers、Zustand stores | Vitest | ✅ |
| Unit（介面契約） | `AgentAdapter` 介面契約測試（用 fake adapter 驗證 DaemonCore 不洩漏 agent-specific 假設） | Vitest | ✅ |
| Integration | Spawn pipeline 端到端（HTTP/MCP → DaemonCore → ClaudeAgentAdapter → DiskWriter → backlog 重放）、Settings round-trip、retention 實際套用 | Vitest + 真檔案系統 + fake PTY | ✅ |
| E2E | 連線（token gate）→ 開 session → 看到串流 → spawn 子 → 釘到 grid → kill cascade → 確認清理 | Playwright（headless Chromium） | 至少 1 happy + 1 error |
| 手測 | 大量 session 視覺、resize、xterm 中文/長行、暗色對比、快捷鍵 | 人工 | 收尾驗收 |

**覆蓋目標（不卡 CI）**：services 80%+；critical path（spawn / kill / write / cleanup）100%。

---

## 13. Phase 路線圖

| Phase | 範圍 | 出貨條件 |
|---|---|---|
| **Phase 0** | §10.1 全部 | 一個使用者能本地跑、開 claude session、spawn 子、看 stream、kill cascade、設保留策略 |
| **Phase 0.5** | `GeminiAgentAdapter` + UI agent type 多一個選項 | 跨類型 spawn 實際可用；同套介面契約測試對 Gemini adapter 跑過 |
| **Phase 1** | webhook 整合（Slack/Asana）、亮色主題、開機自動啟動 | 預留鉤子完成實作 |
| **Phase 2** | 切換空間畫布、手動 split | UX 強化 |
| **Phase 3** | minimap、進階視覺 | 大規模樹的可視化 |

---

## 14. 開放問題（留給 plan 階段或 Phase 0.5）

- **idle 偵測閾值**（Phase 0 草擬 30s）：實測後可能要調或 per-agent 設定
- **MCP server 內建 vs 獨立**：Phase 0 走內建（與 daemon 同進程）。若 Phase 1 要把 MCP server 給多個 daemon 共用，需重新評估
- **多瀏覽器標籤行為**：Phase 0 用 last-write-wins。若使用者實際同時開多個分頁出現混亂，再評估強同步機制
- **Gemini CLI spawn 細節**：Phase 0.5 先做 spike，確認 spawn argv、輸出格式、stdin 互動方式
- **MCP server transport**：plan 階段決定走 stdio（per-agent subprocess proxy）還是 HTTP/SSE（daemon 開 localhost port）。後者較簡潔但多一個 listening port，需要 token 驗證

---

## 15. 路徑與檔案位置（規劃）

| 用途 | 路徑 |
|---|---|
| Daemon 主程式 | `packages/daemon/src/index.ts` |
| AgentAdapter 介面 | `packages/daemon/src/agents/AgentAdapter.ts` |
| ClaudeAgentAdapter | `packages/daemon/src/agents/ClaudeAgentAdapter.ts` |
| MCP server | `packages/daemon/src/mcp/server.ts` |
| 前端 | `packages/web/src/...` |
| 共享 types | `packages/shared/src/types.ts` |
| 使用者資料 | `~/.cloudeclaw/`（sessions / settings.json / tree.json / auth.json） |

實際 monorepo 結構（pnpm workspaces / turborepo / 單 repo）由 plan 階段決定。

---

## 16. 後續步驟

1. ✅ 設計完成（本文件）
2. ⬜ 使用者審 spec → 修訂 → 確認
3. ⬜ 進 `superpowers:writing-plans`，產出 phased implementation plan
4. ⬜ Plan 審核 → 進實作

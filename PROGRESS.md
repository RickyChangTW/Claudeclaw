# CloudeClaw 專案進度追蹤

> **這個檔案是專案的活文件**：每次完成一個步驟就在這裡打勾，session 中斷時讀這份檔案就能接回。
> 最後更新：2026-05-01（Group 3a B3 完成：Tasks 3a.1–3a.8 done，11 中的 8 個；下一步 B4 = Tasks 3a.9 + 3a.10 + 3a.11）

---

## 1. 專案一句話

CloudeClaw 是一個**本地 Web App**，用來同時管理多個 Claude Code CLI session，支援平行任務、多專案切換、主從派工三種使用情境。

---

## 2. 訪談紀錄（依時間序）

### Q1：核心問題是什麼？ ✅
- **問**：A 平行任務 / B 多專案 / C 比較對照 / D 主從派工 / E 其他
- **答**：A + B + D，且 D 的子 Claude 也要在 UI 中可追蹤觀察
- **決議**：三種情境都要支援；子 Claude 不是黑盒

### Q2：「Claude terminal」是哪一種？ ✅
- **問**：Claude Code CLI / API / 混合 / 待建議
- **答**：習慣 terminal 與 VS Code 的 Claude Code，要保留 Claude Code 完整功能（檔案操作、指令執行）
- **決議**：每個 terminal 都是真實 `claude` CLI 子進程；UI 只負責容器與管理

### Q3：容器形式？ ✅
- **問**：A 桌面 App / B 本地 Web App / C VS Code 擴充 / D CLI 多工
- **答**：B 本地 Web App
- **決議**：採用 local server (Node.js or Python) + 瀏覽器 UI 架構

### Q4：規模與結構 ✅
- **問**：A 2–3 / B 4–6 / C 7–12 / D 動態 10+
- **答**：D 的方式，且子 Claude 以**樹狀**長在主 Claude 底下
- **決議**：採用樹狀（tree）資料結構，支援任意深度巢狀；數量浮動

### Q5：派工 / 生成子 Claude 的機制？ ✅
- **問**：A 純手動 / B 自訂 MCP 工具 / C 攔截 stdout / D 兩者並存；以及完成後行為 (i)/(ii)/(iii)
- **答**：完成後行為採 (iii)；派工機制採用推薦的 D（A + B 並存）
- **決議**：
  - 雙路徑 spawn：使用者可手動 spawn；主 Claude 也可透過 CloudeClaw 提供的 MCP 工具自主 spawn
  - 子任務完成後的回報模式由 spawn 當下選擇（自動回報 / 手動轉達）

### Q6：樹狀 UI 怎麼呈現？ ✅
- **問**：A 單焦點 / B 釘選多面板 / C 空間畫布 / D 上下分層
- **答**：B（側邊樹 + 釘選多面板），並指定技術棧 React + Node.js
- **決議**：採用 B 佈局；後端 Node.js、前端 React

### Q6.5：B 中要疊加多少 C 元素？ ✅
- **問**：變體 1 富側欄 / 變體 2 可切換畫布 / 變體 3 全都要
- **答**：分階段實作 — 先變體 1，跑通後加變體 2，最後 minimap
- **決議**：MVP（v1）= B + 富資訊側欄；v2 = + 可切換畫布；v3 = + minimap

### Q7：多專案（use case B）怎麼跟樹狀結構共存？ ✅
- **問**：A 專案分頁 / B 多專案折疊側欄 / C 全域單樹 + 專案 tag；以及 子 cwd (i)/(ii)/(iii)
- **答**：B + (iii)；額外要求：所有可摺疊大項都要 +/- 按鈕；**保留 Slack / Asana 驅動 spawn 的可能性**
- **決議**：
  - 多專案側欄折疊群組，root 區一級項目都可 +/- 收合
  - 子 session 預設繼承父的 cwd，但 spawn 時可覆寫
  - **新增架構要求**：spawn pipeline 必須抽象成可由外部 trigger 觸發的 inbound API（Slack/Asana 是首批假想客戶）

### Q8：Session 持久化 ✅
- **問**：A UI 關 = session 殺 / B 後端 daemon / C 兩種模式；以及啟動方式 (i)–(iv) 與資料保存 (x)/(y)
- **答**：B + (i) + (y)，並要求**可刪除/清理舊輸出空間**
- **決議**：
  - 後端為常駐 daemon，UI 是觀察視窗，可隨時關閉再連回
  - 啟動方式：手動 `npm start`（v1 範圍）；之後可選擇加開機自動 / 托盤 app
  - 每個 session 的 stdout/stderr 串流寫到磁碟（可重播、可回看）
  - 提供「儲存空間管理」UI：可瀏覽舊 session 輸出、手動刪除、設保留策略

### Q9：認證與存取範圍 ✅
- **問**：9a 監聽範圍（A localhost / B 0.0.0.0 / C localhost+隧道 / D 之後再說），9b 認證 (i)/(ii)/(iii)
- **答**：9a-C + 9b-(ii)
- **決議**：
  - 後端綁 localhost；需要外部觸發（Slack/Asana）時透過 ngrok / cloudflared 隧道
  - 所有 inbound 端點（UI WebSocket、REST API、未來 webhook）一律要求共享密鑰 / API token
  - token 設定方式：環境變數 / 設定檔（具體形式 spec 階段決定）

### Q10：視覺風格 ✅
- **問**：A 暗色 / B 亮色 / C 跟系統；資訊密度 (i)/(ii)/(iii)
- **答**：A + (ii)
- **決議**：暗色主題、標準資訊密度（v1 預設不可切換亮色，未來再加）

### 訪談階段：完成 ✅
重要設計議題已都有答案；接下來進入「提出 2-3 種實作方案 → 提出 design → 寫 spec」。

---

## 3. 已確認決策（凍結）

| # | 決策 | 來源 |
|---|------|------|
| D1 | 同時支援平行任務、多專案切換、主從派工三種使用情境 | Q1 |
| D2 | 子 Claude 必須可觀察、可追蹤其 terminal 內容 | Q1 |
| D3 | 每個 session 是某個支援的 AI CLI agent 子進程（Phase 0 = Claude Code；後續可擴 Gemini CLI 等） | Q2、D23 |
| D4 | 平台採用本地 Web App（local server + 瀏覽器） | Q3 |
| D5 | session 採樹狀結構，任意深度巢狀，動態 10+ 規模 | Q4 |
| D6 | spawn 雙路徑：使用者手動 + agent 透過 AgentAdapter 提供的工具介面（Claude 走 MCP；其他 agent 走各自支援的擴充機制） | Q5、D23 |
| D7 | 子任務完成後的回報模式（自動 / 手動）由 spawn 時選擇 | Q5 |
| D8 | 採用 B 佈局：左側樹 + 右側釘選多面板（自動 grid） | Q6 |
| D9 | 技術棧：前端 React、後端 Node.js | Q6 |
| D10 | 分階段強化：v1 富側欄 → v2 切換畫布 → v3 + minimap | Q6.5 |
| D11 | 多專案以折疊群組呈現於側欄；所有大項都有 +/- 控制 | Q7 |
| D12 | 子 session 預設繼承父 cwd，spawn 時可覆寫 | Q7 |
| D13 | spawn pipeline 抽象為泛用 inbound API；保留 Slack/Asana 等外部整合擴充點 | Q7 |
| D14 | 後端為常駐 daemon（手動啟動），UI 是觀察視窗 | Q8 |
| D15 | Session stdout/stderr 串流寫磁碟，提供瀏覽 / 刪除 / 保留策略 UI | Q8 |
| D16 | 部署形態：localhost-only + 必要時公網隧道（ngrok/cloudflared） | Q9 |
| D17 | 所有 inbound 端點要求共享密鑰 / API token 認證 | Q9 |
| D18 | UI 採暗色主題、標準資訊密度（v1 不提供亮色切換） | Q10 |
| D19 | 採用方案 C：分層遞進（Phase 0 → 1 → 2 → 3，每階段都可用） | 方案選擇 |
| D20 | Phase 0 即包含 Settings UI 與下列可調設定：backlogBytes（預設 50 KB）、autoCleanup（含 maxAgeDays、maxTotalSizeMb、streamLogMaxMb）、compression（含 gzipAfterMinutes） | Section 4 |
| D21 | 後端 Phase 0 起即實作 CleanupSweeper（週期性套用 retention 規則）與 CompressionService（terminated session 排程 gzip） | Section 4 |
| D22 | Settings UI 中 backlog 設定用數字輸入框（精確 KB 值），不用滑桿；其他設定也偏向數字輸入 | Section 4 |
| D23 | 支援多個 AI CLI agent；採跨類型樹狀 spawn（任何 agent 可開出任一支援類型的子 session）；SessionNode 以 icon 區分 agent type | 新需求 |
| D24 | 採 β 路線：Phase 0 出 Claude-only 但 `AgentAdapter` 抽象層 day-one 到位；Phase 0.5 加 `GeminiAgentAdapter` 驗證抽象 | 新需求 |

---

## 4. 待釐清清單（尚未變成決策）

- [ ] 同時 session 數量規模（影響佈局）
- [ ] 主從派工的觸發方式
- [ ] 子任務狀態追蹤的 UI 呈現
- [ ] 專案註冊與切換 UX
- [ ] Session 生命週期（關閉視窗後是否保留）
- [ ] 技術棧（Node vs Python；前端框架）
- [ ] 視覺風格

---

## 5. 實作進度（活清單）

### Phase 0：訪談與設計
- [x] 啟動 brainstorming skill
- [x] 啟動 visual companion server（http://localhost:50173）
- [x] Q1 核心問題
- [x] Q2 Claude terminal 類型
- [x] Q3 容器形式
- [x] Q4 規模與結構（樹狀）
- [x] Q5 派工機制與回報模式
- [x] Q6 樹狀 UI 呈現方式（B 佈局）
- [x] Q6.5 B+C 元素濃度（分階段：富側欄 → 切換畫布 → minimap）
- [x] Q7 多專案整合（B + iii + 折疊大項 + 外部 spawn 擴充點）
- [x] Q8 Session 持久化（daemon + 手動啟動 + 磁碟儲存可刪除）
- [x] Q9 認證與存取範圍（localhost + 隧道 + token）
- [x] Q10 視覺風格（暗色 + 標準密度）
- [x] 提出 2-3 種實作切片方案（選定 C：分層遞進）
- [x] 設計 Section 1：高層架構（已確認）
- [x] 設計 Section 2：資料模型與樹狀語意（已確認）
- [x] 設計 Section 3：Spawn pipeline 與 session 生命週期（已確認）
- [x] 設計 Section 4：Terminal I/O 與磁碟持久化（已確認，Phase 0 已加 Settings/cleanup/compression）
- [x] 設計 Section 5：前端元件與狀態管理（2026-04-30 確認）
- [x] 設計 Section 6：Phase 0 範圍、錯誤處理、測試策略（2026-04-30 確認，含多 agent 抽象擴張）
- [ ] 完成設計確認後寫 spec
- [ ] spec 自審
- [ ] 使用者審核 spec
- [ ] 進入 writing-plans skill

### Phase 1：撰寫 spec

> **採 B 路線**：草稿已存在於 `docs/superpowers/specs/2026-04-30-cloudeclaw-design.md`（2026-04-30 一次性產出，待逐章審核）。本階段對草稿**逐章驗收 → 通過打勾，不過就重寫該章**。
>
> **每章驗收標準**：
> (a) 涵蓋對應 brainstorming 結論 / 凍結決策
> (b) 內部一致、與其他章節不衝突
> (c) 無 placeholder（TBD / TODO / 未填）
> (d) 無歧義（同一句話不會被解讀成兩種意思）
> (e) 使用者明確確認

- [x] 草稿一次性產出（v0，2026-04-30）
- [x] 建立 spec 章節驗收 checklist（本節，2026-04-30）
- [x] §1 概述（一句話 / 使用情境 / 核心特色）（2026-04-30 通過）
- [x] §2 凍結決策一覽（D1–D24 全列）（2026-04-30 通過）
- [x] §3 高層架構（拓撲圖 + 元件責任）（2026-04-30 修正：箭頭方向、加 MCPServer）
- [x] §4 多 Agent 抽象（AgentAdapter 介面 / Phase 0 實作 / 隔離原則）（2026-04-30 修正：加 registerTools 註）
- [x] §5 資料模型與樹狀語意（SessionNode / Project / 樹操作 / 持久化）（2026-04-30 通過）
- [x] §6 Spawn Pipeline 與生命週期（兩條路徑 / 狀態機 / cascade kill / inbound API）（2026-04-30 修正：MCP 識別描述）
- [x] §7 Terminal I/O 與磁碟持久化（串流 / 格式 / 重連 / settings / sweeper / compression）（2026-04-30 通過）
- [x] §8 前端架構（技術棧 / 元件樹 / 5 stores / PaneGrid / xterm / 快捷鍵）（2026-04-30 修正：3 pane 描述、跨平台快捷鍵註）
- [x] §9 認證與網路邊界（部署 / token）（2026-04-30 通過）
- [x] §10 Phase 0 Scope（必含項目 + 不在 Phase 0）（2026-04-30 通過）
- [x] §11 錯誤處理（6 種失效模式表格）（2026-04-30 修正：spawn 失敗涵蓋兩路徑）
- [x] §12 測試策略（unit / integration / e2e / 覆蓋目標）（2026-04-30 通過）
- [x] §13 Phase 路線圖（0 / 0.5 / 1 / 2 / 3）（2026-04-30 修正：Phase 1 措辭）
- [x] §14 開放問題（含 MCP transport 補加）（2026-04-30 完成）
- [x] §15 路徑與檔案位置（2026-04-30 通過）
- [x] §16 後續步驟（2026-04-30 通過）
- [x] 全文 spec self-review（2026-04-30 補修：§6.1 MCP 通道措辭、§3 disk box 加 auth.json）
- [x] 使用者 final approval（2026-04-30，使用者已 git commit 並核准）
- [x] 進入 `superpowers:writing-plans` skill（2026-04-30 啟動）

### Phase 2：撰寫實作計劃

> 切片策略：**單一 plan**（CloudeClaw Phase 0 是 daemon + frontend 高整合系統），內部按執行順序分 7 個 Group，每寫完一節等使用者審。
>
> Plan 文件位置：`docs/superpowers/plans/2026-04-30-cloudeclaw-phase0.md`

**Pre-write 決策（2026-04-30 鎖定）**

| # | 議題 | 決議 |
|---|---|---|
| PD1 | Monorepo 結構 | **(a) pnpm workspaces** |
| PD2 | TypeScript strictness | **(a) `strict: true` 全開** |
| PD3 | Lint/Format | **(b) Biome 一個工具** |
| PD4 | Plan 章節粒度 | **(a) 每章 1 PR 的量** |
| PD5 | 第一個 demo milestone | **(b) 最小 end-to-end hello world**（tracer-bullet） |

**A. Pre-write**
- [x] PD1–PD5 決議（2026-04-30）
- [x] File Structure 全清單（2026-04-30 通過）

**B. Plan 章節（依執行順序，每章寫完等使用者審）**
- [x] Plan §0：Header（Goal / Architecture / Tech Stack）+ File Structure（2026-04-30 寫入 plan 文件，等使用者審）
- [x] Plan §1：Group 1 — Project skeleton（2026-04-30 寫入，等使用者審）
- [x] Plan §2：Group 2 — Shared contracts（2026-04-30 寫入，等使用者審）
- [x] Plan §3a：Group 3 第一半 — Daemon tracer-bullet（2026-04-30 寫入，等使用者審）
- [x] Plan §3b：Group 3 第二半 — Daemon production hardening（2026-04-30 寫入，等使用者審）
- [x] Plan §4：Group 4 — Frontend skeleton（2026-04-30 寫入，等使用者審）
- [x] Plan §5a：Group 5 第一半 — Sidebar / ProjectGroup / SessionNodeView / TerminalView / PaneGrid（2026-04-30 寫入，等使用者審）
- [x] Plan §5b：Group 5 第二半 — SpawnModal / SettingsModal / StorageManagerModal / KillCascadeConfirm / 快捷鍵 / wire-up（2026-04-30 寫入，等使用者審）
- [x] Plan §6：Group 6 — Wiring + hello world（2026-04-30 寫入，等使用者審）
- [x] Plan §7：Group 7 — Quality gates（2026-04-30 寫入，等使用者審）

**C. Post-write（每 batch 跑 spec coverage / placeholder / type consistency 三項掃描；每 batch 完成後在子項寫詳細註記，session 重啟可從未勾選 batch 接續）**

- [x] **Self-review batch 1：§1 + §2**（2026-04-30 通過，**無修正**）
  - **Spec coverage**：§3 高層架構 / §4.1 lightweight agent types / §5.1 SessionNode / §5.3 Project / §7.4 Settings + DEFAULT_SETTINGS / §3 WS event surface / §6.4 Inbound REST contracts / §8.1 前端技術棧 / §15 路徑與檔案位置 全覆蓋。§9 / §11 / §12 此階段刻意不覆蓋（在 §3+ 後續 group），符合切片設計。
  - **Placeholder scan**：全文 grep `TBD|TODO|未填|fill in|implement later` → 0 命中。Forward reference（如 §1.5「daemon port 8787 placeholder finalised in Group 3」、§1.6「webServer in Group 6」、§1.3「Real types in Group 2」）皆能對應到後續 group，合法。
  - **Type consistency**：`greet()`、`AgentType` 字面 union、`SpawnOptions`（含後加的 `sessionId?`）、`SettingsSchema`/`Settings`/`DEFAULT_SETTINGS`、`ServerEvent` kinds（`session.created`/`statusChanged`/`stream.data`/`tree.snapshot` 等）、`CreateSessionRequestSchema` 等 zod schemas — 跨所有後續 group 一致。
- [x] **Self-review batch 2：§3a + §3b**（2026-04-30 跑完掃描 + inline 全部修完）

  - **Spec coverage 結果**：
    - ✅ §3 元件責任、§4.2 ClaudeAgentAdapter、§4.3 隔離原則（落到 §7.1）、§6.1 path A/B、§6.2 lifecycle 狀態機（含 idle）、§6.3 cascade kill、§6.4 inbound 抽象、§7.1–7.6 串流/格式/重連/Settings/Cleanup/Compression、§9 TokenAuth、§15 路徑（除 1 項小差異）— 全覆蓋。
    - ❌ **Gap A：§11「磁碟滿」處理未實作**。spec 要求 (1) 暫停寫盤 (2) 觸發 emergency cleanup (3) 仍失敗則僅警告。`DiskWriter.appendStdout/Stderr` 沒 try/catch；`CleanupSweeper` 沒 emergency 觸發 hook。
    - ❌ **Gap B：Settings REST routes 完全沒被加入 plan**。`§3b.2` 只建 SettingsService 類別、`§3b.11` 只加 project routes、`§3b.12` 只加 storage routes。**`GET /api/settings`、`PATCH /api/settings` 兩個端點沒任何 task 加入 RestRouter**，但 §4.1 `RestClient.getSettings` / `patchSettings` 與 §5b.2 `SettingsModal` 都假設它們存在。
    - 🟡 Note Q：spec §15 寫 `packages/daemon/src/mcp/server.ts`；plan §0 file structure 與 §3b.5 都用 `packages/daemon/src/inbound/MCPServer.ts`。可接受偏移（plan 把 MCPServer 視為 InboundAPI 子元件），但 plan 沒明確說明這個刻意改動。

  - **Placeholder scan 結果**（skill 嚴禁「描述要做什麼但不給 code」）：
    - ❌ **§3b.1 Step 2** rewrite WSGateway test：bullet 描述、無實際 code。
    - ❌ **§3b.5 Step 5** mount MCP in HttpServer：只一行片段。
    - ❌ **§3b.5 Step 6** update ClaudeAdapter for mcpEndpoint：描述為主、code 片段不完整。
    - ❌ **§3b.7 Step 4** Spawner ↔ LifecycleMgr 整合：只描述「accept optional lifecycle and call nudge/observe/forget」、無 code。
    - ❌ **§3b.8 Step 4** WSGateway subscribe.stream filter + last_seq 重播：bullet 描述、無 code。
    - ❌ **§3b.8 Step 5** Spawner.getBacklog：一行描述。
    - ❌ **§3b.11 Step 3** project routes in RestRouter：bullet 描述、無 code。
    - ❌ **§3b.12 Step 1** storage routes test：comment-only 假 test。
    - ❌ **§3b.12 Step 2** storage routes：bullet 描述、無 code。
    - ❌ **§3b.13 Step 1 結尾** 自承 “(Spawner + WSGateway + HttpServer constructors must be updated to accept the new dependencies introduced across 3b.2–3b.12)” —— 等同直接坦承 constructor 演進在前面 task 沒寫。

  - **Type / wiring consistency 結果**：
    - ✅ `AgentAdapter` 介面、`AgentProcess`、`AgentStream`、`CompletionSignal` 在 FakeAdapter / ClaudeAdapter 都對得上。`Spawner.spawn` 所有 caller（test / REST / MCP / contract test）參數齊全。`Replay.since(sessionId, seq, backlog)` 簽名一致。`SettingsService.load/current/patch/on('changed')` 與 `§3b.13` index.ts 一致。`TreePersistence` 訂閱 `created/updated/deleted` 與 `SessionTree` 事件名一致。`MCPServer.invokeSpawnTool` 測試 seam 與真 handler 都收斂在 `Spawner.spawn`。
    - ❌ **HttpServerOpts 演進不完整**：§3a.9 起 baseline `{ token, host, port, spawner, tree, startedAt }` → §3b 期間應該長出 `lifecycle`、`projects`、`settings`、`sessionsDir`、`mcp`，但只 §3b.5 mcp / §3b.6 lifecycle 有口頭交代；`projects`、`settings`、`sessionsDir` 都到 §3b.13 final wire-up 才出現。
    - ❌ **SpawnerOpts 演進不完整**：§3b.13 final wire-up 出現 `settings`、`backlogs` 兩個新 dep，但 §3b.7 / §3b.8 沒明寫 SpawnerOpts 結構修改。
    - ❌ **`Spawner.attachLifecycle(lifecycle)` 方法 §3b.7 沒介紹**，§3b.13 直接 call。
    - ❌ **RestDeps 演進不完整**：§3b.6 提到加 `lifecycle`，§3b.11/§3b.12 隱含加 `projects`、`sessionsDir`，但都用 bullet 描述帶過。

  - **嚴重度評估**：Gap A、Gap B 是真實覆蓋缺口（spec 必須項缺實作）；placeholder 與 wiring 演進屬於 skill 違規但可由「補一個 fix-up task」一次性處理；Note Q 屬可接受偏移、加註即可。

  - **修正紀錄（2026-04-30 已 inline 全部修完）**：
    - **Gap B**：§3b.2 加 Step 5（RestRouter `/api/settings` GET/PATCH + `RestDeps.settings`）、Step 6（routes 整合測試）、Step 7-8（run + commit）。
    - **Gap A**：§3b.9 加 Step 5–6（DiskWriter `paused` 旗標 + ENOSPC try/catch + `on('paused'/'resumed')`）、Step 7–8（CleanupSweeper.emergencyCleanup + 測試）、Step 9（§3b.13 wire-up 規範：disk.on('paused') → sweeper.emergencyCleanup → disk.resume）、Step 10–11（run + commit）。
    - **§3b.1 Step 2** 改寫：實際 WSGateway test code（用 HttpServer.getServer() 共享 port）。
    - **§3b.5 Step 5** 改寫：HttpServer.attach(mcp) 完整 code + HttpServerOpts cumulative 介面。
    - **§3b.5 Step 6** 改寫：`SpawnOptions.sessionId?` 在 shared 加；Spawner.spawn 在 UUID 後 `{ ...opts, sessionId: id }` 傳給 adapter；ClaudeAdapter 把 `<session>` placeholder 替換成 sessionId。
    - **§3b.6 Step 5** 改寫：DELETE handler 改用 `lifecycle.killCascade`；HttpServerOpts/RestDeps 加 lifecycle；Spawner 加 `has(id)` helper。
    - **§3b.7 Step 4** 改寫：Spawner 加 `attachLifecycle(lifecycle)` 方法 + `lifecycle?.observe/nudge/forget` 完整接點。
    - **§3b.8 Step 4** 改寫：WSGateway 完整 subscribe.stream filter + last_seq 重播 code。
    - **§3b.8 Step 5** 改寫：SpawnerOpts 加 `settings`/`backlogs`；Spawner.spawn 內部建 Backlog 並寫進共享 Map；註明 Phase 0 不在 exit 時刪 backlog（給晚到的 reconnect 用）。
    - **§3b.11 Step 3** 改寫：完整 project routes（GET/POST/PATCH/DELETE）+ RestDeps cumulative。
    - **§3b.12 Step 1** 改寫：完整 storage routes test code（含 list + delete-terminated）。
    - **§3b.12 Step 2** 改寫：完整 storage routes code + active-session 409 守門。
    - **§3b.13 Step 1** 把自承註解移除，改成「已在前面 task 文件化的 cumulative」+ 三條 wire-up 待辦（settings.updated 廣播、project events 廣播、disk pause 處理）。
    - **Note Q**：plan §0 file structure 後加「Notable deviations from spec §15」段落，列出 MCP / LifecycleMgr / ProjectStore 的路徑差異原因。

  - **修正後狀態**：所有 placeholder 已用實際 code 取代；HttpServerOpts / SpawnerOpts / RestDeps 在每個引入新 dep 的 task 都明確列出 cumulative 形態；§11 disk-full、Settings REST 端點皆有實作；plan 與 spec §15 的差異已標註為 deliberate。**Batch 2 通過**。
- [x] **Self-review batch 3：§4 + §5a + §5b**（2026-04-30 跑完掃描 + inline 修補）
  - **Spec coverage 結果**：
    - ✅ §8.1 技術棧（zustand/xterm 在 §4.1 補裝）/ §8.2 元件樹 / §8.3 5 stores（connection/session/project/ui/settings 都建好且 applyEvent 對 ServerEvent kinds）/ §8.4 PaneGrid（1/2/3/4/5+ 含 `data-layout`）/ §8.5 xterm（FitAddon、WebLinksAddon、ResizeObserver、JetBrains Mono 14px）/ §8.6 7 快捷鍵（⌘K/P/⇧P/W/,/B 在 useShortcuts；⌘+click 在 SessionNodeView）/ §9.2 token UI（ConnectionGate 用 `/api/health` 驗）/ §11 (PTY crashed banner / token failed UI / disconnect banner — 後者入 §6)。
    - ❌→✅ **Gap：§10.1 #20 「SettingsModal（agent 區塊預留）」**：原 §5b.2 SettingsModal 只 backlog/autoCleanup/compression 三段，沒「Agents」區塊。**已補**一個 reserved Agents fieldset（含註解 Phase 0.5 會填內容）。
  - **Placeholder scan 結果**：
    - ✅ useTerminal `NOOP_SUBSCRIBE` 預設值 — §6.2 已記載要拿掉換成 wsClient context，forward reference 合法。
    - ❌→✅ **§5b.1 Step 1**「Add corresponding setter implementations」沒給 setter code。**已補**：完整改寫 uiStore.ts，明列 showModal/closeModal 與 reset 的實作，並把 §4.4 的舊版整個替代。
    - ❌→✅ **§5b.6 Step 1**「Update Sidebar.tsx to accept optional onSettings/onStorage props and forward to Footer」一行描述、無 code。**已補**：Sidebar 完整 props interface + forwarding code。
  - **Type / wiring consistency 結果**：
    - ✅ `useShortcuts` modal kinds（spawn/settings/session-picker/command-palette）⊆ `uiStore.ModalKind` union（含 storage/kill-cascade）— 一致。
    - ✅ store `applyEvent` 對 ServerEvent kinds 完整覆蓋（session/project/settings/toast/pong/stream.data）。
    - ✅ Modal `client: Pick<RestClient, …>` 列出的所有 method（createSession / patchSettings / listStorage / deleteStorageSession / deleteSession / patchProject / createProject）皆存在於 §4.1 RestClient。
    - ✅ `SessionNodeView.onSelect(id, { withMeta })` 與 §5a.3 caller、`Pane.onUnpin` 與 `uiStore.unpinSession` 介面一致。
    - ❌→✅ **§5a.2 Step 3 bug**：原本 `Object.values(useSessionStore.getState().nodes).filter(...)` 寫在 `.map()` 內 — 不會訂閱 sessionStore，session 新增不會反應在 child count。**已修**：把 `useSessionStore((s) => s.nodes)` 拉到 Sidebar 頂層 hook subscribe。
    - ❌→✅ **§5b.6 Step 1 selector 浪費**：原本 `useUIStore((s) => () => s.showModal('storage'))` 每次 render 產生新 fn ref。**已修**：改用 `const showModal = useUIStore((s) => s.showModal)` 取穩定 fn ref，inline `() => showModal('settings')`。
    - ❌→✅ **`agentLabel` 簽名只收 AgentType**，但 §5b.4 caller 用 `as never` cast 繞過。**已修**：`agentLabel(type: AgentType | string)`，並把 §5b.4 的 `as never` 拿掉。

  - **修正後狀態**：spec §10.1 #20 reserved Agents 區塊已補；2 處 placeholder violations 改成完整 code；2 個 runtime bug（zustand 訂閱遺漏 / selector 浪費）修好；agentLabel 簽名清掉 hack。**Batch 3 通過**。
- [x] **Self-review batch 4：§6 + §7**（2026-04-30 跑完掃描 + inline 修補）
  - **Spec coverage 結果**：
    - ✅ §7.3 last_seq replay：§6.2 wsClient.subscribeStream 帶 lastSeq；後端 §3b.8 重播；前端 §6.1 reconnect 後自動 re-subscribe — 端到端串好。
    - ✅ §11 失效模式 UI 對應：WS 斷線（§6.1 ConnectionStatusBanner）/ PTY 崩潰（§5a.4 紅色 banner）/ Daemon 崩潰（同 WS 斷線 + reconnect attempt 計數）/ 磁碟滿（§3b.9 server 廣播 toast → §4.6 Toast）/ Token 失敗（§4.5 ConnectionGate）/ Spawn 失敗（§5b.1 SpawnModal 內嵌錯誤）— 全部六種模式都有對應 UI。
    - ✅ §12 測試策略 4 層全到位：Unit（散落各 task）/ Unit 介面契約（§7.1）/ Integration（§7.2 三條）/ E2E（§6.6 happy + §7.3 error）/ Manual（§7.4 checklist）。
    - ✅ §10.1 #8「Spawn pipeline 雙路徑」：UI 路徑 §3a.9 + MCP 路徑 §3b.5 + 整合測試 §7.2 + E2E §6.6 都覆蓋。
    - ✅ §13 Phase 路線圖：plan §0 Roadmap 表反映。

  - **Placeholder scan 結果**：
    - ✅ `CLOUDECLAW_USE_FAKE_AGENT=1`：§6.6 daemon index.ts switch / Playwright config / §7.2 integration 一致。
    - ❌→✅ **§6.1 Step 1**「Add to WSClientOpts ... Add internal state ... Update connect() ...」全是 bullet 描述。**已補**：完整 WSClient class（含 reconnect / heartbeat / subscribeStream / onPhase 2-arg / 'reconnecting' phase）一次貼到 Step 1。
    - ❌→✅ **§6.1 Step 3**「Apply the changes outlined in Step 1」placeholder。**已修**：改成「Code already in Step 1; skip if tests pass」（Step 1 已含完整 code）。
    - ❌→✅ **§6.1 Step 7** App.tsx onPhase 接 (phase, attempt)：原本只一行描述。**已補**：完整 `onPhase((phase, attempt) => { setPhase + setAttempt })` code + cleanup。
    - ❌→✅ **§6.2 Step 1** subscribeStream 是 stub with comments。**已修**：說明 §6.1 已實作，Step 1 變成 cross-reference。
    - ❌→✅ **§6.2 Step 2** WSClientContext「描述」。**已補**：完整 `wsClientContext.ts`（createContext + WSClientProvider + useWSClient）。
    - ❌→✅ **§6.2 Step 3** TerminalView/Pane/useTerminal 更新「描述」。**已補**：完整 App.tsx (含 useState wsClient + Provider gating) + useTerminal.ts (drop subscribeStream 參數，改 useWSClient context) + TerminalView.tsx + Pane/PaneGrid 拿掉 subscribeStream prop forwarding 的 code。
    - ❌→✅ **§6.2 Step 5** test mock 更新「描述」。**已補**：完整 vi.mock useTerminal 範本 + 移除 subscribeStream prop 的指引。
    - ❌→✅ **§6.6 Step 2** Playwright `webServer` 只 daemon 一條 + comment「a second webServer for the web UI ... if not, run them concurrently」。**已修**：補上 web webServer entry（Playwright ≥1.32 array 形式），並保留低版本 fallback 註解。
    - ❌→✅ **§7.6 Step 1**「Apply analogous coverage blocks to web / shared」描述。**已補**：分別給 web (jsdom, threshold 70 — 因 xterm/DOM 重元件靠 manual+E2E)、shared (threshold 90 — 純 types + zod 易覆蓋) 兩份完整 vitest config。

  - **Type / wiring consistency 結果**：
    - ✅ `WSClient.subscribeStream(sessionId, onData, lastSeq?)` 簽名 — 統一在 §6.1 step 1 的全 class code 內定義；§6.2 useTerminal 使用 2-arg 形式（lastSeq optional 兼容）。
    - ❌→✅ **`WSClient.onPhase` 從 1 → 2 參數**：§4.2 簽名 `(phase) => void`，§6.1 改 `(phase, attempt) => void`。**已修**：§6.1 Step 1 完整 class 直接定義 2-arg；§4.2 既有測試不直接測試 onPhase，無 break。
    - ❌→✅ **`ConnectionPhase` 加 'reconnecting'**：§4.2 union 只 5 值，§6.1 ConnectionStatusBanner 用 `'reconnecting'`。**已修**：§6.1 Step 1 完整 class 重新定義 6 值 union（含 `'reconnecting'`），supersede §4.2 舊定義。
    - ✅ `ConnectionStatusBanner` 用 phase 值 ⊆ 完整 ConnectionPhase。
    - ✅ E2E selectors vs 元件實際渲染：對齊（getByLabel/token、getByRole/connect、getByTestId/node-row、getByText/fake line 0、getByRole/dialog spawn session、getByRole/button kill <id> 與 kill confirmation 都對得上 §4.5 / §5a / §5b 元件 ARIA + data-testid）。
    - ✅ `RestClient` 公開 method：createSession / deleteSession / patchSettings / getSettings / listStorage / deleteStorageSession / createProject / patchProject — Modal `Pick<RestClient, …>` 引用全部存在。
    - ❌→✅ **§4.5 ConnectionGate bug**：401 後本地 `draft` state 沒清，會讓 §7.3 E2E `toHaveValue('')` 失敗。**已修**：catch 內加 `setDraft('')`。

  - **修正後狀態**：8 處 placeholder 全改成完整 code；2 個 type 不一致（onPhase 簽名變更 / 'reconnecting' phase 缺）由 §6.1 Step 1 整段重寫一次解決；ConnectionGate draft bug 修好；Playwright multi-server config 補完；coverage config 三 package 都有獨立 thresholds。**Batch 4 通過**。

---

**全部 4 個 batch 自審通過**（2026-04-30）。Plan 文件已修補成執行就緒狀態。
- [ ] 使用者 final approval
- [ ] 選擇執行模式（subagent-driven / inline）

### Phase 3：實作（細節待計劃確認後展開）
- [ ] _尚未展開_

### Phase 4：驗證與交付
- [ ] _尚未展開_

---

## 6. Session 復原指引（2026-04-30 — Group 1 進行中）

**目前進度（最後更新：2026-05-01，Group 2 完成 5/5）：**

| 階段 | 狀態 |
|---|---|
| Phase 0：設計（訪談 + 6 個 spec 章節） | ✅ 完成 + commit |
| Phase 1：撰寫 spec（16 章） | ✅ 完成 + final approval |
| Phase 2：撰寫 plan（7 group / 66 task） + 4-batch self-review | ✅ 全通過 + commit |
| **Phase 3：實作（subagent-driven 模式）** | 🟡 **進行中** |
|   ├─ Group 1（project skeleton, 7 task） | ✅ 7/7 done |
|   ├─ Group 2（shared contracts, 5 task） | ✅ 5/5 done |
|   ├─ Group 3a（daemon tracer-bullet, 11 task） | 🟡 8/11 done（B1+B2+B3 完成；B4 待） |
|   ├─ Group 3b（daemon hardening, 13 task） | ⬜ |
|   ├─ Group 4（frontend skeleton, 7 task） | ⬜ |
|   ├─ Group 5a（frontend components 1/2, 5 task） | ⬜ |
|   ├─ Group 5b（frontend components 2/2, 6 task） | ⬜ |
|   ├─ Group 6（wiring + hello world, 6 task） | ⬜ |
|   └─ Group 7（quality gates, 6 task） | ⬜ |
| Phase 4：驗證與交付 | ⬜ |

### Group 1 完成清單

| Task | Status | 主要 commits |
|---|---|---|
| 1.1 pnpm workspace | ✅ | `d731ceb` + `98b888c` (`coverage/` + `*.tsbuildinfo` gitignore) |
| 1.2 TS strict + Biome | ✅ | `de1afb4`（Biome 2.x→pin `^1.9.4`） |
| 1.3 packages/shared | ✅ | `0db6250` |
| 1.4 packages/daemon | ✅ | `27dc63d` + `15abc9f`（shared exports `default`）+ `a354686`（vitest `pool: 'vmThreads'`） |
| 1.5 packages/web | ✅ | `0568ef7` + `db14dbf`（`tsc --noEmit` + `import type { JSX }`） |
| 1.6 packages/e2e | ✅ | `52b13ca` + `adcda27`（test-results gitignore）+ `3c379dd`（`noEmit: true` + scoped ignore） |
| 1.7 root `pnpm dev` | ✅ | `e0b457b`（`concurrently@^9.2.1`；daemon ready log 字面相符；web 5173→5174 fallback acceptable） |

### Group 2 進度（依 batch 切片：2.1+2.2 / 2.3+2.4 / 2.5）

| Task | Status | 主要 commits / 註記 |
|---|---|---|
| 2.1 zod + agent/session/project types | ✅ | `09433ee`（zod 解析成 v4 `^4.4.1`；daemon 無 import 衝突，舊 `greet` 安全捨棄） |
| 2.2 Settings zod schema + 3 tests | ✅ | `fb68f89`（vitest `^2.1.9`；`pool: 'vmThreads'` 套用一致；3 tests pass） |
| **batch 1 後修補** | ✅ | `4556ca7`（lint fixup：SessionStatus 收單行 + Biome 加 e2e/coverage ignore） |
| **plan §2.4 修補** | ✅ | master `f9b2363`（zod v4 沒 `.deepPartial()`，改 nested `.partial()`，避免 Task 2.4 runtime 炸） |
| 2.3 WS event types | ✅ | `4ccc3ca`（11 ServerEvent + 3 ClientMessage variants） |
| 2.4 REST contracts + tests | ✅ | `8a4d444`（4 tests）+ `4edc12a`（zod v4 `z.record(K,V)` 兩參數修正）+ `1d31172`（Biome 整理） |
| **batch 2 plan 修補** | ✅ | master `e1e66b0`（plan line 1289 改成 `z.record(z.string(), z.string())` 並加 v4 註記） |
| 2.5 Daemon-side cross-package import smoke | ✅ | `bbedc2e`（daemon 3 tests pass / 2 files）；Biome `organizeImports` 把 vitest 排到 shared imports 之後 |

### Group 3a 進度（4 batch 切片：B1=3a.1-3 / B2=3a.4-5 / B3=3a.6-8 / B4=3a.9-11）

| Task | Status | 主要 commits / 註記 |
|---|---|---|
| 3a.1 logger + deps（ws/uuid/zod/@types） | ✅ | `e541790`；`@types/uuid` deprecated 但保留至 B3 用 uuid 前 |
| 3a.2 paths + loadConfig | ✅ | `d67dac8`（4 tests）；`useTemplate` Biome rule 後修；**B4 注意**：CLOUDECLAW_PORT NaN guard |
| 3a.3 TokenAuth（Bearer + query + constant-time） | ✅ | `87677ac`（7 tests） |
| **B1 後修補** | ✅ | `1b16b7a`（Biome `useTemplate` 與 `delete process.env` 用 `// biome-ignore`） |
| 3a.4 AgentAdapter + FakeAgentAdapter + registry | ✅ | `36c545f`（6 tests）；plan §3a.4 shutdown body amended：`Readable.end()` 不存在，改用 `stdout.end()` + `(proc.stderr as PassThrough).end()` cast |
| 3a.5 Sequences + Backlog ring buffer | ✅ | `47ef13e`（4 tests）；`Backlog.size()` 命名歧義（傳回 entry 數，非 byte 數）— 需要時可再加 `byteSize()` |
| **B3 前置 chore** | ✅ | `08bdb5f`（移除 deprecated `@types/uuid`，uuid v14 自帶 types） |
| 3a.6 SessionTree (in-memory) | ✅ | `072116a`（5 tests，EventEmitter + parent/child indexes） |
| 3a.7 DiskWriter (NDJSON) | ✅ | `304eeab`（3 tests）；**plan amended**：加 `destroy()` + `allStreams` tracker；`closeSession` 用 `await once('close')` 避 Windows file-handle 問題 |
| 3a.8 Spawner（整合 4-7） | ✅ | `3abf2d9`（4 tests）+ `c2687f6`（exitPromise `.catch` 修補避 UnhandledPromiseRejection）；**plan amended**：test 2 `intervalMs` 1→50；test refactor 用 beforeEach/afterEach；daemon `tsconfig.lib` ES2022→ES2023（`Array.findLast` 需要） |
| 3a.9 HttpServer + RestRouter | ⬜ | B4 |
| 3a.10 WSGateway | ⬜ | B4 |
| 3a.11 Wire-up `index.ts` + manual smoke | ⬜ | B4 |

---

### Worktree 與授權

- **Worktree path**：`D:\workspace\CloudeClaw\.worktrees\phase0`
- **Branch**：`feature/phase0`
- **最新 commit**：`3c379dd`（執行 `git -C .worktrees/phase0 log --oneline -10` 看完整歷史）
- **執行授權**（使用者多輪確認）：在 `D:\workspace\CloudeClaw\` 全目錄下所有 file / pnpm / git / 背景程序操作預先授權，subagent prompt 都要帶這段；不需 ask user

---

### 重啟後新 session 要做的事

**標準流程：**

1. 讀 `CLAUDE.md`（自動載入）+ 本檔（PROGRESS.md）
2. 摘要給使用者：「Group 1 完成 6/7，下一步 Task 1.7（root `pnpm dev` 並跑 daemon + web 同時）」
3. 確認使用者要 (a) 直接做 Task 1.7 或 (b) 看 worktree 狀態 / 改順序
4. 接續執行使用 `superpowers:subagent-driven-development` skill

### Subagent-driven 執行流程（已建立的工作模式）

每個 task 三段式：
1. **Implementer subagent**（`general-purpose`，model `sonnet`）— 帶 plan 全文 + worktree path + pre-authorization 段 + carry-forward 注意事項
2. **Spec compliance reviewer**（`general-purpose`，model `sonnet`）— 獨立 verify file content 與 commit
3. **Code quality reviewer**（`superpowers:code-reviewer`，model `sonnet`）— 帶 BASE_SHA / HEAD_SHA 做品質審

每段 prompt 開頭都要列出：
- Pre-authorization paragraph（全範圍授權）
- Working directory（`.worktrees\phase0`）
- 既有 commit 歷史（讓 subagent 知道前置）
- 預期 deviation / carry-forward 項

完成 task 後：
- 更新 plan 文件對應 step `[ ] → [x]` + 日期 + commit SHA 註記（在 master 工作目錄編輯）
- 更新 TodoWrite
- 進下一個 task

### Plan 中的 carry-forward 提醒（執行各 task 時帶進 implementer prompt）

- **vitest pool**：每個新 vitest config 都加 `pool: 'vmThreads'`（Windows + node-pty 相容）
- **node-pty (Task 3b.4)**：用 `import pty from 'node-pty'` (default)，不是 named — 因為 node-pty 是 CJS 且 types 全在 default export
- **`noUncheckedIndexedAccess: true`**：`array[i]` 是 `T | undefined`；Backlog/SessionTree 寫 loop 要用 `for...of` 或顯式 `if (item) {}`
- **vite proxy `localhost:8787`**：Group 3 daemon port 確認後核對 vite.config.ts proxy
- **Group 6 playwright config**：要加 `webServer` 並重對 baseURL
- **Plan 內小錯**：執行中已發現 `tsc -b` 在 web 不可用（要 `tsc --noEmit`）；Biome 2.x 與 plan 1.9.4 schema 不容（pin 1.9.4）；e2e tsconfig `types: ["node"]` 要 `@types/node` devDep

### 給接手 Claude 的注意事項

- **絕對不要重做設計 / 訪談 / spec / plan**。已凍結 commit 過。
- **所有凍結決策**（D1–D24 + PD1–PD5）見本檔第 3 節 + CLAUDE.md。
- 不要刪除 worktree。Group 1 還沒完成、Group 2–7 全在這 worktree 跑。
- 如果使用者直接說「請接續工作」，先看 plan 檔案找到第一個 unchecked `[ ]`，從那裡接。
- **工作節奏**：CLAUDE.md「先列步驟、逐項執行」+ feedback memory `feedback_plan_then_execute.md`。
- **每 task 完成立即勾選 plan 文件 + TodoWrite**，不批次。
- Subagent prompt 開頭要寫 pre-authorization 段（已建立慣例）。

### 關鍵檔案

| 檔案 | 內容 |
|---|---|
| `CLAUDE.md` | 專案指引、凍結決策、工作節奏、當前狀態快照 |
| `PROGRESS.md`（本檔） | 詳細進度與每 task 註記 |
| `docs/superpowers/specs/2026-04-30-cloudeclaw-design.md` | 設計 spec |
| `docs/superpowers/plans/2026-04-30-cloudeclaw-phase0.md` | 實作 plan（每 task step 已勾選到 1.6 末） |
| `.worktrees/phase0/` | 實作 worktree（Group 1–7 在此）|
| `~/.claude/projects/D--workspace-CloudeClaw/memory/MEMORY.md` | feedback memory 索引 |

---

## 7. 重要路徑

- 專案根目錄：`D:\workspace\CloudeClaw`
- 進度檔（本檔）：`D:\workspace\CloudeClaw\PROGRESS.md`
- Claude 入口指引：`D:\workspace\CloudeClaw\CLAUDE.md`
- Brainstorm session：`D:\workspace\CloudeClaw\.superpowers\brainstorm\1410-1777534297\`
- 視覺伴侶 URL：http://localhost:50173
- spec 將寫到：`D:\workspace\CloudeClaw\docs\superpowers\specs\`
- plan 將寫到：`D:\workspace\CloudeClaw\docs\superpowers\plans\`

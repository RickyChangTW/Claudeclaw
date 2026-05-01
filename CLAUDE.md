# CloudeClaw — Claude 專案指引

> 這個檔案會在 Claude 啟動於本目錄時自動載入。
> **它的唯一目的：把你導向正確的進度檔案，從中斷處接續工作。**

---

## 專案是什麼

CloudeClaw 是一個**本地 Web App**，用來同時管理多個 Claude Code CLI session。

核心特色：
1. **平行任務**：多個 Claude 各自處理不同任務，UI 總覽進度
2. **多專案切換**：每個 Claude session 綁定一個專案目錄
3. **主從派工 + 樹狀結構**：主 Claude 可以 spawn 子 Claude，子 Claude 又能 spawn 孫 Claude，整體形成可觀察、可追蹤的樹狀層級

每個 terminal 是真實的 `claude` CLI 子進程；UI 只負責「容器、管理、串接」。

---

## ⚡ 接續 session 的標準流程

當你（Claude）在新 session 中啟動於此目錄時：

1. **第一步**：讀取 `D:\workspace\CloudeClaw\PROGRESS.md`
   - 這是專案的**單一真實來源**，記錄所有訪談紀錄、決策、實作步驟、進度。
2. **第二步**：在 PROGRESS.md 的「實作進度」章節，找出最後一個 `[x]` 的下一個 `[ ]`
   - 那就是當前進度斷點。
3. **第三步**：根據斷點所在 phase，採取對應動作：
   - 在 **Phase 0（訪談與設計）**：繼續訪談，下一個待問問題寫在「訪談紀錄」最末。
   - 在 **Phase 1（撰寫 spec）**：讀 `docs/superpowers/specs/` 下的設計文件，繼續寫或修改。
   - 在 **Phase 2（撰寫 plan）**：讀 `docs/superpowers/plans/` 下的計劃文件。
   - 在 **Phase 3（實作）**：讀 plan，從未完成的 task 接手。
4. **第四步**：必要時呼叫對應 skill：
   - 訪談中 → `superpowers:brainstorming`
   - 寫 spec / plan → `superpowers:writing-plans`
   - 執行實作 → `superpowers:executing-plans` 或 `superpowers:subagent-driven-development`
5. **第五步**：每完成一個步驟，**立即更新 `PROGRESS.md` 的對應 checkbox**（從 `[ ]` 改成 `[x]`），並加上日期。

---

## 關鍵路徑

| 用途 | 路徑 |
|------|------|
| 進度檔（你的主要參考） | `D:\workspace\CloudeClaw\PROGRESS.md` |
| 本檔（CLAUDE.md） | `D:\workspace\CloudeClaw\CLAUDE.md` |
| 設計文件（spec） | `D:\workspace\CloudeClaw\docs\superpowers\specs\` |
| 實作計劃（plan） | `D:\workspace\CloudeClaw\docs\superpowers\plans\` |
| Brainstorm 視覺伴侶 session | `D:\workspace\CloudeClaw\.superpowers\brainstorm\` |

---

## 已凍結的核心決策（不要重新討論）

| ID | 決策 | 來源 |
|----|------|------|
| D1 | 同時支援平行任務 / 多專案切換 / 主從派工三種使用情境 | Q1 |
| D2 | 子 Claude 必須可觀察、可追蹤其 terminal 內容（不可黑盒） | Q1 |
| D3 | 每個 session 是某個支援的 AI CLI agent 子進程（Phase 0 = Claude Code；後續擴 Gemini CLI 等） | Q2、D23 |
| D4 | 平台採用本地 Web App（local server + 瀏覽器） | Q3 |
| D5 | Session 採樹狀結構，任意深度巢狀，動態 10+ 規模 | Q4 |
| D6 | spawn 雙路徑：使用者手動 + agent 透過 AgentAdapter 提供的工具介面（Claude 走 MCP；其他 agent 走各自的擴充機制） | Q5、D23 |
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
| D20 | Phase 0 即含 Settings UI；可調：backlogBytes（預設 50 KB）、autoCleanup、compression | Section 4 |
| D21 | Phase 0 起即實作 CleanupSweeper + CompressionService | Section 4 |
| D22 | Settings UI 中 backlog 用數字輸入框；偏好精確數字輸入而非滑桿 | Section 4 |
| D23 | 支援多個 AI CLI agent；跨類型樹狀 spawn；SessionNode 以 icon 區分 agent type | 新需求 |
| D24 | 採 β：Phase 0 Claude-only + `AgentAdapter` 抽象 day-one；Phase 0.5 加 `GeminiAgentAdapter` | 新需求 |

> 完整訪談紀錄與待決事項請看 `PROGRESS.md`。每輪有新決策時兩邊都要同步。

---

## 工作風格約定

- **進度為王**：每完成一步立即勾選 `PROGRESS.md`，不要批次更新。
- **訪談時一次只問一題**（superpowers brainstorming skill 規範）。
- **禁止跳過設計**：未經使用者批准的設計階段，不可開始寫實作程式碼。
- **回應使用者用中文**（本專案使用者偏好中文）。
- **重要選擇先列選項 A/B/C**，並附上你的建議與理由，讓使用者好決定。

---

## 工作節奏：先列步驟，再逐項執行（強制）

> 任何多步任務都走這個節奏。這條規則同時記在 feedback memory `feedback_plan_then_execute.md`。

**觸發條件**：寫 spec、寫 plan、跨多檔重構、實作功能（任何超過一個邏輯單位的工作）。

**流程**：

1. **先建 checklist** — 寫進對應位置：
   - 寫 spec 階段 → `PROGRESS.md` 的「Phase 1：撰寫 spec」章節
   - 寫 plan 階段 → `PROGRESS.md` 的「Phase 2：撰寫實作計劃」章節
   - 實作階段 → plan 文件中的對應章節
2. **一次只做一項**，做完立即向使用者回報「此項已完成，是否繼續下一項？」
3. **使用者確認後**，把該項從 `[ ]` 改成 `[x]` 並加日期
4. 進下一項，重複到 checklist 跑完

**例外**：純單行修改（typo / 單一變數改名 / 一行設定變更）可不走 checklist。只要超過一個檔案或一個邏輯單位，就要走。

**禁止**：把整份文件、整個功能、整批變動「一口氣寫完」再丟給使用者一次審。

**理由**：避免方向錯了不可逆、避免使用者一次審太多、避免重做時 token 浪費。
- **🛡️ Session context 風險管理（強制）**：
  - **每次規劃下一步前**（提下一個設計 section、開始實作下一個 task、開新討論主題前），先評估目前 session context 使用率。
  - 如果觀察到使用率 **接近或超過 85%**（給自己 10% buffer，不要等到 95% 才動），立刻：
    1. 暫停當前討論
    2. 把當下的進度、決策、未完成事項、下一步計畫**完整寫入 `PROGRESS.md` 對應位置**
    3. 同步更新 `CLAUDE.md` 若有新凍結決策
    4. 主動告訴使用者：「Session 使用率已達 X%，已儲存當前狀態到 PROGRESS.md，建議重啟 session 後續用 `請接續工作` 接回」
  - 永遠假設 session 可能下一輪就被截斷 —— 寧可早記錄、不要等。
  - 評估方式：對話越長、tool 呼叫越多、附加檔案越大 → 越該記錄。沒有精確 token 計數時就保守一點。

---

## Visual Companion 伺服器

如果需要展示視覺化內容（mockup、佈局、UI 比較）：

- 之前的 session 啟動位置：`http://localhost:50173`
- 若伺服器已關閉，重啟方式：
  ```bash
  bash "C:/Users/rickychang/.claude/plugins/cache/claude-plugins-official/superpowers/5.0.7/skills/brainstorming/scripts/start-server.sh" --project-dir "D:/workspace/CloudeClaw"
  ```
  並用 `run_in_background: true`。
- 連線資訊位於最新 session 目錄下的 `state/server-info`。

---

## Session 中斷時最常見的下一步

> 開新 session 時，使用者通常會說「請接續我們之前的工作」。
> 你的標準回應：
> 1. 讀 `PROGRESS.md`
> 2. 摘要：目前在 Phase X，已完成到第 N 步，下一步是 Y
> 3. 確認後再繼續，不要自行往下兩三步

---

## 當前狀態快照（每次 checkpoint 時更新）

**最後更新**：2026-05-01，**Phase 3 執行中：Group 3a B3 完成（Tasks 3a.1–3a.8，11 task 中 8 個），下一步 B4 = Tasks 3a.9 + 3a.10 + 3a.11（HttpServer/WSGateway/wire-up + smoke）**

**所在位置**：Phase 3 實作中。Plan 採 `superpowers:subagent-driven-development` 執行。在 git worktree `D:\workspace\CloudeClaw\.worktrees\phase0`，branch `feature/phase0`。

**重啟後立刻做**（不要跳過）：
1. 讀本檔（CLAUDE.md）+ `D:/workspace/CloudeClaw/PROGRESS.md`
2. 摘要給使用者：「Group 3a 已完成 8/11（B1+B2+B3：foundation / agent 抽象+Backlog / SessionTree+DiskWriter+Spawner）。Worktree HEAD `c2687f6`，38 daemon tests + 7 shared tests pass，lint 0。下一步 B4 = Tasks 3a.9（HttpServer + RestRouter）+ 3a.10（WSGateway）+ 3a.11（wire-up `index.ts` + manual smoke test）」
3. 先確認使用者要 (a) 直接派 B4 implementer、(b) 看 worktree commit 歷史、或 (c) 改 B4 切片
4. 接續執行使用 `superpowers:subagent-driven-development` skill。
5. **不要重複前 8 個 task**，已 commit。
5. **不要重複前面已完成的 task**，已 commit。

**Group 2+ / 3a B1+ 重要 carry-forward**（每個 implementer prompt 必須帶）：
- **zod 已是 v4（`^4.4.1`）**，不是 v3
- `.deepPartial()` 不存在 → 用 nested `.partial()`（plan §2.4 已改）
- `z.record()` **必須兩參數** `z.record(K, V)`（plan line 1289 已改）；單參 form 在 v4 是 TS error
- v4 OK 的 API：`z.object`、`z.string`、`z.number`、`z.boolean`、`z.enum`、`z.array`、`z.literal`、`z.infer`、`.optional()`、`.nullable()`、`.partial()` (shallow)、`.min()`、`.max()`、`.int()`
- vitest `pool: 'vmThreads'` 已套到 shared / daemon；新加 vitest config 都要有
- Biome `files.ignore` 已加 `**/test-results`、`**/playwright-report`、`**/coverage`
- Biome `organizeImports`：workspace 套件（`@cloudeclaw/*`）排在 npm 套件（`vitest` 等）之前。寫 test 時直接照 plan 順序，commit 前 lint 會自動 reorder
- Biome `useTemplate`：error message 等用 `+` 連接的字串會被要求改 template literal。可預先寫 `` `${a}${b}` `` 形式
- Biome `noDelete`：在 test `afterEach` 中清 `process.env.X` 必須用 `delete process.env.X` + `// biome-ignore lint/performance/noDelete: process.env cleanup requires delete to actually unset the variable`。**禁止用** `process.env.X = undefined`（會把值設成字串 `'undefined'`）
- shared barrel 現有 6 個 `export *`：agent / session / project / settings / wsEvents / restContracts
- daemon 已驗證可成功 import shared 的 value（`DEFAULT_SETTINGS`）與 type（`SessionNode`、`ServerEvent`），workspace 解析無問題
- daemon deps：`ws@^8.20.0`、`uuid@^14.0.0`、`zod@^4.4.1`、`@types/ws@^8.18.1`；`@types/uuid@^11.0.0` 已 deprecated（uuid v14 自帶 types），**B3 implementer 開始用 uuid 前要把 `@types/uuid` 從 daemon devDeps 移除**
- daemon utils：`logger`（debug/info/warn/error，env 控等級）、`paths.ts` (`resolvePaths`)、`loadConfig.ts` (`loadConfig`)、`auth/TokenAuth.ts` (`verifyAuthHeader`、`verifyTokenQuery`、constant-time)
- daemon agents (B2 已建)：`agents/AgentAdapter.ts`（介面 + `AgentProcess` + `CloudeClawToolset`）、`agents/FakeAgentAdapter.ts`（`type='claude'` 站位）、`agents/registry.ts` (`createRegistry()`)
- daemon io/utils (B2 已建)：`utils/sequences.ts` (`createSeqCounter(start=0)`，first `next()` 回 1)、`io/Backlog.ts`（byte-budget ring buffer + `since(seq)` 嚴格大於）
- daemon core (B3 已建)：`core/SessionTree.ts`（in-memory tree + EventEmitter，event: created/updated/statusChanged/deleted）、`io/DiskWriter.ts`（NDJSON streams + meta.json + `destroy()` 處理 Windows file handles）、`core/Spawner.ts`（整合 registry+tree+disk+broadcast）
- **`AgentProcess.stdout/stderr` 是 `Readable` 介面**（daemon 只讀的契約）；FakeAdapter 用 PassThrough 實作，shutdown 要 `.end()` 必須 cast；real PTY adapter 用 signals
- **`@types/uuid` 已移除**（uuid v14 自帶）。daemon devDeps 只剩 `@types/ws`、`tsx`、`typescript`、`vitest`
- **daemon `tsconfig.lib` 已升 ES2023**（`Array.findLast` 需要）；其他 package 仍 ES2022
- **Windows file-handle 規律**：寫測試用 `mkdtempSync` + `rmSync` 時，若 test 開啟 streams（如 DiskWriter），`afterEach` 必須 async 並先 `await disk.destroy()`（會 await `'close'` event）才能 `rmSync`；Spawner test 還加 20ms `setTimeout` yield 讓 in-flight `closeSession` handler 完成
- **vmThreads + 短 interval 競爭**：FakeAgentAdapter 在 vmThreads pool 下，`intervalMs: 1` 會在 spawn() 還沒回前 fire；測試要用 `intervalMs >= 50`
- **B4 implementer 必帶的提示**：
  - `Number(process.env.CLOUDECLAW_PORT ?? 8787)` 對 `'abc'` 回 `NaN`；HttpServer.listen 前要加 `if (Number.isNaN(port)) throw …` 守門
  - HttpServer/WSGateway shutdown 路徑要 call `disk.destroy()` 釋放 file handles（B3 加的 method）
  - WSGateway plug 進 `SpawnerOpts.broadcast: (event) => wsGateway.broadcastToAll(event)`；broadcast 是同步呼叫，內部不能 throw
  - `Spawner.kill()` 是 async；REST DELETE handler 要 `await spawner.kill(id, mode)` 並處理「session not found」error
  - `Spawner.exitPromise.then().catch(...)` 已加，real adapter 失敗會落 logger.error 並更新 tree → 'crashed'
  - `SessionTree` 沒 persistence；daemon restart 後是空樹（B5/B5b 才考慮 hydrate from disk）
  - 註冊 FakeAgentAdapter 在 `index.ts`：`registry.register(new FakeAgentAdapter())`（spec §3a 結尾 note 說 Group 3b 會替換成 ClaudeAgentAdapter）
- node-pty (Group 3b Task 3b.4) 用 `import pty from 'node-pty'`（default export，CJS）

**Worktree 操作授權**（使用者已給）：
- 在 `D:\workspace\CloudeClaw\` 全目錄下所有 file / pnpm / git / 背景程序操作預先授權，無需請示
- 此授權同樣適用於派出去的所有 subagent — 把 pre-approval 段落寫進每個 implementer / reviewer prompt

**Group 1 進度**（worktree branch `feature/phase0`，最新 commit `3c379dd`）：
| Task | Status | 主要 commits |
|---|---|---|
| 1.1 pnpm workspace | ✅ | `d731ceb` + `98b888c`（補 coverage / *.tsbuildinfo gitignore） |
| 1.2 TS strict + Biome | ✅ | `de1afb4`（Biome 2.x 漂移已 pin 1.9.4） |
| 1.3 packages/shared | ✅ | `0db6250` |
| 1.4 packages/daemon | ✅ | `27dc63d` + `15abc9f`（shared exports default）+ `a354686`（vitest pool vmThreads） |
| 1.5 packages/web | ✅ | `0568ef7` + `db14dbf`（tsc --noEmit + 顯式 JSX type） |
| 1.6 packages/e2e | ✅ | `52b13ca` + `adcda27`（test-results gitignore）+ `3c379dd`（noEmit + scoped ignore） |
| 1.7 root `pnpm dev` | ✅ | `e0b457b`（`concurrently@^9.2.1`；daemon ready log 字面相符） |

**Plan 中需要 implementer 注意的 carry-forward 事項**：
- `pool: 'vmThreads'` 套用到所有 vitest config（已在 daemon + web 套；shared / 將來新增的也要套）
- node-pty (Task 3b.4) 用 default import：`import pty from 'node-pty'`
- `noUncheckedIndexedAccess: true` → `array[i]` 是 `T | undefined`，Backlog/SessionTree 寫迴圈要小心
- vite proxy `localhost:8787` 在 Group 3 daemon 確認 port 後校對
- Group 6 `playwright.config.ts` 加 `webServer` 並重對 baseURL

**Plan 修補總計**（4-batch 自審 + 執行中發現累計）：
- 3 個 spec coverage gap（§11 disk-full / Settings REST / SettingsModal Agents 區塊）
- 19 處 placeholder 改完整 code
- 4 個 runtime bug
- 3 個 type 不一致
- 執行中發現：`tsc -b` 在 web 會失敗（Task 1.5 改 `tsc --noEmit`）；Biome 2.x 漂移需 pin 1.9.4；e2e 的 `tsconfig.types: ["node"]` 需要 `@types/node` devDep
- HttpServerOpts / SpawnerOpts / RestDeps wiring 演進在每個 task 都列 cumulative

**Memory 檔案**：
- `feedback_session_checkpointing.md` — context 85% 就 checkpoint
- `feedback_plan_then_execute.md` — 多步任務先建 checklist
- `feedback_persistent_audit_notes.md` — 審閱註記寫進 PROGRESS.md 不只 chat

**核心決策**：D1–D24 + PD1–PD5 全部凍結，重新 session 不要重議。

**Visual companion 伺服器**：已停止；Phase 3 不需要

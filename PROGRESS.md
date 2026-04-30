# CloudeClaw 專案進度追蹤

> **這個檔案是專案的活文件**：每次完成一個步驟就在這裡打勾，session 中斷時讀這份檔案就能接回。
> 最後更新：2026-04-30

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
- [ ] 使用者 final approval ⬅ **下一個（gate）**
- [ ] 進入 `superpowers:writing-plans` skill

### Phase 2：撰寫實作計劃
- [ ] 進入 writing-plans skill
- [ ] 產出 phased implementation plan
- [ ] 計劃審核

### Phase 3：實作（細節待計劃確認後展開）
- [ ] _尚未展開_

### Phase 4：驗證與交付
- [ ] _尚未展開_

---

## 6. Session 復原指引

**如果這個 session 中斷、需要在新 session 繼續：**

1. 在新 session 第一句說：「請讀取 `D:/workspace/CloudeClaw/PROGRESS.md` 接續工作」
2. Claude 應該：
   - 讀本檔案
   - 找到「實作進度」中最後一個 `[x]` 的下一個 `[ ]`
   - 從那裡繼續
3. 若 spec 已寫出：讀 `docs/superpowers/specs/` 下的設計文件
4. 若 plan 已寫出：讀 `docs/superpowers/plans/` 下的計劃文件

**對話狀態：** Phase 0 設計階段。Section 1–4 已確認，**Section 5（前端元件與狀態管理）已呈現 mockup（`.superpowers/brainstorm/1410-1777534297/content/frontend.html`），等使用者回應**。剩 Section 6（Phase 0 範圍 / 錯誤處理 / 測試策略）尚未呈現。

### Section 5 已呈現的內容摘要（給接手 Claude 用）
- **技術棧**：React 18 + Vite + TS + Zustand + xterm.js + Tailwind + 原生 WS
- **元件樹**：App → ConnectionGate → Layout → (Sidebar 含 ProjectGroup→SessionNode 遞迴 / 含 SettingsButton+StorageButton 在 footer) + (MainArea 含 PaneGrid→Pane→TerminalView) + Modals（SpawnModal、SettingsModal、StorageManagerModal、KillCascadeConfirm）
- **5 個 Zustand stores**：sessionStore（樹）、projectStore、uiStore（pinned/focus/layout）、connectionStore、settingsStore
- **PaneGrid 行為**：1=全幅 / 2=左右 / 3=2+1 / 4=2x2 / 5+ 滾動；Phase 0 自動 grid，Phase 2 補手動 split / 自由拖
- **xterm.js**：每 Pane 一 instance，FitAddon + ResizeObserver；WebLinksAddon；JetBrains Mono 14px；unmount 時 unsubscribe
- **快捷鍵 Phase 0**：⌘K spawn / ⌘P jump / ⌘⇧P 命令面板 / ⌘W 取消釘 / ⌘, settings / ⌘B sidebar toggle / ⌘+click 釘不聚焦

### Section 6 尚未呈現的內容（接手後要做的下一節）
- Phase 0 完整 scope 清單（已確定要加 Settings/cleanup/compression）
- 錯誤處理：WS 斷線重連、PTY 崩潰、daemon 崩潰、磁碟滿、token 失敗
- 測試策略：unit（services）/ integration（spawn pipeline E2E）/ e2e（browser flow）的範圍與工具選擇

---

## 7. 重要路徑

- 專案根目錄：`D:\workspace\CloudeClaw`
- 進度檔（本檔）：`D:\workspace\CloudeClaw\PROGRESS.md`
- Claude 入口指引：`D:\workspace\CloudeClaw\CLAUDE.md`
- Brainstorm session：`D:\workspace\CloudeClaw\.superpowers\brainstorm\1410-1777534297\`
- 視覺伴侶 URL：http://localhost:50173
- spec 將寫到：`D:\workspace\CloudeClaw\docs\superpowers\specs\`
- plan 將寫到：`D:\workspace\CloudeClaw\docs\superpowers\plans\`

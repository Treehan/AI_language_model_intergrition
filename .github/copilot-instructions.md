# GitHub Copilot & AI Agent 專案開發指令檔（Project Instructions）

本文件為「小組記帳與分帳 App」之全域工程憲法與開發約束。所有 AI Agent 與開發者在撰寫、重構或審查程式碼前，必須嚴格遵守以下規範與 [ARCHITECTURE.md](../ARCHITECTURE.md)。

---

## 1. 核心技術棧與語言約束
- **框架**：Next.js 16（App Router，預設使用 React Server Components；僅在需要 React Hooks 或瀏覽器事件時才於檔案頂端宣告 `'use client'`）。
- **語言**：TypeScript（`strict: true`）。**嚴格禁止使用 `any`**，所有 API、Firestore 集合與元件 Props 必須定義明確型別。
- **樣式與 UI**：Tailwind CSS + shadcn/ui（Radix UI 原語），優先使用 `src/components/ui/*` 與 `@/lib/utils` 的 `cn()` 進行樣式合併；色票與間距必須使用 `globals.css` 定義的 CSS 變數。
- **後端與資料庫**：Firebase（Authentication、Cloud Firestore、Cloud Storage）。
- **測試框架**：Vitest（單元測試）、`@firebase/rules-unit-testing`（安全規則測試）、Playwright（E2E 端對端測試）。

---

## 2. 分層架構與單一職責邊界（Layer Isolation）
請嚴格遵守以下目錄職責，禁止將商業邏輯、資料庫 I/O 與 UI 狀態混寫於單一檔案（避免 God Component / God Module）：

- `src/components/features/ledgers/`：
  - `SharedLedgerWorkspace.tsx` 僅作為視圖組合層，不得直接塞入大量狀態運算與 Firestore I/O。
  - 所有工作區狀態管理、同步監聽與業務操作處理統一封裝於 `hooks/useLedgerWorkspace.ts`。
- `src/components/features/settlements/`：
  - 結算與還款領域（`SettlementPanel.tsx`）與統計圖表領域（`ExpenseStatisticsPanel.tsx`）必須獨立維護，不得硬性縫合。
- `src/lib/finance/`：
  - 所有金額運算、分攤演算法、債務極小化與統計彙整必須為**純函式（Pure Functions）**，不依賴 React 或 Firebase。
- `src/lib/ledgers/`（分層 Service 架構）：
  - `repository.ts`：專責 Firestore Client SDK `withConverter<T>()` 遠端讀寫 I/O。
  - `stateReducers.ts`：專責純記憶體不可變狀態轉換（Immutable Reducers）與資料驗證。
  - `initialData.ts`：專責型別定義、展示種子資料與本機 LocalStorage 回退存取。
  - `index.ts`：作為對外向後相容之 Facade 統一導出入口。

---

## 3. 核心架構三大鐵律（The Three Pillars）

### Pillar 1：財務運算完整性（絕對禁用浮點數）
- **禁止浮點數計算**：嚴格禁止使用浮點數進行任何金額加減乘除（避免 `0.1 + 0.2 !== 0.3` 精度遺失）。
- **嚴格整數儲存與運算**：所有金額（支出、分攤、淨額、還款）必須以正整數（最小貨幣單位）驗證並儲存，透過 `assertSafeIntegerAmount` 防呆。
- **零頭顯式分配**：平均分攤遇除不盡時（如 1000 元分 3 人），必須由 `calculateEqualSplit` 明確分配餘數，確保分攤總和嚴格等於原始支出總額。
- **顯示層才格式化**：僅能在 React 呈現層呼叫 `formatCurrencyInteger` 轉為幣別顯示字串。

### Pillar 2：多人共用帳本權限與安全邊界（RBAC & Security Rules）
- **雙層防禦**：前端隱藏按鈕僅為體驗優化，**所有權限必須於 `firestore.rules` 強制把關**。
- **成員隔離**：僅限已驗證且存在於該帳本 `members` 陣列中的使用者可讀寫帳本資料。
- **防竄改交易**：一般成員僅能建立自己為付款人的支出；修改/刪除他人支出、移除成員與關閉邀請連結僅限群組管理者（Owner）。
- **認證邊界**：註冊與登入**僅限使用電子郵件（Email）**，嚴格拒絕手機號碼格式；禁止於客戶端或 LocalStorage 持久化明文密碼；不啟用非必要之 Email 驗證阻擋流程。

### Pillar 3：Firebase SDK 嚴格隔離
- **Client SDK（`src/lib/firebase/client.ts`）**：僅用於 Client Components 與瀏覽器端 Hooks。
- **Admin SDK（`src/lib/firebase/server.ts`）**：僅用於 Server Actions 與 Route Handlers（`src/app/api/*`）。**絕對禁止於任何 Client 模組引入 `server.ts`**。
- **強制型別轉換**：所有 Firestore 集合存取必須搭配 `withConverter<T>()`。

---

## 4. 測試與 PR 合併守則（Quality Gates）
所有 Pull Request 合併至 `main` 前必須通過以下檢核：
1. **需求對齊**：每個功能與測試案例必須對應 `user_story.md` 的 Given-When-Then 驗收條件（含正常路徑與至少 2 個異常/邊界路徑）。
2. **單元測試（`npm run test:unit`）**：`src/lib/finance/` 必須維持 **100% 測試覆蓋率**（Statements / Branches / Functions / Lines）。
3. **E2E 測試（`npm run test:e2e`）**：Playwright 端對端測試必須驗證真實資料流，涵蓋 User Stories 1–10。
4. **安全規則測試（`npm run test:rules`）**：驗證未授權存取、防竄改交易與整數金額規則。
5. **禁止事項**：嚴禁撰寫虛無斷言（如僅 `expect(x).toBeDefined()`）、循環論證測試，或於 CI（`.github/workflows/pr-tests.yml`）中手動 `.skip` 測試。
6. **靜態檢查與建置**：`npm run lint` 必須 0 Error / 0 Warning，且 `npm run build` 須完整通過。

---

## 5. 語言規範與台灣繁體中文慣用詞
- 所有面向使用者的 UI 文案、按鈕、錯誤提示、表單驗證訊息，以及程式碼複雜邏輯註解，**必須一律使用台灣繁體中文慣用詞彙**。
- 禁用中國大陸用語：請使用「使用者／會員」（非用戶）、「登入／登出」（非登錄／退出）、「建立」（非創建）、「設定」（非設置）、「預設」（非默認）、「支援」（非支持）、「連結」（非鏈接）、「帳本／記帳」（非賬本／記賬）、「結算／分帳」（非結賬／平攤）。

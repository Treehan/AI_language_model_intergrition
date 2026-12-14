# User Story 1–10 ↔ 自動化測試案例對照表

本表用於期末驗收與 PR Review 核對，證明 [user_story.md](../user_story.md) 中所有使用者故事（正常路徑與異常/邊界路徑）皆有明確的自動化測試覆蓋，無遺漏、無虛無斷言、無手動 Skip。

- **單元測試目錄**：`tests/unit/`（共 **4** 支測試檔，**29** 個測試案例全數通過，核心 `lib/finance` 覆蓋率 **100%**）
- **安全規則測試目錄**：`tests/rules/`（共 **1** 支測試檔，**5** 個權限與資料完整度案例）
- **端對端 E2E 測試目錄**：`tests/e2e/`（共 **2** 支測試檔，**6** 個端對端測試案例全數通過）

---

## 一、 User Story 與測試案例完整對照總表

| User Story | 驗收情境（正常路徑 / 異常與邊界路徑） | 對應單元測試 & 安全規則測試 | 對應 E2E 測試（Playwright） |
| :--- | :--- | :--- | :--- |
| **US 1：建立帳號** | • 正常：填寫 Email、密碼、暱稱建立帳號並直接登入<br>• 異常 1：重複 Email 提示「此帳號已存在，請直接登入」<br>• 異常 2：拒絕手機號碼與無效 Email、不儲存明文密碼 | `tests/unit/auth.test.ts` (L18–L80)<br>• `uses the provider boundary for email registration without persisting passwords`<br>• `reports duplicate email accounts and maps Firebase provider errors`<br>• `rejects phone numbers and invalid email inputs for registration and login`<br>`tests/rules/firestore.rules.test.ts` (L162)：個人帳號刪除權限驗證 | `tests/e2e/home.spec.ts` (L16)<br>• `User Story 1：建立個人帳號與重複帳號驗證`<br>`tests/e2e/full-journey.spec.ts` (L4)<br>• 註冊登入與帳號管理完整旅程 |
| **US 2：建立記帳群組** | • 正常：已登入使用者輸入群組名稱與幣別建立群組，自動成為管理者並產生邀請連結與 QR Code<br>• 權限：僅 Owner 可修改帳本設定 | `tests/unit/ledgers.test.ts` (L42)<br>• `creates owner-ledgers and allows invited users to join with member permissions`<br>`tests/rules/firestore.rules.test.ts` (L71)<br>• `允許帳本成員讀取帳本，且僅允許 Owner 修改帳本名稱` | `tests/e2e/home.spec.ts` (L63)<br>• `User Story 2, 3, 9：建立群組與邀請連結 QR Code、失效連結檢查、移除成員檢查`<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 3：加入群組** | • 正常：透過有效邀請連結／QR Code 加入群組成為成員並檢視帳目<br>• 異常：邀請連結失效或關閉時顯示「此邀請連結已失效，請向群組管理者索取新連結」 | `tests/unit/ledgers.test.ts` (L42)<br>• `creates owner-ledgers and allows invited users to join with member permissions`<br>`tests/rules/firestore.rules.test.ts` (L58)<br>• `拒絕未登入或非帳本成員讀取與修改帳本 (Pillar 2)` | `tests/e2e/home.spec.ts` (L63)<br>• `User Story 2, 3, 9`（含有效邀請加入與失效連結攔截）<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 4：新增支出** | • 正常：填寫名稱、整數金額、付款人、日期、類別與分攤成員後更新列表與餘額<br>• 異常：金額為空／≤ 0、浮點數、未選分攤成員、無效日期或偽造他人為付款人時攔截 | `tests/unit/finance.test.ts` (L20, L38)<br>• `接受合法整數並拒絕浮點數或 NaN`<br>• `驗證項目名稱、金額大於 0 與分攤成員`<br>`tests/unit/ledgers.test.ts` (L73)<br>• `validates expense dates, categories, payer membership, participants, and caps`<br>`tests/rules/firestore.rules.test.ts` (L88, L140)<br>• 防竄改交易與強制整數金額驗證 | `tests/e2e/home.spec.ts` (L119)<br>• `User Story 4, 5, 8：新增支出欄位驗證、平均分攤與指定金額檢查、管理者修改支出`<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 5：選擇分帳方式** | • 正常（平均分攤）：1000 元由 3 人平均分攤，自動分配餘數且總和等於 1000 元<br>• 異常（指定金額不符）：加總與支出總額不符時提示明確錯誤訊息、拒絕負數或空參與者 | `tests/unit/finance.test.ts` (L100–L168)<br>• `1000 元由 3 人平均分攤時，自動分配餘數且總和等於 1000 元`<br>• `整除時每人金額相同`<br>• `拒絕小於等於 0 的金額或空成員清單`<br>• `當指定金額加總與支出總額不符時顯示明確錯誤訊息`<br>• `拒絕非正數總額、空參與者或負數分攤金額` | `tests/e2e/home.spec.ts` (L119)<br>• `User Story 4, 5, 8`（實測平均分攤零頭與指定金額加總不符提示）<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 6：查看結算** | • 正常：顯示每位成員淨額，並以最少轉帳次數演算法產出建議還款路徑<br>• 邊界：多位債權人、非預先列出參與者、淨額總和不為 0 時拋出錯誤 | `tests/unit/finance.test.ts` (L169–L255)<br>• `正確計算成員淨額並產出最少轉帳次數的還款建議`<br>• `處理未預先列在 members 的參與者與多位債權人情境`<br>• `當交易分攤總和與交易總額不一致或淨額總和不為 0 時拋出錯誤`<br>`tests/unit/home.test.tsx` (L6)：切換至結算頁面驗證 | `tests/e2e/home.spec.ts` (L158)<br>• `User Story 6, 7, 10：查看結算、標記還款與超額檢查、查看支出統計圓餅圖`<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 7：標記還款** | • 正常：負債成員標記還款、收款人確認後更新雙方餘額<br>• 異常：還款金額超過欠款（如欠 300 還 500）時攔截並提示錯誤；限制僅限本人發起與對應收款人確認 | `tests/unit/finance.test.ts` (L256–L331)<br>• `當還款金額超過目前欠款時回傳正確錯誤提示`<br>• `處理非直接配對債權人、無欠款或無效金額情境`<br>`tests/unit/ledgers.test.ts` (L127)<br>• `restricts repayments to the authenticated debtor and recipient` | `tests/e2e/home.spec.ts` (L158)<br>• `User Story 6, 7, 10`（實測標記還款與超額還款攔截）<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 8：管理群組支出** | • 正常：群組管理者修改／刪除群組內支出，系統即時重算餘額並保留修改紀錄<br>• 權限：一般成員無權任意竄改他人支出 | `tests/unit/ledgers.test.ts` (L73)<br>• 支出驗證與權限防禦測試<br>`tests/rules/firestore.rules.test.ts` (L88)<br>• 防竄改交易權限規則測試 | `tests/e2e/home.spec.ts` (L119)<br>• `User Story 4, 5, 8`（實測管理者修改支出並重算餘額）<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 9：管理群組成員** | • 正常：成員無未結清款項時，管理者可成功移除該成員<br>• 異常：成員尚有欠款或待收款時，顯示「此成員尚有未結清款項，請先完成結算」並拒絕移除 | `tests/unit/finance.test.ts` (L332)<br>• `成員無未結清款項時允許移除，否則拒絕並回傳指定訊息` | `tests/e2e/home.spec.ts` (L63)<br>• `User Story 2, 3, 9`（實測有欠款禁止移除與無欠款成功移除）<br>`tests/e2e/full-journey.spec.ts` (L4) |
| **US 10：查看支出統計** | • 正常：依時間範圍篩選，以圓餅圖顯示各類別支出比例，列出群組總支出與個人分攤金額<br>• 異常／邊界：反向日期區間（開始日晚於結束日）攔截提示、無支出時回傳 0 | `tests/unit/finance.test.ts` (L389–L495)<br>• `拒絕無效或反向的統計日期範圍`<br>• `依時間範圍篩選並計算各類別百分比、群組總支出與個人分攤金額`<br>• `無支出紀錄時回傳 0`<br>• `正確格式化各種幣別的整數金額`<br>`tests/unit/home.test.tsx` (L6)：切換至統計頁面驗證 | `tests/e2e/home.spec.ts` (L158)<br>• `User Story 6, 7, 10`（實測圓餅圖、總額與反向日期攔截）<br>`tests/e2e/full-journey.spec.ts` (L4) |

---

## 二、 驗收現場快速驗證指令

```bash
# 1. 單元測試 + 覆蓋率報告（4 檔、29 測試、lib/finance 100% 覆蓋）
npm run test:unit

# 2. 端對端瀏覽器測試（2 檔、6 測試，完整涵蓋 US 1–10）
npm run test:e2e

# 3. 靜態檢查與正式環境建置驗證
npm run lint && npm run build
```

import { expect, test } from "@playwright/test";

test.describe("小組記帳與分帳 App - 端對端使用者故事驗收 (User Stories 1–10)", () => {
  test("首頁可載入並顯示應用程式名稱與目前帳本", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveTitle("小組記帳與分帳 App");
    await expect(
      page.getByRole("heading", { name: "小組記帳與分帳 App" }),
    ).toBeVisible();
    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "花蓮三天兩夜旅遊帳本",
    );
  });

  test("User Story 1：建立個人帳號與重複帳號驗證", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();

    // Scenario 2: 帳號已存在
    await page.getByLabel("電子郵件或手機號碼").fill("alice@example.com");
    await page.getByLabel("密碼").fill("password123");
    await page.getByLabel("暱稱").fill("重複測試");
    await page.getByRole("button", { name: "建立帳號", exact: true }).click();
    await expect(
      page.getByText("此帳號已存在，請直接登入").first(),
    ).toBeVisible();

    // Scenario 1: 成功建立帳號並直接進入已登入狀態
    await page.getByLabel("電子郵件或手機號碼").fill("newmember@example.com");
    await page.getByLabel("密碼").fill("password123");
    await page.getByLabel("暱稱").fill("黃小華");
    await page.getByRole("button", { name: "建立帳號", exact: true }).click();

    await expect(page.getByTestId("current-user-name")).toHaveText("黃小華");
    const storedState = await page.evaluate(() =>
      localStorage.getItem("tw_split_ledger_app_state_v1"),
    );
    expect(storedState).not.toContain("password123");

    // 帳號刪除成功後應登出，不可自動切換成其他會員
    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();
    await page.getByRole("button", { name: "刪除帳號" }).click();
    await page.getByRole("button", { name: "確認刪除帳號" }).click();
    await expect(
      page.getByText("已成功刪除帳號「黃小華」並退出相關群組").first(),
    ).toBeVisible();
    await expect(
      page.getByText("請先登入或建立帳號，再使用共用帳本功能。"),
    ).toBeVisible();
  });

  test("User Story 2, 3, 9：建立群組與邀請連結 QR Code、失效連結檢查、移除成員檢查", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "群組與成員", exact: true }).click();

    // User Story 9 Scenario 2: 成員尚有未結清款項時無法移除 (張雅婷目前有欠款)
    await page.getByRole("button", { name: "移除張雅婷" }).click();
    await expect(
      page.getByText("此成員尚有未結清款項，請先完成結算"),
    ).toBeVisible();

    // User Story 9 Scenario 1: 成員沒有未結清款項時成功移除 (王志豪淨額為 0)
    await page.getByRole("button", { name: "移除王志豪" }).click();
    await expect(
      page.getByText("已將該成員移出群組並發送通知").first(),
    ).toBeVisible();

    // User Story 3 Scenario 2: 邀請連結失效
    await page.getByLabel("邀請連結或邀請碼").fill("EXPIRED2025");
    await page.getByRole("button", { name: "加入群組" }).click();
    await expect(
      page.getByText("此邀請連結已失效，請向群組管理者索取新連結"),
    ).toBeVisible();

    // User Story 2: 建立記帳群組並產生邀請連結與 QR Code
    await page.getByLabel("群組名稱").fill("東京賞櫻團");
    await page.getByLabel("帳本幣別").selectOption("JPY");
    await page.getByRole("button", { name: "建立群組" }).click();

    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "東京賞櫻團",
    );
    await expect(
      page.getByTestId("member-row-user-owner-1").getByText("群組管理者"),
    ).toBeVisible();
    await expect(page.getByTestId("ledger-invite-link")).toContainText(
      "invite=INV-",
    );
    await expect(page.getByLabel("群組邀請 QR Code")).toBeVisible();
    const qrCode = page.getByLabel("群組邀請 QR Code").locator("svg");
    await expect(qrCode).toBeVisible();
    await expect(qrCode.locator("title")).toHaveText(
      /^群組邀請連結 QR Code：INV-/,
    );
    await expect(qrCode.locator("path").first()).toBeVisible();

    // 在群組中先建立支出，確認受邀成員加入後能看到既有帳目。
    await page.getByRole("button", { name: "支出帳目", exact: true }).click();
    await page.getByLabel("項目名稱").fill("東京團旅費用");
    await page.getByLabel(/金額/).fill("1000");
    await page.getByRole("button", { name: "儲存" }).click();
    await expect(page.getByText("東京團旅費用", { exact: true })).toBeVisible();

    // 有效邀請碼可讓另一位已登入會員加入，以一般成員權限加入並看到群組帳目。
    await page.getByRole("button", { name: "群組與成員", exact: true }).click();
    const inviteCode = await page.getByTestId("ledger-invite-code").innerText();
    await page.getByLabel("快速切換測試會員").selectOption("user-member-2");
    await page.getByLabel("邀請連結或邀請碼").fill(inviteCode);
    await page.getByRole("button", { name: "加入群組" }).click();
    await expect(page.getByTestId("active-ledger-title")).toHaveText("東京賞櫻團");
    await expect(
      page.getByTestId("member-row-user-member-2").getByText("一般成員"),
    ).toBeVisible();
    await page.getByRole("button", { name: "支出帳目", exact: true }).click();
    await expect(page.getByText("東京團旅費用", { exact: true })).toBeVisible();
  });

  test("User Story 4, 5, 8：新增支出欄位驗證、平均分攤與指定金額檢查、管理者修改支出", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "支出帳目", exact: true }).click();

    // User Story 4 Scenario 2: 金額為空白或小於等於 0
    await page.getByLabel("項目名稱").fill("測試支出");
    await page.getByLabel(/金額/).fill("0");
    await page.getByRole("button", { name: "儲存" }).click();
    await expect(page.getByText("請輸入大於 0 的金額")).toBeVisible();

    // User Story 4 Scenario 2: 必須至少選擇一位分攤成員
    await page.getByLabel(/金額/).fill("100");
    for (const member of ["陳小美", "林大明", "張雅婷", "王志豪"]) {
      await page.getByRole("checkbox", { name: member }).uncheck();
    }
    await page.getByRole("button", { name: "儲存" }).click();
    await expect(page.getByText("請至少選擇一位分攤成員")).toBeVisible();

    for (const member of ["陳小美", "林大明", "張雅婷", "王志豪"]) {
      await page.getByRole("checkbox", { name: member }).check();
    }

    // User Story 5 Scenario 2: 指定金額加總不符
    await page.getByLabel("項目名稱").fill("伴手禮採買");
    await page.getByLabel(/金額/).fill("1000");
    await page.getByRole("button", { name: "指定金額" }).click();
    await page.getByLabel("陳小美分攤金額").fill("400");
    await page.getByLabel("林大明分攤金額").fill("300");
    await page.getByLabel("張雅婷分攤金額").fill("200");
    await page.getByLabel("王志豪分攤金額").fill("0");
    await page.getByRole("button", { name: "儲存" }).click();
    await expect(
      page.getByText("分攤金額加總（900 元）與支出總額（1000 元）不符"),
    ).toBeVisible();

    // User Story 5 Scenario 1: 三人平均分攤 1000 元，餘數分配後總額仍相符
    await page.getByRole("checkbox", { name: "王志豪" }).uncheck();
    await page.getByRole("button", { name: "平均分攤" }).click();
    await page.getByRole("button", { name: "儲存" }).click();
    const newExpense = page
      .getByTestId(/^transaction-item-/)
      .filter({ hasText: "伴手禮採買" });
    await expect(newExpense).toContainText("NT$ 1,000");
    await expect(newExpense).toContainText("陳小美：334 元");
    await expect(newExpense).toContainText("林大明：333 元");
    await expect(newExpense).toContainText("張雅婷：333 元");
    await expect(newExpense).not.toContainText("王志豪：");

    // User Story 4：新增支出後，各成員餘額即時更新。
    await page.getByRole("button", { name: "結算還款", exact: true }).click();
    await expect(page.getByTestId("settlement-balance-user-owner-1")).toContainText(
      "+1066 元（應收）",
    );
    await expect(page.getByTestId("settlement-balance-user-member-2")).toContainText(
      "-233 元（欠款 233 元）",
    );
    await expect(page.getByTestId("settlement-balance-user-member-3")).toContainText(
      "-833 元（欠款 833 元）",
    );

    // User Story 8: 群組管理者修改支出並保留修改紀錄
    await page.getByRole("button", { name: "支出帳目", exact: true }).click();
    await page.getByRole("button", { name: "修改東大門夜市聚餐" }).click();
    await page.getByLabel(/金額/).fill("1200");
    await page.getByRole("button", { name: "儲存" }).click();
    await expect(page.getByText(/修改紀錄：原為「東大門夜市聚餐」/)).toBeVisible();
    await expect(
      page
        .getByTestId(/^transaction-item-/)
        .filter({ hasText: "東大門夜市聚餐" }),
    ).toContainText("NT$ 1,200");
  });

  test("User Story 6, 7, 10：查看結算、標記還款與超額檢查、查看支出統計圓餅圖", async ({
    page,
  }) => {
    await page.goto("/");

    // User Story 6: 查看結算頁面
    await page.getByLabel("快速切換測試會員").selectOption("user-member-3");
    await page.getByRole("button", { name: "結算還款", exact: true }).click();
    await expect(page.getByText("建議還款方式（最少轉帳次數）")).toBeVisible();
    await expect(page.getByTestId("settlement-balance-user-member-3")).toContainText(
      "-500 元（欠款 500 元）",
    );
    await expect(page.getByTestId("suggested-transfer-item")).toHaveCount(2);
    await expect(page.getByTestId("suggested-transfer-item").first()).toContainText(
      "張雅婷 應支付給 陳小美",
    );
    await expect(page.getByTestId("suggested-transfer-item").first()).toContainText(
      "NT$ 400",
    );

    // User Story 7 Scenario 2: 還款金額超過目前欠款
    // 預設帳本中，張雅婷欠款 500 元（其中對陳小美建議還款 400 元、對林大明 100 元）
    await page.getByLabel("收款對象").selectOption("user-member-2");
    await page.getByLabel("還款金額").fill("500");
    await page.getByRole("button", { name: "確認還款" }).click();
    await expect(
      page.getByText("還款金額超過目前欠款（100 元），請確認金額"),
    ).toBeVisible();

    // User Story 7 Scenario 1: 成功標記還款並由收款人確認
    await page.getByLabel("還款金額").fill("100");
    await page.getByRole("button", { name: "確認還款" }).click();
    await expect(
      page.getByText("已標記還款並通知收款人確認！").first(),
    ).toBeVisible();
    await page.getByLabel("快速切換測試會員").selectOption("user-member-2");
    await page.getByRole("button", { name: "收款人確認收款" }).click();
    await expect(
      page.getByText("收款人已確認", { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("settlement-balance-user-member-3")).toContainText(
      "-400 元（欠款 400 元）",
    );
    await expect(page.getByTestId("settlement-balance-user-member-2")).toContainText(
      "0 元（已結清）",
    );

    // User Story 10: 查看支出統計頁面與圓餅圖
    await page.getByRole("button", { name: "支出統計", exact: true }).click();
    await page.getByLabel("開始日期").fill("2026-12-01");
    await page.getByLabel("結束日期").fill("2026-11-30");
    await expect(
      page.getByText("統計開始日期不可晚於結束日期"),
    ).toBeVisible();
    await page.getByLabel("開始日期").fill("2026-11-01");
    await expect(page.getByTestId("expense-pie-chart")).toBeVisible();
    await expect(page.getByTestId("stats-total-group-expense")).toContainText(
      "NT$ 1,500",
    );
    await expect(page.getByTestId("stats-personal-share")).toContainText(
      "NT$ 500",
    );
  });
});

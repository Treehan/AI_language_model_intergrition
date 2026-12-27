import { expect, test, type Page } from "@playwright/test";

async function submitRegistration(
  page: Page,
  account: { email: string; password: string; displayName: string },
): Promise<void> {
  await page.getByLabel("電子郵件").fill(account.email);
  await page.getByLabel("密碼").fill(account.password);
  await page.getByLabel("暱稱").fill(account.displayName);
  await page.getByRole("button", { name: "建立帳號", exact: true }).click();
}

test.describe("User Story 1：建立帳號", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "帳號管理 / 建立帳號" }).click();
  });

  test("US1-S1 成功建立帳號後直接進入已登入狀態", async ({ page }) => {
    await submitRegistration(page, {
      email: "newmember@example.com",
      password: "password123",
      displayName: "黃小華",
    });

    await expect(page.getByTestId("current-user-name")).toHaveText("黃小華");
    // 密碼不可留在瀏覽器儲存空間
    const stored = await page.evaluate(() => JSON.stringify(localStorage));
    expect(stored).toContain("newmember@example.com");
    expect(stored).not.toContain("password123");
  });

  test("US1-S2 電子郵件已被使用時提示直接登入", async ({ page }) => {
    await submitRegistration(page, {
      email: "alice@example.com",
      password: "password123",
      displayName: "重複測試",
    });

    await expect(
      page.getByText("此帳號已存在，請直接登入").first(),
    ).toBeVisible();
    await expect(page.getByTestId("current-user-name")).toHaveText("陳小美");
  });

  test("US1-S3 輸入手機號碼時拒絕建立帳號", async ({ page }) => {
    await submitRegistration(page, {
      email: "0912345678",
      password: "password123",
      displayName: "手機會員",
    });

    await expect(
      page.getByText("僅支援電子郵件，不支援使用手機號碼登入或註冊").first(),
    ).toBeVisible();
    await expect(page.getByTestId("current-user-name")).toHaveText("陳小美");
  });
});

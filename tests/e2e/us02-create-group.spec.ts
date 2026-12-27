import { expect, test } from "@playwright/test";
import { MEMBERS, openTab } from "./helpers";

test.describe("User Story 2：建立記帳群組", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await openTab(page, "群組與成員");
  });

  test("US2-S1 建立群組後產生邀請連結與 QR Code，建立者成為群組管理者", async ({
    page,
  }) => {
    await page.getByLabel("群組名稱").fill("東京賞櫻團");
    await page.getByLabel("帳本幣別").selectOption("JPY");
    await page.getByRole("button", { name: "建立群組" }).click();

    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "東京賞櫻團",
    );
    await expect(page.getByText("幣別：JPY")).toBeVisible();
    await expect(page.getByTestId("ledger-invite-link")).toHaveText(
      /\/ledgers\?invite=INV-[0-9A-F]{8}$/,
    );
    await expect(
      page.getByLabel("群組邀請 QR Code").locator("svg"),
    ).toBeVisible();
    await expect(
      page.getByTestId(`member-row-${MEMBERS["陳小美"]}`),
    ).toContainText("群組管理者");
    await expect(page.getByText("群組成員名單（共 1 人）")).toBeVisible();
  });

  test("US2-S2 沒有輸入群組名稱時不建立群組", async ({ page }) => {
    await page.getByRole("button", { name: "建立群組" }).click();

    await expect(page.getByText("請輸入群組名稱").first()).toBeVisible();
    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "花蓮三天兩夜旅遊帳本",
    );
  });

  test("US2-S3 群組名稱超過 100 個字時不建立群組", async ({ page }) => {
    await page.getByLabel("群組名稱").fill("團".repeat(101));
    await page.getByRole("button", { name: "建立群組" }).click();

    await expect(page.getByText("群組名稱不可超過 100 個字")).toBeVisible();
    await expect(page.getByTestId("active-ledger-title")).toHaveText(
      "花蓮三天兩夜旅遊帳本",
    );
  });
});

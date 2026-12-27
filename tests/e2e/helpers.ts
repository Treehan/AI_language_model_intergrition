import { expect, type Locator, type Page } from "@playwright/test";

/** 預設帳本「花蓮三天兩夜旅遊帳本」的測試會員 */
export const MEMBERS = {
  陳小美: "user-owner-1", // 群組管理者
  林大明: "user-member-2",
  張雅婷: "user-member-3", // 一般成員
  王志豪: "user-settled-4", // 一般成員，沒有未結清款項
} as const;

export type MemberName = keyof typeof MEMBERS;

type TabName =
  | "帳本總覽"
  | "支出帳目"
  | "結算還款"
  | "支出統計"
  | "群組與成員";

export async function openTab(page: Page, name: TabName): Promise<void> {
  await page
    .getByRole("navigation", { name: "主要功能導覽" })
    .getByRole("button", { name, exact: true })
    .click();
}

export async function switchUser(page: Page, name: MemberName): Promise<void> {
  await page.getByLabel("快速切換測試會員").selectOption(MEMBERS[name]);
  await expect(page.getByTestId("current-user-name")).toHaveText(name);
}

/** 帳目列表中指定名稱的支出 */
export function expenseItem(page: Page, title: string): Locator {
  return page
    .locator('[data-testid^="transaction-item-"]')
    .filter({ has: page.getByText(title, { exact: true }) });
}

/** 到「結算還款」頁面核對每位成員的淨額 */
export async function expectBalances(
  page: Page,
  expected: Record<MemberName, string>,
): Promise<void> {
  await openTab(page, "結算還款");
  for (const [name, text] of Object.entries(expected)) {
    await expect(
      page.getByTestId(`settlement-balance-${MEMBERS[name as MemberName]}`),
    ).toHaveText(`${name}${text}`);
  }
}

/** 由目前登入者建立新群組，並回傳畫面上的邀請連結 */
export async function createGroup(page: Page, name: string): Promise<string> {
  await openTab(page, "群組與成員");
  await page.getByLabel("群組名稱").fill(name);
  await page.getByRole("button", { name: "建立群組" }).click();
  await expect(page.getByTestId("active-ledger-title")).toHaveText(name);
  return page.getByTestId("ledger-invite-link").innerText();
}

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  // 連接 Firebase Emulator 的測試由 playwright.firebase.config.ts 執行
  testIgnore: "**/firebase/**",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_FIREBASE_ENABLED: "false",
      NEXT_PUBLIC_ENABLE_TEST_AUTH: "true",
    },
  },
});

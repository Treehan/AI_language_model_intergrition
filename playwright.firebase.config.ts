import { defineConfig } from "@playwright/test";

// 使用真正的 Firebase SDK 連接本機 Emulator，驗證登入、Firestore 即時同步與安全規則
export default defineConfig({
  testDir: "./tests/e2e/firebase",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3200",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1 --port 3200",
    url: "http://127.0.0.1:3200",
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_FIREBASE_ENABLED: "true",
      NEXT_PUBLIC_USE_FIREBASE_EMULATOR: "true",
      NEXT_PUBLIC_ENABLE_TEST_AUTH: "false",
      NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-shared-ledger-e2e.firebaseapp.com",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-shared-ledger-e2e",
      NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo-shared-ledger-e2e.appspot.com",
      NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
      NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
    },
  },
});

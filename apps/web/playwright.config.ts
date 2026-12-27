import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";

// 端到端用全新数据库和独立端口，避免测试用户与测试发布进入日常开发环境。
const baseURL = "http://localhost:3188";
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  timeout: 45000,
  expect: { timeout: 8000 },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "zh-CN",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command:
      process.env.HUTIAN_E2E_PRODUCTION === "1"
        ? "pnpm exec next start --hostname localhost --port 3188"
        : "pnpm exec next dev --hostname localhost --port 3188",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90000,
    env: {
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      DATABASE_URL: "pglite://memory",
      HUTIAN_PUBLISHERS: "registered",
      // 与用户的实际模型、密钥和网关完全分开。仅 freellm.spec.ts 启动这个测试端点。
      FREELLM_BASE_URL: "http://127.0.0.1:3189/v1/",
      FREELLM_API_KEY: "local-gateway-test-only",
      FREELLM_MODELS: "free-fast, free-smart",
      HUTIAN_FREELLM_USERS: "local",
      HUTIAN_NODE_USERS: process.env.HUTIAN_E2E_NODE === "1" ? "local" : "",
    },
  },
});

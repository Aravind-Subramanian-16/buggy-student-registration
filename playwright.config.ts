import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import 'dotenv/config';

// A different database for every invocation; never use MONGODB_URI for tests.
process.env.TEST_MONGODB_URI ||= 'mongodb://127.0.0.1:27017';
process.env.TEST_DB_NAME ||= 'student_e2e_' + randomBytes(8).toString('hex');
if (!/^student_e2e_[a-f0-9]{16}$/.test(process.env.TEST_DB_NAME)) throw new Error('Unsafe test database name');
const port = Number(process.env.TEST_PORT || 3100);
const baseURL = 'http://127.0.0.1:' + port;
const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  workers: 2,
  timeout: 45000,
  expect: { timeout: 10000 },
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}) } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } }
  ],
  globalTeardown: './tests/global-teardown.ts',
  webServer: {
    command: 'npm start',
    url: baseURL + '/health',
    timeout: 60000,
    reuseExistingServer: false, // don't accidentally test the developer's running app
    env: {
      NODE_ENV: 'test',
      TEST_MONGODB_URI: process.env.TEST_MONGODB_URI,
      TEST_DB_NAME: process.env.TEST_DB_NAME,
      SESSION_SECRET: randomBytes(32).toString('hex'),
      HOST: '127.0.0.1',
      PORT: String(port)
    }
  }
});

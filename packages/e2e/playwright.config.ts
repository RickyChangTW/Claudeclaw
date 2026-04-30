import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { headless: true, baseURL: 'http://localhost:5173' },
  // Group 6 will add `webServer` config to auto-boot daemon + web.
});

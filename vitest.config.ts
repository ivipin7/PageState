import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/unit/*.test.ts'] } },
      { test: { name: 'browser', include: ['test/browser/*.test.ts'], testTimeout: 45000, hookTimeout: 45000, maxWorkers: 6 } },
    ],
  },
});

import { defineConfig } from 'vitest/config'

/** Browser end-to-end tests. Need a production build (`npx vite build`) and a Chrome/Chromium (CHROME_PATH or auto-detected). */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['e2e/**/*.e2e.test.mjs'],
    testTimeout: 90_000,
    hookTimeout: 60_000,
    // One browser, one build: run the files one after another.
    fileParallelism: false,
    sequence: { concurrent: false },
  },
})

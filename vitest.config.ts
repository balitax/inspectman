import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  resolve: { alias: [{ find: '@', replacement: here('./src') }, { find: /^module$/, replacement: here('./src/lib/script/node-module-stub.ts') }] },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30_000,
    // Several suites mutate global stores; run files in isolation.
    isolate: true,
  },
})

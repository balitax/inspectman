import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/** Phase-0 desktop spike: bundles the real script engine (QuickJS worker) plus a diagnostics page for the Tauri webview. */
export default defineConfig({
  root: here('./spike'),
  base: './',
  resolve: { alias: [{ find: '@', replacement: here('./src') }, { find: /^module$/, replacement: here('./src/lib/script/node-module-stub.ts') }] },
  worker: { format: 'es' },
  build: { outDir: here('./dist-spike'), emptyOutDir: true, target: 'es2022' },
})

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const outDir = here('./dist-desktop')
const noUnderscore = (name: string) => name.replace(/^_+/, '')

/** Drops duplicate `.mjs` self-reference assets emitted for the QuickJS JS build (only used by its dead Node branch). */
const dropMjsAssets = (): Plugin => ({
  name: 'drop-mjs-assets',
  generateBundle(_, bundle) { for (const k of Object.keys(bundle)) if (k.endsWith('.mjs')) delete bundle[k] },
})

/** The desktop app is not a Chrome extension: leave the manifest and the extension's OAuth landing page out. */
const dropExtensionFiles = (): Plugin => ({
  name: 'drop-extension-files',
  apply: 'build',
  closeBundle() { for (const f of ['manifest.json', 'oauth-callback.html', 'oauth-callback.js']) fs.rmSync(path.join(outDir, f), { force: true }) },
})

/** Third target of the same codebase: the Tauri desktop app (macOS / Windows). Output: dist-desktop/. */
export default defineConfig({
  plugins: [react(), dropMjsAssets(), dropExtensionFiles()],
  resolve: { alias: [{ find: '@', replacement: here('./src') }, { find: /^module$/, replacement: here('./src/lib/script/node-module-stub.ts') }] },
  base: './',
  worker: { format: 'es' },
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: {
      input: { index: here('./index.html') },
      output: {
        entryFileNames: (chunk) => `assets/${noUnderscore(chunk.name)}-[hash].js`,
        chunkFileNames: (chunk) => `assets/${noUnderscore(chunk.name)}-[hash].js`,
        assetFileNames: (asset) => `assets/${noUnderscore((asset.names?.[0] ?? 'asset').replace(/\.[^.]+$/, ''))}-[hash][extname]`,
      },
    },
  },
})

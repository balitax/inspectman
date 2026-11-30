import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
/** Chrome refuses to load an extension that contains a file or folder whose name starts with "_". */
const noUnderscore = (name: string) => name.replace(/^_+/, '')

/** Drops duplicate `.mjs` self-reference assets emitted for the QuickJS JS build (only used by its dead Node branch). */
const dropMjsAssets = (): Plugin => ({
  name: 'drop-mjs-assets',
  generateBundle(_, bundle) { for (const k of Object.keys(bundle)) if (k.endsWith('.mjs')) delete bundle[k] },
})

// One codebase, two targets: a plain web app (`npm run dev`) and a Chrome MV3 extension (`npm run build` → dist/).
export default defineConfig({
  plugins: [react(), dropMjsAssets()],
  resolve: { alias: [{ find: '@', replacement: here('./src') }, { find: /^module$/, replacement: here('./src/lib/script/node-module-stub.ts') }] },
  base: './',
  // The script engine runs in a module Web Worker (needs ES format so it can code-split the WASM/asm.js builds and libraries).
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        entryFileNames: (chunk) => `assets/${noUnderscore(chunk.name)}-[hash].js`,
        chunkFileNames: (chunk) => `assets/${noUnderscore(chunk.name)}-[hash].js`,
        assetFileNames: (asset) => `assets/${noUnderscore((asset.names?.[0] ?? 'asset').replace(/\.[^.]+$/, ''))}-[hash][extname]`,
      },
    },
  },
  build: {
    rollupOptions: {
      input: { index: here('./index.html'), devtools: here('./devtools.html'), background: here('./src/extension/background.ts') },
      output: {
        // The service worker must keep a stable, un-hashed filename referenced by manifest.json.
        entryFileNames: (chunk) => (chunk.name === 'background' ? 'background.js' : `assets/${noUnderscore(chunk.name)}-[hash].js`),
        chunkFileNames: (chunk) => `assets/${noUnderscore(chunk.name)}-[hash].js`,
        assetFileNames: (asset) => `assets/${noUnderscore((asset.names?.[0] ?? 'asset').replace(/\.[^.]+$/, ''))}-[hash][extname]`,
      },
    },
  },
})

#!/usr/bin/env node
// Sanity checks for the built extension in dist/. Each rule exists because breaking it once cost real debugging time:
//  - Chrome refuses to load an extension containing any file or folder whose name starts with "_".
//  - Script sandboxing needs 'wasm-unsafe-eval' in the extension CSP.
//  - Permissions should only change on purpose (they trigger a re-approval prompt for users).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const dist = new URL('../dist/', import.meta.url).pathname
const problems = []
const notes = []
const fail = (m) => problems.push(m)

if (!existsSync(dist)) { console.error('dist/ not found — run `npm run build` first.'); process.exit(1) }

/** every file under dir, relative to dist */
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? [p, ...walk(p)] : [p] })
const all = walk(dist)
const rel = (p) => relative(dist, p)

// 1. forbidden names
for (const p of all) {
  const name = p.split('/').at(-1)
  if (name.startsWith('_')) fail(`"${rel(p)}": names starting with "_" are reserved by Chrome and make the extension fail to load`)
  if (name.endsWith('.mjs')) fail(`"${rel(p)}": .mjs files are not expected in the build (unused duplicate chunk)`)
}

// 2. manifest
let manifest = {}
try { manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8')) } catch (e) { fail(`manifest.json is missing or invalid: ${e.message}`) }
if (manifest.manifest_version !== 3) fail('manifest_version must be 3')

const mustExist = (label, file) => { if (file && !existsSync(join(dist, file))) fail(`manifest ${label} points to "${file}", which is not in dist/`) }
mustExist('background.service_worker', manifest.background?.service_worker)
mustExist('devtools_page', manifest.devtools_page)
for (const f of Object.values(manifest.icons ?? {})) mustExist('icons', f)
for (const f of Object.values(manifest.action?.default_icon ?? {})) mustExist('action.default_icon', f)

// 3. CSP for the script sandbox
const csp = manifest.content_security_policy?.extension_pages ?? ''
if (!csp.includes("'wasm-unsafe-eval'")) fail("content_security_policy.extension_pages must include 'wasm-unsafe-eval' (QuickJS runs on WebAssembly)")
if (/unsafe-eval'(?!.*wasm)|'unsafe-inline'/.test(csp.replace("'wasm-unsafe-eval'", ''))) fail('the extension CSP should not allow unsafe-eval or unsafe-inline scripts')

// 4. permissions are deliberate
const EXPECTED_PERMISSIONS = ['cookies', 'declarativeNetRequest', 'identity']
const EXPECTED_HOSTS = ['<all_urls>']
const sameSet = (a, b) => a.length === b.length && [...a].sort().join() === [...b].sort().join()
if (!sameSet(manifest.permissions ?? [], EXPECTED_PERMISSIONS)) fail(`permissions changed: [${(manifest.permissions ?? []).join(', ')}] — expected [${EXPECTED_PERMISSIONS.join(', ')}]. If this is intentional, update EXPECTED_PERMISSIONS in scripts/check-dist.mjs (and the README's permission list).`)
if (!sameSet(manifest.host_permissions ?? [], EXPECTED_HOSTS)) fail(`host_permissions changed: [${(manifest.host_permissions ?? []).join(', ')}]`)

// 5. HTML entry points reference only local files (MV3 forbids remotely hosted code)
for (const p of all.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(p, 'utf8')
  for (const m of html.matchAll(/<(?:script|link)[^>]+(?:src|href)=["']([^"']+)["']/g)) {
    const ref = m[1]
    if (/^https?:\/\//.test(ref) && !/\.(png|svg|ico)$/.test(ref)) fail(`${rel(p)} loads a remote resource: ${ref}`)
    else if (!/^(https?:|data:|#)/.test(ref) && !existsSync(join(p, '..', ref.split('?')[0]))) fail(`${rel(p)} references missing file ${ref}`)
  }
  if (/<script(?![^>]*\bsrc=)[^>]*>[^<]/.test(html)) fail(`${rel(p)} contains an inline script (blocked by the extension CSP)`)
}

// 6. the script engine's worker and library chunks were emitted
const assets = all.filter((f) => rel(f).startsWith('assets/')).map(rel)
for (const [label, re] of [['script worker', /^assets\/worker-/], ['lodash chunk', /^assets\/lodash/], ['crypto-js chunk', /^assets\/crypto-js/], ['moment chunk', /^assets\/moment/]])
  if (!assets.some((a) => re.test(a))) fail(`expected a ${label} in dist/assets (${re}) — the script engine build is incomplete`)

// 7. size report + budget
const files = all.filter((f) => statSync(f).isFile())
const total = files.reduce((n, f) => n + statSync(f).size, 0)
const mb = (n) => (n / 1024 / 1024).toFixed(2)
notes.push(`${files.length} files, ${mb(total)} MB total`)
for (const f of files.sort((a, b) => statSync(b).size - statSync(a).size).slice(0, 3)) notes.push(`  ${mb(statSync(f).size).padStart(5)} MB  ${rel(f)}`)
if (total > 10 * 1024 * 1024) fail(`dist/ is ${mb(total)} MB — over the 10 MB budget`)

if (problems.length) {
  console.error(`✗ dist check failed (${problems.length} problem${problems.length === 1 ? '' : 's'}):`)
  for (const p of problems) console.error(`  - ${p}`)
  process.exit(1)
}
console.log('✓ dist looks like a loadable extension')
for (const n of notes) console.log(`  ${n}`)

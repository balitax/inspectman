// Phase-0 runner: build the spike frontend, build the Tauri app, start local servers, launch the app twice
// (the second launch proves storage persisted), and print a pass/fail table.
//
//   node spike/run.mjs            debug build
//   node spike/run.mjs --release  release build (also reports the binary size)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { startServers } from './server.mjs'

const release = process.argv.includes('--release')
const root = path.resolve(import.meta.dirname, '..')
const env = { ...process.env, PATH: `${os.homedir()}/.cargo/bin:${process.env.PATH}` }
const exe = process.platform === 'win32' ? 'inspectman.exe' : 'inspectman'

const sh = (cmd, args, opts = {}) => {
  console.log(`\n$ ${cmd} ${args.join(' ')}`)
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env, shell: process.platform === 'win32', ...opts })
  if (r.status !== 0) { console.error(`FAILED: ${cmd} ${args.join(' ')}`); process.exit(r.status ?? 1) }
}

sh('npx', ['vite', 'build', '-c', 'vite.spike.config.ts'])
// The app's own tauri.conf.json points at dist-desktop; the spike uses its own page and a CSP that lets the contrast test run.
const overridePath = path.join(root, 'spike', '.tauri.spike.conf.json')   // a file, not inline JSON: quoting differs between shells
fs.writeFileSync(overridePath, JSON.stringify({ build: { frontendDist: '../dist-spike', beforeBuildCommand: '' }, app: { security: { csp: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:*" } } }))
sh('npx', ['tauri', 'build', ...(release ? [] : ['--debug']), '--no-bundle', '-c', overridePath])
const bin = path.join(root, 'src-tauri', 'target', release ? 'release' : 'debug', exe)
if (!fs.existsSync(bin)) { console.error(`binary not found: ${bin}`); process.exit(1) }
console.log(`\nbinary: ${bin}  ${(fs.statSync(bin).size / 1048576).toFixed(1)} MB`)

const servers = await startServers()
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspectman-spike-'))

// A fresh WebView profile for the first launch, so "previous value" really is empty; the second launch reuses it.
const launch = (n) => new Promise((resolve) => {
  const out = path.join(outDir, `run${n}.json`)
  const child = spawn(bin, [], { env: { ...env, SPIKE_OUT: out }, stdio: 'inherit' })
  const killer = setTimeout(() => { console.error(`run ${n}: timed out after 90 s`); child.kill() }, 90_000)
  child.on('exit', () => {
    clearTimeout(killer)
    if (fs.existsSync(`${out}.log`)) console.log(`\nbreadcrumbs from the page (run ${n}):\n${fs.readFileSync(`${out}.log`, 'utf8')}`)
    resolve(fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null)
  })
})

const appData = ({
  darwin: path.join(os.homedir(), 'Library', 'WebKit', 'dev.inspectman.desktop'),
  win32: path.join(process.env.LOCALAPPDATA ?? '', 'dev.inspectman.desktop'),
})[process.platform]
const appSupport = path.join(os.homedir(), 'Library', 'Application Support', 'dev.inspectman.desktop')
for (const p of [appData, appSupport]) if (p && fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true })

console.log('\n--- launch 1 (clean profile) ---')
const first = await launch(1)
console.log('\n--- launch 2 (same profile) ---')
const second = await launch(2)
await servers.close()

if (!first || !second) { console.error('\nNo report from the app. It crashed or the page never finished.'); process.exit(1) }

const pad = (s, n) => String(s).padEnd(n)
console.log('\nResults (launch 1)')
for (const c of first.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${pad(c.name, 66)} ${typeof c.detail === 'string' ? c.detail : JSON.stringify(c.detail).slice(0, 150)}`)

const store = (r) => r.checks.find((c) => c.name.startsWith('storage'))?.detail ?? {}
// launch 2 must read back exactly what launch 1 wrote (a previous run's leftovers don't matter)
const persisted = !!store(first).wroteLocalStorage && store(second).previousLocalStorage === store(first).wroteLocalStorage && store(second).previousIndexedDB === store(first).wroteIndexedDB
console.log(`\n${persisted ? 'PASS' : 'FAIL'}  storage persisted across launches   launch1 wrote ${store(first).wroteLocalStorage} / ${store(first).wroteIndexedDB}; launch2 read ${store(second).previousLocalStorage} / ${store(second).previousIndexedDB}`)

const failed = first.checks.filter((c) => !c.ok).length + (second.checks.filter((c) => !c.ok).length > 0 ? 1 : 0) + (persisted ? 0 : 1)
console.log(`\n${failed === 0 ? 'ALL CHECKS PASSED' : `${failed} PROBLEM(S)`}   platform=${process.platform}/${process.arch}  ${release ? 'release' : 'debug'}`)
fs.writeFileSync(path.join(root, 'spike', `report-${process.platform}.json`), JSON.stringify({ first, second, persisted }, null, 2))
process.exit(failed === 0 ? 0 : 1)

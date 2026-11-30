import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { preview } from 'vite'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean)

export function findBrowser() {
  const p = CANDIDATES.find((c) => fs.existsSync(c))
  if (!p) throw new Error('No Chrome/Chromium found. Set CHROME_PATH to a browser executable.')
  return p
}

/** Serves the production build (dist/) like a static host would. */
export async function startApp() {
  if (!fs.existsSync(path.resolve('dist/index.html'))) throw new Error('dist/ is missing — run `npx vite build` before the e2e tests.')
  const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false } })
  return { url: server.resolvedUrls.local[0].replace(/\/$/, ''), close: () => new Promise((r) => server.httpServer.close(r)) }
}

export async function startBrowser() {
  return puppeteer.launch({ executablePath: findBrowser(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
}

/** A fresh, isolated profile (own localStorage/IndexedDB) with downloads going to a temp dir. */
export async function newSession(browser, appUrl) {
  const context = await browser.createBrowserContext()
  const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'inspectman-e2e-'))
  const cdp = await browser.target().createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, browserContextId: context.id })
  const page = await context.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(appUrl, { waitUntil: 'networkidle0' })
  return {
    page, downloads, errors,
    close: async () => { await context.close(); fs.rmSync(downloads, { recursive: true, force: true }) },
    /** Waits for a downloaded file matching `ext` and returns its text. */
    async download(ext, timeout = 10_000) {
      const t0 = Date.now()
      while (Date.now() - t0 < timeout) {
        const f = fs.readdirSync(downloads).find((n) => n.endsWith(ext) && !n.endsWith('.crdownload'))
        if (f) return fs.readFileSync(path.join(downloads, f), 'utf8')
        await sleep(100)
      }
      throw new Error(`No ${ext} download appeared`)
    },
  }
}

// ---- tiny UI helpers --------------------------------------------------------------------------------------------

export const text = (page) => page.evaluate(() => document.body.innerText)

export async function waitForText(page, needle, timeout = 10_000) {
  await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout }, needle)
}

export const clickText = (page, selector, label, root = 'document') =>
  page.evaluate((sel, l) => {
    const dlg = [...document.querySelectorAll('dialog')].find((d) => d.open)
    const scope = dlg ?? document
    const el = [...scope.querySelectorAll(sel)].find((e) => e.textContent.trim() === l || e.textContent.trim().startsWith(l))
    if (!el) throw new Error(`No ${sel} with text “${l}”`)
    el.click()
  }, selector, label)

/** Types into the input/textarea whose <label> starts with `label` inside the open dialog. */
export async function fillByLabel(page, label, value) {
  const h = await page.evaluateHandle((l) => {
    const dlg = [...document.querySelectorAll('dialog')].find((d) => d.open)
    return [...(dlg ?? document).querySelectorAll('label')].find((x) => x.textContent.startsWith(l))?.control
  }, label)
  const el = h.asElement()
  if (!el) throw new Error(`No field labelled “${label}”`)
  await el.click({ clickCount: 3 })
  await el.type(value)
}

export async function setUrl(page, url) {
  const input = await page.waitForSelector('input[aria-label="Request URL"]')
  await input.focus()
  await page.evaluate((i) => i.select(), input)
  await input.type(url)
}

export async function send(page) {
  await page.keyboard.down('Control'); await page.keyboard.press('Enter'); await page.keyboard.up('Control')
}

export async function openCollectionMenu(page, label) {
  await page.evaluate(() => document.querySelector('button[aria-label^="Actions for collection"]')?.click())
  await page.waitForSelector('[role=menuitem]')
  await page.evaluate((l) => [...document.querySelectorAll('[role=menuitem]')].find((e) => e.textContent.includes(l))?.click(), label)
}

// ---- fake servers ------------------------------------------------------------------------------------------------

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const listen = (srv) => new Promise((res) => srv.listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${srv.address().port}`, close: () => new Promise((r) => srv.close(r)) })))

/** A small JSON API with CORS. */
export async function startApi() {
  const hits = []
  const srv = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
    hits.push(`${req.method} ${req.url}`)
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' })
    res.end(JSON.stringify({ message: 'hello-e2e', path: req.url }))
  })
  return { ...(await listen(srv)), hits }
}

/** In-memory GitLab (API v4 subset) that keeps files between requests. */
export async function startFakeGitLab() {
  let files = {}, n = 0, head = 'c0'
  const h = (s) => 'b' + [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7).toString(16)
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
      if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
      const u = new URL(req.url, 'http://x'); const p = decodeURIComponent(u.pathname)
      const json = (o, s = 200) => { res.writeHead(s, { ...CORS, 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
      if (p === '/__files') return json(files)
      if (p === '/__set') { const b = JSON.parse(body); files[b.path] = b.text; head = 'c' + ++n; return json({}) }
      if (req.headers['private-token'] !== 'glpat-e2e') return json({ message: '401 Unauthorized' }, 401)
      if (p === '/api/v4/user') return json({ username: 'e2e' })
      if (p.endsWith('/repository/branches/main')) return json({ commit: { id: head } })
      if (p.endsWith('/repository/tree')) return json(Object.entries(files).map(([path, t]) => ({ id: h(t), type: 'blob', path })))
      if (p.includes('/repository/blobs/')) { const t = Object.values(files).find((x) => h(x) === p.split('/blobs/')[1].replace('/raw', '')); res.writeHead(200, { ...CORS, 'content-type': 'text/plain' }); return res.end(t ?? '') }
      if (p.endsWith('/repository/commits')) {
        const b = JSON.parse(body)
        if (b.start_sha) return json({ message: "A branch called 'main' already exists" }, 400)
        for (const a of b.actions) { if (a.action === 'delete') delete files[a.file_path]; else files[a.file_path] = a.content }
        head = 'c' + ++n; return json({ id: head }, 201)
      }
      json({ message: 'unhandled ' + p }, 500)
    })
  })
  const s = await listen(srv)
  return { ...s, files: () => files, set: (path, text) => { files[path] = text; head = 'c' + ++n } }
}

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sleep, startBrowser } from './support.mjs'

const ROOT = path.resolve('site')
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' }

let server, base, browser
beforeAll(async () => {
  server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'))
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await startBrowser()
}, 60_000)
afterAll(async () => { await browser?.close(); await new Promise((r) => server?.close(r)) })

async function open(width) {
  const page = await browser.newPage()
  await page.setViewport({ width, height: 900 })
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('requestfailed', (r) => problems.push(`failed: ${r.url()}`))
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
  await page.goto(base, { waitUntil: 'networkidle0' })
  return { page, problems }
}

describe('landing page', () => {
  for (const width of [1440, 390]) {
    it(`renders without errors or horizontal scroll at ${width}px`, async () => {
      const { page, problems } = await open(width)
      try {
        expect(await page.$eval('h1', (h) => h.innerText.replace(/\s+/g, ' ').trim())).toBe('Your API traffic. Under control.')
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
        const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family))
        expect(fonts).toEqual(expect.arrayContaining(['Bricolage Grotesque', 'Inter']))
        expect(problems).toEqual([])
      } finally { await page.close() }
    })
  }

  it('every image loads (including lazy ones) and every in-page link has a target', async () => {
    const { page, problems } = await open(1440)
    try {
      await page.evaluate(async () => {
        for (const img of document.images) { img.loading = 'eager' }
        await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r }))))
      })
      expect(await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')))).toEqual([])
      expect(await page.evaluate(() => [...document.images].filter((i) => !i.alt && i.closest('.brand') === null).map((i) => i.src))).toEqual([])
      expect(await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')).filter((h) => h.length > 1 && !document.querySelector(h)))).toEqual([])
      expect(problems).toEqual([])
    } finally { await page.close() }
  })

  it('the hero trace plays once and ends fully visible; the gallery arrows scroll', async () => {
    const { page } = await open(1440)
    try {
      await sleep(2800)
      expect(await page.$$eval('.trace .l', (ls) => ls.map((l) => getComputedStyle(l).opacity))).toEqual(['1', '1', '1'])
      const before = await page.$eval('.strip', (s) => s.scrollLeft)
      await page.click('.arrow[data-dir="1"]'); await sleep(900)
      expect(await page.$eval('.strip', (s) => s.scrollLeft)).toBeGreaterThan(before)
    } finally { await page.close() }
  })

  it('scroll reveals never leave content stuck invisible, at any width', async () => {
    for (const width of [1440, 390]) {
      const { page } = await open(width)
      try {
        expect(await page.$$eval('.reveal', (e) => e.length)).toBeGreaterThan(30)
        const total = await page.evaluate(() => document.documentElement.scrollHeight)
        for (let y = 0; y < total; y += 500) { await page.evaluate((y) => window.scrollTo(0, y), y); await sleep(180) }
        await sleep(1200)
        expect(await page.$$eval('.reveal:not(.in)', (e) => e.map((x) => x.className))).toEqual([])
        expect(await page.$$eval('.reveal', (els) => els.filter((e) => getComputedStyle(e).opacity !== '1').length)).toBe(0)
      } finally { await page.close() }
    }
  })

  it('the hero shows a live traffic log that keeps moving (wide screens only)', async () => {
    const { page } = await open(1440)
    try {
      expect(await page.$$eval('.w-row', (r) => r.length)).toBe(6)
      const first = await page.$eval('#wire-n', (e) => parseInt(e.textContent, 10))
      await sleep(5600)
      expect(await page.$eval('#wire-n', (e) => parseInt(e.textContent, 10))).toBeGreaterThan(first)
      expect(await page.$$eval('.w-row:not(.out)', (r) => r.length)).toBe(6)   // old rows leave as new ones arrive
    } finally { await page.close() }
    const narrow = await open(1000)
    try { expect(await narrow.page.$eval('#wire', (w) => getComputedStyle(w).display)).toBe('none') } finally { await narrow.page.close() }
  })

  it('respects reduced motion (trace visible immediately)', async () => {
    const page = await browser.newPage()
    try {
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
      await page.goto(base, { waitUntil: 'load' })
      expect(await page.$$eval('.trace .l', (ls) => ls.map((l) => getComputedStyle(l).opacity))).toEqual(['1', '1', '1'])
      // everything is visible without scrolling or waiting, and the live log is static
      expect(await page.$$eval('.reveal', (els) => els.filter((e) => getComputedStyle(e).opacity !== '1').length)).toBe(0)
      const n = await page.$eval('#wire-n', (e) => e.textContent)
      await sleep(3200)
      expect(await page.$eval('#wire-n', (e) => e.textContent)).toBe(n)
    } finally { await page.close() }
  })
})

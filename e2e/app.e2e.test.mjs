import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { clickText, fillByLabel, newSession, openCollectionMenu, send, setUrl, sleep, startApi, startApp, startBrowser, startFakeGitLab, text, waitForText } from './support.mjs'

let app, browser, api, gitlab
beforeAll(async () => { [app, browser, api, gitlab] = await Promise.all([startApp(), startBrowser(), startApi(), startFakeGitLab()]) }, 60_000)
afterAll(async () => { await browser?.close(); await Promise.all([app?.close(), api?.close(), gitlab?.close()]) })

/** Runs `fn` in a clean browser profile and fails the test on any uncaught page error. */
async function session(fn) {
  const s = await newSession(browser, app.url)
  try { await fn(s); expect(s.errors, 'uncaught page errors').toEqual([]) } finally { await s.close() }
}

describe('request workflow', () => {
  it('sends a request and shows the response', () => session(async ({ page }) => {
    await setUrl(page, `${api.url}/hello`)
    await send(page)
    await waitForText(page, 'hello-e2e')
    expect(api.hits).toContain('GET /hello')   // the URL was replaced, not appended to
  }))

  it('explains an undefined variable instead of blaming CORS', () => session(async ({ page }) => {
    await setUrl(page, '{{nope}}/x')
    await send(page)
    await waitForText(page, '{{nope}}')
    const t = await text(page)
    expect(t).toMatch(/not defined|isn't defined/)
    expect(t).not.toMatch(/CORS/i)
  }))

  it('keeps edits across a reload', () => session(async ({ page }) => {
    await setUrl(page, `${api.url}/persisted`)
    await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control')
    await sleep(500)
    await page.reload({ waitUntil: 'networkidle0' })
    const value = await page.$eval('input[aria-label="Request URL"]', (i) => i.value)
    expect(value).toBe(`${api.url}/persisted`)
  }))
})

describe('script sandbox', () => {
  it('an infinite loop is stopped, the UI stays responsive, and the next request still works', () => session(async ({ page }) => {
    await setUrl(page, `${api.url}/script`)
    await clickText(page, '[role=tab]', 'Scripts')
    const area = await page.waitForSelector('textarea[aria-label="Pre-request script"]')
    await area.click(); await area.type('while (true) {}')
    await send(page)
    await waitForText(page, 'timed out', 30_000)
    // the page thread was never blocked: typing still works
    await setUrl(page, `${api.url}/after`)
    await page.evaluate((t) => t.select(), area); await area.focus(); await page.evaluate((t) => t.select(), area); await page.keyboard.press('Backspace')
    await send(page)
    await waitForText(page, '/after', 20_000)
  }))
})

describe('docs generation', () => {
  it('descriptions flow into Markdown and OpenAPI, and the Swagger dialog downloads a valid spec', () => session(async ({ page, download }) => {
    // describe the open request via its Docs tab
    await clickText(page, '[role=tab]', 'Docs')
    const desc = await page.waitForSelector('textarea')
    await desc.click(); await desc.type('Fetches one post by id.')
    await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control')
    await sleep(400)

    await openCollectionMenu(page, 'Export docs (Markdown)')
    const md = await download('.md')
    expect(md).toContain('Fetches one post by id.')

    await openCollectionMenu(page, 'Swagger / OpenAPI docs')
    await page.waitForSelector('dialog[open]')
    await clickText(page, 'button, [role=radio]', 'OpenAPI JSON')
    await clickText(page, 'button', 'Download')
    const spec = JSON.parse(await download('.openapi.json'))
    expect(spec.openapi).toMatch(/^3\.0/)
    expect(Object.keys(spec.paths).length).toBeGreaterThan(3)
    expect(JSON.stringify(spec)).toContain('Fetches one post by id.')
  }))
})

describe('Git sync (fake GitLab)', () => {
  it('uploads, flags local edits and teammate changes, and pulls', () => session(async ({ page }) => {
    const badge = () => page.evaluate(() => document.querySelector('button[aria-label*="Open Sync"]')?.getAttribute('aria-label') ?? 'none')
    const syncDialog = async () => { await openCollectionMenu(page, 'Sync with Git'); await page.waitForSelector('dialog[open]'); await sleep(700) }
    const closeDialog = async () => { await clickText(page, 'button', 'Close'); await sleep(300) }

    // connect + first sync
    await syncDialog()
    await page.select('dialog select', 'gitlab')
    await fillByLabel(page, 'Server address', gitlab.url)
    await fillByLabel(page, 'Repository', 'team/api')
    await fillByLabel(page, 'Access token', 'glpat-e2e')
    await clickText(page, 'button', 'Save')
    await page.waitForFunction(() => [...document.querySelectorAll('dialog[open] button')].some((b) => b.textContent.trim() === 'Sync'), { timeout: 10_000 })
    await clickText(page, 'button', 'Sync')
    await page.waitForFunction(() => document.querySelector('dialog[open]')?.innerText.includes('Everything is in sync'), { timeout: 10_000 })
    await closeDialog()
    expect(Object.keys(gitlab.files()).length).toBeGreaterThan(5)
    expect(JSON.stringify(gitlab.files())).not.toContain('glpat-e2e')
    expect(await badge()).toContain('in sync with Git')           // always visible once a collection has been synced

    // upgrading from an older build (no recorded link, state version 2) must keep the token and still show the status
    await page.evaluate(() => { const raw = JSON.parse(localStorage.getItem('inspectly:git')); delete raw.state.links; raw.version = 2; localStorage.setItem('inspectly:git', JSON.stringify(raw)) })
    await page.reload({ waitUntil: 'networkidle0' })
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('inspectly:git')).state.tokens.gitlab)).toBe('glpat-e2e')
    expect(await badge()).toContain('in sync with Git')

    // local edit → ↑
    await setUrl(page, 'https://example.test/edited')
    await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control')
    await page.waitForFunction(() => !!document.querySelector('button[aria-label*="local changes not pushed"]'), { timeout: 5000 })

    // push it
    await syncDialog(); await clickText(page, 'button', 'Sync')
    await page.waitForFunction(() => document.querySelector('dialog[open]')?.innerText.includes('Everything is in sync'), { timeout: 10_000 })
    await closeDialog()
    expect(await badge()).toContain('in sync with Git')
    expect(Object.values(gitlab.files()).some((t) => t.includes('example.test/edited'))).toBe(true)

    // a teammate changes another request → ↓ after the background check, then pull
    const path = Object.keys(gitlab.files()).find((p) => p.endsWith('list-posts-by-user.request.json'))
    gitlab.set(path, gitlab.files()[path].replace('userId=1', 'userId=2'))
    await page.reload({ waitUntil: 'networkidle0' })
    await page.waitForFunction(() => !!document.querySelector('button[aria-label*="remote has new commits"]'), { timeout: 15_000 })
    await syncDialog()
    expect(await text(page)).toContain('Teammates’ changes')
    await clickText(page, 'button', 'Sync')
    await page.waitForFunction(() => document.querySelector('dialog[open]')?.innerText.includes('Everything is in sync'), { timeout: 10_000 })
    await closeDialog()
    expect(await badge()).toContain('in sync with Git')
  }))
})

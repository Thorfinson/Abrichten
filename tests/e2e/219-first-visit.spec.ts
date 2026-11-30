import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import './helpers'

/**
 * The first impression of the web page and of a first start (review section 1; decisions 0278, 0279):
 *  - the link ?example=… opens the example in the 3D view, framed — the README's picture, not the front view;
 *  - the notice is one line; while the example is open a second line says that its open points are part of it; the
 *    status bar does not say "nothing is kept" a second time;
 *  - the web page offers the assistant as the desktop app does, since it works there with a person's own key
 *    (spec 11, decision 0347, which supersedes 0279 in this): its button in the toolbar, its item in the panel hub,
 *    its line in the welcome;
 *  - the welcome says the four questions the app answers as plain text, and names its two examples apart.
 * The example is produced from an invented private project (tests/example-shelf.mjs) by the real scripts, as in
 * spec 180; nothing here reads what the example holds, only how the page shows it.
 */
const run = promisify(execFile)
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' }
let dir = ''
let server: Server
let origin = ''
const SITE = '/abrichten'

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'abrichten-first-visit-e2e-'))
  const script = (...args: string[]) => run(process.execPath, args, { cwd: process.cwd(), windowsHide: true })
  await script('tests/example-shelf.mjs', join(dir, 'privat', 'Musterregal'))
  await script('scripts/publish-example.mjs', join(dir, 'privat', 'Musterregal'), '--projects', join(dir, 'projects'))
  await script('scripts/build-pages.mjs', '--out', join(dir, 'site'), '--projects', join(dir, 'projects'))
  const root = join(dir, 'site')
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return }
    if (path !== SITE && !path.startsWith(`${SITE}/`)) { res.writeHead(404); res.end('not found'); return }
    if (path === SITE) { res.writeHead(301, { Location: `${SITE}/` }); res.end(); return }
    const rel = normalize(path.slice(SITE.length + 1) || 'index.html')
    if (rel.startsWith('..')) { res.writeHead(403); res.end(); return }
    try {
      const body = await readFile(join(root, rel.endsWith('/') || rel.endsWith('\\') ? join(rel, 'index.html') : rel))
      res.writeHead(200, { 'Content-Type': MIME[extname(rel)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end('not found')
    }
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise((done) => server?.close(done))
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function open(page: Page, path: string): Promise<void> {
  await page.goto(origin + path)
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
}

/** The model's corners on the screen of the active camera: all inside, in front of it, and not a speck */
const framed = (page: Page) => page.evaluate(() => {
  const r = window.__r3f as any
  if (!r) return false   // the canvas not mounted yet
  const ids = new Set(window.__projectStore.getState().project.assemblies.flatMap((a: any) => a.boards.map((b: any) => b.id)))
  const box = new r.THREE.Box3()
  r.scene.traverse((o: any) => { if (o.isMesh && ids.has(o.name)) box.union(new r.THREE.Box3().setFromObject(o)) })
  if (box.isEmpty()) return false
  r.camera.updateMatrixWorld()
  const pts: number[][] = []
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const v = new r.THREE.Vector3(x, y, z).project(r.camera)
    pts.push([v.x, v.y, v.z])
  }
  const inside = pts.every(([x, y, z]) => Math.abs(x) <= 1 && Math.abs(y) <= 1 && z > -1 && z < 1)
  const span = Math.max(Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1])))
  return inside && span > 0.3
})

test('the link ?example= opens the example in 3D, framed, and the page says in two short lines what it is', async ({ page }) => {
  await open(page, `${SITE}/?example=example-kitchen`)
  await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.assemblies.length)).toBeGreaterThan(0)
  await page.getByTestId('load-changes').getByRole('button', { name: 'Close' }).first().click()
  // the 3D view, as the README pictures the example, framed by the load (decisions 0278)
  expect(await page.evaluate(() => window.__uiStore.getState().activeView)).toBe('3d')
  await expect(page.getByRole('tab', { name: '3D View' })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => framed(page), { timeout: 5000 }).toBe(true)

  // one line, and one for the example (decision 0279); the status bar does not repeat it
  const notice = page.getByTestId('web-page-notice')
  await expect(page.getByTestId('web-page-line')).toHaveText('Web page – nothing is kept. “Save” downloads the project.')
  await expect(page.getByTestId('web-page-example-note')).toHaveText('The example is a kitchen being planned: its open points and findings are part of it.')
  await expect(page.getByTestId('web-page-status')).toHaveCount(0)
  const lines = await notice.evaluate((el) => el.getBoundingClientRect().height)
  expect(lines, 'two short lines, not a paragraph').toBeLessThan(48)
  // closed, the status bar keeps its one line to bring it back
  await page.getByTestId('web-page-notice-close').click()
  await expect(page.getByTestId('web-page-status')).toBeVisible()

  // a project of one's own is no example: the second line goes
  await page.getByTestId('web-page-status').click()
  await page.evaluate(() => { window.__projectStore.getState().resetProject(); window.__uiStore.getState().setProjectFile(null) })
  await expect(page.getByTestId('web-page-example-note')).toHaveCount(0)
})

test('the web page offers the assistant: in the toolbar, in the panel hub and in the welcome, once each', async ({ page }) => {
  await open(page, `${SITE}/`)
  const welcome = page.getByRole('dialog', { name: 'Welcome to Abrichten' })
  await expect(welcome).toBeVisible()
  await expect(welcome.getByTestId('welcome-assistant')).toHaveCount(1)
  await expect(welcome.getByTestId('welcome-assistant')).toContainText('the checks are rules and do without it')
  await welcome.getByRole('button', { name: 'Empty project' }).click()
  await expect(page.getByRole('button', { name: 'AI Assistant' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Panels', exact: true }).click()
  const hub = page.getByRole('dialog', { name: 'Tools & Panels' })
  await expect(hub).toBeVisible()
  await expect(hub.getByTestId('hub-ai')).toHaveCount(1)
  // from the hub it opens: without a key it says so and leads to the settings, where the key is entered
  await hub.getByTestId('hub-ai').click()
  const chat = page.getByRole('dialog', { name: 'AI Assistant' })
  await expect(chat.getByTestId('chat-no-key')).toContainText('No key is set.')
  await chat.getByRole('button', { name: 'Open Settings' }).click()
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('button', { name: 'AI / API' }).click()
  await expect(page.getByTestId('assistant-key-field')).toBeVisible()
})

test('the welcome says what the app answers, as text, and names the two examples apart', async ({ page }) => {
  await open(page, `${SITE}/`)
  const welcome = page.getByRole('dialog', { name: 'Welcome to Abrichten' })
  await expect(welcome).not.toContainText('from the design to the cutting list')
  const questions = welcome.getByTestId('welcome-questions')
  await expect(questions.locator('dt')).toHaveText(['Does it fit?', 'Does it hold?', 'Can I build it?', 'Why is it so?'])
  // plain text: nothing in it is a button, has a border or an icon
  expect(await questions.locator('button, svg').count()).toBe(0)
  expect(await questions.locator('dt, dd').evaluateAll((els) => els.filter((e) => getComputedStyle(e).borderTopWidth !== '0px').length)).toBe(0)
  // the kitchen example and the small sample, each named for what it is
  await expect(welcome.getByTestId('welcome-example')).toHaveText('Open the kitchen examplePlanned as it is built, with its decisions')
  await expect(welcome.getByTestId('welcome-sample')).toHaveText('Small sample: wall cabinet, 6 parts')
})

test('in the desktop app the welcome mentions the assistant, once, as what it is', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.removeItem('abrichten-welcomed') } catch { /* */ } })
  await page.goto('/')
  const welcome = page.getByRole('dialog', { name: /Willkommen bei Abrichten|Welcome to Abrichten/ })
  await expect(welcome.getByTestId('welcome-assistant')).toBeVisible()
  await expect(welcome.getByTestId('welcome-example')).toHaveCount(0)
  await expect(welcome.getByTestId('welcome-sample')).toBeVisible()
})

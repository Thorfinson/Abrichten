import { test, expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import { bootWithSample } from './helpers'
import { kitchenProject } from './realistic-fixture'
import { chooseRealistic, openIn3d, region, savePicture } from './realistic-helpers'

/**
 * The realistic look costs the working view nothing, and works on the web page (spec 12, part 5; decision 0370;
 * acceptance 8 and 9):
 *  - with the look never chosen its code is not loaded: the window fetches no part of the build that holds it, and
 *    nothing of it has run; choosing it fetches it, once;
 *  - the build keeps it apart: what the window loads at its start holds none of the look's code;
 *  - on the published page, served under a sub-path as a host serves it, the look works — drawn, lit, a picture saved
 *    as a download — and the page still asks for nothing outside its own folder.
 * The long-task guard of the working view (tests/e2e/200-no-long-tasks.spec.ts) runs with the look built.
 */
test.setTimeout(300_000)

const run = promisify(execFile)
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' }
/** A name of the room's plain floor in the scene: written in the look's code and nowhere else */
const ONLY_IN_THE_LOOK = 'realistic-floor'

const scriptsOf = (requests: string[]): string[] => requests.filter((u) => /\.js(\?|$)/.test(u)).map((u) => u.split('/').pop()!)

test('with the realistic look never chosen its code is not loaded; choosing it loads it once', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await bootWithSample(page)
  await openIn3d(page, kitchenProject())
  // working as before: select, turn the camera, the assembly workspace and back
  await page.evaluate(() => {
    const ui = window.__uiStore.getState()
    ui.selectBoard('zeile', 'door-1')
    ui.setWorkspace('assembly')
    ui.setWorkspace('design')
    ui.setViewLayout('quad')
    ui.setViewLayout('single')
    ui.deselectAll()
  })
  await page.waitForTimeout(500)
  const before = scriptsOf(requests)
  expect(before.filter((f) => /realistic/i.test(f)), 'no part of the realistic look fetched').toEqual([])
  expect(await page.evaluate(() => '__realistic' in window), 'nothing of it has run').toBe(false)
  await expect(page.getByTestId('look-switch')).toBeVisible()

  await chooseRealistic(page)
  const after = scriptsOf(requests).filter((f) => !before.includes(f))
  expect(after.some((f) => /^RealisticScene-/.test(f)), `fetched when chosen: ${after.join(', ')}`).toBe(true)
  expect(await page.evaluate(() => '__realistic' in window)).toBe(true)

  // chosen again: nothing more is fetched
  const count = requests.length
  await page.getByTestId('look-working').click()
  await chooseRealistic(page)
  expect(scriptsOf(requests.slice(count))).toEqual([])
})

test('the build keeps the look apart from what the window loads at its start', async () => {
  const dir = join(process.cwd(), 'out', 'renderer', 'assets')
  const files = (await readdir(dir)).filter((f) => f.endsWith('.js'))
  const index = await readFile(join(process.cwd(), 'out', 'renderer', 'index.html'), 'utf8')
  const start = files.filter((f) => index.includes(f))
  expect(start.length, 'the script the page starts with').toBe(1)
  const holders: string[] = []
  for (const f of files) if ((await readFile(join(dir, f), 'utf8')).includes(ONLY_IN_THE_LOOK)) holders.push(f)
  expect(holders.length, 'the look is in the build').toBeGreaterThan(0)
  expect(holders.filter((f) => start.includes(f)), 'and not in the start script').toEqual([])
  // the start script reaches it by name only, to fetch it later
  const startText = await readFile(join(dir, start[0]), 'utf8')
  for (const f of holders) expect(startText.includes(f), `${f} is named in the start script, as a part to fetch`).toBe(true)
})

test.describe('on the web page', () => {
  let dir = ''
  let server: Server
  let origin = ''
  const SITE = '/abrichten'

  test.beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'abrichten-realistic-web-e2e-'))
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

  const open = async (page: Page, path: string): Promise<void> => {
    await page.goto(origin + path)
    await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  }

  test('the look works on the published page, which still asks for nothing outside its own folder', async ({ page }, info) => {
    const requests: string[] = []
    const failed: string[] = []
    const errors: string[] = []
    page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`) })
    page.on('pageerror', (e) => errors.push(e.message))
    // what the page's content security policy refuses is said on the console
    page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })

    await open(page, `${SITE}/?example=example-kitchen`)
    await expect.poll(() => page.evaluate(() => window.__projectStore.getState().project.assemblies.length)).toBeGreaterThan(0)
    await page.getByTestId('load-changes').getByRole('button', { name: 'Close' }).first().click()
    expect(await page.evaluate(() => window.__uiStore.getState().activeView)).toBe('3d')
    expect(scriptsOf(requests).filter((f) => /realistic/i.test(f))).toEqual([])

    // the switch, in the page's language; the look, drawn
    await expect(page.getByTestId('look-realistic')).toHaveText('Realistic')
    await chooseRealistic(page)
    await expect(page.getByTestId('realistic-view-only')).toHaveText('View only, nothing checked')
    // the invented example names a material that is in no list: drawn grey and named, here too
    await expect(page.getByTestId('realistic-note-no-look')).toHaveText('Without a look, drawn grey: material “multiplex” (not in the project)')
    expect(scriptsOf(requests).some((f) => /^RealisticScene-/.test(f))).toBe(true)
    const scene = await page.evaluate(() => {
      const r = window.__r3f as any
      let parts = 0, lights = 0
      r.scene.traverse((o: any) => { if (o.isMesh && o.userData.realistic) parts++; if (o.isDirectionalLight && o.castShadow) lights++ })
      return { parts, lights, environment: !!r.scene.environment, frames: (window as any).__realistic.frames() }
    })
    expect(scene.parts).toBeGreaterThan(0)
    expect(scene.environment, 'light from all round, made in the page').toBe(true)
    expect(scene.frames).toBeGreaterThan(0)

    // a picture, handed over as a download
    const pic = await savePicture(page, 'small', info.outputPath('web-page.png'))
    expect([pic.width, pic.height]).toEqual([1280, 720])
    expect(pic.fileName).toMatch(/_view(_draft)?\.png$/)
    expect(pic.words.Description).toMatch(/^View only, nothing checked/)
    expect(region(pic, 0, 0, 1280, 688).spread, 'a picture, not an empty sheet').toBeGreaterThan(10)

    // every request went to the page's own folder, none failed, and the policy refused nothing
    expect(requests.length).toBeGreaterThan(3)
    expect(requests.filter((u) => !u.startsWith(`${origin}${SITE}/`)), 'requests outside the page\'s folder').toEqual([])
    expect(failed).toEqual([])
    expect(errors).toEqual([])
  })
})

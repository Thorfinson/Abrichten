import { expect, type Page } from '@playwright/test'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import { unfoldWorkedOut } from './findings-helpers'

/**
 * The web page as a browser gets it, for the specs of the bundle (293, 294) and of the page's language (339): the folder
 * the real scripts make from this worktree's build, with an example produced from an invented private project
 * (tests/example-shelf.mjs), served under a sub-path by a server that answers a missing file with 404 — as
 * tests/e2e/180-web-page.spec.ts sets it up for itself. Nothing is shown: the browser is headless, and the scripts run
 * without a window.
 */
const run = promisify(execFile)
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8' }

/** The page's path on the host */
export const SITE = '/abrichten'

export interface Site {
  /** the temporary folder: privat/Musterregal (the invented project), projects/, site/ */
  dir: string
  origin: string
  /** the invented project's own file, as a person has it on disk */
  projectFile: Buffer
  stop: () => Promise<void>
}

/**
 * `twoLanguages`: the invented project's texts stated as German, with English beside some (tests/example-shelf.mjs);
 * `lang`: the languages the example's decisions log is published in (scripts/publish-example.mjs --lang)
 */
export async function startSite({ twoLanguages = false, lang }: { twoLanguages?: boolean; lang?: string } = {}): Promise<Site> {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-web-bundle-e2e-'))
  const script = (...args: string[]) => run(process.execPath, args, { cwd: process.cwd(), windowsHide: true })
  await script('tests/example-shelf.mjs', join(dir, 'privat', 'Musterregal'), ...(twoLanguages ? ['--two-languages'] : []))
  await script('scripts/publish-example.mjs', join(dir, 'privat', 'Musterregal'), '--projects', join(dir, 'projects'), ...(lang ? ['--lang', lang] : []))
  await script('scripts/build-pages.mjs', '--out', join(dir, 'site'), '--projects', join(dir, 'projects'))
  const root = join(dir, 'site')
  const server: Server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    // a page of the same origin that is not the app: to look at what the origin's storage holds
    if (path === '/probe.html') { res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end('<!doctype html><title>probe</title>'); return }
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
  return {
    dir,
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    projectFile: await readFile(join(dir, 'privat', 'Musterregal', 'Musterregal.abrichten.json')),
    stop: async () => {
      await new Promise((done) => server.close(done))
      await rm(dir, { recursive: true, force: true })
    }
  }
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex')

/** Open the page and wait for the app; what it asked the network for and what went wrong are collected */
export async function openPage(page: Page, site: Site, path = `${SITE}/`): Promise<{ requests: string[]; errors: string[] }> {
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (r) => { if (/^https?:/.test(r.url())) requests.push(r.url()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(site.origin + path)
  await page.waitForFunction(() => !!window.__projectStore && !!window.__uiStore)
  return { requests, errors }
}

export const heldFile = (page: Page) => page.evaluate(() => window.__uiStore.getState().projectFile as { path: string; target: string; hash: string } | null)
export const heldEntries = (page: Page) => page.evaluate(() => (window as any).__designStore.getState().hash as string | null)
/** The files the tab holds in attachments/, by name with the hash of their bytes */
export const heldAttachments = (page: Page) => page.evaluate(async () => {
  const target = window.__uiStore.getState().projectFile?.target
  return target ? (await (window as any).electronAPI.attachmentList(target)) as { name: string; size: number; hash: string }[] : []
})

/** "Open" in the toolbar, with this file chosen in the browser's dialog */
export async function openFile(page: Page, name: string, buffer: Buffer | Uint8Array, mimeType = 'application/json') {
  const chooser = page.waitForEvent('filechooser')
  await page.getByTitle(/^Open \(/).click()
  await (await chooser).setFiles({ name, mimeType, buffer: Buffer.from(buffer) })
}

/** "Save" in the toolbar: the download's name and bytes */
export async function save(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const saved = await download
  return { name: saved.suggestedFilename(), bytes: await readFile((await saved.path())!) }
}

/** The list of findings, every severity shown and every check unfolded (it opens as its checks, decision 0334) */
export async function openFindings(page: Page) {
  const light = page.getByTestId('hud-findings')
  await expect(light).not.toHaveAttribute('data-state', 'pending', { timeout: 10_000 })
  const list = page.getByTestId('findings-panel')
  if (!(await list.isVisible())) await light.click()
  await expect(list).toBeVisible()
  await list.getByTestId('findings-severity-all').click()
  await unfoldWorkedOut(list)
  return list
}

/** The entries panel, opened from its light */
export async function openEntries(page: Page) {
  const panel = page.getByRole('dialog', { name: 'Design entries' })
  if (!(await panel.isVisible())) await page.getByTestId('hud-design').click()
  await expect(panel).toBeVisible()
  return panel
}

/** What the origin's own storage holds, seen from a page that is not the app */
export async function originStorage(page: Page, site: Site) {
  const probe = await page.context().newPage()
  await probe.goto(`${site.origin}/probe.html`)
  const held = await probe.evaluate(async () => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage), databases: (await indexedDB.databases()).map((d) => d.name), caches: await caches.keys() }))
  await probe.close()
  return { ...held, cookies: await page.context().cookies() }
}

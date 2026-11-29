/*
 * What the export command needs a browser engine for, done by Electron in windows that are never shown and never take
 * focus (scripts/lib/hidden-window.cjs), started as a child process without a console window, in a temporary folder of
 * its own that is removed afterwards:
 *  - printPdf(html): an HTML document as PDF (Chromium's print, scripts off);
 *  - renderPictures(project): the assembly instruction's 3D pictures, drawn by the window's own code
 *    (utils/assemblySnapshots, bundled with Vite for the hidden window) with WebGL.
 */
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HELPER = fileURLToPath(new URL('./hidden-window.cjs', import.meta.url))

/**
 * Whether Electron's binary is installed, asked without importing 'electron': since Electron 45 that import downloads
 * a missing binary, and an export does not fetch a program by itself. An install without the binary (`npm ci
 * --ignore-scripts`, as the Pages workflow installs) has the package and no path.txt in it.
 */
export function electronInstalled() {
  try {
    const dir = dirname(createRequire(import.meta.url).resolve('electron/package.json'))
    // as the package finds its binary (node_modules/electron/index.js): path.txt names it, in dist or a folder given
    let binary = ''
    try { binary = readFileSync(join(dir, 'path.txt'), 'utf8') } catch { /* installed without the binary */ }
    const given = process.env.ELECTRON_OVERRIDE_DIST_PATH
    if (given) return existsSync(join(given, binary || 'electron'))
    return binary !== '' && existsSync(join(dir, 'dist', binary))
  } catch {
    return false
  }
}

/** Run one job in Electron's hidden windows; `prepare(work)` writes its files and gives the job */
async function hiddenWindow(prepare) {
  if (!electronInstalled()) throw new Error('Electron\'s binary is not installed (run "npx install-electron")')
  const { default: electron } = await import('electron')   // in Node: the path of Electron's binary
  const work = await mkdtemp(join(tmpdir(), 'abrichten-hidden-'))
  try {
    const { job, result } = await prepare(work)
    const jobFile = join(work, 'job.json')
    await writeFile(jobFile, JSON.stringify({ userData: join(work, 'user-data'), ...job }))
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    await new Promise((done, failed) => {
      const child = spawn(electron, [HELPER, jobFile], { windowsHide: true, env, stdio: ['ignore', 'ignore', 'pipe'] })
      let why = ''
      child.stderr.on('data', (d) => { why += d })
      child.on('error', failed)
      child.on('exit', (code) => (code === 0 ? done() : failed(new Error(why.trim().split('\n').at(-1) || `Electron ended with code ${code}`))))
    })
    return await result()
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

/** An HTML document as PDF */
export function printPdf(html) {
  return hiddenWindow(async (work) => {
    const page = { html: join(work, 'document.html'), pdf: join(work, 'document.pdf') }
    await writeFile(page.html, html)
    return { job: { pages: [page] }, result: () => readFile(page.pdf) }
  })
}

let bundle = null
/** The window's picture code for a browser: utils/assemblySnapshots with three.js, as one script (built once per run) */
async function snapshotBundle() {
  if (bundle) return bundle
  const { build } = await import('vite')
  const out = await build({
    configFile: false, logLevel: 'silent', root: fileURLToPath(new URL('../../', import.meta.url)),
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, minify: false, sourcemap: false, lib: { entry: fileURLToPath(new URL('./snapshots-entry.mjs', import.meta.url)), formats: ['iife'], name: 'abrichtenSnapshots' } }
  })
  bundle = (Array.isArray(out) ? out[0] : out).output[0].code
  return bundle
}

/**
 * The 3D pictures of the assembly instruction, as the window prints them (utils/assemblySnapshots): the whole model and
 * each step. Throws when WebGL draws none.
 */
export async function renderPictures(project) {
  // said before the picture code is bundled for nothing
  if (!electronInstalled()) throw new Error('Electron\'s binary is not installed (run "npx install-electron")')
  const code = await snapshotBundle()
  const images = await hiddenWindow(async (work) => {
    const files = { bundle: join(work, 'snapshots.js'), project: join(work, 'project.json'), out: join(work, 'pictures.json') }
    await writeFile(files.bundle, code)
    await writeFile(files.project, JSON.stringify(project))
    return { job: { pictures: files }, result: async () => JSON.parse(await readFile(files.out, 'utf8')) }
  })
  if (!images?.overview) throw new Error('WebGL drew no picture in the hidden window')
  return images
}

#!/usr/bin/env node
/*
 * The build and the sources it was made from (T8 in docs/known-defects.md). `npm run build` writes a stamp next to
 * the build output: a hash over every file that goes into the build. The test runs that use the build (the end-to-end
 * tests in tests/e2e, the real app in tests/integration) check it first and refuse to test a build older than the
 * sources, with a sentence that says what to do.
 *
 *   node scripts/build-stamp.mjs write     after electron-vite build (npm run build does it)
 *   node scripts/build-stamp.mjs check     exit code 0: the build is that of the sources; 1: it is not (said why)
 *
 * As a module: import { sourcesHash, writeStamp, checkStamp } from './scripts/build-stamp.mjs'.
 * A hash, not file times: a checkout, a copy or an editor that keeps the time would fool a time comparison.
 */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

/** What goes into the build: the sources of main, preload, shared and renderer, and what configures the bundler */
export const BUILD_INPUTS = Object.freeze({
  folders: ['src'],
  files: ['electron.vite.config.ts', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.node.json', 'tsconfig.web.json']
})

/** Where the stamp is kept: beside the build output, so a fresh clone without a build has none */
export const STAMP_FILE = join('out', 'build-stamp.json')

const posix = (p) => p.split(sep).join('/')

async function filesUnder(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (err) {
    if (err.code === 'ENOENT') return []
    throw err
  }
  const out = []
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...await filesUnder(p))
    else if (e.isFile()) out.push(p)
  }
  return out
}

/**
 * One hash over the build's inputs below `root`: each file's path (with "/") and the sha256 of its bytes, in path
 * order. A file added, removed, renamed or changed gives another hash; a file only touched gives the same.
 */
export async function sourcesHash(root = ROOT, inputs = BUILD_INPUTS) {
  const files = [
    ...(await Promise.all(inputs.folders.map((f) => filesUnder(join(root, f))))).flat(),
    ...inputs.files.map((f) => join(root, f))
  ]
  const lines = []
  for (const file of files) {
    let bytes
    try {
      bytes = await readFile(file)
    } catch (err) {
      if (err.code === 'ENOENT') continue   // an optional config file (no lock file in a fresh copy)
      throw err
    }
    lines.push(`${posix(relative(root, file))}\0${createHash('sha256').update(bytes).digest('hex')}`)
  }
  lines.sort()
  return { hash: createHash('sha256').update(lines.join('\n')).digest('hex'), files: lines.length }
}

/** After a build: the stamp names the sources it was made from, and when */
export async function writeStamp(root = ROOT, now = new Date()) {
  const { hash, files } = await sourcesHash(root)
  const stamp = { sources: hash, files, builtAt: now.toISOString() }
  await mkdir(join(root, 'out'), { recursive: true })
  await writeFile(join(root, STAMP_FILE), JSON.stringify(stamp, null, 2) + '\n', 'utf8')
  return stamp
}

/**
 * Whether the build below `root` is that of its sources now: { ok, stamp, reason, message }. `reason`: 'noBuild'
 * (no stamp: never built, or built without npm run build), 'unreadable', 'stale' (a source changed since). The
 * message says it in one sentence, with what to run.
 */
export async function checkStamp(root = ROOT) {
  let stamp
  try {
    stamp = JSON.parse(await readFile(join(root, STAMP_FILE), 'utf8'))
  } catch (err) {
    const reason = err.code === 'ENOENT' ? 'noBuild' : 'unreadable'
    return {
      ok: false, reason, stamp: null,
      message: reason === 'noBuild'
        ? `No build stamp in ${posix(STAMP_FILE)}: the build is missing or was not made with "npm run build". Run "npm run build" first.`
        : `The build stamp ${posix(STAMP_FILE)} cannot be read (${err.message}). Run "npm run build" again.`
    }
  }
  const now = await sourcesHash(root)
  if (typeof stamp?.sources !== 'string' || stamp.sources !== now.hash) {
    return {
      ok: false, reason: 'stale', stamp, current: now.hash,
      message: `The build (${stamp?.builtAt ?? 'time unknown'}) is older than the sources: a file under ${BUILD_INPUTS.folders.join(', ')} or a build setting changed since. Run "npm run build" first; the tests do not run against an old build.`
    }
  }
  return { ok: true, reason: null, stamp, current: now.hash, message: `Testing the build of ${stamp.builtAt}, sources ${stamp.sources.slice(0, 12)} (${stamp.files} files).` }
}

async function main(argv) {
  const [command] = argv
  if (command === 'write') {
    const stamp = await writeStamp()
    process.stdout.write(`build stamp: sources ${stamp.sources.slice(0, 12)} (${stamp.files} files)\n`)
    return 0
  }
  if (command === 'check') {
    const result = await checkStamp()
    ;(result.ok ? process.stdout : process.stderr).write(result.message + '\n')
    return result.ok ? 0 : 1
  }
  process.stderr.write('Usage: node scripts/build-stamp.mjs write|check\n')
  return 2
}

// no top-level await: Playwright loads this module from its config (tests/build-fresh.ts) with require()
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code })
}

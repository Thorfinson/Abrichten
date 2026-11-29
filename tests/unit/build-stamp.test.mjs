// T8: the end-to-end tests could run against an old build. `npm run build` stamps the build with a hash of its
// sources (scripts/build-stamp.mjs); both Playwright configs check it first (tests/build-fresh.ts) and refuse an old
// build, and they never reuse a server already running on their port, which may serve another folder's build.
// Known answers:
//  - a fresh stamp passes, and names the build;
//  - a changed, added or removed source makes it stale, a file only touched does not;
//  - no stamp (never built, or built without npm run build) is refused with what to run.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, unlink, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkStamp, sourcesHash, writeStamp, STAMP_FILE } from '../../scripts/build-stamp.mjs'

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'abrichten-stamp-'))
  await mkdir(join(root, 'src', 'renderer'), { recursive: true })
  await writeFile(join(root, 'src', 'renderer', 'a.ts'), 'export const a = 1\n')
  await writeFile(join(root, 'package.json'), '{"name":"x"}\n')
  return root
}

test('a fresh stamp passes and names the build', async () => {
  const root = await project()
  try {
    const stamp = await writeStamp(root, new Date('2026-01-02T03:04:05.000Z'))
    const r = await checkStamp(root)
    assert.equal(r.ok, true)
    assert.equal(r.stamp.sources, stamp.sources)
    assert.match(r.message, /2026-01-02T03:04:05\.000Z/)
    assert.equal(JSON.parse(await readFile(join(root, STAMP_FILE), 'utf8')).files, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a source changed, added or removed since the build: refused with what to run', async () => {
  const root = await project()
  try {
    await writeStamp(root)
    await writeFile(join(root, 'src', 'renderer', 'a.ts'), 'export const a = 2\n')
    let r = await checkStamp(root)
    assert.equal(r.ok, false)
    assert.equal(r.reason, 'stale')
    assert.match(r.message, /npm run build/)

    await writeStamp(root)
    await writeFile(join(root, 'src', 'renderer', 'b.ts'), 'export const b = 1\n')
    assert.equal((await checkStamp(root)).reason, 'stale')

    await writeStamp(root)
    await unlink(join(root, 'src', 'renderer', 'b.ts'))
    assert.equal((await checkStamp(root)).reason, 'stale')

    // a build setting counts too
    await writeStamp(root)
    await writeFile(join(root, 'package.json'), '{"name":"y"}\n')
    assert.equal((await checkStamp(root)).reason, 'stale')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a file only touched is no change: the stamp goes by content, not by time', async () => {
  const root = await project()
  try {
    const before = await sourcesHash(root)
    await writeStamp(root)
    const later = new Date(Date.now() + 3_600_000)
    await utimes(join(root, 'src', 'renderer', 'a.ts'), later, later)
    assert.equal((await sourcesHash(root)).hash, before.hash)
    assert.equal((await checkStamp(root)).ok, true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('no stamp: never built, or built without npm run build', async () => {
  const root = await project()
  try {
    const r = await checkStamp(root)
    assert.equal(r.ok, false)
    assert.equal(r.reason, 'noBuild')
    assert.match(r.message, /npm run build/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('both Playwright configs check the build first, and the end-to-end run reuses no server on its port', async () => {
  const e2e = await readFile(new URL('../../playwright.config.ts', import.meta.url), 'utf8')
  const electron = await readFile(new URL('../integration/playwright.config.ts', import.meta.url), 'utf8')
  assert.match(e2e, /globalSetup: '\.\/tests\/build-fresh\.ts'/)
  assert.match(electron, /globalSetup: '\.\.\/build-fresh\.ts'/)
  assert.match(e2e, /reuseExistingServer: false/)
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  assert.match(pkg.scripts.build, /electron-vite build && node scripts\/build-stamp\.mjs write/)
})

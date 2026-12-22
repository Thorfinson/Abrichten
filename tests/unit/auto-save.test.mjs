// When the project in the window is written into the app's own database, and what may be said about that copy
// (services/autoSave.ts, decision 0470). Before: a timer of 3 s that began anew with every change and ended with the
// window's components, so steady work was never stored, and after a drawing fault the crash screen said it was.
// Known answers, with an invented "Musterregal" and a clock of its own:
//  - steady work (a change every 1.5 s): the copy is never older than LONGEST_WAIT_MS;
//  - a pause: written once, QUIET_MS after the last change;
//  - at once when asked (the window hidden or closed, a drawing fault, a save), and nothing when nothing is new;
//  - nothing is written before the start has looked for the copy of the last time, and one that could not be read is set
//    aside before the first write;
//  - what is said is so: a failed write says so and keeps the time of the copy before, is tried again, and is over with
//    the first copy that holds everything; a change after a write is not "current"; where nothing is stored, nothing is said;
//  - after a drawing fault the copy from before it is kept beside the new one, until the window has shown something newer;
//  - the writing and the leave question are no part of a component, and one place writes.
// In a browser, with the crash screen: tests/e2e/344-work-not-lost.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { srcPath, relative } from './src-paths.mjs'
import '../../scripts/lib/app.mjs'

const { createAutoSave, copyTime, QUIET_MS, LONGEST_WAIT_MS } = await import('../../src/renderer/src/services/autoSave.ts')

/** Everything a promise already settled leads to has run */
const settle = () => new Promise((r) => setImmediate(r))

/** A window that holds an invented project, and a database that remembers what was written and when */
function bench(t, { started = true, at = null, unread = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 0, 1, 8) })
  t.mock.method(console, 'error', () => {})
  const b = { x: 0, writes: [], aside: 0, fail: null, nothing: false, hold: null }
  b.window = { project: { x: 0 }, saved: null, file: null }
  b.window.saved = b.window.project
  b.auto = createAutoSave({
    held: () => ({ ...b.window }),
    write: async (held, last) => {
      if (b.hold) await b.hold
      if (b.fail) throw new Error(b.fail)
      if (b.nothing) return null
      b.writes.push({ x: held.project.x, at: Date.now(), last })
      return new Date().toISOString()
    },
    setAside: async () => { b.aside++; if (b.fail) throw new Error(b.fail) }
  })
  b.edit = () => { b.window.project = { x: ++b.x }; b.auto.changed() }
  b.pass = async (ms) => { t.mock.timers.tick(ms); await settle() }
  b.say = () => b.auto.state.getState()
  if (started) b.auto.begin({ at, asStored: true, unread })
  return b
}

test('steady work: the copy is never older than the longest wait, and the pause never has to come', async (t) => {
  const b = bench(t)
  const edits = []
  for (let ms = 0; ms < 60_000; ms += 1500) {
    b.edit()
    edits.push({ x: b.x, at: Date.now() })
    for (let i = 0; i < 6; i++) {
      await b.pass(250)
      // the oldest change the copy does not hold
      const kept = b.writes.at(-1)?.x ?? 0
      const waiting = edits.find((e) => e.x > kept)
      if (waiting) assert.ok(Date.now() - waiting.at <= LONGEST_WAIT_MS, `change ${waiting.x} waited ${Date.now() - waiting.at} ms`)
    }
  }
  assert.ok(b.writes.length >= 60_000 / (LONGEST_WAIT_MS + 1500) - 1, `${b.writes.length} copies in a minute`)
  assert.ok(b.writes.length <= 60_000 / LONGEST_WAIT_MS, 'and no more often than that')
  assert.ok(LONGEST_WAIT_MS > QUIET_MS && LONGEST_WAIT_MS <= 5000, 'a few seconds')
})

test('a drag that changes the project on every move is written during it, not once per move', async (t) => {
  const b = bench(t)
  for (let ms = 0; ms < 12_000; ms += 16) { b.edit(); await b.pass(16) }
  assert.equal(b.writes.length, 2)
})

test('a pause: written once, and nothing more until something changes; an undo back to the copy needs no write', async (t) => {
  const b = bench(t)
  b.edit()
  await b.pass(QUIET_MS - 1)
  assert.equal(b.writes.length, 0)
  assert.equal(b.say().current, false)
  await b.pass(1)
  assert.deepEqual(b.writes.map((w) => w.x), [1])
  assert.deepEqual(b.say(), { ready: true, at: new Date().toISOString(), current: true, failed: null })
  await b.pass(60_000)
  assert.equal(b.writes.length, 1)

  const kept = b.window.project
  b.edit()
  assert.equal(b.say().current, false, 'what was written a moment ago does not hold this change')
  b.window.project = kept
  b.auto.changed()
  assert.equal(b.say().current, true)
  await b.pass(60_000)
  assert.equal(b.writes.length, 1)
})

test('at once when asked, also for the saved version and the file alone, and not twice', async (t) => {
  const b = bench(t)
  b.edit()
  assert.equal(await b.auto.store(), true)
  assert.equal(await b.auto.store(), true)
  assert.deepEqual(b.writes.map((w) => w.x), [1])
  await b.pass(60_000)
  assert.equal(b.writes.length, 1, 'the waiting write is done with')
  // "Save": the project is the same, what counts as saved and the file are not
  b.window.saved = b.window.project
  b.window.file = { path: 'Musterregal.abrichten.json', target: 'Musterregal.abrichten.json', hash: 'h' }
  assert.equal(await b.auto.store(), true)
  assert.equal(b.writes.length, 2)
})

test('a change or an undo while the copy is being written is written after it', async (t) => {
  const b = bench(t)
  const first = b.window.project
  let release
  b.hold = new Promise((r) => { release = r })
  b.edit()
  const writing = b.auto.store()
  // undone meanwhile: the window again holds what the copy before this one held
  b.window.project = first
  b.auto.changed()
  release()
  b.hold = null
  assert.equal(await writing, false, 'the copy holds the change that was undone')
  assert.equal(b.say().current, false)
  await b.pass(QUIET_MS)
  assert.deepEqual(b.writes.map((w) => w.x), [1, 0])
  assert.equal(b.say().current, true)
})

test('before the start has looked for the copy of the last time, nothing is written over it', async (t) => {
  const b = bench(t, { started: false })
  b.edit()
  assert.equal(await b.auto.store(), false)
  await b.pass(60_000)
  assert.equal(b.writes.length, 0)
  assert.equal(b.say().ready, false)
  // the start found a copy of yesterday and the window shows it: its time is known, and there is nothing to write
  b.auto.begin({ at: '2025-12-31T15:00:00.000Z', asStored: true })
  await b.pass(60_000)
  assert.equal(b.writes.length, 0)
  assert.deepEqual(b.say(), { ready: true, at: '2025-12-31T15:00:00.000Z', current: true, failed: null })
  // one that loading had to change is written once more
  b.auto.begin({ at: '2025-12-31T15:00:00.000Z', asStored: false })
  assert.equal(b.say().current, false)
  await b.pass(QUIET_MS)
  assert.equal(b.writes.length, 1)
})

test('a copy that could not be read is set aside before the first write, and stays while that fails', async (t) => {
  const b = bench(t, { unread: true })
  b.fail = 'the database is locked'
  b.edit()
  assert.equal(await b.auto.store(), false)
  assert.deepEqual([b.aside, b.writes.length], [1, 0])
  b.fail = null
  await b.pass(LONGEST_WAIT_MS)
  assert.deepEqual([b.aside, b.writes.length], [2, 1])
  b.edit()
  await b.auto.store()
  assert.deepEqual([b.aside, b.writes.length], [2, 2], 'once')
})

test('a write that fails is said, keeps the time of the copy before, and is tried again until one succeeds', async (t) => {
  const b = bench(t)
  b.edit()
  await b.auto.store()
  const { at } = b.say()
  b.fail = 'the disk is full'
  b.edit()
  await b.pass(QUIET_MS)
  assert.deepEqual(b.say(), { ready: true, at, current: false, failed: 'the disk is full' })
  await b.pass(LONGEST_WAIT_MS * 3)
  assert.equal(console.error.mock.callCount(), 1, 'said once in the console, not with every try')
  b.fail = null
  await b.pass(LONGEST_WAIT_MS)
  assert.deepEqual([b.writes.at(-1).x, b.say().failed, b.say().current], [2, null, true])
  // undone back to what the copy holds: the failure no longer matters
  const kept = b.window.project
  b.fail = 'the disk is full'
  b.edit()
  await b.auto.store()
  assert.equal(b.say().failed, 'the disk is full')
  b.window.project = kept
  b.auto.changed()
  assert.deepEqual([b.say().failed, b.say().current], [null, true])
})

test('a drawing fault: the copy before it, the last state the window could show, is kept until something newer is shown', async (t) => {
  const b = bench(t)
  const last = () => b.writes.map((w) => `${w.x} ${w.last}`)
  b.edit()
  await b.pass(QUIET_MS)
  b.edit()   // this change breaks the window
  assert.equal(await b.auto.fault(), true, 'what the window holds is written at once')
  b.edit()   // taken back or changed, and it breaks again: the state before the first fault stays
  await b.auto.fault()
  assert.deepEqual(last(), ['1 drop', '2 keep', '3 leave'])
  b.window.saved = b.window.project   // saved from the crash screen: the same project, written once more
  await b.auto.store()
  assert.equal(last().at(-1), '3 leave')
  b.edit()   // the window goes on: what is written now it can show
  await b.pass(QUIET_MS)
  assert.equal(last().at(-1), '4 drop')
  b.edit()
  await b.auto.fault()
  assert.equal(last().at(-1), '5 keep')
})

test('the project a start restored: written once more it leaves the state before a fault alone, also when it breaks the window again', async (t) => {
  const b = bench(t, { started: false })
  b.auto.begin({ at: '2025-12-31T15:00:00.000Z', asStored: false })
  await b.auto.fault()
  assert.deepEqual(b.writes.map((w) => w.last), ['leave'])
  b.window.file = { path: 'Musterregal.abrichten.json', target: 'Musterregal.abrichten.json', hash: 'h' }
  await b.auto.store()
  assert.deepEqual(b.writes.map((w) => w.last), ['leave', 'leave'])
  // the window got over it and is worked in: a copy the app can go back to is no longer needed
  b.edit()
  await b.pass(QUIET_MS)
  assert.equal(b.writes.at(-1).last, 'drop')
})

test('where nothing is stored (the web page, after "discard"), nothing says it was', async (t) => {
  const b = bench(t)
  b.nothing = true
  b.edit()
  assert.equal(await b.auto.store(), false)
  assert.deepEqual(b.say(), { ready: true, at: null, current: false, failed: null })
})

test('the time of the copy: the time of day, with the day when it was not today', () => {
  const now = new Date(2026, 0, 2, 9, 0)
  assert.equal(copyTime(new Date(2026, 0, 2, 8, 5).toISOString(), 'de', now), '08:05')
  assert.equal(copyTime(new Date(2026, 0, 2, 8, 5).toISOString(), 'en', now), '08:05')
  assert.match(copyTime(new Date(2026, 0, 1, 8, 5).toISOString(), 'de', now), /^01\.01\.2026.*08:05$/)
})

test('guard: the writing and the leave question start outside the drawn window, one place writes, and the crash screen asks them', async () => {
  const ROOT = srcPath('../../src/renderer/src/', import.meta.url)
  const source = (file) => readFile(join(ROOT, file), 'utf8')
  // main.tsx starts both before it draws, so no component's end is theirs
  const main = await source('main.tsx')
  for (const call of ['startAutoSave()', 'guardLeaving()']) {
    assert.ok(main.indexOf(`\n${call}`) > 0 && main.indexOf(`\n${call}`) < main.indexOf('ReactDOM.createRoot('), call)
  }
  const files = (await readdir(ROOT, { recursive: true })).map((f) => relative(ROOT, join(ROOT, f))).filter((f) => /\.tsx?$/.test(f))
  const where = { write: [], start: [], leave: [] }
  for (const f of files) {
    const text = await source(f)
    if (/\bsaveProjectToDB\(/.test(text) && f !== 'services/storage.ts') where.write.push(f)
    if (/\b(startAutoSave|guardLeaving)\(/.test(text) && !/^services\/(autoSave|unsavedWork)\.ts$/.test(f)) where.start.push(f)
    if (/\bonbeforeunload\b|['"]beforeunload['"]/.test(text)) where.leave.push(f)
  }
  assert.deepEqual(where.write, ['services/autoSave.ts'])
  assert.deepEqual(where.start, ['main.tsx'])
  // the assistant's own question about a conversation is the web page's (assistant/leaveGuard.ts, decision 0362)
  assert.deepEqual(where.leave.sort(), ['assistant/leaveGuard.ts', 'services/unsavedWork.ts'])
  // a write is committed in the turn it begins, so one begun while the page goes away mostly arrives, and it is complete
  // only when it is on the disk
  const storage = await source('services/storage.ts')
  assert.match(storage, /\.put\(entry\)\r?\n\s*tx\.commit\(\)/)
  assert.match(storage, /'readwrite', \{ durability: 'strict' \}\)/)
  const auto = await source('services/autoSave.ts')
  assert.match(auto, /visibilityState === 'hidden'\) void autoSave\.store\(\)/)
  assert.match(auto, /addEventListener\('pagehide', \(\) => void autoSave\.store\(\)\)/)
  assert.match(await source('components/ErrorBoundary.tsx'), /componentDidCatch\([\s\S]*?endDragHistory\(\)[\s\S]*?void autoSave\.fault\(\)/)
})

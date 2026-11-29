// T9: nothing ran the tests before a commit, and the app has no CI. `npm run verify` runs the checks of
// docs/dev/testing.md in their order and stops at the first that fails; `--quick` is what an opt-in pre-commit hook
// runs (scripts/install-hooks.mjs). Known answers:
//  - full: typecheck, unit, privacy, build, e2e (on the port given), electron; quick: the first three;
//  - a failing step stops the run, the rest is said as not run;
//  - the hook is written only on request, into git's own hooks folder, never over another tool's hook, and removed
//    only when it is this script's; nothing in package.json installs it by itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runSteps, summary, verifySteps } from '../../scripts/verify.mjs'
import { HOOK_MARK, hookPath, hookStatus, installHook, uninstallHook } from '../../scripts/install-hooks.mjs'

test('full and quick: the steps in order, the end-to-end tests on the port given', () => {
  const full = verifySteps({ port: 4999 })
  assert.deepEqual(full.map((s) => s.name), ['typecheck', 'unit', 'privacy', 'build', 'e2e', 'electron'])
  assert.deepEqual(full.find((s) => s.name === 'e2e').env, { PORT: '4999' })
  assert.deepEqual(verifySteps({ quick: true }).map((s) => s.name), ['typecheck', 'unit', 'privacy'])
})

test('a failing step stops the run; the summary names it and the steps not run', async () => {
  const steps = verifySteps({ port: 4999 })
  const ran = []
  let t = 0
  const results = await runSteps(steps, async (s) => { ran.push(s.name); return s.name === 'build' ? 3 : 0 }, () => (t += 1000))
  assert.deepEqual(ran, ['typecheck', 'unit', 'privacy', 'build'])
  assert.deepEqual(results.map((r) => r.code), [0, 0, 0, 3])
  const lines = summary(steps, results)
  assert.match(lines[3], /^FAIL build .*exit code 3/)
  assert.match(lines[4], /^-- +e2e +not run/)
  assert.match(lines[5], /^-- +electron +not run/)
})

test('verify and the hook are opt-in: package.json names them, and no install step runs either', async () => {
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts.verify, 'node scripts/verify.mjs')
  assert.equal(pkg.scripts['hooks:install'], 'node scripts/install-hooks.mjs')
  for (const [name, cmd] of Object.entries(pkg.scripts)) {
    if (/^(pre|post)?install$|^prepare$/.test(name)) assert.doesNotMatch(cmd, /install-hooks|verify/, name)
  }
})

async function repo() {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-hook-'))
  execFileSync('git', ['init', '-q'], { cwd: dir, windowsHide: true })
  return dir
}

test('the hook: written into git\'s hooks folder, runs the quick checks, removed again', async () => {
  const dir = await repo()
  try {
    assert.equal(await hookStatus(dir), 'none')
    const r = await installHook(dir)
    assert.equal(r.ok, true)
    const path = hookPath(dir)
    assert.equal(r.path, path)
    const text = await readFile(path, 'utf8')
    assert.ok(text.startsWith('#!/bin/sh\n'))
    assert.ok(text.includes(HOOK_MARK))
    assert.match(text, /npm run --silent verify -- --quick/)
    if (process.platform !== 'win32') assert.ok(((await stat(path)).mode & 0o111) !== 0, 'executable')
    assert.equal(await hookStatus(dir), 'ours')
    // installing again updates it
    assert.equal((await installHook(dir)).ok, true)
    assert.equal((await uninstallHook(dir)).ok, true)
    assert.equal(await hookStatus(dir), 'none')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('another tool\'s pre-commit hook is neither replaced nor removed', async () => {
  const dir = await repo()
  try {
    const path = hookPath(dir)
    await writeFile(path, '#!/bin/sh\necho other\n')
    const r = await installHook(dir)
    assert.equal(r.ok, false)
    assert.match(r.message, /another tool/)
    assert.equal(await readFile(path, 'utf8'), '#!/bin/sh\necho other\n')
    assert.equal((await uninstallHook(dir)).ok, false)
    assert.equal(await readFile(path, 'utf8'), '#!/bin/sh\necho other\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

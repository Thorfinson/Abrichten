import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

/**
 * Global setup of the test runs that use the build (playwright.config.ts for tests/e2e, tests/integration/playwright.config.ts
 * for the real app): the build must be that of the sources now (scripts/build-stamp.mjs, T8). An old build is refused
 * with a sentence that says what to run, instead of being tested without notice; the run names the build it tests.
 * The check runs as its own Node process (no window): Playwright would compile the ES module into CommonJS otherwise.
 */
export default async function buildFresh(): Promise<void> {
  const root = resolve(__dirname, '..')
  const r = spawnSync(process.execPath, ['scripts/build-stamp.mjs', 'check'], { cwd: root, encoding: 'utf8', windowsHide: true })
  const message = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() || String(r.error ?? 'the build check did not run')
  if (r.status !== 0) throw new Error(message)
  console.log(`[build] ${message}`)
}

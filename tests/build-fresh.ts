/**
 * Global setup of the test runs that use the build (playwright.config.ts for tests/e2e, tests/integration/playwright.config.ts
 * for the real app): the build must be that of the sources now (scripts/build-stamp.mjs, T8). An old build is refused
 * with a sentence that says what to run, instead of being tested without notice; the run names the build it tests.
 */
import { checkStamp } from '../scripts/build-stamp.mjs'

export default async function buildFresh(): Promise<void> {
  const result = await checkStamp()
  if (!result.ok) throw new Error(result.message)
  console.log(`[build] ${result.message}`)
}

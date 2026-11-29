// The one workflow (decision 0240). Abrichten is a local tool and has no CI on purpose; the exception is the workflow
// that publishes the web page, and it stays small: the quick checks, the build, the folder to publish, the deploy.
// Nothing here runs the workflow. Known answers, read from its text and from what it installs:
//  - it is the only workflow; it runs on a push to main and by hand; one job; no end-to-end suite, no browser;
//  - it installs without Electron's binary: Electron 45 fetches it in the package's postinstall and reads no variable
//    that skips it, so the install scripts are left out; the two packages whose own install scripts then do not run
//    are named, so a new one is looked at;
//  - without the binary nothing downloads it: the export asks whether it is installed before it imports 'electron'
//    (that import fetches a missing binary), and the one test that needs it is skipped with the reason;
//  - the permissions are those a Pages deployment needs, and the actions are pinned to a major version.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { electronInstalled } from '../../scripts/lib/hidden-window.mjs'
import { verifySteps } from '../../scripts/verify.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const read = (file) => readFile(join(ROOT, file), 'utf8')
const workflow = (await read('.github/workflows/pages.yml')).replace(/\r\n/g, '\n')
/** The workflow without its comments: what runs */
const steps = workflow.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')

test('the only workflow: on a push to main and by hand, one job, and it says at its top why it is the only one', async () => {
  assert.deepEqual(await readdir(join(ROOT, '.github', 'workflows')), ['pages.yml'])
  assert.match(workflow, /^# The one automation of this repository, and on purpose the only one/)
  assert.match(steps, /\non:\n {2}push:\n {4}branches: \[main\]\n {2}workflow_dispatch:\n/)
  assert.doesNotMatch(steps, /pull_request|schedule:|matrix:|workflow_call/)
  assert.equal((steps.match(/^ {2}[\w-]+:\n {4}runs-on:/gm) ?? []).length, 1, 'one job')
  assert.match(steps, /timeout-minutes: \d+/)
})

test('the steps: install, the quick checks, the build, the folder, the deploy; no end-to-end suite and no browser', () => {
  const run = [...steps.matchAll(/^ {6}- run: (.+)$/gm)].map((m) => m[1])
  assert.deepEqual(run, ['npm ci --ignore-scripts', 'npm run verify:quick', 'npm run build', 'node scripts/build-pages.mjs'])
  const uses = [...steps.matchAll(/uses: (\S+)/g)].map((m) => m[1])
  assert.deepEqual(uses, ['actions/checkout@v7', 'actions/setup-node@v7', 'actions/configure-pages@v6', 'actions/upload-pages-artifact@v5', 'actions/deploy-pages@v5'])
  assert.ok(uses.every((u) => /^actions\/[\w-]+@v\d+$/.test(u)), 'the official actions, each pinned to a major version')
  assert.match(steps, /node-version: 24\n {10}cache: npm\n/)
  assert.match(steps, /uses: actions\/upload-pages-artifact@v5\n {8}with:\n {10}path: out\/pages\n/, 'the folder scripts/build-pages.mjs writes')
  assert.doesNotMatch(steps, /playwright test|npm test|test:e2e|test:electron|npx playwright|xvfb|install-electron/, 'no end-to-end suite, no browser, no Electron')
  // the quick run is what it says: typecheck, unit tests, privacy scan
  assert.deepEqual(verifySteps({ quick: true }).map((s) => s.name), ['typecheck', 'unit', 'privacy'])
})

test('the permissions of a Pages deployment and nothing else; one deployment at a time', () => {
  assert.match(steps, /\npermissions:\n {2}contents: read\n {2}pages: write\n {2}id-token: write\n\n/)
  assert.equal((steps.match(/permissions:/g) ?? []).length, 1)
  assert.match(steps, /\nconcurrency:\n {2}group: pages\n {2}cancel-in-progress: false\n/)
  assert.match(steps, /environment:\n {6}name: github-pages\n {6}url: \$\{\{ steps\.deployment\.outputs\.page_url \}\}\n/)
  assert.match(steps, /- id: deployment\n {8}uses: actions\/deploy-pages@v5/)
  assert.doesNotMatch(steps, /secrets\./, 'no secret is read')
})

test('the install leaves out Electron\'s binary and every browser, and what that skips is known', async () => {
  const pkg = JSON.parse(await read('package.json'))
  // Electron's binary comes with the package's own postinstall; with --ignore-scripts it does not run
  assert.equal(pkg.scripts.postinstall, 'install-electron')
  assert.match(steps, /ELECTRON_SKIP_BINARY_DOWNLOAD: '1'/)
  assert.match(steps, /PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1'/)
  // the other install scripts that --ignore-scripts leaves out: esbuild's (it works without its own) and fsevents'
  // (macOS only). Another package with an install script has to be looked at before the workflow can be trusted
  const lock = JSON.parse(await read('package-lock.json'))
  const withScripts = Object.entries(lock.packages).filter(([path, p]) => path !== '' && p.hasInstallScript).map(([path]) => path.replace(/^.*node_modules\//, ''))
  assert.deepEqual([...new Set(withScripts)].sort(), ['esbuild', 'fsevents'])
  // what the build needs on the runner is in the lock file: the native packages for Linux on x64
  for (const native of ['@esbuild/linux-x64', '@rollup/rollup-linux-x64-gnu', '@tailwindcss/oxide-linux-x64-gnu', 'lightningcss-linux-x64-gnu']) {
    assert.ok(lock.packages[`node_modules/${native}`], `${native} is in the lock file`)
  }
  // Node as the workflow sets it up reads the app's TypeScript without a flag
  assert.equal(Number(/node-version: (\d+)/.exec(steps)[1]) >= 23, true)
})

test('without the binary nothing downloads it: the export asks before it imports electron, and the PDF case is skipped', async (t) => {
  assert.equal(typeof electronInstalled(), 'boolean')
  // a folder given for the binary that holds none: not installed (and nothing is fetched to find out)
  const empty = await mkdtemp(join(tmpdir(), 'abrichten-no-electron-'))
  const before = process.env.ELECTRON_OVERRIDE_DIST_PATH
  t.after(async () => {
    if (before === undefined) delete process.env.ELECTRON_OVERRIDE_DIST_PATH
    else process.env.ELECTRON_OVERRIDE_DIST_PATH = before
    await rm(empty, { recursive: true, force: true })
  })
  process.env.ELECTRON_OVERRIDE_DIST_PATH = empty
  assert.equal(electronInstalled(), false)
  // every way into the hidden window asks first; 'electron' is imported in one place, after the question
  const hidden = await read('scripts/lib/hidden-window.mjs')
  assert.equal(hidden.split("import('electron')").length, 2, 'one import of electron')
  assert.match(hidden, /if \(!electronInstalled\(\)\) throw new Error\([^\n]*\n\s*const \{ default: electron \} = await import\('electron'\)/)
  assert.match(hidden, /export async function renderPictures\(project\) \{\s*(?:\/\/[^\n]*\s*)?if \(!electronInstalled\(\)\) throw/)
  // the unit tests that need the binary say so and are skipped without it
  const tests = await read('tests/unit/export-documents.test.mjs')
  assert.match(tests, /const NO_ELECTRON = !electronInstalled\(\) && '/)
  assert.match(tests, /printed by Electron in a window that is never shown', \{ skip: NO_ELECTRON \}/)
})

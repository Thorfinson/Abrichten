// The folder the web page is published from (decisions 0240, 0241): scripts/build-pages.mjs copies the built window
// part, marks its index.html as the web page and puts the example published on purpose beside it. No second build.
// Known answers, on a built page as `npm run build` leaves it and the example of tests/example-shelf.mjs:
//  - index.html is marked with the examples beside it, and its policy connects to the page's own origin and to the
//    hosts of the AI providers that are built, and to nothing else (spec 11, acceptance criterion 3; decisions 0346,
//    0347). The script holds the list of hosts, and publishes only while the app's providers name exactly these. A
//    policy the script does not know is refused, so a change to the app's policy is looked at before it is published;
//  - the folder holds the built page and the example's files — the decisions log in each language it was published in
//    (decision 0426) — and nothing else; without an example folder the page is marked, offers none, and nothing is put
//    beside it;
//  - an example that is not what scripts/publish-example.mjs wrote is refused: entries that still carry provenance, a
//    file with another hash than its README states or none, a file the README states that is not there, a project file
//    loading would change;
//  - a folder that is not an earlier run's is not replaced, and a build that is not of the sources is not published.
// The page in a browser: tests/e2e/180-web-page.spec.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { buildPages, webPageHtml, PROVIDER_HOSTS } = await import('../../scripts/build-pages.mjs')
const { PROVIDERS, webPageHosts } = await import('../../src/shared/assistant/providers.ts')
const { publishExample } = await import('../../scripts/publish-example.mjs')
const { EXAMPLE, exampleFiles } = await import('../../scripts/lib/example.mjs')
const { writeStamp } = await import('../../scripts/build-stamp.mjs')
const { PERSON, SOURCE_FILE, writeExampleSource } = await import('../example-shelf.mjs')
const { designFileName } = await import('../../src/shared/designFile.ts')
const { readWebPageMark, WEB_PAGE_META } = await import('../../src/renderer/src/services/webPage.ts')

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const NAMES = exampleFiles(EXAMPLE)

/** A temporary folder with the invented private project in it, removed after the test */
async function place(t) {
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-pages-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const source = join(dir, 'privat', 'Musterregal')
  await writeExampleSource(source)
  return { dir, source, projects: join(dir, 'projects'), target: join(dir, 'projects', EXAMPLE) }
}
const folderBytes = async (dir) => Object.fromEntries(await Promise.all((await readdir(dir)).sort().map(async (f) => [f, sha(await readFile(join(dir, f)))])))

/** A built window part as `npm run build` leaves it, as far as the script reads it: the page and its assets */
async function built(dir) {
  const renderer = join(dir, 'out', 'renderer')
  await mkdir(join(renderer, 'assets'), { recursive: true })
  const html = (await readFile(join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')).replace('<script type="module" src="./src/main.tsx"></script>', '<script type="module" crossorigin src="./assets/index-abc.js"></script>')
  await writeFile(join(renderer, 'index.html'), html)
  await writeFile(join(renderer, 'assets', 'index-abc.js'), 'console.log(1)\n')
  await writeFile(join(renderer, 'assets', 'index-abc.css'), 'body{}\n')
  return renderer
}
/** The mark of a page's text, as the page reads it */
const markOf = (html) => readWebPageMark({ querySelector: () => { const m = new RegExp(`<meta name="${WEB_PAGE_META}" content="([^"]*)"`).exec(html); return m ? { getAttribute: () => m[1] } : null } })
const policyOf = (html) => /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)[1]

test('the page\'s index.html: marked, and its policy connects to its own origin and the providers\' hosts, and to nothing else', async () => {
  const source = await readFile(join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')
  // the app's own page: no mark, and a policy that connects to its own folder only (in the desktop app the main
  // process asks the provider, the window asks no one)
  assert.equal(markOf(source), null)
  assert.match(policyOf(source), /; connect-src 'self'; /)
  const page = webPageHtml(source, ['example-kitchen'])
  assert.deepEqual(markOf(page), { examples: ['example-kitchen'] })
  assert.equal(policyOf(page), "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.anthropic.com https://openrouter.ai https://generativelanguage.googleapis.com https://api.openai.com; object-src 'none'; base-uri 'none'")
  // the providers' hosts and no other: no scheme alone, no wildcard, no local address, and scripts from its own folder only
  const connect = /connect-src ([^;]*);/.exec(policyOf(page))[1].split(' ')
  assert.deepEqual(connect, ["'self'", ...PROVIDER_HOSTS])
  for (const host of PROVIDER_HOSTS) assert.match(host, /^https:\/\/[a-z0-9.-]+$/, host)
  assert.doesNotMatch(policyOf(page), /https:(?!\/\/)|\*|localhost|127\.0\.0\.1|unsafe-eval/)
  assert.match(policyOf(page), /script-src 'self';/)
  assert.match(page, /It keeps nothing\./)
  assert.match(page, /Before a key is entered it asks none of them\./)
  // everything else is the build's: without the mark, the comment and the policy's one directive, the same page
  const rest = (html) => html.replace(/<meta name="abrichten-web-page"[^>]*>/, '').replace(/<!--[\s\S]*?-->/, '').replace(/connect-src [^;]*;/, '').replace(/\s+/g, ' ')
  assert.equal(rest(page), rest(source))
  assert.deepEqual(markOf(webPageHtml(source)), { examples: [] })
  // a policy this script does not know is looked at before it is published; a page marked already is not the build's
  assert.throws(() => webPageHtml(source.replace("connect-src 'self';", "connect-src 'self' https:;")), (err) => err.code === 'policy')
  assert.throws(() => webPageHtml(page), (err) => err.code === 'marked')
})

test('the script holds the list of the providers\' hosts, and refuses any other', async () => {
  const source = await readFile(join(ROOT, 'src', 'renderer', 'index.html'), 'utf8')
  // the list is the script's, and the app's providers offered on the web page name exactly these hosts
  assert.deepEqual([...PROVIDER_HOSTS], ['https://api.anthropic.com', 'https://openrouter.ai', 'https://generativelanguage.googleapis.com', 'https://api.openai.com'])
  assert.deepEqual(webPageHosts(), [...PROVIDER_HOSTS].sort())
  // a provider with another host: nothing is published until its host is added to the script's list on purpose
  assert.throws(() => webPageHtml(source, [], [...PROVIDER_HOSTS, 'https://api.example.org']), (err) => err.code === 'hosts' && err.details.join() === 'https://api.example.org')
  // a host of the list that no provider uses any more: the policy names the providers' hosts and no other
  assert.throws(() => webPageHtml(source, [], ['https://api.anthropic.com']), (err) => err.code === 'hosts' && err.details.join() === 'https://openrouter.ai,https://generativelanguage.googleapis.com,https://api.openai.com')
  assert.throws(() => webPageHtml(source, [], PROVIDER_HOSTS.filter((h) => h !== 'https://api.openai.com')), (err) => err.code === 'hosts' && err.details.join() === 'https://api.openai.com')
  // a provider that is not offered on the web page (a custom endpoint: the person's own address) has no host in the policy
  assert.deepEqual(PROVIDERS.filter((p) => p.listed && !p.web).map((p) => [p.id, [...p.hosts]]), [['custom', []]])
  // the folder is not written either: the refusal is said as every other
  const dir = await mkdtemp(join(tmpdir(), 'abrichten-pages-hosts-'))
  try {
    const renderer = await built(dir)
    const ok = await buildPages({ root: dir, renderer, out: join(dir, 'out', 'pages'), projects: join(dir, 'keine'), stamp: false })
    assert.equal(ok.ok, true, JSON.stringify(ok.error))
    assert.match(policyOf(await readFile(join(dir, 'out', 'pages', 'index.html'), 'utf8')), /connect-src 'self' https:\/\/api\.anthropic\.com https:\/\/openrouter\.ai https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.openai\.com;/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the folder to publish: the built page, marked, and the example\'s files; nothing else', async (t) => {
  const { dir, source, projects, target } = await place(t)
  const renderer = await built(dir)
  assert.equal((await publishExample(source, { projectsDir: projects })).ok, true)
  // something else lying in the example's folder is not the example's
  await writeFile(join(target, 'Angebot.pdf'), 'fremd')
  const out = join(dir, 'out', 'pages')
  const r = await buildPages({ root: dir, renderer, out, projects, stamp: false })
  assert.equal(r.ok, true, JSON.stringify(r.error))
  // the decisions log in both languages, as the example was published (decision 0426)
  assert.deepEqual(r.files.map((f) => f.file), [
    'assets/index-abc.css', 'assets/index-abc.js',
    'examples/example-kitchen/README.md', 'examples/example-kitchen/decisions-log.en.md', 'examples/example-kitchen/decisions-log.md',
    'examples/example-kitchen/example-kitchen.abrichten.entwurf.json', 'examples/example-kitchen/example-kitchen.abrichten.json',
    'index.html'
  ])
  assert.deepEqual(r.examples, ['example-kitchen'])
  const page = await readFile(join(out, 'index.html'), 'utf8')
  assert.deepEqual(markOf(page), { examples: ['example-kitchen'] })
  assert.match(policyOf(page), /connect-src 'self' https:\/\/api\.anthropic\.com https:\/\/openrouter\.ai https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.openai\.com;/)
  assert.match(page, /src="\.\/assets\/index-abc\.js"/, 'relative paths: the folder may lie under any path of a host')
  for (const f of [NAMES.project, NAMES.entries, NAMES.log, NAMES.logEn, NAMES.readme]) assert.ok((await readFile(join(out, 'examples', EXAMPLE, f))).equals(await readFile(join(target, f))), f)
  assert.match(policyOf(await readFile(join(renderer, 'index.html'), 'utf8')), /; connect-src 'self'; /, 'the build itself is not changed')
  // again: its own folder is replaced, with the same content
  const first = await folderBytes(join(out, 'examples', EXAMPLE))
  await writeFile(join(out, 'liegengeblieben.txt'), 'von einem alten Lauf')
  assert.equal((await buildPages({ root: dir, renderer, out, projects, stamp: false })).ok, true)
  assert.deepEqual(await folderBytes(join(out, 'examples', EXAMPLE)), first)
  assert.ok(!(await readdir(out)).includes('liegengeblieben.txt'))

  // no example folder: the page is marked, offers none, and nothing is put beside it
  const bare = join(dir, 'out', 'ohne')
  const none = await buildPages({ root: dir, renderer, out: bare, projects: join(dir, 'leer'), stamp: false })
  assert.equal(none.ok, true)
  assert.deepEqual(none.examples, [])
  assert.deepEqual(markOf(await readFile(join(bare, 'index.html'), 'utf8')), { examples: [] })
  assert.deepEqual((await readdir(bare)).sort(), ['assets', 'index.html'])

  // an example published in one language: its four files, as before
  await rm(join(target, 'Angebot.pdf'))
  assert.equal((await publishExample(source, { projectsDir: projects, lang: 'de' })).ok, true)
  const one = await buildPages({ root: dir, renderer, out: join(dir, 'out', 'einsprachig'), projects, stamp: false })
  assert.equal(one.ok, true, JSON.stringify(one.error))
  assert.deepEqual(one.files.map((f) => f.file).filter((f) => f.startsWith('examples/')), [
    'examples/example-kitchen/README.md', 'examples/example-kitchen/decisions-log.md',
    'examples/example-kitchen/example-kitchen.abrichten.entwurf.json', 'examples/example-kitchen/example-kitchen.abrichten.json'
  ])
})

test('refused, with nothing written: an example that is not what the script wrote, another folder, no build', async (t) => {
  const { dir, source, projects, target } = await place(t)
  const renderer = await built(dir)
  const out = join(dir, 'out', 'pages')
  const refused = async (code, options = {}) => {
    const r = await buildPages({ root: dir, renderer, out, projects, stamp: false, ...options })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, code, r.error.message)
    return r
  }
  assert.equal((await publishExample(source, { projectsDir: projects })).ok, true)
  const good = Object.fromEntries(await Promise.all((await readdir(target)).map(async (f) => [f, await readFile(join(target, f))])))
  assert.deepEqual(Object.keys(good).sort(), [NAMES.project, NAMES.entries, NAMES.log, NAMES.logEn, NAMES.readme].sort())
  const restore = async () => {
    for (const f of await readdir(target)) if (!(f in good)) await rm(join(target, f))
    await Promise.all(Object.entries(good).map(([f, data]) => writeFile(join(target, f), data)))
  }

  // the private entries file copied in by hand, with a README that states its hash: still refused, by the one rule
  const withProvenance = await readFile(join(source, designFileName(SOURCE_FILE)))
  await writeFile(join(target, NAMES.entries), withProvenance)
  await writeFile(join(target, NAMES.readme), good[NAMES.readme].toString('utf8').replace(sha(good[NAMES.entries]), sha(withProvenance)))
  assert.match((await refused('provenance')).error.message, /still carry provenance/)
  await restore()
  // a file changed by hand: not the bytes the README states
  await writeFile(join(target, NAMES.log), `${good[NAMES.log].toString('utf8')}\nEntschieden von ${PERSON}.\n`)
  assert.deepEqual((await refused('example')).error.details, [NAMES.log])
  await restore()
  // the log in the other language: gone, though the README states it; or one put beside it that the README does not state
  await rm(join(target, NAMES.logEn))
  assert.deepEqual((await refused('example')).error.details, [NAMES.logEn])
  await restore()
  await writeFile(join(target, NAMES.logDe), good[NAMES.log])
  assert.deepEqual((await refused('example')).error.details, [NAMES.logDe])
  await restore()
  // a project file the loader would change
  const raw = JSON.parse(good[NAMES.project].toString('utf8'))
  raw.assemblies[0].joints = [{ id: 'j1', type: 'butt', boardAId: 'sl', boardBId: 'weg' }]
  const changed = Buffer.from(JSON.stringify(raw, null, 2))
  await writeFile(join(target, NAMES.project), changed)
  await writeFile(join(target, NAMES.readme), good[NAMES.readme].toString('utf8').replaceAll(sha(good[NAMES.project]), sha(changed)))
  assert.match((await refused('example')).error.message, /does not load as it is/)
  await restore()
  // no README: not written by the script
  await rm(join(target, NAMES.readme))
  await refused('example')
  await restore()
  await assert.rejects(readdir(out), 'nothing was written by any refused run')

  // a folder that is not an earlier run's is not replaced
  await mkdir(out, { recursive: true })
  await writeFile(join(out, 'wichtig.txt'), 'bleibt')
  await refused('other-folder')
  assert.deepEqual(await readdir(out), ['wichtig.txt'])
  // the build: none, then one of other sources than those there now
  await mkdir(join(dir, 'src'), { recursive: true })
  await writeFile(join(dir, 'src', 'a.ts'), 'export const a = 1\n')
  await refused('build', { stamp: true, out: join(dir, 'out', 'p2') })
  await writeStamp(dir)
  assert.equal((await buildPages({ root: dir, renderer, out: join(dir, 'out', 'p2'), projects })).ok, true, 'a build of the sources as they are')
  await writeFile(join(dir, 'src', 'a.ts'), 'export const a = 2\n')
  assert.match((await refused('build', { stamp: true, out: join(dir, 'out', 'p3') })).error.message, /older than the sources/)
  await refused('build', { renderer: join(dir, 'kein-build') })
})

test('the command line: the folder written is said file by file; a wrong call is said as such', async (t) => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { dir } = await place(t)
  const run = (...args) => promisify(execFile)(process.execPath, ['scripts/build-pages.mjs', ...args], { cwd: ROOT, windowsHide: true }).then(
    (r) => ({ code: 0, ...r }), (e) => ({ code: e.code, stdout: e.stdout, stderr: e.stderr }))
  for (const wrong of [['--out'], ['irgendwas'], ['--unknown', 'x']]) {
    const r = await run(...wrong)
    assert.equal(r.code, 2, wrong.join(' '))
    assert.match(r.stderr, /Usage: node scripts\/build-pages\.mjs/)
  }
  // this repository as it is: written when its build is that of its sources, else refused with what to run.
  // Either way the folder asked for is the only place touched
  const out = join(dir, 'seite')
  const r = await run('--out', out, '--projects', join(dir, 'keine-projekte'))
  if (r.code === 0) {
    assert.match(r.stdout, /^build-pages: \d+ files, \d+ bytes, in /)
    assert.match(r.stdout, /no example: projects\/example-kitchen\/ is not there, and the page offers none/)
    assert.deepEqual(markOf(await readFile(join(out, 'index.html'), 'utf8')), { examples: [] })
  } else {
    assert.equal(r.code, 1)
    assert.match(r.stderr, /build-pages: refused \(build\): .*npm run build/)
    await assert.rejects(readdir(out))
  }
})

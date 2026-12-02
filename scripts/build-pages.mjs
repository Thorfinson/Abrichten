#!/usr/bin/env node
/*
 * The folder the web page is published from (decision 0240). No second build: the window part that `npm run build`
 * writes for the desktop app (out/renderer) is copied, its index.html is marked as the web page, and the example
 * project published on purpose is put beside it.
 *
 *   node scripts/build-pages.mjs [--out FOLDER] [--projects FOLDER]
 *
 *   out/pages/
 *     index.html                    the built page, with the two changes below
 *     assets/…                      the built script and style, as they are
 *     examples/example-kitchen/     the files scripts/publish-example.mjs wrote into projects/example-kitchen/ (the
 *                                   decisions log in each language among them), when that folder is there; without it
 *                                   the page offers no example
 *
 * The two changes to index.html:
 *  - the mark <meta name="abrichten-web-page" content="…">, naming the examples beside the page. With it the page is
 *    the web page: it keeps nothing, and reaches files only as a browser can (src/renderer/src/services/webPage.ts);
 *  - the content security policy lets the page connect to its own folder and to the hosts of the AI providers that
 *    are built (PROVIDER_HOSTS below), and to nothing else. The assistant works there with a person's own key
 *    (spec 11, decision 0347): before a key is entered the page asks none of these hosts, and with one, what the
 *    person sends goes to the provider they chose. The desktop app's window connects to its own folder only: there
 *    the main process asks the provider.
 *
 * Refused, and nothing written: a build that is not of the sources as they are (scripts/build-stamp.mjs); an
 * index.html whose policy is not the one this script knows; providers whose hosts are not the ones this script
 * names; an example that is not what scripts/publish-example.mjs
 * wrote (a file with another hash than its README.md states, or one it states that is not there, a project file that
 * loading would change, entries that still carry provenance); an output folder that holds something other than an
 * earlier run's.
 *
 *   --out       the folder to write (default: out/pages)
 *   --projects  the folder that holds the example folders (default: projects/ in this repository)
 *
 * Exit code 0: written; 1: refused; 2: wrong use. As a module: import { buildPages } from './scripts/build-pages.mjs'.
 * Needs Node.js 22.18 or later (it reads the example through the app's TypeScript, as the unit tests do).
 */
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { app } from './lib/app.mjs'
import { checkStamp } from './build-stamp.mjs'
import { EXAMPLE, PROJECTS_DIR, exampleFiles, statedHashes } from './lib/example.mjs'

const { WEB_PAGE_META, webPageMark } = await app('renderer/src/services/webPage.ts')
const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges } = await app('renderer/src/utils/loadChanges.ts')
const { isRepair } = await app('renderer/src/utils/changedFile.ts')
const { readDesignText, withoutProvenance } = await app('renderer/src/design/designModel.ts')
const { webPageHosts } = await app('shared/assistant/providers.ts')

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const posix = (p) => p.split(sep).join('/')

class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/**
 * The hosts the web page may reach besides its own folder: those of the AI providers that are built and take a
 * request from a browser (spec 11, part 1; decisions 0346 and 0367). This is the list: a provider is on the web page only when
 * its host stands here. To offer another provider there, add its host here and mark the provider as offered on the
 * web page (src/shared/assistant/providers.ts, `web`); the page is published only while both agree.
 */
export const PROVIDER_HOSTS = Object.freeze(['https://api.anthropic.com', 'https://openrouter.ai', 'https://generativelanguage.googleapis.com', 'https://api.openai.com'])

/** What the build's policy lets the window connect to (src/renderer/index.html), and what the web page's does */
const APP_CONNECT = "connect-src 'self';"
const WEB_CONNECT = `connect-src 'self' ${PROVIDER_HOSTS.join(' ')};`

const WEB_COMMENT = `<!--
      The web page of Abrichten, assembled by scripts/build-pages.mjs. It keeps nothing. connect-src lets it read its
      own folder (the example project) and reach the AI providers named there, which the assistant asks once a
      person has entered a key of their own, and nothing else. Before a key is entered it asks none of them.
      style-src 'unsafe-inline': React/drei style attributes, inline <style>/SVG in the print iframe.
      worker-src 'self': the checks that cost a run and the assistant's host, in workers of the page's own folder.
    -->`

/** The hosts of the providers the app offers on the web page, held against PROVIDER_HOSTS: both ways, or nothing is published */
function checkHosts(built) {
  const other = built.filter((h) => !PROVIDER_HOSTS.includes(h))
  const unused = PROVIDER_HOSTS.filter((h) => !built.includes(h))
  if (other.length) throw new Refusal('hosts', 'A provider offered on the web page names a host this script does not: the page is not published with it. Look at the provider, then add its host to PROVIDER_HOSTS in scripts/build-pages.mjs.', other)
  if (unused.length) throw new Refusal('hosts', 'scripts/build-pages.mjs names a host that no provider offered on the web page uses: the policy names the providers\' hosts and no other.', unused)
}

/**
 * The built index.html as the web page's: marked with the examples beside it, and with a policy that connects to its
 * own origin and to the providers' hosts, and to nothing else. Refuses a page that is marked already, one whose
 * policy is not the one this function knows, so a change to the app's policy is looked at here before it is
 * published, and providers whose hosts are not PROVIDER_HOSTS (`hosts`: the hosts the app's providers name).
 */
export function webPageHtml(html, examples = [], hosts = webPageHosts()) {
  if (html.includes(`name="${WEB_PAGE_META}"`)) throw new Refusal('marked', 'index.html is marked as the web page already: it is not the build\'s own.')
  if (html.split(APP_CONNECT).length !== 2) throw new Refusal('policy', `index.html does not hold the content security policy this script knows (${APP_CONNECT}). Look at the change, then at scripts/build-pages.mjs.`)
  checkHosts(hosts)
  let out = html.replace(APP_CONNECT, WEB_CONNECT)
  // the build's comment on the policy speaks of the desktop app: the web page has its own
  const comment = /<!--(?:(?!-->)[\s\S])*Content Security Policy(?:(?!-->)[\s\S])*-->/
  if (comment.test(out)) out = out.replace(comment, WEB_COMMENT)
  const mark = webPageMark(examples)
  const charset = /<meta charset="[^"]*"\s*\/?>/i
  if (charset.test(out)) return out.replace(charset, (m) => `${m}\n    ${mark}`)
  if (!/<head>/i.test(out)) throw new Refusal('policy', 'index.html has no head to mark.')
  return out.replace(/<head>/i, (m) => `${m}\n    ${mark}`)
}

/**
 * The files of the example `name` in `dir`, as they may be published: [{ file, data }]. The folder must be what
 * scripts/publish-example.mjs wrote: every file there with the hash its README.md states, every file the README states
 * there, a project file the app loads without changing it, and entries without provenance (the design module's one
 * rule). Whatever of the example's files it holds is taken: the decisions log in one language or in both (decision 0426).
 */
async function exampleToPublish(dir, name) {
  const names = exampleFiles(name)
  const read = (file) => readFile(join(dir, file)).catch((err) => { if (err.code === 'ENOENT') return null; throw err })
  const { readme: readmeName, ...others } = names
  const files = (await Promise.all(Object.values(others).map(async (file) => ({ file, data: await read(file) })))).filter((f) => f.data)
  const readme = await read(readmeName)
  const dataOf = (file) => files.find((f) => f.file === file)?.data ?? null
  const project = dataOf(names.project)
  const entries = dataOf(names.entries)
  if (!project) throw new Refusal('example', `The example ${name} has no project file (${names.project}).`)
  if (!readme) throw new Refusal('example', `The example ${name} has no README.md: it was not written by scripts/publish-example.mjs.`)
  const stated = statedHashes(readme.toString('utf8'))
  const differs = files.filter((f) => stated[f.file] !== sha256(f.data)).map((f) => f.file)
  if (differs.length) throw new Refusal('example', `The example ${name} is not as scripts/publish-example.mjs wrote it: its README.md states another hash for a file, or none. Run the script again.`, differs)
  const missing = Object.keys(stated).filter((file) => !files.some((f) => f.file === file))
  if (missing.length) throw new Refusal('example', `The example ${name} is not as scripts/publish-example.mjs wrote it: its README.md states a file that is not there. Run the script again.`, missing)
  try {
    const raw = JSON.parse(project.toString('utf8'))
    const repairs = describeLoadChanges(raw, validateProject(structuredClone(raw))).filter(isRepair)
    if (repairs.length) throw new Error('loading would change it')
  } catch (err) {
    throw new Refusal('example', `The project file of the example ${name} does not load as it is (${err.message}).`)
  }
  if (entries) {
    const reading = readDesignText(entries.toString('utf8'))
    if (!reading.design) throw new Refusal('example', `The entries of the example ${name} do not read.`)
    if (JSON.stringify(withoutProvenance(reading.design)) !== JSON.stringify(reading.design)) {
      throw new Refusal('provenance', `The entries of the example ${name} still carry provenance (who, when, a source or a wording). Nothing is published: produce the example with scripts/publish-example.mjs.`)
    }
  }
  return [...files, { file: readmeName, data: readme }]
}

async function filesUnder(dir, base = dir) {
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...await filesUnder(p, base))
    else out.push(posix(relative(base, p)))
  }
  return out.sort()
}

/**
 * Assemble the folder to publish. `root`: the repository (its build stamp is checked unless `stamp` is false);
 * `renderer`: the built window part; `out`: the folder to write; `projects`: the folder that holds the example
 * folders; `examples`: the examples to publish when their folder is there. Never throws for a refused run: the result
 * says { ok: false, error: { code, message, details } }, and nothing is written.
 */
export async function buildPages({ root = ROOT, renderer = join(root, 'out', 'renderer'), out = join(root, 'out', 'pages'), projects = join(root, PROJECTS_DIR), examples = [EXAMPLE], stamp = true } = {}) {
  const result = { ok: false, out: resolve(out) }
  try {
    if (stamp) {
      const build = await checkStamp(root)
      if (!build.ok) {
        throw new Refusal('build', build.reason === 'stale'
          ? 'The build is older than the sources. Run "npm run build" first: the web page is the build of the sources as they are.'
          : 'There is no build to publish. Run "npm run build" first.')
      }
      result.build = build.stamp
    }
    const html = await readFile(join(renderer, 'index.html'), 'utf8').catch(() => { throw new Refusal('build', `There is no built page in ${renderer}. Run "npm run build" first.`) })

    // the examples that are there, each checked before anything is written
    const published = []
    for (const name of examples) {
      const dir = join(projects, name)
      if (!(await stat(dir).catch(() => null))?.isDirectory()) continue
      published.push({ name, files: await exampleToPublish(dir, name) })
    }
    const page = webPageHtml(html, published.map((e) => e.name))

    // the folder: new, empty, or an earlier run's (its index.html carries the mark); nothing else is replaced
    const there = await stat(out).catch(() => null)
    if (there && !there.isDirectory()) throw new Refusal('not-a-folder', `${out} is not a folder.`)
    if (there && (await readdir(out)).length) {
      const old = await readFile(join(out, 'index.html'), 'utf8').catch(() => '')
      if (!old.includes(`name="${WEB_PAGE_META}"`)) throw new Refusal('other-folder', `${out} is not empty and is not a folder this script wrote; it is not replaced.`)
      await rm(out, { recursive: true, force: true })
    }
    await mkdir(out, { recursive: true })
    await cp(renderer, out, { recursive: true })
    await writeFile(join(out, 'index.html'), page, 'utf8')
    for (const example of published) {
      const dir = join(out, 'examples', example.name)
      await mkdir(dir, { recursive: true })
      for (const f of example.files) await writeFile(join(dir, f.file), f.data)
    }
    result.examples = published.map((e) => e.name)
    result.files = await Promise.all((await filesUnder(out)).map(async (file) => ({ file, bytes: (await stat(join(out, file))).size })))
    result.ok = true
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    return result
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/build-pages.mjs [--out FOLDER] [--projects FOLDER]'

async function main(argv) {
  const o = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : null
    if (a === '--out' && value) { o.out = resolve(value); i++ }
    else if (a === '--projects' && value) { o.projects = resolve(value); i++ }
    else {
      process.stderr.write(`${a.startsWith('--') ? `unknown or incomplete option ${a}` : `unexpected argument ${a}`}\n${USAGE}\n`)
      return 2
    }
  }
  const result = await buildPages(o)
  if (!result.ok) {
    process.stderr.write(`build-pages: refused (${result.error.code}): ${result.error.message}\n${(result.error.details ?? []).map((d) => `    ${d}\n`).join('')}Nothing was written.\n`)
    return 1
  }
  const bytes = result.files.reduce((sum, f) => sum + f.bytes, 0)
  process.stdout.write([
    `build-pages: ${result.files.length} files, ${bytes} bytes, in ${result.out}`,
    ...result.files.map((f) => `    ${f.file}  ${f.bytes}`),
    result.examples.length ? `example: ${result.examples.join(', ')}` : `no example: ${PROJECTS_DIR}/${EXAMPLE}/ is not there, and the page offers none`,
    ''
  ].join('\n'))
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}

#!/usr/bin/env node
/*
 * The example project the web page shows (docs/intent.md, decision 0241), produced from a private project folder:
 *
 *   node scripts/publish-example.mjs PROJECT_FOLDER [--name example-kitchen] [--lang de,en|en,de|de|en] [--names "A,B"] [--dry-run] [--json]
 *
 * It writes projects/<name>/ with these files and nothing else of the folder:
 *   <name>.abrichten.json           the project file, byte for byte as it is (its texts in both languages, where the
 *                                   project holds them so: spec 13); where it holds acceptances on a person's word
 *                                   (decision 0444), those without who, when and the words, so it names nobody: they
 *                                   read "the owner's word" (byWordBare)
 *   <name>.abrichten.entwurf.json   the entries without their provenance, through the design module's one rule
 *                                   (src/renderer/src/design/designModel.ts withoutProvenance)
 *   decisions-log.md                the entries as a page, without provenance, through the export's document kind
 *                                   decisionsLog with { "decisionsLog": { "provenance": false } }: in the language the
 *                                   project's texts are written in (its textLanguage), else in the first one named
 *   decisions-log.<lang>.md         the same page in the other language, when both are named (decision 0426)
 *   README.md                       what the folder is, that this script produced it, and from which file hashes
 *
 * It reads through the app's own loaders and changes no project: the project file is read and checked as on opening
 * (one that loading would change is refused: open and save it in the app first), the entries file as the window
 * reads it (one with problems is refused). The source folder is only read.
 *
 * It prints what it wrote, and everything in the two published files that still looks like provenance or the way of
 * working: a mention of a chat or an assistant, an issue number, version control, a date, an address, a form of
 * address before a name, the names given with --names, the times and persons the format itself keeps, and, to be
 * read by a person, every name and every free text. It reports and never changes: what should not be published is
 * changed in the app, and the script run again.
 *
 * Deterministic: the same files give the same bytes; nothing written holds a time or a machine's path.
 *
 *   --name     the example's name: its folder and its files (default: example-kitchen, the one folder .gitignore lets in)
 *   --lang     the languages of the decisions log, separated by a comma (default: de,en: one page in each). The first
 *              is also the language of what this script says; decisions-log.md is in the project's text language
 *              where it states one, else in the first. One language alone (--lang de) writes decisions-log.md in it,
 *              and no other page, as before
 *   --names    names of people to look for, separated by commas (they are not kept anywhere)
 *   --projects the folder that holds the example folders (default: projects/ in this repository)
 *   --dry-run  say what would be written, write nothing
 *   --json     the result as one JSON object instead of the report
 *
 * Exit code 0: written (or, with --dry-run, would be written); 1: refused, nothing written; 2: wrong use.
 * As a module: import { publishExample } from './scripts/publish-example.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly).
 */
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { app, packageVersion, translator } from './lib/app.mjs'
import { exportDocuments } from './export-documents.mjs'
import { EXAMPLE, LOG_LANGS, PROJECTS_DIR, exampleFiles, isExampleName, logFileIn } from './lib/example.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { formatState, projectFileContent } = await app('shared/projectFile.ts')
const { bareStamp: bareWordStamp } = await app('renderer/src/utils/byWord.ts')
const { readDesignFile } = await app('main/designFile.ts')
const { readDesignText, textLanguageOf, withoutProvenance } = await app('renderer/src/design/designModel.ts')
const { problemText } = await app('renderer/src/design/designText.ts')
const { designFileContent, DECISIONS_LOG_FILE } = await app('shared/designFile.ts')

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

// ── What still looks like provenance or process ─────────────────────────────

/** What a text may mention that tells of the way of working, not of the piece. Words in German and English */
export const LOOKS = Object.freeze([
  { kind: 'chat', what: 'a chat, a session or an assistant', re: /\b(chats?|sessions?|sitzung(en)?|gespräch\w*|conversation|prompts?|claude|chatgpt|gpt(-?\d[\w.]*)?|copilot|gemini|llm|assistent\w*|assistants?)\b/i },
  { kind: 'chat', what: 'a chat, a session or an assistant', re: /\b(KI|AI)\b/ },
  { kind: 'issue', what: 'an issue or ticket number', re: /(^|[\s([])#\d+\b|\b(issues?|tickets?|pull requests?|PR|MR|bugs?)\s*#?\d+\b/i },
  { kind: 'versionControl', what: 'version control or work on the app', re: /\b(commit\w*|branch\w*|merge\w*|rebase\w*|worktree|repo(sitory)?|changelog|refactor\w*|todo|fixme|wip)\b/i },
  { kind: 'process', what: 'how something was agreed', re: /\b(besprochen|besprechung|abgestimmt|abstimmung|telefonat|telefoniert|anruf|meeting|e-?mail|whatsapp|nachricht|discussed|agreed|phone call|feedback)\b/i },
  { kind: 'date', what: 'a date or a time', re: /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\.\d{1,2}\.(\d{4}|\d{2})\b|\b\d{1,2}:\d{2}\s*(uhr|am|pm)\b/i },
  { kind: 'address', what: 'an address: e-mail, link, @name or a path on a machine', re: /[\w.+-]+@[\w-]+\.[\w.-]+|\bhttps?:\/\/\S+|\bwww\.\S+|(^|\s)@\w{2,}|\b[A-Za-z]:[\\/]\S+|\/(Users|home)\/\S+/ },
  { kind: 'person', what: 'a form of address before a name', re: /(^|[^\p{L}])(Herrn?|Frau|Hr\.|Fr\.|Mrs?\.?|Ms\.?|Dr\.)\s+\p{Lu}/u }
])

/** Keys whose values are ids, references, fingerprints or colours, never a text someone wrote */
const NO_TEXT_KEY = /^(id|ids|ref|to|seen|token|hash|sha256|color|colour)$|(Id|Ids|Ref|Hash|Fingerprint|Color)$/
/** Keys that say when: reported as what the format keeps, when the value reads as a date or a time */
const WHEN_KEY = /^(at|date|time)$|(At|Date|Time)$/
/** Keys that say who */
const WHO_KEY = /^(by|author|user|owner)$|(By|Author)$/
/** Keys whose value is a text someone wrote, also when it is one word */
const TEXT_KEY = /^(note|notes|comment|comments|description|reason|source|text|title|supplier|wording|statement|hint|label)$/
const DATE_LIKE = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$|^\d{1,2}\.\d{1,2}\.\d{2,4}$/
const COLOUR = /^#[0-9a-f]{3,8}$/i

/**
 * Everything in a file's content that a person should look at before it is published: `flags`, the texts that match
 * one of LOOKS or hold one of `names`; `stamps`, the times and persons the format itself keeps (by path, indices left
 * out, with how often and one value); `names`, every distinct value of a `name`; `texts`, every distinct free text.
 * The value is only read.
 */
export function lookOver(value, { names = [] } = {}) {
  const flags = []
  const stamps = new Map()
  const nameCount = new Map()
  const textCount = new Map()
  const wanted = names.map((n) => n.trim()).filter((n) => n.length >= 2)
  const count = (map, key, first) => map.set(key, { ...(map.get(key) ?? first), count: (map.get(key)?.count ?? 0) + 1 })

  const walk = (v, path, shape, key) => {
    if (Array.isArray(v)) { v.forEach((item, i) => walk(item, `${path}[${i}]`, `${shape}[]`, key)); return }
    if (isObj(v)) {
      for (const [k, item] of Object.entries(v)) {
        if (k === 'seen') continue   // fingerprints: no text
        walk(item, path ? `${path}.${k}` : k, shape ? `${shape}.${k}` : k, k)
      }
      return
    }
    if (typeof v !== 'string' || v.trim() === '' || key === undefined) return
    if (NO_TEXT_KEY.test(key) || COLOUR.test(v)) return
    if (WHO_KEY.test(key)) { count(stamps, shape, { path: shape, kind: 'who', example: v }); return }
    if (WHEN_KEY.test(key) && DATE_LIKE.test(v.trim())) { count(stamps, shape, { path: shape, kind: 'when', example: v }); return }
    if (key === 'name') count(nameCount, v, { value: v, first: path })
    else if (TEXT_KEY.test(key) || /\s/.test(v.trim())) count(textCount, v, { value: v, key, first: path })
    const why = []
    for (const look of LOOKS) if (look.re.test(v) && !why.includes(look.what)) why.push(look.what)
    const lower = v.toLowerCase()
    const found = wanted.filter((n) => lower.includes(n.toLowerCase()))
    if (found.length) why.push(`a name given with --names (${found.join(', ')})`)
    if (why.length) flags.push({ path, text: v, why })
  }
  walk(value, '', '', undefined)
  return { flags, stamps: [...stamps.values()], names: [...nameCount.values()], texts: [...textCount.values()] }
}

/** How often each of `keys` stands as a field anywhere in a value */
function keyCounts(value, keys) {
  const out = Object.fromEntries(keys.map((k) => [k, 0]))
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (isObj(v)) for (const [k, item] of Object.entries(v)) { if (k in out) out[k]++; walk(item) }
  }
  walk(value)
  return out
}
const PROVENANCE_FIELDS = ['by', 'at', 'date', 'source', 'sourceKind', 'version', 'wording']

// ── Reading the source ──────────────────────────────────────────────────────

/** The project folder and its one project file; PROJECT_FOLDER may also name the project file itself */
async function sourceFile(source) {
  const path = resolve(source)
  const info = await stat(path).catch(() => null)
  if (!info) throw new Refusal('no-source', `${source} is not there.`)
  if (info.isFile()) {
    if (!/\.abrichten\.json$/i.test(path)) throw new Refusal('no-project', `${basename(path)} is not a project file (*.abrichten.json).`)
    return path
  }
  const files = (await readdir(path)).filter((f) => /\.abrichten\.json$/i.test(f)).sort()
  if (files.length === 0) throw new Refusal('no-project', 'The folder holds no project file (*.abrichten.json).')
  if (files.length > 1) throw new Refusal('several-projects', 'The folder holds several project files. Name the one to publish instead of the folder.', files)
  return join(path, files[0])
}

/** The project file as the app opens it: its bytes, and the project it loads as. One that loading would change is refused */
async function readProject(file, t, lang) {
  const bytes = await readFile(file).catch((err) => { throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.code ?? err.message })) })
  let raw, project, changes
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (text.length > MAX_FILE_CHARS) throw new Error('file too large')
    raw = JSON.parse(text)
    project = validateProject(structuredClone(raw))
    changes = describeLoadChanges(raw, project)
  } catch (err) {
    throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
  }
  // a file of a newer or an unreadable format is shown read only by the app (decision 0170): not an example to publish
  const format = formatState(raw.formatVersion)
  if (format.kind === 'newer' || format.kind === 'unknown') throw new Refusal('newer-format', 'The project file is of a format this app does not write.')
  const repairs = changes.filter(isRepair)
  if (repairs.length) throw new Refusal('needs-repair', 'Loading would change the project file. Open and save it in the app first.', repairs.map((c) => formatLoadChange(c, lang)))
  return { bytes, published: byWordBare(raw) ?? bytes, raw, project, said: changes.filter((c) => !isRepair(c)).map((c) => formatLoadChange(c, lang)) }
}

/**
 * The project file to publish where it holds acceptances on a person's word (decision 0444): the same file, written as
 * the app writes it, each acceptance without who, when and the words — the published example names nobody, and it reads
 * "the owner's word". null where there is none to bare: the file is published byte for byte.
 */
export function byWordBare(raw) {
  const stamps = raw?.acceptedByWord
  if (!Array.isArray(stamps) || !stamps.some((s) => isObj(s) && ('by' in s || 'at' in s || 'wording' in s))) return null
  return Buffer.from(projectFileContent({ ...raw, acceptedByWord: stamps.map((s) => (isObj(s) ? bareWordStamp(s) : s)) }), 'utf8')
}

/** The entries file beside the project file as the window reads it; null when there is none. One with problems is refused */
async function readEntries(file, t) {
  const obs = await readDesignFile(file)
  if (obs.kind === 'none') return null
  if (obs.kind !== 'file') throw new Refusal('invalid-entries', `${obs.name} beside the project file cannot be read (${obs.kind === 'unavailable' ? obs.reason : obs.kind}).`)
  const reading = readDesignText(obs.content)
  if (!reading.design) throw new Refusal('invalid-entries', t('design.panel.problems', { name: obs.name }), reading.problems.map((p) => problemText(p, t)))
  if (reading.newer) throw new Refusal('invalid-entries', `${obs.name} is of a newer version than this app reads.`)
  return { name: obs.name, sha256: obs.hash, design: reading.design, unknown: reading.unknown }
}

// ── What is written ─────────────────────────────────────────────────────────

/** The name of each language in its own words, for the line that links the decisions log in both */
const LANG_NAMES = Object.freeze({ de: 'Deutsch', en: 'English' })

/**
 * The page beside the example's files. No time, no path: the same files give the same page. `logs`: the decisions log in
 * each language, decisions-log.md's first; with one, the page reads as it did before there were two
 */
function readmeText({ name, files, source, logs, bared = false }) {
  const row = (file, what) => `| \`${file.file}\` | ${what} | \`${file.sha256}\` |`
  const lines = [
    `# Example project: ${name}`,
    '',
    'The example the web page of Abrichten opens ("Open the example"). It is published on purpose: the project file as it is, and the decisions about the piece, without who decided, when, from which source and in which words.',
    '',
    'This folder is produced by `node scripts/publish-example.mjs` and is never edited by hand. To change it, change the project in the app and run the script again.',
    '',
    '| File | What it is | SHA-256 |',
    '|---|---|---|',
    row(files.project, bared ? 'the project file as it was read, its acceptances on a person\'s word without who, when and the words' : 'the project file, byte for byte as it was read'),
    ...(files.entries ? [
      row(files.entries, 'the entries beside it (decisions, requirements, questions, findings), without provenance'),
      ...logs.map((log, i) => row(log, `the entries as a page to read, without provenance${i ? ', in the other language' : ''} (${log.lang})`))
    ] : []),
    ...(logs.length > 1 ? ['', `The decisions log in each language: ${logs.map((log) => `[${LANG_NAMES[log.lang]}](${log.file})`).join(', ')}.`] : []),
    '',
    'Made from:',
    '',
    `- the project file with SHA-256 \`${source.project}\``,
    files.entries ? `- the entries file with SHA-256 \`${source.entries}\`, as it was before its provenance was left out` : '- no entries file: the project had none',
    `- by Abrichten ${packageVersion}`,
    '',
    'What counts as provenance is one rule of the app: `docs/dev/design-module-format.md`, section "Without provenance", in the repository of Abrichten.',
    ''
  ]
  return lines.join('\n')
}

/**
 * The languages asked for, as given: "de", "en,de", ["en", "de"]. Each is one the window speaks, none twice; null for
 * anything else
 */
export function langsOf(lang) {
  const list = (Array.isArray(lang) ? lang : typeof lang === 'string' ? lang.split(',') : [null]).map((l) => (typeof l === 'string' ? l.trim() : l))
  if (!list.length || list.length > LOG_LANGS.length || list.some((l) => !LOG_LANGS.includes(l)) || new Set(list).size !== list.length) return null
  return list
}

/**
 * The language of each decisions log, decisions-log.md's first (decision 0426): with both asked for, decisions-log.md is
 * in the language the project's texts are written in, where it states one; else, and with one asked for, in the first
 * named. The other language's page is named after its language (scripts/lib/example.mjs logFileIn)
 */
export function logLanguages(langs, textLanguage) {
  const main = langs.length > 1 && langs.includes(textLanguage) ? textLanguage : langs[0]
  return [main, ...langs.filter((l) => l !== main)].map((l, i) => ({ lang: l, file: i ? logFileIn(l) : exampleFiles(EXAMPLE).log }))
}

/**
 * Produce the example `name` from the project in `source` (its folder, or the project file) and write it into
 * `<projectsDir>/<name>/`. `lang`: the languages of the decisions log (langsOf), the first also that of the words this
 * script passes on (refusals, what loading says). Never throws for a refused run: the result says { ok: false, error:
 * { code, message, details } }, and nothing is written.
 */
export async function publishExample(source, { name = EXAMPLE, lang = LOG_LANGS, names = [], projectsDir = join(ROOT, PROJECTS_DIR), dryRun = false } = {}) {
  const result = { ok: false, dryRun, name, version: packageVersion }
  let stage = null
  try {
    if (!isExampleName(name)) throw new Refusal('invalid-request', `"${name}" is not a name for an example: small letters, digits and dashes.`)
    const langs = langsOf(lang)
    if (!langs) throw new Refusal('invalid-request', '--lang is de, en, or both separated by a comma (en,de).')
    result.langs = langs
    const t = await translator(langs[0])
    const file = await sourceFile(source)
    const target = resolve(projectsDir, name)
    const inside = relative(target, dirname(file))
    if (inside === '' || (!inside.startsWith('..') && !inside.startsWith(sep) && !/^[A-Za-z]:/.test(inside))) {
      throw new Refusal('same-folder', 'The project lies in the example\'s own folder: the source is a private project folder, never the published one.')
    }
    result.folder = target

    const project = await readProject(file, t, langs[0])
    const entries = await readEntries(file, t)
    const names4 = exampleFiles(name)
    // the language of each page of the decisions log, decisions-log.md's first
    const logs = logLanguages(langs, textLanguageOf(project.project))

    // the folder to be: only this script's files may be in it
    const there = await stat(target).catch(() => null)
    if (there && !there.isDirectory()) throw new Refusal('not-a-folder', `${target} is not a folder.`)
    const others = there ? (await readdir(target)).filter((f) => !Object.values(names4).includes(f)).sort() : []
    if (others.length) throw new Refusal('other-folder', 'The example\'s folder holds files this script did not write; it is not touched.', others)

    // staged in a temporary folder: the published project file with the bare entries beside it, as the export reads them
    stage = await mkdtemp(join(tmpdir(), 'abrichten-example-'))
    const staged = join(stage, names4.project)
    await writeFile(staged, project.published)
    const out = [{ key: 'project', file: names4.project, data: project.published }]
    let bare = null
    if (entries) {
      bare = withoutProvenance(entries.design)
      const content = designFileContent(bare)
      // what is published must read as the window reads it
      const back = readDesignText(content)
      if (!back.design) throw new Refusal('invalid-entries', 'The entries without provenance do not read.', back.problems.map((p) => problemText(p, t)))
      await writeFile(join(stage, names4.entries), content)
      out.push({ key: 'entries', file: names4.entries, data: Buffer.from(content, 'utf8') })
      // the decisions log, one page per language, each through the export as the window's switch "without provenance"
      // writes it, from the published pair
      for (const { lang: l, file: logFile } of logs) {
        const docs = join(stage, `documents-${l}`)
        const exported = await exportDocuments(staged, docs, { lang: l, only: ['decisionsLog'], settings: { decisionsLog: { provenance: false } } })
        if (!exported.ok) throw new Refusal('log-failed', `The decisions log (${l}) could not be made: ${exported.error.message}`, exported.error.details ?? [])
        const log = await readFile(join(docs, DECISIONS_LOG_FILE)).catch(() => { throw new Refusal('log-failed', `The decisions log (${l}) was not written: ${(exported.notes ?? []).join('; ')}`) })
        out.push({ key: 'log', lang: l, file: logFile, data: log })
      }
    }
    const describe = (f) => ({ file: f.file, holds: f.key, ...(f.lang ? { lang: f.lang } : {}), bytes: f.data.length, sha256: sha256(f.data) })
    const described = out.map(describe)
    const files = Object.fromEntries(described.filter((f) => f.holds !== 'log').map((f) => [f.holds, f]))
    const sourceHashes = { project: sha256(project.bytes), entries: entries?.sha256 ?? null }
    const readme = Buffer.from(readmeText({ name, files, source: sourceHashes, logs: described.filter((f) => f.holds === 'log'), bared: project.published !== project.bytes }), 'utf8')
    out.push({ key: 'readme', file: names4.readme, data: readme })

    result.files = out.map(describe)
    result.source = { projectFile: basename(file), projectSha256: sourceHashes.project, entriesFile: entries?.name ?? null, entriesSha256: sourceHashes.entries }
    // the language of decisions-log.md, and of every page of the log; the project's text language they were chosen by
    result.lang = logs[0].lang
    result.logs = entries ? logs : []
    result.textLanguage = textLanguageOf(project.project) ?? null
    result.entries = entries ? entries.design.entries.length : null
    if (entries) {
      const beforeCount = keyCounts(entries.design, PROVENANCE_FIELDS)
      const afterCount = keyCounts(bare, PROVENANCE_FIELDS)
      result.leftOut = Object.fromEntries(PROVENANCE_FIELDS.map((k) => [k, beforeCount[k] - afterCount[k]]))
      if (entries.unknown.length) result.unknownFields = entries.unknown
    }
    result.notCopied = (await readdir(dirname(file))).filter((f) => f !== basename(file) && f !== entries?.name).length
    result.loadSays = project.said
    result.look = { project: lookOver(project.published === project.bytes ? project.raw : JSON.parse(project.published.toString('utf8')), { names }), entries: bare ? lookOver(bare, { names }) : null }
    result.published = name === EXAMPLE && resolve(projectsDir) === resolve(ROOT, PROJECTS_DIR)

    if (dryRun) {
      result.ok = true
      result.written = false
      return result
    }
    await mkdir(target, { recursive: true })
    // a file the new set no longer has (the entries were removed from the project) goes; then each file through a
    // temporary one beside it, so a file is the old one or the new one
    for (const f of Object.values(names4)) if (!out.some((o) => o.file === f)) await rm(join(target, f), { force: true })
    for (const f of out) {
      const temp = join(target, `.${f.file}.${process.pid}.tmp`)
      await writeFile(temp, f.data)
      await rename(temp, join(target, f.file))
    }
    result.ok = true
    result.written = true
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    return result
  } finally {
    if (stage) await rm(stage, { recursive: true, force: true })
  }
}

// ── The report ──────────────────────────────────────────────────────────────

const short = (text, max = 160) => { const s = JSON.stringify(text); return s.length > max ? `${s.slice(0, max - 1)}…"` : s }

/** One file's part of the report: what to look at, in a fixed order */
function lookLines(title, look) {
  const lines = []
  lines.push(`${title}: ${look.flags.length} place(s) that look like provenance or the way of working`)
  for (const f of look.flags) lines.push(`    ${f.path}: ${short(f.text)}  <- ${f.why.join('; ')}`)
  if (look.stamps.length) {
    lines.push(`${title}: who and when, as the format keeps them`)
    for (const s of look.stamps) lines.push(`    ${s.path} (${s.kind}, ${s.count}x), e.g. ${short(s.example, 60)}`)
  }
  if (look.names.length) {
    lines.push(`${title}: ${look.names.length} name(s) to read`)
    for (const n of look.names) lines.push(`    ${short(n.value, 100)}${n.count > 1 ? ` (${n.count}x)` : ''}`)
  }
  if (look.texts.length) {
    lines.push(`${title}: ${look.texts.length} free text(s) to read`)
    for (const x of look.texts) lines.push(`    ${x.key}: ${short(x.value)}${x.count > 1 ? ` (${x.count}x)` : ''}`)
  }
  return lines
}

/** The result in words: what was written, and what a person should look at before it is committed */
export function reportText(result) {
  if (!result.ok) {
    return [`publish-example: refused (${result.error.code}): ${result.error.message}`, ...(result.error.details ?? []).map((d) => `    ${d}`), 'Nothing was written.'].join('\n') + '\n'
  }
  const what = { project: 'the project file, byte for byte', entries: 'the entries without provenance', readme: 'what this folder is' }
  const lines = [`publish-example: ${result.written ? 'wrote' : 'would write'} ${result.files.length} files into ${result.folder}`]
  for (const f of result.files) lines.push(`    ${f.file}  ${f.bytes} bytes  sha256 ${f.sha256}  ${f.holds === 'log' ? `the entries as a page, without provenance (${f.lang})` : what[f.holds]}`)
  lines.push(`from ${result.source.projectFile} (sha256 ${result.source.projectSha256})${result.source.entriesFile ? ` and ${result.source.entriesFile} (sha256 ${result.source.entriesSha256})` : ', which has no entries file: no entries and no decisions log are published'}`)
  // which page of the log is in which language, and why decisions-log.md is in its own
  if (result.logs.length > 1) {
    lines.push(`the decisions log in ${result.logs.map((l) => `${l.lang} (${l.file})`).join(' and ')}: ${result.textLanguage
      ? `${result.logs[0].file} in ${result.textLanguage}, the language the project's texts are written in`
      : `the project states no language for its texts, so ${result.logs[0].file} is in ${result.logs[0].lang}, the first named`}`)
  }
  if (result.leftOut) lines.push(`${result.entries} entries; provenance left out: ${Object.entries(result.leftOut).map(([k, n]) => `${k} ${n}`).join(', ')}`)
  if (result.unknownFields?.length) lines.push(`fields of the entries this app does not know, kept as they are: ${result.unknownFields.join(', ')}`)
  lines.push(`${result.notCopied} other file(s) of the project folder were not copied.`)
  for (const s of result.loadSays) lines.push(`loading says: ${s}`)
  if (!result.published) lines.push(`Note: only ${PROJECTS_DIR}/${EXAMPLE}/ in this repository is in git and on the web page; this folder is neither.`)
  lines.push('', 'To look at before this is committed. Nothing was changed: change the project in the app, then run this again.')
  lines.push(...lookLines('project file', result.look.project))
  if (result.look.entries) lines.push(...lookLines('entries', result.look.entries))
  return lines.join('\n') + '\n'
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/publish-example.mjs PROJECT_FOLDER [--name example-kitchen] [--lang de,en|en,de|de|en] [--names "A,B"] [--projects FOLDER] [--dry-run] [--json]'

async function main(argv) {
  const o = { names: [] }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = () => (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : null)
    if (a === '--dry-run') o.dryRun = true
    else if (a === '--json') o.json = true
    else if (a === '--name') { if ((o.name = value()) === null) return usage('--name needs a name') }
    else if (a === '--lang') { if ((o.lang = value()) === null) return usage('--lang is de, en, or both separated by a comma (en,de)') }
    else if (a === '--projects') { if ((o.projectsDir = value()) === null) return usage('--projects needs a folder') }
    else if (a === '--names') { const v = value(); if (v === null) return usage('--names needs names'); o.names = v.split(',').map((s) => s.trim()).filter(Boolean) }
    else if (a.startsWith('--')) return usage(`unknown option ${a}`)
    else rest.push(a)
  }
  if (rest.length !== 1) return usage()
  const { json, ...options } = o
  for (const k of Object.keys(options)) if (options[k] === undefined) delete options[k]
  const result = await publishExample(rest[0], options)
  process.stdout.write(json ? JSON.stringify(result, null, 2) + '\n' : reportText(result))
  return result.ok ? 0 : 1
}

function usage(why) {
  process.stderr.write(`${why ? `${why}\n` : ''}${USAGE}\n`)
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}

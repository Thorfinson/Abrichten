#!/usr/bin/env node
/*
 * A project's workshop documents without the window, with one command, so the whole set can be regenerated the same
 * way every time: the cut list (CSV, print), the bar plan (CSV, print), the sheet layout (an SVG per sheet), the drilling list (CSV)
 * and a drilling diagram per part (SVG), the shop drawings (all parts, and one sheet per part), the DXF, the order list
 * (CSV, print), the assembly instruction, the plan set, the workshop binder and the list of findings of every check
 * (HTML). Each comes from the builder the
 * window's panel calls (src/renderer/src/utils/documentSet.ts), so the window and this command write the same bytes for
 * the same settings, and each carries the project's release mark.
 *
 *   node scripts/export-documents.mjs PROJECT OUTDIR [--lang de|en] [--only LIST] [--settings FILE.json] [--pdf] [--dry-run]
 *
 *   --lang      the language of the documents (default: de): their words, and every text of the project in it — a text
 *               with no translation there in the other language with its tag ("[DE]"), one a script or the assistant
 *               wrote and no person read with "†" (spec 13); the manifest says per file its language and how many it
 *               printed so
 *   --only      a comma list of documents: cutList, barPlan, nesting, drillingList, drillingDiagrams, shopDrawings,
 *               partDrawings, dxf, orderList, instruction, planSet, binder, findings, decisionsLog (default: all)
 *   --settings  a JSON object with the panels' fields, every one optional (defaults: the panels' start values):
 *               { "date": "2026-11-29", "csvDelimiter": ";",
 *                 "sheet": { "widthMm": 2800, "heightMm": 2070, "kerfMm": 3, "allowRotation": false, "grain": "width" },
 *                 "bars": { "stockMm": 4000, "kerfMm": 5, "trimMm": 10 },
 *                 "rows": { "mode": "pins", "spacing": 32, "startOffset": 37, "sideInset": 37, "diameter": 5, "depth": 12,
 *                           "minHeight": 400, "fromHardware": null },
 *                 "planSections": [{ "view": "front", "section": 150 }], "binderSections": ["cover", "cutList", …],
 *                 "pictures": "auto" | "render" | "lines" | "none", "cutList": { "sortCol": "nr", "groupIdentical": false, … },
 *                 "order": { "groupBy": "kind" | "origin" }, "findings": { "payloadKg": 20 },
 *                 "decisionsLog": { "provenance": true } }
 *               "date" is the day the documents are dated; without it, the day of the project's last change, so the
 *               same file gives the same set. "pictures" of the instruction and the binder: the window's 3D pictures,
 *               drawn with WebGL by Electron in a window that is never shown, or where that fails line pictures from
 *               the model's geometry, said so ("auto", the default); only the 3D pictures ("render", refused when they
 *               cannot be drawn); only line pictures ("lines"); or none.
 *   --pdf       the binder also as PDF, printed by Electron in a window that is never shown or focused
 *               (scripts/lib/hidden-window.mjs); the PDF holds its time of creation, so it is the one file that differs
 *               between runs
 *   --dry-run   say what would be written, write nothing (and print no PDF)
 *
 * With the design module's entries file beside PROJECT (<name>.entwurf.json, decision 0070), the cut list and the shop
 * drawings carry each part's check list and the instruction's steps what the entries say at them, as in the window; a
 * file with problems is said in those lists instead, and the list of findings holds the entries that are not OK yet.
 * The file is read, never written; the manifest names it. The entries are also written as a page to read,
 * decisions-log.md (decision 0191; "decisionsLog": { "provenance": false } leaves out who, when, source and wording):
 * it is no workshop document and carries no release mark. Without an entries file that reads it is not written, and
 * the manifest's notes say why.
 *
 * OUTDIR holds the set and a manifest.json: every file with its document, language, what it printed of the project's
 * texts in the other language and unread ("texts": { "tagged", "unread" }, null where not counted), release state, the
 * model's fingerprint and its SHA-256, and the settings used. The fingerprints and the release mark are the same in
 * both languages. A run replaces the files the folder's manifest lists, and nothing else; it
 * refuses a folder that holds anything but the set of the same project (another project's, or files without a
 * manifest). A project file that loading would change is refused (open and save it in the app first). Nothing appears on
 * the screen: the PDF and the 3D pictures are made in Electron windows that are never shown or focused.
 *
 * The result is one JSON object on stdout. Exit code 0: written (or, with --dry-run, would be written); 1: refused,
 * nothing written; 2: wrong use of the command.
 *
 * As a module: import { exportDocuments } from './scripts/export-documents.mjs'.
 * Needs Node.js 22.18 or later (it imports the app's TypeScript directly, as the unit tests do).
 */
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
// PDF and WebGL pictures by Electron in windows that are never shown (scripts/lib/hidden-window.cjs)
import { printPdf, renderPictures } from './lib/hidden-window.mjs'
// the app's TypeScript sources, with every import form they use, and the app's words (scripts/lib/app.mjs)
import { app, packageVersion, translator } from './lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { DOCUMENT_KINDS, documentSet, readDocumentSettings } = await app('renderer/src/utils/documentSet.ts')
// the design module's entries beside the project file, read as the window reads them (design/designSync)
const { readDesignFile } = await app('main/designFile.ts')
const { readDesignText } = await app('renderer/src/design/designModel.ts')
const { designReport } = await app('renderer/src/design/designChecks.ts')
const { modelIndex } = await app('renderer/src/design/designRefs.ts')
const { designStepLines, partNotesInput } = await app('renderer/src/design/designOutputs.ts')
// the decisions log, from the builder the entries panel calls (decision 0191)
const { decisionsLogMarkdown } = await app('renderer/src/design/decisionsLog.ts')
const { DECISIONS_LOG_FILE } = await app('shared/designFile.ts')
// the findings as they are now, for an entry that points at one (the window: components/findings/designFindings)
const { findingsOfProject } = await app('renderer/src/utils/findingsDocument.ts')
const { findingsNow } = await app('renderer/src/utils/findingStates.ts')
// the entries not OK yet as the list of findings reads them (the window: components/findings/designFindings)
const { designFindingsOf } = await app('renderer/src/components/findings/designFindingList.ts')

/** What a manifest says it is, so a folder of this command is told from any other */
export const MANIFEST = 'manifest.json'
const FORMAT = 'abrichten-documents'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)

class Refusal extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.code = code
    this.details = details
  }
}

/** The manifest a folder holds, or null when it holds none that reads */
async function folderManifest(dir) {
  try {
    const m = JSON.parse(await readFile(join(dir, MANIFEST), 'utf8'))
    return isObj(m) && m.format === FORMAT && isObj(m.project) && typeof m.project.id === 'string' && Array.isArray(m.documents) ? m : null
  } catch {
    return null
  }
}

/** A name the manifest lists that is a plain file name in the folder (never a path out of it) */
const plainName = (name) => typeof name === 'string' && name !== '' && name !== MANIFEST && basename(name) === name && name !== '.' && name !== '..'

/**
 * The design module's entries file beside the project file, read as the window reads it (design/designSync take): what
 * the cut list and the shop drawings get per part and the instruction at each step (design/designOutputs, the rule the
 * window's panels use), the decisions log as a page (design/decisionsLog) or why there is none, the entries not OK yet
 * for the list of findings (components/findings/designFindingList, the reader the window's list asks), and what the
 * manifest says of the file. Without one: nothing, and the documents are as before.
 */
async function designInput(file, project, t, lang, settings) {
  const obs = await readDesignFile(file)
  if (obs.kind !== 'file' && obs.kind !== 'unavailable') return { manifest: null }
  const reading = obs.kind === 'file' ? readDesignText(obs.content) : null
  const read = { status: obs.kind === 'unavailable' ? 'unavailable' : reading.design ? 'loaded' : 'invalid', name: obs.name, reason: obs.kind === 'unavailable' ? obs.reason : null }
  // an entry that points at a finding of the checks (decision 0233) is read against the findings as they are, as the
  // window reads it: worked out as the findings document works them out, and only when an entry asks for it
  const pointsAtFinding = reading?.design?.entries.some((e) => (e.links ?? []).some((l) => l.kind === 'finding'))
  const findings = pointsAtFinding ? findingsNow(findingsOfProject(project, t, lang, settings.findings, null), project) : null
  const report = reading?.design ? designReport(reading.design, project, findings) : null
  const words = { t, lang, unit: project.displayUnit, index: modelIndex(project, findings) }
  return {
    manifest: { file: obs.name, state: read.status, ...(obs.kind === 'file' ? { sha256: obs.hash } : {}) },
    notes: partNotesInput(read, report, words) ?? undefined,
    steps: designStepLines(read, report, words) ?? undefined,
    log: reading?.design
      ? { file: DECISIONS_LOG_FILE, content: decisionsLogMarkdown(reading.design, words, { provenance: settings.decisionsLog.provenance, name: obs.name }) }
      : { none: `${obs.name} beside the project cannot be used (${read.status})` },
    findings: report ? designFindingsOf(report, words) : null,
    // the entries' translations, for every document's release mark (decision 0428, E88)
    entries: reading?.design ?? null
  }
}

/** Write a file through a temporary one beside it, so a file is either the old one or the new one */
async function writeAtomic(path, data) {
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, data)
  await rename(temp, path)
}

/**
 * Make the documents of `projectFile` and write them into `outDir` (or, with `dryRun`, only say what would be
 * written). Never throws for a refused run: the result says { ok: false, error: { code, message, details } }, and
 * nothing is written. `only`: the document kinds (default all); `settings`: the panels' fields (see the head comment).
 */
export async function exportDocuments(projectFile, outDir, { lang = 'de', only, settings: rawSettings, pdf = false, dryRun = false } = {}) {
  const t = await translator(lang)
  const file = resolve(projectFile)
  const dir = resolve(outDir)
  const result = { ok: false, dryRun, file, outDir: dir, version: packageVersion }
  try {
    const kinds = only ?? [...DOCUMENT_KINDS]
    const unknown = kinds.filter((k) => !DOCUMENT_KINDS.includes(k))
    if (unknown.length || kinds.length === 0) throw new Refusal('invalid-request', `Unknown documents: ${unknown.join(', ') || '(none named)'}.`, [...DOCUMENT_KINDS])
    if (pdf && !kinds.includes('binder')) throw new Refusal('invalid-request', 'The PDF is the binder\'s: --pdf needs the binder among the documents.')

    // the project as the window opens it; a file the loader would change is not exported (its documents would be of
    // another model than the file's)
    const bytes = await readFile(file).catch((err) => { throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.code ?? err.message })) })
    let raw
    try {
      const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      if (text.length > MAX_FILE_CHARS) throw new Error('file too large')
      raw = JSON.parse(text)
    } catch (err) {
      throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
    }
    let repairs
    try {
      repairs = useProjectStore.getState().loadProject(raw).filter(isRepair)
    } catch (err) {
      throw new Refusal('invalid-file', t('actions.invalidProjectFile', { reason: err.message }))
    }
    if (repairs.length) {
      throw new Refusal('needs-repair', lang === 'de' ? 'Laden würde die Datei ändern. Öffne und speichere sie zuerst in der App.' : 'Loading would change the file. Open and save it in the app first.', repairs.map((c) => formatLoadChange(c, lang)))
    }
    const project = useProjectStore.getState().project
    const labels = partLabels(project.assemblies)
    // the numbers the load gave out (the documents name them; the file does not hold them yet)
    const partNumbersAssigned = project.assemblies.flatMap((a, i) => a.boards.flatMap((b, j) =>
      raw.assemblies?.[i]?.boards?.[j]?.partNo == null && b.partNo != null ? [{ assemblyId: a.id, boardId: b.id, partNo: b.partNo, label: labels.get(b.id) }] : []))

    const { settings, problems } = readDocumentSettings(rawSettings, project)
    if (problems.length) throw new Refusal('invalid-settings', lang === 'de' ? 'Die Einstellungen lesen sich nicht.' : 'The settings do not read.', problems)

    // the folder: new, empty, or holding this project's set (by its manifest); nothing else is touched
    let old = null
    const there = await stat(dir).catch(() => null)
    if (there && !there.isDirectory()) throw new Refusal('not-a-folder', lang === 'de' ? `${dir} ist kein Ordner.` : `${dir} is not a folder.`)
    if (there) {
      const entries = await readdir(dir)
      if (entries.length) {
        old = await folderManifest(dir)
        if (!old) {
          throw new Refusal('other-folder', lang === 'de'
            ? 'Der Ordner ist nicht leer und hält keine Werkstattunterlagen dieses Befehls; er wird nicht überschrieben.'
            : 'The folder is not empty and holds no documents of this command; it is not overwritten.')
        }
        if (old.project.id !== project.id) {
          throw new Refusal('other-project', lang === 'de'
            ? `Der Ordner hält die Unterlagen eines anderen Projekts („${old.project.name}“); er wird nicht überschrieben.`
            : `The folder holds the documents of another project („${old.project.name}“); it is not overwritten.`)
        }
      }
    }

    // the window's 3D pictures, when a document shows pictures: "render" must have them, "auto" takes the line
    // pictures instead when they cannot be drawn, and says so
    let images
    let picturesFailed
    if ((settings.pictures === 'render' || settings.pictures === 'auto') && (kinds.includes('instruction') || (kinds.includes('binder') && settings.binderSections.includes('assembly')))) {
      try {
        images = await renderPictures(project)
      } catch (err) {
        if (settings.pictures === 'render') {
          throw new Refusal('pictures-failed', lang === 'de' ? `Die 3D-Bilder ließen sich nicht zeichnen: ${err.message}` : `The 3D pictures could not be drawn: ${err.message}`)
        }
        picturesFailed = err.message
      }
    }
    // the design module's entries beside the project file, when there are any: the same check lists as in the window
    const design = await designInput(file, project, t, lang, settings)
    const set = documentSet(project, settings, { t, lang, images, ...(design.notes ? { notes: design.notes } : {}), ...(design.steps ? { designSteps: design.steps } : {}), ...(design.log ? { decisionsLog: design.log } : {}), designFindings: design.findings ?? null, ...(design.entries ? { entries: design.entries } : {}) }, kinds)
    if (design.manifest) {
      set.notes.push(design.manifest.state === 'loaded'
        ? `design module: ${design.manifest.file} beside the project is read; the cut list and the shop drawings carry each part's check list, the instruction what the entries say at a step`
        : `design module: ${design.manifest.file} beside the project cannot be used (${design.manifest.state}); the cut list and the shop drawings say so`)
    }
    if (picturesFailed) set.notes.push(`pictures: the 3D pictures could not be drawn (${picturesFailed}); line pictures instead`)
    const files = set.files.map((f) => ({ ...f, data: Buffer.from(f.content, 'utf8') }))
    if (pdf) {
      // the binder as PDF beside its HTML: printed now, or, in a dry run, only named
      const binder = files.find((f) => f.document === 'binder')
      let data = null
      if (!dryRun) {
        try {
          data = await printPdf(binder.content)
        } catch (err) {
          throw new Refusal('pdf-failed', lang === 'de' ? `Die Mappe ließ sich nicht als PDF drucken: ${err.message}` : `The binder could not be printed to PDF: ${err.message}`)
        }
      }
      files.push({ file: binder.file.replace(/\.html$/, '.pdf'), document: 'binder', format: 'pdf', data })
      set.notes.push('binder PDF: printed by Electron in a hidden window; it holds its time of creation, so it differs between runs')
    }
    // each file in the set's language, with what it printed of the project's texts (spec 13): in the other language with
    // their tag, and with "†" (no person read them); null where its builder did not count them (the PDF is the binder's)
    const binderTexts = set.files.find((f) => f.document === 'binder')?.texts ?? null
    const documents = files.map((f) => ({
      file: f.file, document: f.document, format: f.format, lang, texts: f.format === 'pdf' ? binderTexts : f.texts ?? null,
      release: f.releaseMark === false ? null : set.releaseState, modelFingerprint: set.modelFingerprint,
      sha256: f.data ? sha256(f.data) : null, bytes: f.data ? f.data.length : null, ...(f.part !== undefined ? { part: f.part } : {}), ...(f.sheet ? { sheet: f.sheet } : {})
    }))
    const manifest = {
      format: FORMAT, formatVersion: 1, app: 'abrichten', version: packageVersion,
      project: { id: project.id, name: project.name, file: basename(file), sha256: sha256(bytes), updatedAt: project.updatedAt },
      // the documents' language, the words and the project's texts alike; the language the texts are written in (null:
      // not stated, every text printed as written)
      lang, texts: { language: set.textLanguage }, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      release: { state: set.releaseState, title: set.release.title, changes: set.release.changes },
      modelFingerprint: set.modelFingerprint, releaseFingerprint: set.releaseFingerprint,
      planSet: { revision: set.planRevision.n, printed: set.planRevision.printed },
      design: design.manifest,
      settings, only: only ? kinds : null, partNumbersAssigned,
      documents, notes: set.notes
    }
    Object.assign(result, { project: manifest.project, release: manifest.release, documents: documents.map(({ file: f, document }) => ({ file: f, document })), notes: set.notes })

    const gone = (old?.documents ?? []).map((d) => d.file).filter((f) => plainName(f) && !documents.some((d) => d.file === f))
    result.removed = gone
    if (dryRun) result.manifest = manifest

    if (dryRun) {
      result.ok = true
      result.written = false
      return result
    }
    await mkdir(dir, { recursive: true })
    for (const f of gone) await rm(join(dir, f), { force: true })
    for (const f of files) await writeAtomic(join(dir, f.file), f.data)
    // the manifest last: a run cut short leaves the old one, and the folder stays this project's
    await writeAtomic(join(dir, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`)
    result.ok = true
    result.written = true
    return result
  } catch (err) {
    if (!(err instanceof Refusal)) throw err
    result.error = { code: err.code, message: err.message, ...(err.details.length ? { details: err.details } : {}) }
    return result
  }
}

// ── Command line ────────────────────────────────────────────────────────────
const USAGE = 'Usage: node scripts/export-documents.mjs PROJECT OUTDIR [--lang de|en] [--only LIST] [--settings FILE.json] [--pdf] [--dry-run]'

async function main(argv) {
  const flags = { lang: 'de', dryRun: false }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') flags.dryRun = true
    else if (a === '--pdf') flags.pdf = true
    else if (a === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) flags.lang = argv[++i]
    else if (a === '--only' && argv[i + 1] && !argv[i + 1].startsWith('--')) flags.only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--settings' && argv[i + 1]) flags.settingsFile = argv[++i]
    else if (a.startsWith('--')) return usage(`unknown option ${a}`)
    else rest.push(a)
  }
  if (rest.length !== 2) return usage()
  if (flags.only && flags.only.some((k) => !DOCUMENT_KINDS.includes(k))) return usage(`--only names documents of: ${DOCUMENT_KINDS.join(', ')}`)
  let settings
  if (flags.settingsFile) {
    try {
      settings = JSON.parse(await readFile(flags.settingsFile, 'utf8'))
    } catch (err) {
      return usage(`the settings do not read: ${err.message}`)
    }
  }
  const result = await exportDocuments(rest[0], rest[1], { lang: flags.lang, only: flags.only, settings, pdf: flags.pdf, dryRun: flags.dryRun })
  process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  return result.ok ? 0 : 1
}

function usage(why) {
  process.stderr.write(`${why ? `${why}\n` : ''}${USAGE}\n`)
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}

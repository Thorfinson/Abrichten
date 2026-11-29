#!/usr/bin/env node
/*
 * A project's workshop documents without the window, with one command, so the whole set can be regenerated the same
 * way every time: the cut list (CSV, print), the bar plan, the sheet layout (an SVG per sheet), the drilling list (CSV)
 * and a drilling diagram per part (SVG), the shop drawings (all parts, and one sheet per part), the DXF, the order list
 * (CSV, print), the assembly instruction, the plan set and the workshop binder (HTML). Each comes from the builder the
 * window's panel calls (src/renderer/src/utils/documentSet.ts), so the window and this command write the same bytes for
 * the same settings, and each carries the project's release mark.
 *
 *   node scripts/export-documents.mjs PROJECT OUTDIR [--lang de|en] [--only LIST] [--settings FILE.json] [--dry-run]
 *
 *   --lang      the language of the documents (default: de)
 *   --only      a comma list of documents: cutList, barPlan, nesting, drillingList, drillingDiagrams, shopDrawings,
 *               partDrawings, dxf, orderList, instruction, planSet, binder (default: all)
 *   --settings  a JSON object with the panels' fields, every one optional (defaults: the panels' start values):
 *               { "date": "2026-11-29", "csvDelimiter": ";",
 *                 "sheet": { "widthMm": 2800, "heightMm": 2070, "kerfMm": 3, "allowRotation": false, "grain": "width" },
 *                 "bars": { "stockMm": 4000, "kerfMm": 5, "trimMm": 10 },
 *                 "rows": { "mode": "pins", "spacing": 32, "startOffset": 37, "sideInset": 37, "diameter": 5, "depth": 12,
 *                           "minHeight": 400, "fromHardware": null },
 *                 "planSections": [{ "view": "front", "section": 150 }], "binderSections": ["cover", "cutList", …],
 *                 "pictures": "lines" | "none", "cutList": { "sortCol": "nr", "groupIdentical": false, … } }
 *               "date" is the day the documents are dated; without it, the day of the project's last change, so the
 *               same file gives the same set.
 *   --dry-run   say what would be written, write nothing
 *
 * OUTDIR holds the set and a manifest.json: every file with its document, release state, the model's fingerprint and
 * its SHA-256, and the settings used. A run replaces the files the folder's manifest lists, and nothing else; it
 * refuses a folder that holds anything but the set of the same project (another project's, or files without a
 * manifest). A project file that loading would change is refused (open and save it in the app first). No window opens.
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
// the app's TypeScript sources, with every import form they use, and the app's words (scripts/lib/app.mjs)
import { app, packageVersion, translator } from './lib/app.mjs'

const { useProjectStore } = await app('renderer/src/store/useProjectStore.ts')
const { formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { MAX_FILE_CHARS, isRepair } = await app('renderer/src/utils/changedFile.ts')
const { partLabels } = await app('renderer/src/utils/partLabel.ts')
const { DOCUMENT_KINDS, documentSet, readDocumentSettings } = await app('renderer/src/utils/documentSet.ts')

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
export async function exportDocuments(projectFile, outDir, { lang = 'de', only, settings: rawSettings, dryRun = false } = {}) {
  const t = await translator(lang)
  const file = resolve(projectFile)
  const dir = resolve(outDir)
  const result = { ok: false, dryRun, file, outDir: dir, version: packageVersion }
  try {
    const kinds = only ?? [...DOCUMENT_KINDS]
    const unknown = kinds.filter((k) => !DOCUMENT_KINDS.includes(k))
    if (unknown.length || kinds.length === 0) throw new Refusal('invalid-request', `Unknown documents: ${unknown.join(', ') || '(none named)'}.`, [...DOCUMENT_KINDS])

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

    const set = documentSet(project, settings, { t, lang }, kinds)
    const documents = set.files.map((f) => {
      const data = Buffer.from(f.content, 'utf8')
      return {
        file: f.file, document: f.document, format: f.format, release: set.releaseState, modelFingerprint: set.modelFingerprint,
        sha256: sha256(data), bytes: data.length, ...(f.part !== undefined ? { part: f.part } : {}), ...(f.sheet ? { sheet: f.sheet } : {})
      }
    })
    const manifest = {
      format: FORMAT, formatVersion: 1, app: 'abrichten', version: packageVersion,
      project: { id: project.id, name: project.name, file: basename(file), sha256: sha256(bytes), updatedAt: project.updatedAt },
      lang, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      release: { state: set.releaseState, title: set.release.title, changes: set.release.changes },
      modelFingerprint: set.modelFingerprint, releaseFingerprint: set.releaseFingerprint,
      planSet: { revision: set.planRevision.n, printed: set.planRevision.printed },
      settings, only: only ? kinds : null, partNumbersAssigned,
      documents, notes: set.notes
    }
    Object.assign(result, { project: manifest.project, release: manifest.release, documents: documents.map(({ file: f, document }) => ({ file: f, document })), notes: set.notes })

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
    for (const f of set.files) await writeAtomic(join(dir, f.file), Buffer.from(f.content, 'utf8'))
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
const USAGE = 'Usage: node scripts/export-documents.mjs PROJECT OUTDIR [--lang de|en] [--only LIST] [--settings FILE.json] [--dry-run]'

async function main(argv) {
  const flags = { lang: 'de', dryRun: false }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dry-run') flags.dryRun = true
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
  const result = await exportDocuments(rest[0], rest[1], { lang: flags.lang, only: flags.only, settings, dryRun: flags.dryRun })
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

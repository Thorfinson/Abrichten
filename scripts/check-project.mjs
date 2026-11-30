#!/usr/bin/env node
/*
 * A project file checked without the window (decisions 0170, 0172), by the app's own functions:
 *
 *   node scripts/check-project.mjs [--lang de|en] [--text] FILE
 *       the file's format, what loading would change (the load report), and the outputs checked against each other
 *       (cut list, sheet layout, bar plan, order list, DXF, drilling list: utils/outputCrossCheck)
 *   node scripts/check-project.mjs [--lang de|en] [--text] --impact BEFORE FILE
 *       what changes from BEFORE to FILE in the design, every output and every check (utils/impactReport)
 *   node scripts/check-project.mjs --write-for N OUT FILE
 *       a copy of FILE for an app of the older format N, without what that format does not know, each field named
 *       (utils/fileFormat projectForFormat); OUT is never FILE itself
 *
 * The result is one JSON object on stdout (with --text: the lines a person reads). Exit code 0: loads, the outputs
 * agree (or the copy was written); 1: a difference between the outputs, a file that does not load, or a refusal;
 * 2: wrong use. As a module: import { checkProject, impactOfFiles, writeForFormat } from './scripts/check-project.mjs'.
 * The outputs of FILE are made as they are printed, with the file's own workshop settings (sheet, kerf, bars; decision
 * 0330) and the drilling rows' start values; the impact of two files with the panels' start values. The result says which.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, packageVersion, translator } from './lib/app.mjs'

const { validateProject } = await app('renderer/src/utils/validateProject.ts')
const { describeLoadChanges, fileFormatLine, formatLoadChange } = await app('renderer/src/utils/loadChanges.ts')
const { crossCheckOutputs, crossCheckLines, DEFAULT_CROSS_CHECK_SETTINGS } = await app('renderer/src/utils/outputCrossCheck.ts')
const { impactReport, impactLines } = await app('renderer/src/utils/impactReport.ts')
const { fileFormatOf, projectForFormat, WRITABLE_FORMATS } = await app('renderer/src/utils/fileFormat.ts')
const { contentHash, safeWriteFile, writeTarget } = await app('main/safeWrite.ts')
const { FORMAT_VERSION } = await app('shared/projectFile.ts')

/** A project file read and checked as the window opens it; throws with the reason where the window would refuse it */
async function load(file) {
  const bytes = await readFile(resolve(file))
  const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
  const project = validateProject(structuredClone(raw))
  return { raw, project, sha256: contentHash(bytes) }
}

/** The file's format, its load report and the outputs against each other */
export async function checkProject(file, { lang = 'de' } = {}) {
  const t = await translator(lang)
  const result = { ok: false, file: resolve(file), version: packageVersion }
  try {
    const { raw, project, sha256 } = await load(file)
    result.sha256 = sha256
    result.format = { ...fileFormatOf(raw), line: fileFormatLine(raw, lang) }
    result.loadReport = describeLoadChanges(raw, project).map((c) => formatLoadChange(c, lang))
    const report = crossCheckOutputs(project, t, lang)
    result.settings = report.settings
    result.crossCheck = { differences: report.differences, checks: report.checks }
    result.lines = [result.format.line, ...result.loadReport, report.differences ? t('crossCheck.differences', { count: report.differences }) : t('crossCheck.allSame'), ...crossCheckLines(report, t)]
    result.ok = report.differences === 0
  } catch (err) {
    result.error = { code: 'invalid-file', message: t('actions.invalidProjectFile', { reason: err.message }) }
  }
  return result
}

/** What changes from `before` to `after` (two project files) in the design, the outputs and the checks */
export async function impactOfFiles(before, after, { lang = 'de', payloadKg = 20 } = {}) {
  const t = await translator(lang)
  const result = { ok: false, before: resolve(before), after: resolve(after), version: packageVersion, settings: DEFAULT_CROSS_CHECK_SETTINGS, payloadKg }
  try {
    const a = await load(before)
    const b = await load(after)
    const report = impactReport(a.project, b.project, t, lang, { payloadKg })
    Object.assign(result, { ok: true, sha256Before: a.sha256, sha256After: b.sha256, impact: report, lines: impactLines(report, t) })
  } catch (err) {
    result.error = { code: 'invalid-file', message: t('actions.invalidProjectFile', { reason: err.message }) }
  }
  return result
}

/** A copy of `file` for an app of format `version` at `out`, never over `file` itself */
export async function writeForFormat(file, version, out, { lang = 'de' } = {}) {
  const t = await translator(lang)
  const result = { ok: false, file: resolve(file), out: resolve(out), formatVersion: version, version: packageVersion }
  try {
    if (await writeTarget(resolve(out)) === await writeTarget(resolve(file))) {
      result.error = { code: 'same-file', message: lang === 'de' ? 'Die Kopie für eine ältere App ersetzt nie die Projektdatei selbst; wähle einen anderen Namen.' : 'The copy for an older app never replaces the project file itself; choose another name.' }
      return result
    }
    const { raw, project } = await load(file)
    const format = fileFormatOf(raw)
    if (format.readOnly) {
      // a newer or an unreadable format is read only here (decision 0170): this app cannot tell what it would leave out
      result.error = { code: 'newer-format', message: format.newer
        ? t('fileFormat.saveRefusedNewer', { file: format.version, app: FORMAT_VERSION })
        : t('fileFormat.saveRefusedUnknown', { value: JSON.stringify(raw?.formatVersion), app: FORMAT_VERSION }) }
      return result
    }
    if (!WRITABLE_FORMATS.includes(version)) {
      result.error = { code: 'no-such-format', message: `${version}: ${WRITABLE_FORMATS.join(', ')}` }
      return result
    }
    const { content, leftOut, kept } = projectForFormat(project, version)
    await safeWriteFile(resolve(out), content)
    Object.assign(result, { ok: true, leftOut, kept, sha256: contentHash(Buffer.from(content, 'utf8')) })
    const fields = [...new Set(leftOut.map((f) => f.field))]
    result.lines = [fields.length ? t('fileFormat.exportedLeftOut', { version, path: result.out, count: leftOut.length, fields: fields.join(', ') }) : t('fileFormat.exported', { version, path: result.out })]
  } catch (err) {
    result.error = { code: 'invalid-file', message: t('actions.invalidProjectFile', { reason: err.message }) }
  }
  return result
}

const USAGE = 'Usage: node scripts/check-project.mjs [--lang de|en] [--text] [--impact BEFORE | --write-for N OUT] FILE'

async function main(argv) {
  const o = { lang: 'de', text: false }
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--lang' && (argv[i + 1] === 'de' || argv[i + 1] === 'en')) o.lang = argv[++i]
    else if (a === '--text') o.text = true
    else if (a === '--impact' && argv[i + 1]) o.impact = argv[++i]
    else if (a === '--write-for' && /^\d+$/.test(argv[i + 1] ?? '') && argv[i + 2]) { o.writeFor = Number(argv[++i]); o.out = argv[++i] }
    else if (a.startsWith('--')) { process.stderr.write(`unknown option ${a}\n${USAGE}\n`); return 2 }
    else rest.push(a)
  }
  if (rest.length !== 1) { process.stderr.write(`${USAGE}\n`); return 2 }
  const result = o.impact ? await impactOfFiles(o.impact, rest[0], o)
    : o.writeFor !== undefined ? await writeForFormat(rest[0], o.writeFor, o.out, o)
      : await checkProject(rest[0], o)
  if (o.text) process.stdout.write([...(result.lines ?? []), ...(result.error ? [result.error.message] : [])].join('\n') + '\n')
  else process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2))
}

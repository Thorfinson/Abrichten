// Guard: every place that reads a text a person wrote reads it through the resolver (spec 13; decisions 0420, 0431), so
// the window shows it in the window's language with its marks and a print says it in the print's language. A text is
// every field of TEXT_PATHS (utils/texts.ts): the compiler finds each one's declaration by walking the files' types
// from the kind of object that holds it, and then every place in the app's sources that reads or writes it
// (tests/unit/ts-scan.mjs) — also through a Pick, an Omit, a union, `x['name']` and `const { name } = x`. Beside the
// fields, the helpers that hand out a text as the file holds it (a part's label in the fields' language) count as
// readers where they are used.
//
// The app is converted area by area (spec 13, parts P3a–P7). Each part lists the files it converted in a file of its
// own in tests/unit/text-guard/<area>.json — { "part": "P3b", "area": "…", "files": ["components/…", …] } — so no two
// parts write the same list. In a converted file every reader carries `text-ok: <why>` on its line, or on a comment
// line right above it: a sort or group key (a list is the same list in both languages), a fingerprint or a record kept
// as it is, the field an editor writes, a file name. Every other place reads through `tx(kind, owner, path)` (hooks/
// useTexts, utils/textMarks printTextsOf) and is no reader at all.
//
// THE LAST STEP OF SPEC 13 is taken: every area is converted and PENDING_ALLOWED is false, so a text read in a file of
// no area fails — a new file that reads a text joins an area (the area of what it belongs to), and says it there.
// While it was true, such a file was pending: counted, and no failure (TEXT_GUARD_LIST=1 lists them).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { program, appSources, appPath, rendererRoot } from './ts-scan.mjs'
import { app } from '../../scripts/lib/app.mjs'

/** false since the last step of spec 13: no area is pending any more (true only while parts converted their areas) */
const PENDING_ALLOWED = false

const { REGISTRY_TYPES, TEXT_PATHS } = await app('renderer/src/utils/texts.ts')
const { program: p, checker } = program()
const FILES = [join(rendererRoot, 'types', 'furniture.ts'), join(rendererRoot, 'design', 'designModel.ts')]
const sameFile = (a, b) => a.replaceAll('\\', '/').toLowerCase() === b.replaceAll('\\', '/').toLowerCase()
const sourceOf = (rel) => p.getSourceFiles().find((f) => sameFile(f.fileName, join(rendererRoot, rel)))

// ── Which declarations are texts ─────────────────────────────────────────────────

/** The type of an interface or type alias of the files' types */
function declared(name) {
  for (const file of FILES) {
    const sf = p.getSourceFiles().find((f) => sameFile(f.fileName, file))
    for (const n of sf.statements) if ((ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) && n.name.text === name) return checker.getTypeAtLocation(n.name)
  }
  throw new Error(`no type ${name}`)
}
const TYPE_OF = Object.fromEntries(Object.entries(REGISTRY_TYPES).map(([type, kind]) => [kind, type]))
const objects = (t) => { const n = checker.getNonNullableType(t); return n.isUnion() ? n.types.filter((m) => m.flags & ts.TypeFlags.Object) : [n] }
const elements = (t) => objects(t).flatMap((x) => (checker.isArrayType(x) ? checker.getTypeArguments(x) : [x]))

/** The symbols a text's path names, walked from its owner's type: "[i]"/"[id]" an entry of a list, "<…>" a map's key */
function symbolsOf(kind, pattern) {
  let types = [declared(TYPE_OF[kind])]
  const steps = pattern.split('.')
  const found = []
  steps.forEach((step, i) => {
    const [, name, sel] = /^([^[]+)(?:\[(i|id)\])?$/.exec(step)
    const key = /^<\w+>$/.test(name)
    const next = []
    for (const t of types.flatMap(objects)) {
      const index = key ? checker.getIndexTypeOfType(t, ts.IndexKind.String) : undefined
      if (index) { next.push(index); continue }
      for (const s of key ? checker.getPropertiesOfType(t) : [checker.getPropertyOfType(t, name)].filter(Boolean)) {
        if (i === steps.length - 1) found.push(s)
        const st = checker.getTypeOfSymbol(s)
        next.push(...(sel ? elements(st) : [st]))
      }
    }
    types = next
  })
  return found
}

/** A symbol's declarations, and those of what it was made from (a Pick's, an Omit's, a union's member) */
const declsOf = (sym) => [sym, ...(checker.getRootSymbols?.(sym) ?? [])].flatMap((s) => s.declarations ?? [])

/** Every declaration of a text, with the texts it is (a field may hold texts of several owners: ValueBasis.source) */
const TEXT_DECLS = new Map()
const UNFOUND = []
for (const [kind, patterns] of Object.entries(TEXT_PATHS)) {
  for (const pattern of patterns) {
    const syms = symbolsOf(kind, pattern)
    if (!syms.length) UNFOUND.push(`${kind}:${pattern}`)
    for (const d of syms.flatMap(declsOf)) TEXT_DECLS.set(d, [...(TEXT_DECLS.get(d) ?? []), `${kind}:${pattern}`])
  }
}
const TEXT_NAMES = new Set([...TEXT_DECLS.keys()].map((d) => d.name?.getText()).filter(Boolean))

/**
 * The helpers that hand out a text as the file holds it, in the language its fields are written in: where one is used
 * outside its own file it is a reader as a field is. A view takes their counterpart in a language (partLabelIn,
 * partLabelsIn, doubledWordsIn: the word follows the language).
 */
const RAW_HELPERS = { 'utils/partLabel.ts': ['shortNameOf', 'partLabel', 'partLabels', 'doubledWords', 'doubledShortNames'] }
const HELPER_SYMBOLS = new Map()
for (const [file, names] of Object.entries(RAW_HELPERS)) {
  const sf = sourceOf(file)
  for (const st of sf.statements) {
    const decls = ts.isFunctionDeclaration(st) ? [st] : ts.isVariableStatement(st) ? st.declarationList.declarations : []
    for (const d of decls) if (d.name && names.includes(d.name.getText())) HELPER_SYMBOLS.set(checker.getSymbolAtLocation(d.name), { file, name: d.name.getText() })
  }
}
const HELPER_NAMES = new Set(Object.values(RAW_HELPERS).flat())

// ── Who reads them ───────────────────────────────────────────────────────────────

/** Every reader of a text in the app's sources: { file, line, what } */
function textReaders() {
  const out = []
  for (const sf of appSources()) {
    const file = appPath(sf.fileName)
    const at = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
    const field = (node, sym) => {
      const what = sym ? [...new Set(declsOf(sym).flatMap((d) => TEXT_DECLS.get(d) ?? []))] : []
      if (what.length) out.push({ file, line: at(node), what: what.join(' ') })
    }
    const visit = (node) => {
      if (ts.isPropertyAccessExpression(node) && TEXT_NAMES.has(node.name.text)) field(node, checker.getSymbolAtLocation(node.name))
      else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && TEXT_NAMES.has(node.argumentExpression.text)) {
        field(node, checker.getSymbolAtLocation(node.argumentExpression) ?? checker.getTypeAtLocation(node.expression).getProperty(node.argumentExpression.text))
      } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const key = node.propertyName ?? node.name
        if (ts.isIdentifier(key) && TEXT_NAMES.has(key.text)) field(node, checker.getTypeAtLocation(node.parent).getProperty(key.text))
      } else if (ts.isIdentifier(node) && HELPER_NAMES.has(node.text) && !ts.isImportSpecifier(node.parent) && !ts.isExportSpecifier(node.parent)) {
        let sym = checker.getSymbolAtLocation(node)
        if (sym && sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym)
        const helper = sym && HELPER_SYMBOLS.get(sym)
        if (helper && helper.file !== file) out.push({ file, line: at(node), what: `${helper.name}()` })
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return out
}

// ── The areas, and the judgement ─────────────────────────────────────────────────

const AREA_DIR = new URL('./text-guard/', import.meta.url)

/** The converted areas: tests/unit/text-guard/<area>.json, each { part, area, files } */
function readAreas() {
  return readdirSync(AREA_DIR).filter((f) => f.endsWith('.json')).sort().map((name) => ({ name: name.replace(/\.json$/, ''), ...JSON.parse(readFileSync(new URL(name, AREA_DIR), 'utf8')) }))
}

/** The line, or a comment line right above it, says why the text is read as the field holds it */
const OK = /text-ok:\s*\S.*\S/
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*|\{\s*\/\*)/
function marked(lines, line) {
  const here = lines[line - 1] ?? '', above = lines[line - 2] ?? ''
  return OK.test(here) || (COMMENT_LINE.test(above) && OK.test(above))
}

/**
 * The judgement on readers: in a converted file a reader without `text-ok: <why>` fails; a file in no area is pending.
 * `areaOf(file)`: its area or undefined; `linesOf(file)`: its source lines.
 */
function judge(readers, areaOf, linesOf) {
  const failures = [], pending = new Map()
  for (const r of readers) {
    const area = areaOf(r.file)
    if (area) { if (!marked(linesOf(r.file), r.line)) failures.push(`${r.file}:${r.line} (${area}) reads ${r.what}`) }
    else if (!marked(linesOf(r.file), r.line)) pending.set(r.file, (pending.get(r.file) ?? 0) + 1)
  }
  return { failures, pending }
}

const READERS = textReaders()
const AREAS = readAreas()
const AREA_OF = new Map(AREAS.flatMap((a) => (Array.isArray(a.files) ? a.files : []).map((f) => [f, a.name])))
const lineCache = new Map()
const linesOf = (file) => {
  if (!lineCache.has(file)) lineCache.set(file, readFileSync(join(rendererRoot, file), 'utf8').split(/\r?\n/))
  return lineCache.get(file)
}
const RESULT = judge(READERS, (f) => AREA_OF.get(f), linesOf)
const pendingList = () => [...RESULT.pending].sort((a, b) => a[0].localeCompare(b[0])).map(([f, n]) => `${String(n).padStart(4)}  ${f}`)

test('every text of TEXT_PATHS is found in the types, and the helpers that hand one out as stored', () => {
  assert.deepEqual(UNFOUND, [], 'a text of TEXT_PATHS the walk of the types does not find: its readers would go unseen')
  assert.ok(TEXT_DECLS.size >= 30, `${TEXT_DECLS.size} declarations of texts`)
  for (const [file, names] of Object.entries(RAW_HELPERS)) for (const n of names) assert.ok([...HELPER_SYMBOLS.values()].some((h) => h.file === file && h.name === n), `${file} ${n}`)
})

test('the scan finds the readers of a text: fields, through a Pick or a binding, and the raw helpers', () => {
  assert.ok(READERS.length > 50, `${READERS.length} readers`)
  // the stored names a sort key reads (utils/partRef sortKeys) and the stored word (utils/partLabel shortNameOf): marked
  const at = (file, what) => READERS.filter((r) => r.file === file && r.what.includes(what))
  assert.ok(at('utils/partRef.ts', 'board:name').length >= 1, 'partRef reads a part\'s stored name for its sort key')
  assert.ok(at('utils/partRef.ts', 'partLabel()').length >= 1, 'partRef takes the stored label for its sort key')
  assert.ok(at('utils/partLabel.ts', 'assembly:shortName').length >= 1 && at('utils/partLabel.ts', 'assembly:name').length >= 1)
  assert.equal(at('utils/partLabel.ts', 'shortNameOf()').length, 0, 'a helper used in its own file is its own business')
})

test('the area files are well formed: each names its part and files of the app, and no file is in two areas', () => {
  assert.ok(AREAS.length >= 1, 'the display primitives (P3a) are an area')
  const sources = new Set(appSources().map((sf) => appPath(sf.fileName)))
  const seen = new Map()
  for (const a of AREAS) {
    assert.match(String(a.part), /^P\d[a-z0-9]*$/, `${a.name}.json: "part" names the part of spec 13 that converted it`)
    assert.equal(typeof a.area, 'string', `${a.name}.json: "area" says what it is`)
    assert.ok(Array.isArray(a.files) && a.files.length > 0, `${a.name}.json: "files" lists the converted files`)
    for (const f of a.files) {
      assert.ok(sources.has(f), `${a.name}.json: ${f} is no source file of the app (a path from src/renderer/src, with "/")`)
      assert.ok(!seen.has(f), `${f} is in ${seen.get(f)} and ${a.name}: a file belongs to one area`)
      seen.set(f, a.name)
    }
  }
})

test('in a converted area every reader of a text goes through the resolver, or says why not', (t) => {
  assert.deepEqual(RESULT.failures, [], 'read the text through the resolver (hooks/useTexts tx(kind, owner, path); a print: utils/textMarks printTextsOf), or say why the field is read as stored with `text-ok: <why>` on the line')
  const n = [...RESULT.pending.values()].reduce((s, x) => s + x, 0)
  t.diagnostic(`converted: ${AREAS.map((a) => `${a.name} (${a.part}, ${a.files.length} files)`).join(', ')}`)
  t.diagnostic(`pending: ${RESULT.pending.size} files, ${n} readers`)
})

test('the guard fails on an unmarked reader in a converted area and passes a pending one', () => {
  const readers = [{ file: 'a.ts', line: 2, what: 'board:name' }, { file: 'b.ts', line: 2, what: 'board:name' }, { file: 'c.ts', line: 3, what: 'joint:note' }]
  const src = {
    'a.ts': ['const x = 1', 'show(board.name)'],
    'b.ts': ['// text-ok: a sort key, the same order in both languages', 'sort(board.name)'],
    'c.ts': ['const y = 2', 'call() // text-ok: a reason on another line', 'show(joint.note)']
  }
  const converted = judge(readers, () => 'area', (f) => src[f])
  assert.deepEqual(converted.failures, ['a.ts:2 (area) reads board:name', 'c.ts:3 (area) reads joint:note'], 'a mark counts on its line or on a comment line right above')
  const pending = judge(readers, () => undefined, (f) => src[f])
  assert.deepEqual(pending.failures, [])
  assert.deepEqual([...pending.pending], [['a.ts', 1], ['c.ts', 1]])
  // on the app itself: a file still pending, judged as converted, fails
  const [file] = [...RESULT.pending.keys()]
  if (file) assert.ok(judge(READERS.filter((r) => r.file === file), () => 'area', linesOf).failures.length > 0, file)
})

test('no file reads a text outside a converted area (the last step of spec 13)', { todo: PENDING_ALLOWED && 'pending until every area of spec 13 is converted' }, (t) => {
  const list = pendingList()
  if (PENDING_ALLOWED) {
    // by folder; every file with TEXT_GUARD_LIST=1
    const byFolder = new Map()
    for (const [f, n] of RESULT.pending) { const d = f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '.'; byFolder.set(d, (byFolder.get(d) ?? 0) + n) }
    for (const [d, n] of [...byFolder].sort()) t.diagnostic(`pending in ${d}/: ${n} readers`)
    if (process.env.TEXT_GUARD_LIST) for (const line of list) t.diagnostic(line)
    return
  }
  assert.deepEqual(list, [], 'a file that reads a text and is in no area of tests/unit/text-guard/')
})

test('every workshop output shows the language switch: the frame\'s own, with no way to leave it out (the last step of spec 13)', () => {
  const frame = readFileSync(join(rendererRoot, 'components', 'manufacturing', 'OutputFrame.tsx'), 'utf8')
  assert.ok(frame.includes('const headerExtra = <><OutputLanguageSwitch />'), 'the frame puts the switch in the header of every output')
  const passing = appSources().map((sf) => appPath(sf.fileName)).filter((f) => /(^|[^A-Za-z])languageSwitch([^A-Za-z]|$)/m.test(readFileSync(join(rendererRoot, f), 'utf8')))
  assert.deepEqual(passing, [], 'no output turns the switch on or off: the frame holds it')
})

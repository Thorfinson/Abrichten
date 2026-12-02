// Guard: every string a file holds is named in the one rule of texts (utils/texts.ts; decision 0418): a text in two
// languages (TEXT_PATHS), a name kept as two fields (TEXT_PAIRS), or not translated with its reason (NOT_TRANSLATED). The
// files' types are walked through the compiler (tests/unit/ts-scan.mjs) from the project file's `Project` and the entries
// file's `DesignFile`, through every field, list, map and union, each member by the nearest kind of object it lies in
// (REGISTRY_TYPES): a string member added to a type and named in none of the three fails here — so a new text cannot
// stay in one language unseen — and so does a name in the three that no type has any more.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { join } from 'node:path'
import { program, rendererRoot } from './ts-scan.mjs'
import { app } from '../../scripts/lib/app.mjs'

const { REGISTRY_TYPES, TEXT_PATHS, TEXT_PAIRS, NOT_TRANSLATED, NOT_TRANSLATED_REASONS } = await app('renderer/src/utils/texts.ts')

const FILES = [join(rendererRoot, 'types', 'furniture.ts'), join(rendererRoot, 'design', 'designModel.ts')]
const { program: p, checker } = program()
const sameFile = (a, b) => a.replaceAll('\\', '/').toLowerCase() === b.replaceAll('\\', '/').toLowerCase()

/** The type of an interface or type alias declared in one of the files */
function declared(name) {
  for (const file of FILES) {
    const sf = p.getSourceFiles().find((f) => sameFile(f.fileName, file))
    for (const n of sf.statements) if ((ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) && n.name.text === name) return checker.getTypeAtLocation(n.name)
  }
  throw new Error(`no type ${name}`)
}

/** The kind of object a type is in the registry, where it is one of the files' own interfaces */
function registryKind(t) {
  const sym = t.aliasSymbol ?? t.getSymbol()
  if (!sym || !Object.hasOwn(REGISTRY_TYPES, sym.name)) return null
  return (sym.declarations ?? []).some((d) => FILES.some((f) => sameFile(d.getSourceFile().fileName, f))) ? REGISTRY_TYPES[sym.name] : null
}

const isString = (t) => (t.flags & ts.TypeFlags.String) !== 0
const join2 = (path, name) => (path ? `${path}.${name}` : name)

/** Every string member below a type, as [kind, path]: "[i]" for an entry of a list, "<key>" for a key of a map */
function members(type, kind, path, out = [], depth = 0) {
  if (depth > 16) throw new Error(`too deep: ${kind} ${path}`)
  const t = checker.getNonNullableType(type)
  if (t.isUnion()) {
    if (t.types.some(isString)) out.push([kind, path])
    for (const m of t.types) if (m.flags & ts.TypeFlags.Object) members(m, kind, path, out, depth + 1)
    return out
  }
  if (isString(t)) { out.push([kind, path]); return out }
  if (!(t.flags & ts.TypeFlags.Object)) return out
  if (checker.isArrayType(t) || checker.isTupleType(t)) {
    for (const e of checker.getTypeArguments(t)) members(e, kind, `${path}[i]`, out, depth + 1)
    return out
  }
  const own = registryKind(t)
  if (own && (own !== kind || path !== '')) return members(t, own, '', out, depth + 1)
  const index = checker.getIndexTypeOfType(t, ts.IndexKind.String)
  if (index) members(index, kind, join2(path, '<key>'), out, depth + 1)
  for (const prop of checker.getPropertiesOfType(t)) {
    if (prop.name === 'translations') continue   // the translations themselves: the rule's own field
    members(checker.getTypeOfSymbol(prop), kind, join2(path, prop.name), out, depth + 1)
  }
  return out
}

const MEMBERS = [...members(declared('Project'), 'project', ''), ...members(declared('DesignFile'), 'entriesFile', '')]
  .map(([kind, path]) => `${kind}:${path}`)

/** A name of the registry as a pattern of members: "[i]" and "[id]" an entry of a list, "<…>" a key of a map */
const patternOf = (kind, path) => new RegExp(`^${kind}:${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\[(i|id)\\\]/g, '\\[i\\]').replace(/<[a-z]+>/g, '[^.[]+')}$`)
const NAMES = [
  ...Object.entries(TEXT_PATHS).flatMap(([kind, paths]) => paths.map((path) => ['text', kind, path])),
  ...Object.entries(TEXT_PAIRS).flatMap(([kind, pairs]) => pairs.flatMap((pair) => [['pair', kind, pair.de], ['pair', kind, pair.en]])),
  ...Object.entries(NOT_TRANSLATED).flatMap(([kind, paths]) => Object.keys(paths).map((path) => ['not translated', kind, path]))
].map(([list, kind, path]) => ({ list, kind, path, re: patternOf(kind, path) }))

test('the walk finds the strings of both files, by the kind of object they lie in', () => {
  for (const must of ['project:name', 'board:name', 'board:cutouts[i].purpose', 'roomElement:width.history[i].reason', 'roomElement:keepFreeZones[i].sides.-y.source',
    'project:roleFinishes.visible.note', 'project:materialGrades.<key>.source', 'material:nameEn', 'hardware:accessories[i].name', 'entry:statement',
    'entry:links[i].seen.<key>', 'bundle:entries[i]', 'entriesFile:project.id', 'project:release.parts.<key>.name']) {
    assert.ok(MEMBERS.includes(must), must)
  }
  assert.ok(!MEMBERS.some((m) => m.includes('translations')), 'the translations themselves are the rule\'s own field')
  assert.ok(!MEMBERS.includes('project:language') && !MEMBERS.includes('board:role'), 'a word of a fixed list is no text')
  assert.ok(MEMBERS.length > 150, `${MEMBERS.length} strings`)
})

test('every string of the files is a text in two languages, a pair, or not translated with its reason', () => {
  const unnamed = MEMBERS.filter((m) => !NAMES.some((n) => n.re.test(m)))
  assert.deepEqual(unnamed, [], 'a string member named nowhere: add it to TEXT_PATHS (a text a person reads) or to NOT_TRANSLATED with its reason (utils/texts.ts)')
  const twice = MEMBERS.filter((m) => new Set(NAMES.filter((n) => n.re.test(m)).map((n) => n.list)).size > 1)
  assert.deepEqual(twice, [], 'a string is in one list only')
})

test('every name of the registry is a string some type has, and every reason is one of the reasons', () => {
  const stale = NAMES.filter((n) => !MEMBERS.some((m) => n.re.test(m))).map((n) => `${n.list} ${n.kind}:${n.path}`)
  assert.deepEqual(stale, [])
  for (const [kind, paths] of Object.entries(NOT_TRANSLATED)) for (const [path, why] of Object.entries(paths)) assert.ok(Object.hasOwn(NOT_TRANSLATED_REASONS, why), `${kind}:${path} ${why}`)
})

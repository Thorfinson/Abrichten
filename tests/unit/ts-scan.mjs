// A guard test's view of the sources through the TypeScript compiler, not through a text pattern (T10 in
// docs/known-defects.md). A text scan for ".joints" cannot tell an assembly's joints from a step's or a statics member's,
// misses `a["joints"]` and `const { joints } = a`, and is fooled by a comment or a string; so it needed a list of files
// to exempt, in which the rule could then be broken unseen. The compiler resolves each property to the declaration it
// reads: a guard asks "who reads Assembly.joints", and gets exactly those places.
//
//   import { program, readersOf, importersOf } from './ts-scan.mjs'
//   readersOf('Assembly', 'joints')      // [{ file: 'utils/activeParts.ts', line: 32 }, …]
//
// One program for all guards of a test run (built once, about five seconds), over the renderer's tsconfig.
import ts from 'typescript'
import { fileURLToPath } from 'node:url'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const RENDERER = join(ROOT, 'src', 'renderer', 'src')
const TYPES = join(RENDERER, 'types', 'furniture.ts')

let cached = null

/** The program over tsconfig.web.json (renderer and shared), and its type checker */
export function program() {
  if (cached) return cached
  const parsed = ts.getParsedCommandLineOfConfigFile(join(ROOT, 'tsconfig.web.json'), { noEmit: true }, {
    ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')) }
  })
  const p = ts.createProgram({ rootNames: parsed.fileNames, options: { ...parsed.options, noEmit: true } })
  cached = { program: p, checker: p.getTypeChecker() }
  return cached
}

/** A source file of the app, as the guards name it: relative to src/renderer/src, with "/" ('utils/activeParts.ts') */
export const appPath = (fileName) => relative(RENDERER, fileName).split(sep).join('/')

/** The app's own source files (not declarations, not node_modules), each with its path as the guards name it */
export function appSources() {
  const { program: p } = program()
  return p.getSourceFiles().filter((f) => {
    const rel = relative(RENDERER, f.fileName)
    return !f.isDeclarationFile && !f.fileName.includes('node_modules') && rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
  })
}

/** Whether a declaration is the property `prop` of the interface or type `owner` in types/furniture.ts */
function declaredIn(decl, owner) {
  const parent = decl?.parent
  if (!parent) return false
  const named = (ts.isInterfaceDeclaration(parent) || ts.isTypeLiteralNode(parent) && ts.isTypeAliasDeclaration(parent.parent))
  if (!named) return false
  const name = ts.isInterfaceDeclaration(parent) ? parent.name.text : parent.parent.name.text
  return name === owner && relative(TYPES, decl.getSourceFile().fileName) === ''
}

/** Whether a symbol (of a property access, a union's property, a mapped type's) comes from `owner.prop` */
function fromOwner(checker, sym, owner) {
  if (!sym) return false
  const decls = sym.declarations ?? []
  if (decls.some((d) => declaredIn(d, owner))) return true
  // a property of a union or of a mapped type (Pick, Omit, Partial) points back to the ones it was made from
  const roots = checker.getRootSymbols?.(sym) ?? []
  return roots.some((r) => r !== sym && (r.declarations ?? []).some((d) => declaredIn(d, owner)))
}

/**
 * Every place in the app's sources that reads or writes the property `prop` of `owner` (an interface of
 * types/furniture.ts): `x.prop`, `x?.prop`, `x['prop']`, and `{ prop } = x`, wherever x's type has that property from
 * `owner`, also through a union, Pick, Omit or Partial. Comments and strings are not code. [{ file, line }]
 */
export function readersOf(owner, prop) {
  const { checker } = program()
  const out = []
  for (const sf of appSources()) {
    const file = appPath(sf.fileName)
    const hit = (node) => out.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 })
    const visit = (node) => {
      if (ts.isPropertyAccessExpression(node) && node.name.text === prop) {
        if (fromOwner(checker, checker.getSymbolAtLocation(node.name), owner)) hit(node)
      } else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text === prop) {
        if (fromOwner(checker, checker.getSymbolAtLocation(node.argumentExpression) ?? checker.getTypeAtLocation(node.expression).getProperty(prop), owner)) hit(node)
      } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
        const key = node.propertyName ?? node.name
        if (ts.isIdentifier(key) && key.text === prop) {
          const sym = checker.getTypeAtLocation(node.parent).getProperty(prop)
          if (fromOwner(checker, sym, owner)) hit(node)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return out
}

/** The app's source files that import `target` (a path as the guards name it, 'utils/beam.ts') */
export function importersOf(target) {
  const { program: p } = program()
  const out = []
  for (const sf of appSources()) {
    for (const stmt of sf.statements) {
      if (!(ts.isImportDeclaration(stmt) || ts.isExportDeclaration(stmt)) || !stmt.moduleSpecifier || !ts.isStringLiteral(stmt.moduleSpecifier)) continue
      const resolved = ts.resolveModuleName(stmt.moduleSpecifier.text, sf.fileName, p.getCompilerOptions(), ts.sys).resolvedModule
      if (resolved && appPath(resolved.resolvedFileName) === target) out.push(appPath(sf.fileName))
    }
  }
  return [...new Set(out)]
}

export const rendererRoot = RENDERER
export const typesFile = dirname(TYPES)

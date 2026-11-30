// A component of the app in a unit test. Node strips the types of a .ts file itself, but a file with JSX (.tsx) does
// not load (scripts/lib/app.mjs). This adds them for a test that draws a component into markup with
// react-dom/server: each .tsx file is turned into JavaScript by the TypeScript compiler the type check uses, one file
// at a time and without a type check, as the bundler does. Nothing here is used by the app or its scripts.
//
//   import { app } from './tsx-loader.mjs'
//   const { default: AnswerText } = await app('renderer/src/components/ai/AnswerText.tsx')
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

export { app } from '../../scripts/lib/app.mjs'

registerHooks({
  // an import without extension that the app's loader does not find as .ts: a component
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx)
    } catch (err) {
      if (!spec.startsWith('.') || /\.(ts|tsx|js|mjs|json)$/.test(spec)) throw err
      try { return next(`${spec}.tsx`, ctx) } catch { throw err }
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.tsx')) return next(url, ctx)
    const file = fileURLToPath(url)
    const made = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
    })
    return { format: 'module', source: made.outputText, shortCircuit: true }
  }
})

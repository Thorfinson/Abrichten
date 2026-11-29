/*
 * The app's own code for the scripts (edit-project.mjs, edit-design.mjs, export-documents.mjs): one loader for the
 * TypeScript sources in Node, with every import form the app's code uses, and the app's words.
 *
 *   import { app, translator, WORDS, packageVersion } from './lib/app.mjs'
 *   const { binderHtml } = await app('renderer/src/utils/binder.ts')
 *
 * Import forms (Vite style, as the bundler reads them): a sibling without extension ('./units' → units.ts), a
 * directory ('../i18n' → i18n/index.ts) and a JSON file without an import attribute ('./de.json', read as its
 * default export, as Vite does). Node strips the types itself (Node.js 22.18 or later); files with JSX (.tsx) do not
 * load, so the scripts import no components.
 */
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../../', import.meta.url)

/** A relative import the default resolver does not find: try it as a TypeScript file, then as a directory's index. */
const TRIES = ['.ts', '/index.ts']

registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx)
    } catch (err) {
      if (!spec.startsWith('.') || /\.(ts|js|mjs|json)$/.test(spec)) throw err
      for (const tail of TRIES) {
        try { return next(spec + tail, ctx) } catch { /* the next form */ }
      }
      throw err
    }
  },
  load(url, ctx, next) {
    // a JSON file imported without `with { type: 'json' }`: its content as the default export
    if (url.startsWith('file:') && url.endsWith('.json') && ctx.importAttributes?.type !== 'json') {
      return { format: 'module', source: `export default ${readFileSync(fileURLToPath(url), 'utf8')}`, shortCircuit: true }
    }
    // the app's TypeScript is ES modules (package.json names no type): said, so Node does not try CommonJS first
    if (url.startsWith('file:') && url.endsWith('.ts')) return next(url, { ...ctx, format: 'module-typescript' })
    return next(url, ctx)
  }
})

/** The URL of a source file, from src/ ('renderer/src/utils/binder.ts') */
export const src = (path) => new URL(`src/${path}`, ROOT).href

/** A module of the app, from src/ */
export const app = (path) => import(src(path))

/** The app's words, by language (src/renderer/src/i18n) */
export const WORDS = Object.freeze({
  de: JSON.parse(readFileSync(new URL('src/renderer/src/i18n/de.json', ROOT), 'utf8')),
  en: JSON.parse(readFileSync(new URL('src/renderer/src/i18n/en.json', ROOT), 'utf8'))
})

/** The app's version (package.json), named in every script's result */
export const packageVersion = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8')).version

const { default: i18next } = await import('i18next')

/**
 * The app's texts in one language, as the window has them: an i18next instance with the window's options
 * (src/renderer/src/i18n/index.ts), plurals and all, so a script's words and the window's are the same.
 */
export async function translator(lang) {
  const i18n = i18next.createInstance()
  await i18n.init({
    resources: { de: { translation: WORDS.de }, en: { translation: WORDS.en } },
    lng: lang, fallbackLng: 'de', showSupportNotice: false, interpolation: { escapeValue: false }
  })
  return i18n.t.bind(i18n)
}

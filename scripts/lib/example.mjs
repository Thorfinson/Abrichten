/*
 * The example project published on purpose (docs/intent.md, decision 0241): the one folder under projects/ that is in
 * git. One place for its name and the files it holds, shared by the script that produces it
 * (scripts/publish-example.mjs), the script that puts it into the web page's folder (scripts/build-pages.mjs) and the
 * privacy scan, which leaves out exactly this folder (scripts/privacy-scan.mjs). .gitignore lets exactly these files
 * in; tests/unit/published-example.test.mjs holds the two together.
 *
 * Plain JavaScript without the app's sources, so the privacy scan stays a script that needs nothing.
 */

/** The folder that holds the projects, in the repository */
export const PROJECTS_DIR = 'projects'

/** The one example in git: projects/example-kitchen/, published with the web page as examples/example-kitchen/ */
export const EXAMPLE = 'example-kitchen'

/** A name an example may have: its folder and its files are named after it (services/webPage.ts EXAMPLE_NAME, the same rule) */
export const isExampleName = (name) => typeof name === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(name)

/** The languages a decisions log of the example is written in: the window's two */
export const LOG_LANGS = Object.freeze(['de', 'en'])

/**
 * The decisions log in a language beside decisions-log.md's (decision 0426): decisions-log.md is in the language the
 * project's texts are written in, the log in the other language is named after it, decisions-log.<lang>.md
 */
export const logFileIn = (lang) => `decisions-log.${lang}.md`

/**
 * The files of a published example, and nothing else: the project file, its entries file beside it (named as
 * src/shared/designFile.ts designFileName names it), the decisions log (DECISIONS_LOG_FILE) and the one in the other
 * language (logFileIn: of the two, the one whose language is not decisions-log.md's), and the page that says where
 * they come from.
 */
export const exampleFiles = (name) => Object.freeze({
  project: `${name}.abrichten.json`,
  entries: `${name}.abrichten.entwurf.json`,
  log: 'decisions-log.md',
  logDe: logFileIn('de'),
  logEn: logFileIn('en'),
  readme: 'README.md'
})

/** The path of the published example in the repository, with forward slashes and a slash at its end */
export const EXAMPLE_FOLDER = `${PROJECTS_DIR}/${EXAMPLE}/`

/** A file git names (forward slashes, from the repository's root) that lies in the published example's folder */
export const inPublishedExample = (file) => file.startsWith(EXAMPLE_FOLDER)

/**
 * The SHA-256 the example's README.md states for each of its files (the table scripts/publish-example.mjs writes):
 * { '<file>': '<sha256>' }. scripts/build-pages.mjs holds the files against it before it publishes them.
 */
export function statedHashes(readme) {
  const out = {}
  for (const m of readme.matchAll(/^\| `([^`|]+)` \|[^\n]*\| `([0-9a-f]{64})` \|\r?$/gm)) out[m[1]] = m[2]
  return out
}

import type { Project } from '../../types/furniture'
import type { CrossCheckFinding } from '../../utils/findings'

/**
 * The one reading of the cross-checks of the outputs for the list of findings and the manufacturing workspace: they
 * compare what every output makes of the same parts (the cut list, the DXF, the drawings …). They are built apart from
 * the list (utils/crossChecks.ts); where this build has none, the answer is null — "not there", never "they agree".
 *
 * What is read of the module, tolerantly: a function `crossChecks(project)` (or `crossCheckResults`) returning a list,
 * each item with a state (`state` or `status`: ok, differs/mismatch/failed, unknown/notChecked), its words (`text`,
 * `message` or `question`), the parts (`partIds`, `boardIds` or `parts`) and a key (`key` or `id`). An item it cannot
 * read is "unknown" with what it says; a module that throws is said as one unknown finding.
 */

type CrossModule = Record<string, unknown>

const modules: Record<string, CrossModule> = (() => {
  try {
    // resolved when the app is built: an empty map when the file is not there (and in Node, where this does not exist)
    return import.meta.glob('../../utils/crossChecks.ts', { eager: true }) as Record<string, CrossModule>
  } catch {
    return {}
  }
})()

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** One item of the module in the list's type */
export function readCrossCheckItem(raw: unknown, i: number): CrossCheckFinding {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const s = str(r.state) ?? str(r.status) ?? ''
  const state: CrossCheckFinding['state'] = /^(ok|same|agree|pass)/i.test(s) ? 'ok' : /^(differs?|mismatch|fail|wrong|error)/i.test(s) ? 'differs' : 'unknown'
  const key = str(r.key) ?? str(r.id) ?? String(i)
  return { key, state, partIds: ids(r.partIds ?? r.boardIds ?? r.parts), text: str(r.text) ?? str(r.message) ?? str(r.question) ?? str(r.title) ?? key }
}

/** The cross-check function of this build, if there is one */
export function crossCheckFunction(found: Record<string, CrossModule> = modules): ((p: Project) => unknown) | null {
  for (const mod of Object.values(found)) {
    for (const name of ['crossChecks', 'crossCheckResults']) {
      if (typeof mod[name] === 'function') return mod[name] as (p: Project) => unknown
    }
  }
  return null
}

/** The cross-checks of the project's outputs, or null when this build has none */
export function readCrossChecks(project: Project, t: (key: string, values?: Record<string, unknown>) => string, fn: ((p: Project) => unknown) | null = crossCheckFunction()): CrossCheckFinding[] | null {
  if (!fn) return null
  try {
    const out = fn(project)
    const list = Array.isArray(out) ? out : Array.isArray((out as { results?: unknown })?.results) ? (out as { results: unknown[] }).results : null
    if (!list) return [{ key: 'unreadable', state: 'unknown', partIds: [], text: t('findings.crossUnreadable') }]
    return list.map(readCrossCheckItem)
  } catch (e) {
    return [{ key: 'failed', state: 'unknown', partIds: [], text: t('findings.crossFailed', { why: e instanceof Error ? e.message : String(e) }) }]
  }
}

import { create } from 'zustand'

/**
 * The findings a person marked as seen (decision 0233): looked at, still to do. A mark of someone's work at this
 * window, not a fact about the piece — so it is kept in no file of the project: looking at a finding changes neither
 * the project file nor the entries file. It is window state, per project id, remembered in the browser's storage as
 * the other things of the window are (which unknown fields were listed, which sections are open); without storage it
 * lasts for the session.
 *
 * A mark is the finding's key with its mark (utils/findingStates findingMark): it holds while the finding is the one
 * that was looked at, and a finding that changed since is open again. Marks of findings the checks no longer give are
 * dropped when the next one is set.
 */
const KEY = 'abrichten-findings-seen'

/** project id → finding key → the finding's mark when it was seen */
type Seen = Record<string, Record<string, string>>

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function read(): Seen {
  try {
    const raw: unknown = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) || '{}')
    if (!isRecord(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([, marks]) => isRecord(marks))
      .map(([id, marks]) => [id, Object.fromEntries(Object.entries(marks as Record<string, unknown>).filter(([, m]) => typeof m === 'string'))])) as Seen
  } catch { return {} }
}

function write(seen: Seen): void {
  try { localStorage.setItem(KEY, JSON.stringify(seen)) } catch { /* no storage: for this session */ }
}

interface SeenState {
  seen: Seen
  /** Marks a finding of a project as seen, as it is now; \`present\`: the keys the list holds now (the others are dropped) */
  mark: (projectId: string, key: string, mark: string, present?: Iterable<string>) => void
  /** Takes the mark away: the finding is open again */
  unmark: (projectId: string, key: string) => void
}

export const useSeenFindings = create<SeenState>()((set, get) => ({
  seen: read(),
  mark: (projectId, key, mark, present) => {
    const keep = present ? new Set(present) : null
    const mine = Object.fromEntries(Object.entries(get().seen[projectId] ?? {}).filter(([k]) => !keep || keep.has(k)))
    const seen = { ...get().seen, [projectId]: { ...mine, [key]: mark } }
    set({ seen })
    write(seen)
  },
  unmark: (projectId, key) => {
    const mine = get().seen[projectId]
    if (!mine || !Object.hasOwn(mine, key)) return
    const { [key]: _gone, ...rest } = mine
    const { [projectId]: _old, ...others } = get().seen
    const seen = Object.keys(rest).length ? { ...others, [projectId]: rest } : others
    set({ seen })
    write(seen)
  }
}))

const NO_MARKS: Readonly<Record<string, string>> = Object.freeze({})
/** The marks of one project, by finding key */
export const seenOf = (s: Pick<SeenState, 'seen'>, projectId: string): Readonly<Record<string, string>> => s.seen[projectId] ?? NO_MARKS

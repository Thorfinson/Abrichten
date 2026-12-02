import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { useDesignStore } from '../../design/useDesignStore'
import { designReport, staticsVersion, subscribeStatics } from '../../design/designChecks'
import { modelIndex } from '../../design/designRefs'
import { acceptFindingInWindow, notWritable, writesNoEntries } from '../../design/designSync'
import type { Translate } from '../../services/contactText'
import type { DesignFinding, FindingAcceptance, FindingList } from '../../utils/findings'
import { findingsNow, type FindingsNow } from '../../utils/findingStates'
import { designFindingsOf, findingAcceptancesOf } from './designFindingList'
// the statics an entry's criterion reads come from the window's background runs (decision 0260)
import './designStatics'

/**
 * The design module in the list of findings (decisions 0180, 0233), both ways, each as the list's own type so the list
 * never reads the module (decision 0070):
 *  - from the module to the list: the entries in use that are not OK yet (utils/findings DesignFinding), and the
 *    entries that accept a finding (FindingAcceptance). Null without an entries file;
 *  - from the list to the module: the findings of the other checks as they are now (utils/findingStates FindingsNow),
 *    which an entry's pointer at a finding is read and written against;
 *  - accepting a finding, which writes an entry through the module's own action, and opening an entry in its panel.
 * The rules themselves are designFindingsOf and findingAcceptancesOf (./designFindingList), which a script reads too.
 */
export { designFindingsOf, findingAcceptancesOf }

/** What the module says to the list: null where there is no entries file (or one that cannot be used) */
export interface DesignLayer {
  /** the entries not OK yet, as findings */
  findings: DesignFinding[] | null
  /** the entries that accept a finding */
  acceptances: FindingAcceptance[] | null
}
const NONE: DesignLayer = { findings: null, acceptances: null }

/** One reading per list: every place that shows the findings hands the module the same object */
const nowOf = new WeakMap<FindingList, FindingsNow>()

/**
 * The module's part of the list, for the list of the other checks (\`base\`: worked out without the entries; null before
 * the first run): the findings as they are now are handed to the module, and the module's report against them comes
 * back as findings and acceptances. Worked out when the entries, the model or the list change.
 */
export function useDesignLayer(base: FindingList | null): DesignLayer {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const design = useDesignStore((s) => s.design)
  const project = useProjectStore((s) => s.project)
  const now = useMemo(() => {
    if (!base) return null
    let n = nowOf.get(base)
    if (!n) { n = findingsNow(base, project); nowOf.set(base, n) }
    return n
  }, [base, project])
  // the module's own views (the entries panel, the card, its light, the AI context) read the same findings
  useEffect(() => { if (now && useDesignStore.getState().findings !== now) useDesignStore.getState().setFindings(now) }, [now])
  // made again once a run of the statics an entry reads arrives (./designStatics)
  const statics = useSyncExternalStore(subscribeStatics, staticsVersion)
  return useMemo(() => {
    if (!design) return NONE
    const words = { t: t as unknown as Translate, lang, unit: project.displayUnit, index: modelIndex(project, now) } as const
    // the reason of an acceptance in the window's language too (decision 0423)
    return { findings: designFindingsOf(designReport(design, project, now), words), acceptances: findingAcceptancesOf(designReport(design, project, now), words) }
  }, [design, project, now, lang, statics]) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The module's findings in a language other than the window's, for an output (the findings panel's print in the
 * outputs' language, decision 0446): as useDesignLayer says them, from the module's state as it is now, with the words
 * of `lang`. Null without an entries file.
 */
export function designFindingsIn(lang: 'de' | 'en', t: Translate): DesignFinding[] | null {
  const design = useDesignStore.getState().design
  if (!design) return null
  const project = useProjectStore.getState().project
  const now = useDesignStore.getState().findings
  const words = { t, lang, unit: project.displayUnit, index: modelIndex(project, now) } as const
  return designFindingsOf(designReport(design, project, now), words)
}

/** Opens a design entry in the entries panel */
export function openDesignEntry(entryId: string): void {
  useDesignStore.getState().setShowPanel(true, entryId)
}

/**
 * Why the window cannot accept a finding now, in words, or null: an acceptance is an entry in the entries file beside
 * the project file, so it needs a project file the window holds, entries it may write, and the design workspace. On
 * the web page no entry is ever written (design/designSync writesNoEntries): that is said first — "save the project as
 * a file first" would not help there — and before the person types a reason.
 */
export function useAcceptBlocked(): string | null {
  const { t } = useTranslation()
  useDesignLocked()   // read only outside the design workspace: re-render when it changes
  const status = useDesignStore((s) => s.status)
  const name = useDesignStore((s) => s.name)
  const reason = useDesignStore((s) => s.reason)
  useDesignStore((s) => s.newer)
  const held = useUIStore((s) => s.projectFile)
  const never = writesNoEntries()
  if (never) return never
  if (!held || status === 'off' || !window.electronAPI?.designWrite) return t('findings.accept.noFile')
  if (status === 'unavailable') return t('design.panel.unavailable', { name: name ?? '', reason: reason ?? '' })
  return notWritable(true)
}

/**
 * Accepts a finding in the window (decision 0233): the module writes a decision in force with the person's reason,
 * pointing at the finding, through the door "window" (design/designSync acceptFindingInWindow). \`statement\`: what is
 * accepted, in words without a value. True when written; refused or not written: said by the module.
 */
export function acceptFinding(key: string, statement: string, reason: string): Promise<boolean> {
  return acceptFindingInWindow(key, statement, reason)
}

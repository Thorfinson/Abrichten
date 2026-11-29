import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore, type AssemblyFocus } from '../../store/useUIStore'
import type { Project } from '../../types/furniture'
import { fastenerLines, type AssemblyPlan } from '../../utils/assemblySteps'
import { stepChecks, type BuildState } from '../../utils/buildStates'
import { checkLines, fastenerLabel, insertionLines, insertionWayLines, keyDimensionStepLines, type StepLine, type Translate } from '../../utils/assemblyInstructions'
import { cannotBeUndone, fastenersOfPart, jointsOfLine, partsOfLine, stepTraits, type StepMarkLevel } from '../../utils/assemblyLevels'
import { tipsFor } from '../../utils/workshopTips'
import { renderStepPicture } from '../../utils/assemblySnapshots'
import { collectDrillings } from '../../utils/drillings'
import { currentRowSettings } from '../../utils/drillingRows'
import { drillingNoteText } from '../../utils/drillingText'
import type { PartInsertion } from '../../utils/insertionPaths'
import type { ReachProblem } from '../../utils/drillingReach'
import type { KeyDimCheck } from '../../utils/keyDims'
import { cuttingDims } from '../../utils/cuttingDims'
import { formatNumber } from '../../utils/units'
import { STATE_CLASSES } from '../../utils/stateColors'
import { SEVERITY_STATE } from '../../utils/findings'
import { WorkshopTips } from './WorkshopTips'

/*
 * The three levels of the assembly workspace's step panel (decision 0183): the overview of every step with its marks
 * (level 1), the step itself (level 2, in AssemblyModePanel), and the hand move — one part or one line of fasteners of
 * the step with its picture, its check and the workshop tips that belong to it (level 3). A step that cannot be undone
 * gets a hold point with more help on level 2 (HoldPoint). Everything here is read from the checks the step panel shows.
 */

const LABEL = 'text-[9px] font-bold text-white/35 uppercase tracking-widest'
const BTN = 'text-[10px] font-medium px-2 py-1 rounded bg-white/8 text-white/75 hover:bg-white/15 hover:text-white transition-colors'
const lineClass = (l: StepLine): string => (l.warn ? STATE_CLASSES.warning.soft : 'text-white/70')

/** Breadcrumbs of the levels: Overview › Step n › the hand move */
export function LevelCrumbs({ index, total, grip }: { index: number; total: number; grip?: string }) {
  const { t } = useTranslation()
  const level = useUIStore((s) => s.assemblyLevel)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const crumb = (on: boolean) => `hover:text-white ${on ? 'text-white font-semibold' : 'text-white/50'}`
  return (
    <nav aria-label={t('montage.level.label')} className="flex items-center gap-1 text-[10px] min-w-0" data-testid="assembly-levels" data-level={level}>
      <button type="button" className={crumb(level === 1)} onClick={() => setLevel(1)} data-testid="assembly-level-1">{t('montage.level.overview')}</button>
      {total > 0 && <>
        <span className="text-white/30">›</span>
        <button type="button" className={crumb(level === 2)} onClick={() => setLevel(2)} data-testid="assembly-level-2">{t('montage.level.step', { n: index + 1 })}</button>
      </>}
      {level === 3 && grip && <>
        <span className="text-white/30">›</span>
        <span className="text-white font-semibold truncate" data-testid="assembly-level-3">{grip}</span>
      </>}
    </nav>
  )
}

/** Level 1: every step with its parts, fasteners and marks; a click shows the step */
export function AssemblyOverview({ project, plan, marks, index }: { project: Project; plan: AssemblyPlan; marks: StepMarkLevel[][] | null; index: number }) {
  const { t } = useTranslation()
  const setStep = useUIStore((s) => s.setAssemblyStep)
  const setLevel = useUIStore((s) => s.setAssemblyLevel)
  const facts = useMemo(() => plan.steps.map((s) => {
    const checks = stepChecks(project, plan, s.index)
    const lines = fastenerLines(s.joints)
    return { traits: stepTraits(checks, lines), fasteners: lines.reduce((n, l) => n + (l.kind === 'fastener' ? l.qty : 0), 0) }
  }), [project, plan])
  const count = (f: (i: number) => boolean): number => plan.steps.filter((_, i) => f(i)).length
  const summary = {
    steps: plan.steps.length,
    support: marks ? count((i) => marks[i]?.some((m) => m.kind === 'support')) : '…',
    blocked: marks ? count((i) => marks[i]?.some((m) => m.severity === 'critical')) : '…',
    two: count((i) => facts[i].traits.includes('twoPeopleWeight') || facts[i].traits.includes('twoPeopleSize')),
    glue: count((i) => cannotBeUndone(facts[i].traits))
  }
  return (
    <div className="space-y-2" data-testid="assembly-overview">
      <p className="text-[10px] text-white/60" data-testid="assembly-overview-summary">{t('montage.level.summary', summary)}</p>
      <ol className="space-y-0.5">
        {plan.steps.map((s, i) => {
          const m = marks?.[i] ?? []
          return (
            <li key={s.step.id}>
              <button type="button" onClick={() => { setStep(i); setLevel(2) }} data-testid="assembly-overview-step" aria-current={i === index ? 'step' : undefined}
                className={`w-full text-left px-2 py-1 rounded ${i === index ? 'bg-ws-assembly/20' : 'hover:bg-white/5'}`}>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="w-5 h-5 shrink-0 rounded-full bg-white/10 grid place-items-center font-mono text-[10px]">{i + 1}</span>
                  <span className="flex-1 min-w-0 truncate">{s.step.title}</span>
                  {m.map((x) => (
                    <span key={x.kind} className={`font-mono text-[9px] px-1 rounded ${STATE_CLASSES[SEVERITY_STATE[x.severity]].bg} ${STATE_CLASSES[SEVERITY_STATE[x.severity]].soft}`}
                      title={t(x.kind === 'support' ? 'montage.markSupport' : x.kind === 'reach' ? 'montage.markReach' : 'montage.markInsert')} data-mark={x.kind} data-severity={x.severity}>!</span>
                  ))}
                  {cannotBeUndone(facts[i].traits) && <span className={`font-mono text-[9px] px-1 rounded ${STATE_CLASSES.warning.bg} ${STATE_CLASSES.warning.soft}`} title={t('montage.level.glueMark')} data-mark="glue">↯</span>}
                  {(facts[i].traits.includes('twoPeopleWeight') || facts[i].traits.includes('twoPeopleSize')) && <span className="font-mono text-[9px] px-1 rounded bg-ws-assembly/30" title={t('montage.twoPeopleMark')}>2×</span>}
                </div>
                <div className="pl-6 text-[9px] text-white/45">
                  {t('montage.level.partsCount', { count: s.boards.length })} · {t('montage.level.fastenersCount', { count: facts[i].fasteners })}
                </div>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The hold point of a step that cannot be undone (it glues): what to do before, who, what to check, what if it does not fit */
export function HoldPoint({ project, plan, index, state, labelOf }: { project: Project; plan: AssemblyPlan; index: number; state: BuildState | null; labelOf: (id: string) => string }) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  const step = plan.steps[index]
  if (!step) return null
  const checks = stepChecks(project, plan, index, state ?? undefined)
  const traits = stepTraits(checks, fastenerLines(step.joints), state ?? undefined)
  if (!cannotBeUndone(traits)) return null
  const name = (id: string): string => labelOf(id)
  // each line in the check list's own words (utils/assemblyInstructions checkLines): the crew, and single items
  const crew = checks.twoPeople ? checkLines({ ...checks, items: [], weightUnknown: [] }, tr, name, lang)[0] : undefined
  const itemLine = (kind: string): StepLine | undefined => {
    const item = checks.items.find((i) => i.kind === kind)
    return item ? checkLines({ items: [item], heaviestKg: 0, weightUnknown: [] }, tr, name, lang)[0] : undefined
  }
  const support = itemLine('support')
  const toCheck = ['square', 'plumb', 'level'].map(itemLine).filter((l): l is StepLine => !!l)
  return (
    <section className={`rounded border p-2 space-y-1 ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.bg}`} data-testid="assembly-hold-point">
      <h3 className={`text-[10px] font-bold uppercase tracking-wider ${STATE_CLASSES.warning.soft}`}>{t('montage.hold.title')}</h3>
      <p className="text-[10px] text-white/75">{t('montage.hold.intro')}</p>
      <ul className="space-y-0.5 text-[10px] text-white/80">
        <li>☐ {t('montage.hold.dry')}</li>
        {crew && <li data-testid="assembly-hold-two">☐ {t('montage.hold.twoPeople', { line: crew.text })}</li>}
        {support && <li data-testid="assembly-hold-support">☐ {t('montage.hold.support', { line: support.text })}</li>}
        {toCheck.map((l, i) => <li key={i}>☐ {t('montage.hold.check', { line: l.text })}</li>)}
        <li>☐ {t('montage.hold.ifNot')}</li>
      </ul>
      <WorkshopTips tips={tipsFor({ traits })} tier="hint" testId="assembly-hold-tips" />
    </section>
  )
}

/** Level 3: one part or one line of fasteners of the step — what it is, its picture, its check, its tips */
export function AssemblyHandgrip({ project, plan, index, focus, state, insertion, reach, keyChecks, labelOf }: {
  project: Project; plan: AssemblyPlan; index: number; focus: AssemblyFocus; state: BuildState | null
  insertion: PartInsertion[]; reach: ReachProblem[]; keyChecks: KeyDimCheck[]; labelOf: (id: string) => string
}) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  const step = plan.steps[index]
  const [picture, setPicture] = useState<{ key: string; src: string | null } | null>(null)
  const lines = step ? fastenerLines(step.joints) : []
  const line = focus.kind === 'fastener' ? lines[focus.index] : undefined
  const joints = useMemo(() => (step && line ? jointsOfLine(step.joints, line) : []), [step, line])
  // what is not drilled for these joints, from the one drilling list (utils/drillings), with the rows of the drilling panel
  const notes = useMemo(() => {
    if (!joints.length) return []
    const ids = new Set(joints.map((j) => j.id))
    return collectDrillings(project, currentRowSettings()).notes.filter((n) => n.jointId && ids.has(n.jointId))
  }, [project, joints])
  if (!step) return null
  const board = focus.kind === 'part' ? step.boards.find((p) => p.board.id === focus.id)?.board : undefined
  if (!board && !line) return null

  const ids = board ? [board.id] : partsOfLine(step, step.joints, line!)
  const key = `${index}|${ids.join(',')}|${project.updatedAt}|${JSON.stringify(step.step.view ?? null)}`
  const checks: StepLine[] = []
  if (board) {
    checks.push(...insertionLines(insertion.filter((p) => p.id === board.id), index, tr, labelOf))
    // the way it comes in: the arrow of its picture
    checks.push(...insertionWayLines(insertion.filter((p) => p.id === board.id), index, tr, labelOf))
    const support = state?.needSupport.find((n) => n.id === board.id)
    if (support) checks.push({ warn: true, text: t('montage.state.needSupport', { parts: labelOf(board.id) }) + (support.until !== undefined ? t('montage.state.until', { step: support.until + 1 }) : '') })
    const two = stepChecks(project, plan, index, state ?? undefined)
    if (two.twoPeople?.id === board.id) checks.push(checkLines({ ...two, items: [], weightUnknown: [] }, tr, labelOf, lang)[0])
    checks.push(...keyDimensionStepLines(keyChecks.filter((c) => c.dim.a.boardId === board.id || c.dim.b.boardId === board.id), step.step.id, tr, lang, labelOf))
    for (const r of reach.filter((x) => x.step === index && x.throughId === board.id)) {
      checks.push({ warn: true, text: t(r.sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', { fastener: t(`joints.f_${r.fastenerType}`), part: labelOf(r.throughId), blocker: labelOf(r.blockerId), step: r.blockerStep + 1, count: r.count }) })
    }
  } else {
    const jointIds = new Set(joints.map((j) => j.id))
    for (const r of reach.filter((x) => x.step === index && jointIds.has(x.jointId) && (line!.kind !== 'fastener' || x.fastenerType === line!.type))) {
      checks.push({ warn: true, text: t(r.sameStep ? 'montage.reachSameStep' : 'montage.reachBlocked', { fastener: t(`joints.f_${r.fastenerType}`), part: labelOf(r.throughId), blocker: labelOf(r.blockerId), step: r.blockerStep + 1, count: r.count }) })
    }
    for (const n of notes) checks.push({ warn: true, text: t('montage.grip.notDrilled', { line: `${labelOf(n.boardId)}: ${drillingNoteText(n, tr, lang, labelOf)}` }) })
  }
  const glued = line?.kind === 'joint' && ['glued', 'dowel', 'biscuit', 'dovetail', 'lap'].includes(line.jointType)
  const tips = board
    ? tipsFor({ roles: [board.role], fasteners: fastenersOfPart(step.joints, board) })
    : tipsFor({ fasteners: line!.kind === 'fastener' ? [line!.type] : [], traits: glued ? ['glue'] : [] })
  const dims = board ? (() => { const d = cuttingDims(board); return [d.length, d.width, d.thickness].map((v) => formatNumber(v, project.displayUnit, lang)).join(' × ') })() : ''

  return (
    <div className="space-y-3" data-testid="assembly-handgrip" data-kind={focus.kind}>
      <section>
        <h3 className={`${LABEL} mb-1`}>{board ? t('montage.grip.part') : t('montage.grip.fastener')}</h3>
        {board
          ? <p className="text-[11px]"><span className="font-mono text-white/70">{labelOf(board.id)}</span> <span className="text-white/40 font-mono">{dims}</span></p>
          : <p className="text-[11px]"><span className="font-mono font-bold">{line!.qty} ×</span> {fastenerLabel(line!, tr, lang)}{line!.note ? <span className="text-white/45">, {line!.note}</span> : null}</p>}
        {!board && <p className="text-[10px] text-white/60" data-testid="assembly-handgrip-joins">{t('montage.grip.joins', { parts: ids.map(labelOf).join(', ') })}</p>}
      </section>
      <section>
        <h3 className={`${LABEL} mb-1`}>{t('montage.grip.picture')}</h3>
        <button type="button" className={BTN} onClick={() => setPicture({ key, src: renderStepPicture(project, plan, index, ids) ?? null })} data-testid="assembly-handgrip-draw">{t('montage.grip.pictureShow')}</button>
        {picture?.key === key && (picture.src
          ? <img src={picture.src} alt={t('montage.grip.picture')} className="mt-1 w-full rounded border border-white/10 bg-white" data-testid="assembly-handgrip-picture" />
          : <p className="mt-1 text-[10px] text-white/45">{t('montage.grip.pictureNone')}</p>)}
      </section>
      <section data-testid="assembly-handgrip-checks">
        <h3 className={`${LABEL} mb-1`}>{t('montage.grip.check')}</h3>
        <ul className="space-y-0.5 text-[10px]">
          {checks.length === 0 ? <li className="text-white/60">{t('montage.grip.nothing')}</li> : checks.map((l, i) => <li key={i} className={lineClass(l)} data-warn={l.warn || undefined}>{l.text}</li>)}
        </ul>
      </section>
      {tips.length > 0 && (
        <section>
          <h3 className={`${LABEL} mb-1`}>{t('tips.title')}</h3>
          <WorkshopTips tips={tips} tier="hint" testId="assembly-handgrip-tips" />
        </section>
      )}
    </div>
  )
}

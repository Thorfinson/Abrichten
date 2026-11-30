import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { overlapDepth, projectCollisionUnknowns, projectCollisions } from '../../utils/collision'
import { countingJoints } from '../../utils/activeParts'
import { JOINT_COLORS } from './jointColors'
import type { JointType } from '../../types/furniture'
import { formatValue } from '../../utils/units'
import { Icon } from '../layout/Icon'
import { hudExpanded, isHudAutoCompact } from '../layout/layoutRules'
import { IS_MAC } from '../../utils/canvasInput'
import { RoomHudPill } from './RoomHudPill'
import { KeyDimsHudPill } from './KeyDimsHudPill'
import { DesignHudPill } from '../../design/DesignHudPill'
import { useStatics } from '../../store/useCheckRuns'
import type { StaticSimulation } from '../../services/static-sim'
import { partTitle } from '../../utils/partLabel'
import { COMPUTING_DOT, lightClass, lightDot } from './hudLight'
import { LightCounts } from './LightCounts'
import { FindingsHudPill } from '../findings/FindingsHudPill'

function LedPill({
  label, active, warn, count, unknown, unit, neutral, computing, title, testId, onClick
}: {
  label: string
  active: boolean
  /** Something to look at (a collision): the light is red, whether the overlay is on or not */
  warn?: boolean
  /** How many, shown next to the label when there are any */
  count?: number
  /** How many are not known (not checked, unsure): "N offen" in the unknown colour beside the count, never green */
  unknown?: number
  /** The word that says what the count counts, where the label does not ("Teile") */
  unit?: (count: number) => string
  /** A count that is no alarm (the joints): it stays grey */
  neutral?: boolean
  /** A result for the model now is being worked out: the counts shown are the last ones (decision 0260) */
  computing?: boolean
  title?: string
  testId?: string
  onClick: () => void
}) {
  return (
    <button
      role="switch"
      aria-checked={active}
      // the switch is named by what it shows; its counts and their list are its description (the title)
      aria-label={label}
      onClick={onClick}
      title={title}
      data-testid={testId}
      data-warn={warn ? 'true' : undefined}
      data-unknown={unknown ? String(unknown) : undefined}
      data-computing={computing ? 'true' : undefined}
      // one look for every light, coloured by the worst state it counts (./hudLight, utils/stateColors)
      className={`rounded ${lightClass(warn ? 'critical' : null, active)}`}
    >
      <span aria-hidden="true" className={`${lightDot(warn ? 'critical' : null, active)}${computing ? ` ${COMPUTING_DOT}` : ''}`} />
      {label}
      <LightCounts count={count} unknown={unknown} unit={unit} neutral={neutral} testId={testId} />
    </button>
  )
}

/** The statics light's counts: parts that fail (critical, no support, load path broken) and parts not known (not checked, unsure) apart */
export function hudStaticCounts(sim: StaticSimulation): { problems: string[]; unknown: string[] } {
  const problems: string[] = [], unknown: string[] = []
  for (const r of sim.results.values()) {
    if (r.status === 'critical' || r.status === 'unsupported' || r.loadPath) problems.push(r.boardId)
    else if (r.status === 'notChecked' || r.unsure) unknown.push(r.boardId)
  }
  return { problems, unknown }
}

function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center gap-2 px-2.5 py-[3px]">
      <kbd className="font-mono text-[10px] bg-chrome-surface px-1.5 py-0.5 rounded min-w-[32px] text-center text-chrome-secondary leading-none shrink-0">
        {keys}
      </kbd>
      <span className="text-chrome-muted text-[11px] leading-none">{label}</span>
    </div>
  )
}

/**
 * The HUD at the left of the canvas' bottom bar (App): the lights of the checks and overlays, and the keyboard
 * shortcuts that fit what is selected. It starts folded to its row of lights (decision 0284): the shortcut lines show
 * while the project is empty and when the person unfolds them, a choice that is remembered; in the quad layout and on
 * a narrow canvas they show only while the person peeks. Each light says what it counts; the row wraps between lights,
 * never inside one.
 */
export function ContextHUD() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'

  const showStaticOverlay      = useUIStore((s) => s.showStaticOverlay)
  const toggleStaticOverlay    = useUIStore((s) => s.toggleStaticOverlay)
  const showCollisionOverlay   = useUIStore((s) => s.showCollisionOverlay)
  const toggleCollisionOverlay = useUIStore((s) => s.toggleCollisionOverlay)
  const showJointMarkers       = useUIStore((s) => s.showJointMarkers)
  const toggleJointMarkers     = useUIStore((s) => s.toggleJointMarkers)
  // found whether the overlay is on or not (utils/collision projectCollisions)
  const collisions             = useProjectStore((s) => projectCollisions(s.project))
  // overlaps whose groove is not known: neither a collision nor clear (decision 0100)
  const collisionUnknowns      = useProjectStore((s) => projectCollisionUnknowns(s.project))
  const displayUnit            = useProjectStore((s) => s.project.displayUnit)
  const labels                 = usePartLabels()
  const assemblies             = useProjectStore((s) => s.project.assemblies)
  // the joint types the markers show, for their legend (one colour each, ./jointColors)
  const joints = useMemo(() => countingJoints(assemblies), [assemblies])
  const jointTypes = useMemo(() => {
    const used = new Set(joints.map((j) => j.type))
    return (Object.keys(JOINT_COLORS) as JointType[]).filter((type) => used.has(type))
  }, [joints])
  // the statics light counts what fails and, apart, what is not known (E34); its words as the statics view's. Worked out
  // in the background (store/useCheckRuns, decision 0260), also while the overlay is off: until the run of the model now
  // is there, the light shows the last counts and says it is computing
  const run = useStatics()
  const sim: StaticSimulation | null = run.result
  const statics = useMemo(() => (sim ? hudStaticCounts(sim) : null), [sim])
  const names = useMemo(() => new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, partTitle(labels.get(b.id), b.name)])), [assemblies, labels])
  const failKind = (id: string): string => {
    const status = sim?.results.get(id)?.status
    return status === 'critical' || status === 'unsupported' ? status : 'pathBroken'
  }
  const staticTitle = !statics ? t('layout.hud.staticsPending') : [
    statics.problems.length ? t('layout.hud.staticsProblems', { count: statics.problems.length }) : t('layout.hud.staticsNone'),
    ...statics.problems.map((id) => `${names.get(id) ?? id}: ${t(`sim.level.place.${failKind(id)}`)}`),
    ...(statics.unknown.length ? [t('layout.hud.staticsUnknown', { count: statics.unknown.length })] : []),
    ...(run.computing ? [t('layout.hud.staticsPending')] : []),
    ...(run.error ? [t('layout.hud.staticsFailed', { why: run.error })] : []),
    t('layout.hud.staticsClick')
  ].join('\n')
  const jointTitle = joints.length === 0 ? t('layout.hud.noJoints') : [
    t('layout.hud.jointCount', { count: joints.length }),
    ...jointTypes.map((type) => `${t(`joints.${type}`)}: ${joints.filter((j) => j.type === type).length}`)
  ].join('\n')
  const selectedBoardIds       = useUIStore((s) => s.selectedBoardIds)
  const viewLayout             = useUIStore((s) => s.viewLayout)
  const hudCollapsed           = useUIStore((s) => s.hudCollapsed)
  const setHudCollapsed        = useUIStore((s) => s.setHudCollapsed)
  // an empty project shows how to start: its shortcut lines are unfolded until the person folds them
  const empty                  = useProjectStore((s) => s.project.assemblies.every((a) => a.boards.length === 0))

  // Width of the canvas area the HUD lies on (App marks it data-canvas-area)
  const rootRef = useRef<HTMLDivElement>(null)
  const [areaWidth, setAreaWidth] = useState(Number.POSITIVE_INFINITY)
  useEffect(() => {
    const area = rootRef.current?.closest('[data-canvas-area]') ?? rootRef.current?.parentElement
    if (!area) return
    const observer = new ResizeObserver(([entry]) => setAreaWidth(entry.contentRect.width))
    observer.observe(area)
    return () => observer.disconnect()
  }, [])

  const autoCompact = isHudAutoCompact(areaWidth, viewLayout)
  // While auto-compact, "expand" only peeks; it folds again when the layout changes
  const [peek, setPeek] = useState(false)
  useEffect(() => setPeek(false), [autoCompact])
  // folded by the person while the project is empty (the remembered choice is folded already)
  const [emptyFolded, setEmptyFolded] = useState(false)
  const expanded = hudExpanded({ autoCompact, peek, collapsed: hudCollapsed, empty, emptyFolded })
  const toggleExpanded = (): void => {
    if (autoCompact) setPeek(!peek)
    else if (!expanded) { setEmptyFolded(false); setHudCollapsed(false) }
    else if (hudCollapsed) setEmptyFolded(true)
    else setHudCollapsed(true)
  }

  const context = selectedBoardIds.length === 2 ? 'two'
                : selectedBoardIds.length === 1  ? 'one'
                : selectedBoardIds.length > 2    ? 'many'
                : 'none'

  const key = (k: string): string => t(`layout.hud.keys.${k}`)
  const del = key('del')
  const rows: [string, string][] = context === 'none' ? [
    ['F',      key('fit')],
    ['1–4',    key('tool')],
    [IS_MAC ? '⌘K' : 'Ctrl K', key('allTools')],
    ['B',      key('tree')],
    ['?',      key('allKeys')],
  ] : context === 'one' ? [
    ['G',    key('move')],
    ['R',    key('rotate')],
    ['T',    key('scale')],
    ['↑↓←→', key('nudge')],
    ['D',    key('duplicate')],
    [del,    key('delete')],
  ] : context === 'two' ? [
    ['J',    key('join')],
    ['G',    key('move')],
    ['T',    key('scale')],
    ['D',    key('duplicate')],
    [del,    key('delete')],
  ] : [
    ['G',    key('move')],
    ['T',    key('scale')],
    ['D',    key('duplicateAll')],
    [del,    key('deleteAll')],
    ['Esc',  key('deselect')],
  ]

  return (
    <div
      ref={rootRef}
      data-testid="context-hud"
      data-expanded={expanded}
      // framing keeps the model clear of it (CameraController, decision 0288)
      data-canvas-inset=""
      className="min-w-0 max-w-full select-none pointer-events-auto rounded-lg border border-chrome-border shadow-lg bg-chrome-bg/95 text-chrome-text overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Overlay toggles + fold button: the row wraps between lights, never inside one */}
      <div className="flex flex-wrap items-center gap-0.5 px-1.5 py-1.5" data-testid="hud-lights">
        {/* every check in one light, before the lights of the single checks (decision 0180) */}
        <FindingsHudPill />
        <span aria-hidden="true" className="w-px h-3.5 bg-chrome-border mx-0.5" />
        <LedPill
          label={t('layout.hud.statics')}
          active={showStaticOverlay}
          warn={!!statics?.problems.length}
          count={statics?.problems.length}
          unit={(count) => t('layout.hud.partUnit', { count })}
          unknown={statics?.unknown.length}
          computing={run.computing}
          testId="hud-statics"
          title={staticTitle}
          onClick={toggleStaticOverlay}
        />
        <LedPill
          label={t('layout.hud.collision')}
          active={showCollisionOverlay}
          warn={collisions.length > 0}
          count={collisions.length}
          unknown={collisionUnknowns.length}
          testId="hud-collision"
          title={[
            ...(collisions.length === 0 ? [t('layout.hud.noCollision')] : [
              t('layout.hud.collisions', { count: collisions.length }),
              ...collisions.map((c) => t('layout.hud.collisionPair', {
                a: labels.get(c.boardIdA) ?? '?', b: labels.get(c.boardIdB) ?? '?',
                depth: formatValue(overlapDepth(c.overlapAABB), displayUnit, lang)
              }))
            ]),
            // not judged (decision 0100): named with the part the joint cuts its groove into
            ...(collisionUnknowns.length === 0 ? [] : [
              t('layout.hud.collisionUnknown', { count: collisionUnknowns.length }),
              ...collisionUnknowns.map((u) => t(`layout.hud.unknown_${u.reason}`, {
                a: labels.get(u.hostId) ?? '?', b: labels.get(u.hostId === u.boardIdA ? u.boardIdB : u.boardIdA) ?? '?'
              }))
            ])
          ].join('\n')}
          onClick={toggleCollisionOverlay}
        />
        <LedPill
          label={t('layout.hud.joints')}
          active={showJointMarkers}
          count={joints.length}
          neutral
          testId="hud-joints"
          title={jointTitle}
          onClick={toggleJointMarkers}
        />
        {/* what the views draw of the key dimensions (decision 0250); only with key dimensions */}
        <KeyDimsHudPill />
        {/* the room (spec 07): its own switch, its findings; only with a room */}
        <RoomHudPill />
        {/* the design module's entries: only with an entries file beside the project */}
        <DesignHudPill />
        <button
          onClick={toggleExpanded}
          aria-expanded={expanded}
          aria-label={expanded ? t('layout.hud.collapse') : t('layout.hud.expand')}
          title={expanded ? t('layout.hud.collapse') : t('layout.hud.expand')}
          className="ml-0.5 w-5 h-5 shrink-0 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface transition-colors"
        >
          <Icon name={expanded ? 'chevronDown' : 'chevronUp'} className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* What the joint markers' colours mean, while they are shown */}
      {showJointMarkers && jointTypes.length > 0 && (
        <div className="flex flex-wrap gap-x-2 gap-y-0.5 px-2.5 py-1 border-t border-chrome-border max-w-[280px]" data-testid="joint-legend">
          {jointTypes.map((type) => (
            <span key={type} className="flex items-center gap-1 text-[10px] text-chrome-muted">
              <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: JOINT_COLORS[type] }} />
              {t(`joints.${type}`)}
            </span>
          ))}
        </div>
      )}

      {/* Contextual shortcuts */}
      {expanded && (
        <div className="py-1.5 border-t border-chrome-border" data-testid="hud-shortcuts">
          {rows.map(([keys, label]) => (
            <ShortcutRow key={keys} keys={keys} label={label} />
          ))}
        </div>
      )}
    </div>
  )
}

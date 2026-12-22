import { Fragment, useState, useMemo, useEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { topModal, useUIStore, type StaticLevel } from '../../store/useUIStore'
import { useStaticStore } from '../../store/useStaticStore'
import { useStatics } from '../../store/useCheckRuns'
import { COMPUTING_DOT } from '../overlays/hudLight'
import { STATE_CLASSES, STATE_RANK, type UiState } from '../../utils/stateColors'
import { usePartLabels } from '../../hooks/usePartLabels'
import { useTexts } from '../../hooks/useTexts'
import { ShownText } from '../ui/ShownText'
import { Button, CHECK_CLASS, CloseButton, Dialog, SECTION_LABEL_CLASS } from '../ui/Dialog'
import { GRAVITY, sagDigits, shownPercent, type StaticStatus } from '../../services/static-calc'
import { jointAir, type BoardStatic, type ContactClass, type StaticContact, type StaticSimulation } from '../../services/static-sim'
import { carriedByLines, contactCountList, contactText, deflectionLimitText, fittingsText, freeTopText, loadPathText, needsLook, notCheckedText, pieceName, pressedText, pullText, runnerText, sectionText, bearingText, stabilityLines, unsupportedText, unsureText, wallLoadText, type Translate } from '../../services/contactText'
import { hardwareById, hardwareName } from '../../data/hardware'
import { partRefs } from '../../utils/partRef'
import type { Assembly, Board } from '../../types/furniture'
import { assemblyCounts } from '../../utils/activeParts'
import { adviceFor, answerText, BALANCE_SLACK_N, kgText, loadChain, problemPlaces, stabilityCounts, staticAnswer, staticCounts, STATUS_RANK, type Advice, type ChainLink, type ProblemPlace, type StaticAnswer, type StaticCounts } from '../../utils/staticLevels'
import { lineText, wallFixingLines } from '../../utils/assemblyInstructions'
import { formatPlain } from '../../utils/units'
import { uiLang } from '../../utils/localName'
import { saidText } from '../../utils/saidText'

/**
 * A rating in the palette's colours (utils/stateColors, decision 0181): no support does not hold, so it is critical;
 * an ok part is grey, never green (an "ok" is no proof, decision 0082); not checked is the slate of a check not made.
 */
const RATING_STATE: Record<StaticStatus, UiState> = { critical: 'critical', unsupported: 'critical', warning: 'warning', ok: 'ok', notChecked: 'notChecked' }

/**
 * A contact report in the palette's colours: a real problem is critical; a capacity not proven or a class the model
 * cannot tell is not known; a part that moves on purpose and a harmless contact are no state (plain text).
 */
const CONTACT_STATE: Record<ContactClass, UiState | null> = { problem: 'critical', unproven: 'unknown', unknown: 'unknown', movable: null, harmless: null }

/** The counters' states: no support and a broken load path do not hold; unsure is not known (never the warning's amber) */
const CHIP_STATE: Record<Exclude<Chip, 'contacts'>, UiState> = {
  critical: 'critical', unsupported: 'critical', warning: 'warning', ok: 'ok', notChecked: 'notChecked', unsure: 'unknown', pathBroken: 'critical'
}
/** A counter's text: what fails loud, the rest soft; none counted plain */
const chipClass = (s: UiState | null): string => (!s || s === 'ok' ? 'text-chrome-secondary' : s === 'critical' ? `${STATE_CLASSES.critical.soft} font-semibold` : STATE_CLASSES[s].soft)

/** The answer's colour: it fails, it is not sure, a part is near its limit, or its parts hold as far as computed */
const VERDICT_CLASS: Record<StaticAnswer['verdict'], string> = {
  fails: `${STATE_CLASSES.critical.soft} font-semibold`, unsure: STATE_CLASSES.unknown.soft, warnings: STATE_CLASSES.warning.soft, partsHold: 'text-chrome-text', none: 'text-chrome-muted'
}

/** The places to look at (level 2) in their state's colours */
const PLACE_STATE: Record<ProblemPlace['kind'], UiState> = {
  critical: 'critical', unsupported: 'critical', pathBroken: 'critical', jointAir: 'warning', contact: 'critical', notChecked: 'notChecked', unsure: 'unknown'
}

/** The class of a line in a state, or the plain text's when it says no state */
const stateText = (s: UiState | null, plain = 'text-chrome-secondary'): string => (s ? STATE_CLASSES[s].soft : plain)

/** One line said under a part, with the state it says (null: none) */
interface Note { state: UiState | null; el: ReactElement }
type DataAttrs = { [k: `data-${string}`]: string }

interface SummaryRow {
  board: Board
  assembly: Assembly
  r: BoardStatic
}

/**
 * The table's columns, in order: the part, what it says (its rating, its highest utilisation), then the numbers. The
 * widths are set (a fixed table layout), so the table fits its dialog: a long name or group is cut with the whole on
 * hover, never the rating off the right edge; a header of two words may take two lines.
 */
const COLUMNS = [
  { key: 'part', head: 'sim.colPart', width: '', align: 'text-left' },
  { key: 'rating', head: 'sim.colRating', width: 'w-[7rem]', align: 'text-left' },
  { key: 'utilisation', head: 'sim.colUtilisation', width: 'w-[6rem]', align: 'text-right' },
  { key: 'group', head: 'sim.colGroup', width: 'w-[7rem]', align: 'text-left' },
  { key: 'load', head: 'sim.colLoad', width: 'w-[4.5rem]', align: 'text-right' },
  { key: 'span', head: 'sim.colSpan', width: 'w-[6rem]', align: 'text-right' },
  { key: 'location', head: 'sim.colLocation', width: 'w-[6.5rem]', align: 'text-right' },
  { key: 'deflection', head: 'sim.colDeflection', width: 'w-[6rem]', align: 'text-right' },
  { key: 'thickness', head: 'sim.colMinThickness', width: 'w-[6.5rem]', align: 'text-right' }
] as const

/** The counters of level 1, which act as filters: by rating, then apart from it */
type Chip = 'critical' | 'unsupported' | 'warning' | 'ok' | 'notChecked' | 'unsure' | 'pathBroken' | 'contacts'
const RATING_CHIPS: Chip[] = ['critical', 'unsupported', 'warning', 'ok']
const APART_CHIPS: Chip[] = ['notChecked', 'unsure', 'pathBroken', 'contacts']

/**
 * The statics view in three levels (backlog "A statics view in three levels", S30, S31; the words of each level
 * from utils/staticLevels, read from the one simulation):
 *  1 does the piece hold: one sentence, the count by rating with what is unsure and not checked apart (each a
 *    filter), and every part in a table;
 *  2 where the load path breaks: for the part chosen, the chain of parts its load goes through down to the floor,
 *    or to where it ends, highlighted on the model (components/overlays/StaticOverlay3D), and the other places;
 *  3 why at this part and what to do: its numbers, where it hands its load, its contacts and what to do.
 * A row selects its part, frames the camera on it and keeps the view open, docked beside the model. Breadcrumbs
 * lead between the levels; Esc goes back one, from level 1 it closes.
 */
export function StaticSummaryPanel() {
  const showStaticSummary = useUIStore((s) => s.showStaticSummary)
  return showStaticSummary ? <StaticView /> : null
}

function StaticView() {
  // worked out in the background (store/useCheckRuns, decision 0260): the last run is shown, said as computing, until the next is there
  const { t } = useTranslation()
  const run = useStatics()
  if (!run.result) {
    const close = (): void => useUIStore.getState().setShowStaticSummary(false)
    return (
      <Dialog title={t('sim.summaryTitle')} onClose={close} size="sm" footer={<Button onClick={close}>{t('ui.close')}</Button>}>
        <p data-testid="static-summary-pending" role="status" className={`text-xs text-chrome-muted ${run.error ? '' : COMPUTING_DOT}`}>
          {run.error ? t('layout.hud.staticsFailed', { why: run.error }) : t('layout.hud.staticsPending')}
        </p>
      </Dialog>
    )
  }
  return <StaticViewOf sim={run.result} computing={run.computing} />
}

function StaticViewOf({ sim, computing }: { sim: StaticSimulation; computing: boolean }) {
  const focus = useUIStore((s) => s.staticFocus)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const deep = focus.level > 1 && !!focus.boardId && sim.results.has(focus.boardId)

  // Esc goes back one level; from the first one the global Esc closes the view (useKeyboard, closeTopModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || useStaticStore.getState().placingLoad) return
      const ui = useUIStore.getState()
      if (topModal(ui) !== 'showStaticSummary' || ui.staticFocus.level === 1) return
      e.preventDefault()
      ui.setStaticFocus((ui.staticFocus.level - 1) as StaticLevel, ui.staticFocus.boardId)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // a part that is gone (deleted, unticked) leaves its level: the view is back at the summary
  useEffect(() => {
    if (!deep && focus.level > 1) useUIStore.getState().setStaticFocus(1)
  }, [deep, focus.level])

  // docked beside the model, the view follows a part picked there
  useEffect(() => {
    if (!deep || selected.length !== 1 || selected[0] === focus.boardId || !sim.results.has(selected[0])) return
    useUIStore.getState().setStaticFocus(focus.level, selected[0])
  }, [selected]) // eslint-disable-line react-hooks/exhaustive-deps

  return deep ? <FocusPanel sim={sim} level={focus.level as 2 | 3} boardId={focus.boardId!} computing={computing} /> : <SummaryDialog sim={sim} computing={computing} />
}

/** Chooses a part on a level: selected, the colours on, the camera framed on it, the view kept open */
function goTo(boardId: string, level: StaticLevel): void {
  const ui = useUIStore.getState()
  const assembly = useProjectStore.getState().project.assemblies.find((a) => a.boards.some((b) => b.id === boardId))
  if (assembly) ui.selectBoard(assembly.id, boardId)
  if (!ui.showStaticOverlay) ui.toggleStaticOverlay()
  ui.setStaticFocus(level, boardId)
  ui.frameParts([boardId])
}

/** A part as the app names it — its label, then its name in the window's language with its marks (spec 13) — as
 *  components/ui/PartName shows it */
function PartLabelName({ label, board, labelClassName }: { label: string | undefined; board: Board; labelClassName: string }) {
  return (
    <>
      {label && <span className={`font-mono ${labelClassName}`} data-testid="part-name-label">{label}</span>}
      {label ? ' ' : ''}<ShownText kind="board" owner={board} path="name" />
    </>
  )
}

/** The words shared by the levels: notes under a part, in the same sentences as before (services/contactText) */
function useStaticWords(sim: StaticSimulation) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const customHardware = useProjectStore((s) => s.project.customHardware)
  const labels = usePartLabels()
  // a fitting named in a note, by its name in the language (data/hardware)
  const hardwareOf = (id: string): string => { const item = hardwareById(id, customHardware); return item ? hardwareName(item, lang) : id }
  // a part named in a note, by its label as everywhere, label and name in the window's language (utils/partRef)
  const tx = useTexts()
  const titles = useMemo(() => new Map([...partRefs(assemblies, tx).values()].map((r) => [r.id, r.title])), [assemblies, tx])
  const boards = useMemo(() => new Map(assemblies.flatMap((a) => a.boards.map((b) => [b.id, { board: b, assembly: a }] as const))), [assemblies])
  const tr: Translate = (key, params) => t(key, params ?? {})
  const title = (id: string): string => titles.get(id) ?? id
  const mmText = (v: number): string => formatPlain(v, lang)
  const contactsOf = useMemo(() => {
    const map = new Map<string, StaticContact[]>()
    for (const c of sim.contacts) map.set(c.a, [...(map.get(c.a) ?? []), c])
    return map
  }, [sim.contacts])
  /**
   * Everything said under a part, as the table and level 3 show it, one line each with the state it says (the palette's
   * colour; null: no state, plain text): its contacts, air and joints across air, the shelf pins' and wall fixings' load,
   * why it is not checked or has no support, a broken load path, its runner pair, what makes its numbers unsure, the pull
   * in its joints. The sentences are services/contactText's, the same as in the AI context.
   */
  const noteList = (r: BoardStatic): Note[] => {
    const out: Note[] = []
    const add = (key: string, state: UiState | null, plain: string, testId: string, text: ReactNode, data: DataAttrs = {}): void => {
      out.push({ state, el: <div key={key} className={stateText(state, plain)} data-testid={testId} {...data}>{text}</div> })
    }
    // the contacts that are no proven support (services/static-sim StaticContact): one report per contact, with both
    // parts, under the part that needs it (StaticContact.a); what it means, why, and what to do. The app changes nothing itself.
    ;(contactsOf.get(r.boardId) ?? []).forEach((c, i) => {
      const { line, advice } = contactText(c, tr, title)
      add(`c${i}`, CONTACT_STATE[c.class], c.class === 'harmless' ? 'text-chrome-muted' : 'text-chrome-secondary', 'static-contact', <>{line}{advice && ` ${advice}`}</>, { 'data-class': c.class })
    })
    // why a support does not count (services/static-sim SupportAir): a joint across air is a mistake to look at (the
    // warning, as on its 3D label: close the gap or enter the hardware that bridges it); air at a contact is no support
    // (plain: the rating already follows from it); a shelf on pins whose end play no range explains: not known until it is entered
    const air = r.air ?? []
    air.filter((a) => a.kind === 'joint').forEach((a, i) => {
      add(`j${i}`, 'warning', '', 'static-joint-air', t('sim.jointAir', { type: t(`joints.${a.jointType}`), mm: mmText(a.mm), part: title(a.by) }))
    })
    const atContacts = new Map<number, string[]>()
    for (const a of air) if (a.kind !== 'joint' && !a.pins) atContacts.set(a.mm, [...(atContacts.get(a.mm) ?? []), title(a.by)])
    for (const [mm, parts] of atContacts) add(`a${mm}`, null, 'text-chrome-muted', 'static-air', t('sim.airNote', { mm: mmText(mm), parts: parts.join(', ') }))
    const pins = new Map<number, string[]>()
    for (const a of air) if (a.pins) pins.set(a.mm, [...(pins.get(a.mm) ?? []), title(a.by)])
    for (const [mm, parts] of pins) add(`p${mm}`, 'unknown', '', 'static-air', t('sim.airPins', { mm: mmText(mm), parts: parts.join(', ') }))
    if (r.pinLoad) {
      add('pl', r.pinLoad.kg > r.pinLoad.capacityKg ? 'critical' : null, 'text-chrome-muted', 'static-pin-load', t('sim.pinLoadNote', { kg: mmText(r.pinLoad.kg), cap: mmText(r.pinLoad.capacityKg) }))
    }
    if (r.notChecked) add('nc', 'notChecked', '', 'static-not-checked', notCheckedText(r, tr, mmText))
    // an appliance placeholder: not rated itself, asked whether its supports hold it (decision 0411)
    if (r.appliance && r.status !== 'unsupported') add('ap', null, 'text-chrome-muted', 'static-appliance', t('sim.applianceNote'))
    // a standing part nothing holds at its top, computed as a free post (decision 0471)
    const free = freeTopText(r, tr)
    if (free) add('ft', null, 'text-chrome-secondary', 'static-free-top', free)
    // why it has no support, and where a load ends with the chain to it (decision 0164): the rating says the state
    if (r.unsupported && r.status === 'unsupported') add('us', null, 'text-chrome-secondary', 'static-unsupported-why', unsupportedText(r, tr, title), { 'data-why': r.unsupported })
    // its load does not reach the floor: it fails (utils/staticLevels staticAnswer), so critical
    if (r.loadPath) add('lp', 'critical', '', 'static-load-path', loadPathText(r, tr, title))
    // a part nothing holds, with fittings the statics reads no connection from: the joint they make is not known
    if (r.fittingsNotRead) add('fn', 'unknown', '', 'static-fittings-not-read', fittingsText(r, tr, hardwareOf))
    // what its wall fixings carry (decision 0091): more than they hold is critical, no capacity entered is not known
    if (r.wallLoad) {
      const cap = r.wallLoad.capacityKg
      add('wl', cap === undefined ? 'unknown' : r.wallLoad.kg > cap ? 'critical' : null, 'text-chrome-muted', 'static-wall-load', wallLoadText(r, tr, mmText))
    }
    // what its runner pair carries (decision 0121), as its wall fixings
    if (r.runner) {
      const cap = r.runner.capacityKg
      add('rn', cap === undefined ? 'unknown' : (r.runner.kg ?? 0) > cap ? 'critical' : null, 'text-chrome-muted', 'static-runner', runnerText(r, tr, title, mmText))
    }
    // a reason to doubt its numbers (services/static-sim BoardStatic.unsure): not known
    ;(r.unsure ?? []).forEach((u, i) => add(`u${i}`, 'unknown', '', 'static-unsure', unsureText(u, tr, title, mmText), { 'data-reason': u.reason }))
    ;(r.pulls ?? []).forEach((p, i) => add(`pu${i}`, null, 'text-chrome-secondary', 'static-pull', pullText(p, tr, title, mmText)))
    // computed with other parts as one section, joined along its length (decision 0305): what it assumes
    if (r.section) add('se', null, 'text-chrome-muted', 'static-section', sectionText(r, tr, title))
    // lies on the parts below over its whole face: pressed, not bent (decision 0306); a pressure not checked is not known
    if (r.bearing && r.status !== 'notChecked') add('be', r.bearing.strength ? null : 'unknown', 'text-chrome-muted', 'static-bearing', bearingText(r, tr, title))
    // a standing part presses it across its plane, and that bearing governs its rating (decision 0412)
    const pressed = pressedText(r, tr, title)
    if (pressed) add('pr', null, 'text-chrome-muted', 'static-pressed', pressed)
    return out
  }
  const notes = (r: BoardStatic): ReactNode => noteList(r).map((n) => n.el)
  const statusText = (s: StaticStatus): string =>
    s === 'unsupported' ? t('sim.unsupportedShort') : s === 'notChecked' ? t('sim.notChecked') : t(`sim.${s}`)
  // a rating as a chip in its state's colour; "no support" short, its whole sentence on hover
  const badge = (s: StaticStatus | null) => s && (
    <span className={`inline-block max-w-full truncate px-1.5 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap align-middle ${STATE_CLASSES[RATING_STATE[s]].bg} ${STATE_CLASSES[RATING_STATE[s]].soft}`}
      data-status={s} title={s === 'unsupported' ? t('sim.unsupported') : undefined}>{statusText(s)}</span>
  )
  // a part by its label and its name in the window's language, with the name's marks (spec 13)
  const part = (id: string, className = '') => {
    const b = boards.get(id)
    return b ? <PartLabelName label={labels.get(id)} board={b.board} labelClassName={`text-chrome-muted font-normal ${className}`} /> : <span>{id}</span>
  }
  /** Where a part hands its load: a part, the floor, or a wall fixing (decision 0091), pushing or pulling */
  const toText = (x: ChainLink['to'][number]): string => {
    const kg = mmText(Math.abs(x.kg))
    if (x.wall) return t(x.kg >= 0 ? 'sim.level.path.toWall' : 'sim.level.path.pullWall', { kg })
    if (x.id === null) return t(x.kg >= 0 ? 'sim.level.path.toFloor' : 'sim.level.path.pullFloor', { kg })
    return t(x.kg >= 0 ? 'sim.level.path.toPart' : 'sim.level.path.pullPart', { kg, part: title(x.id) })
  }
  return { t, lang, tr, tx, title, mmText, contactsOf, noteList, notes, statusText, badge, part, boards, toText }
}
type Words = ReturnType<typeof useStaticWords>

/**
 * The breadcrumbs between the levels. A level beyond the first needs a part, so a crumb shows once it can be reached:
 * at level 1 only "1 Hält es?" (not two crumbs greyed out like a locked wizard), all three once a part is chosen.
 */
function Crumbs({ level, boardId, w }: { level: StaticLevel; boardId: string | null; w: Words }) {
  const items: { n: StaticLevel; text: string }[] = [
    { n: 1, text: w.t('sim.level.crumb1') }, { n: 2, text: w.t('sim.level.crumb2') }, { n: 3, text: w.t('sim.level.crumb3') }
  ].filter((c) => c.n === 1 || !!boardId) as { n: StaticLevel; text: string }[]
  return (
    <nav aria-label={w.t('sim.level.crumbs')} className="flex items-center gap-1 text-[11px]" data-testid="static-crumbs">
      {items.map((c, i) => (
        <span key={c.n} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden="true" className="text-chrome-hint">›</span>}
          <button
            type="button"
            data-testid={`static-crumb-${c.n}`}
            aria-current={c.n === level ? 'step' : undefined}
            disabled={c.n === level}
            onClick={() => useUIStore.getState().setStaticFocus(c.n, boardId)}
            className={`rounded px-1 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-action ${c.n === level ? 'font-semibold text-chrome-text' : 'text-chrome-secondary hover:text-chrome-text hover:bg-chrome-hover'}`}
          >
            {c.n} {c.text}
          </button>
        </span>
      ))}
    </nav>
  )
}

/** Level 1: does the piece hold? The answer, the counters as filters, every part in a table. */
function SummaryDialog({ sim, computing }: { sim: StaticSimulation; computing: boolean }) {
  const w = useStaticWords(sim)
  const { t, lang, tr, tx } = w
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const labels = usePartLabels()
  const setShowStaticSummary = useUIStore((s) => s.setShowStaticSummary)
  const payloadKg = useUIStore((s) => s.staticLoadKg)
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [chip, setChip] = useState<Chip | null>(null)
  // "Annahmen und Grenzen": closed by default; the stability's line opens it at its block
  const [assumptionsOpen, setAssumptionsOpen] = useState(false)
  const stabilityRef = useRef<HTMLDivElement>(null)
  // whose notes are open under their row: closed by default; "all notes" opens them all, also those of a part that gets
  // notes after the next run; a row's count turns its own against that
  const [allNotes, setAllNotes] = useState(false)
  const [turned, setTurned] = useState<ReadonlySet<string>>(() => new Set())

  const rows = useMemo<SummaryRow[]>(() => {
    const out: SummaryRow[] = []
    for (const assembly of assemblies) {
      if (!assemblyCounts(assembly)) continue
      for (const board of assembly.boards) {
        const r = sim.results.get(board.id)
        if (r) out.push({ board, assembly, r })
      }
    }
    return out.sort((a, b) => STATUS_RANK[a.r.status] - STATUS_RANK[b.r.status] || b.r.uMax - a.r.uMax)
  }, [assemblies, sim])

  const counts: StaticCounts = useMemo(() => staticCounts(sim), [sim])
  const stab = useMemo(() => stabilityCounts(sim), [sim])
  // the one format of a weight, the same as in the answer (utils/staticLevels kgText)
  const kgOfN = (N: number): string => kgText(N / GRAVITY, lang)
  const lost = sim.balance.droppedN + sim.balance.stuckN
  const balanceUnsure = lost > BALANCE_SLACK_N
  // a piece that tips is critical, one that is marginal or not sure is not known (never "stands")
  const stabState: UiState | null = stab.tips ? 'critical' : stab.unsure ? 'unknown' : null
  const showStability = (): void => {
    setAssumptionsOpen(true)
    requestAnimationFrame(() => stabilityRef.current?.scrollIntoView({ block: 'nearest' }))
  }

  const close = (): void => setShowStaticSummary(false)
  const num = (v: number, digits = 1): string => formatPlain(v, lang, { digits, minDigits: digits })
  // an appliance placeholder is not rated itself (decision 0411): no utilisation, no place
  const rated = (r: BoardStatic): boolean => r.status !== 'unsupported' && r.status !== 'notChecked' && !r.appliance
  // Where it is used most, on the board's face from its min corner: x / z on a lying
  // board (left, back), along / height on a standing one
  const location = (r: BoardStatic): string => {
    const [a, b] = r.field.axes
    return t('sim.location', { a: `${a} ${Math.round(r.maxLocal.a)}`, b: `${b} ${Math.round(r.maxLocal.b)}` })
  }
  const looks = (row: SummaryRow): boolean => (w.contactsOf.get(row.board.id) ?? []).some(needsLook)
  const inChip = (row: SummaryRow, c: Chip): boolean => {
    const r = row.r
    if (c === 'unsure') return !!r.unsure
    if (c === 'pathBroken') return !!r.loadPath
    if (c === 'contacts') return looks(row)
    return r.status === c
  }

  // "only problems" shows every state that is not a clean ok: also not checked (hung on a wall) and unsure
  // and every board whose load does not reach the floor, apart from its own rating (BoardStatic.loadPath)
  const issues = onlyIssues ? rows.filter((row) => row.r.status !== 'ok' || jointAir(row.r) !== null || !!row.r.unsure || !!row.r.loadPath || looks(row)) : rows
  const displayed = chip ? issues.filter((row) => inChip(row, chip)) : issues
  // what is said under each part (its notes)
  const notesOf = new Map(displayed.map((row) => [row.board.id, w.noteList(row.r)]))
  const notesOpen = (id: string): boolean => allNotes !== turned.has(id)
  const toggleNotes = (id: string): void => setTurned((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next })
  const verdict = staticAnswer(sim).verdict
  /**
   * What the answer rests on and what the check does not look at, the sections of "Annahmen und Grenzen": the payload in
   * use, what is not checked, the load balance (the self-check of the whole run, services/static-sim StaticBalance) and
   * whether each free-standing piece tips (utils/stability, decision 0092; the words: services/contactText stabilityLines).
   * Each in its state's colour; behind the disclosure, never gone (they were 390 px of paragraphs before the table).
   */
  const assumptions = [
    <div key="payload" data-testid="static-payload" className="px-4 py-2 text-chrome-secondary">{t('sim.payloadNote', { kg: payloadKg })}</div>,
    <div key="limits" data-testid="static-limits" className={`border-t border-chrome-border/60 px-4 py-2 ${STATE_CLASSES.notChecked.soft}`}>{t('sim.limits')}</div>,
    <div key="balance" data-testid="static-balance" className={`border-t border-chrome-border/60 px-4 py-2 ${balanceUnsure ? STATE_CLASSES.unknown.soft : 'text-chrome-secondary'}`}>
      {balanceUnsure
        ? t('sim.balanceUnsure', { lost: kgOfN(lost), total: kgOfN(sim.balance.inN), loop: kgOfN(sim.balance.droppedN), stuck: kgOfN(sim.balance.stuckN) })
        : t('sim.balanceOk', { total: kgOfN(sim.balance.inN) })}
      {sim.balance.unknownWeight > 0 && (
        <span className={STATE_CLASSES.unknown.soft} data-testid="static-unknown-weight"> {t('sim.balanceUnknownWeight', { count: sim.balance.unknownWeight })}</span>
      )}
    </div>,
    <div key="stability" ref={stabilityRef} data-testid="static-stability" data-state={stab.tips ? 'tips' : stab.unsure ? 'unsure' : 'stands'}
      className={`border-t border-chrome-border/60 px-4 py-2 ${stateText(stabState)}`}>
      <div className="font-semibold">{t('sim.stability.title')}</div>
      {stabilityLines(sim.stability, tr, (ids) => pieceName(ids, w.title), w.title,
        (v, d = 0) => formatPlain(v, lang, { digits: d, minDigits: d })).map((line, i) => <div key={i}>{line}</div>)}
    </div>
  ]
  const chipText = (c: Chip): string => c === 'notChecked' ? t('sim.countNotChecked', { count: counts.notChecked })
    : c === 'unsure' ? t('sim.countUnsure', { count: counts.unsure })
      : c === 'pathBroken' ? t('sim.countPathBroken', { count: counts.pathBroken })
        : c === 'contacts' ? t('sim.countUnproven', { count: sim.unprovenCount, list: contactCountList(sim, tr) })
          : t(`sim.level.chip.${c}`, { count: counts[c] })
  const chipCount = (c: Chip): number => (c === 'contacts' ? sim.unprovenCount : counts[c])
  // a count in its state's colour with its dot (utils/stateColors); none counted, or ok, is plain
  const chipState = (c: Chip): UiState | null => {
    if (!chipCount(c)) return null
    if (c !== 'contacts') return CHIP_STATE[c]
    return sim.contactCounts.problem ? 'critical' : sim.contactCounts.unproven || sim.contactCounts.unknown ? 'unknown' : null
  }
  const chipButton = (c: Chip) => (
    <button
      key={c}
      type="button"
      data-testid={`static-chip-${c}`}
      aria-pressed={chip === c}
      onClick={() => setChip(chip === c ? null : c)}
      title={t('sim.level.chipFilter')}
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 tabular-nums transition-colors ${chip === c ? 'ring-1 ring-action bg-action/15' : 'hover:bg-chrome-hover'} ${chipClass(chipState(c))}`}
    >
      {chipState(c) && chipState(c) !== 'ok' && <span aria-hidden="true" data-testid="static-chip-dot" className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATE_CLASSES[chipState(c)!].dot}`} />}
      {chipText(c)}
    </button>
  )

  return (
    <Dialog
      title={t('sim.summaryTitle')}
      titleId="static-summary-title"
      onClose={close}
      size="xl" tall
      bodyClassName="flex flex-col"
      headerExtra={<>
        <Crumbs level={1} boardId={null} w={w} />
        {computing && <span data-testid="static-summary-computing" className={`text-xs text-chrome-muted ${COMPUTING_DOT}`}>{t('layout.hud.staticsPending')}</span>}
        <label className="flex items-center gap-1.5 text-xs text-chrome-secondary cursor-pointer" title={t('sim.notesAllHint')}>
          <input type="checkbox" data-testid="static-notes-all" checked={allNotes}
            onChange={(e) => { setAllNotes(e.target.checked); setTurned(new Set()) }} className={CHECK_CLASS} />
          {t('sim.notesAll')}
        </label>
        <label className="flex items-center gap-1.5 text-xs text-chrome-secondary cursor-pointer">
          <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} className={CHECK_CLASS} />
          {t('sim.onlyIssues')}
        </label>
      </>}
      footer={<>
        <span className="mr-auto text-[11px] text-chrome-muted">{t('sim.level.rowHint')}</span>
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      {/* Level 1: the answer, and the counters (by rating; unsure and not checked apart), each a filter */}
      <div className="px-4 py-2 border-b border-chrome-border shrink-0">
        <p data-testid="static-answer" data-verdict={verdict}
          className={`text-sm ${VERDICT_CLASS[verdict]}`}>
          {answerText(sim, tr, lang)}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs" data-testid="static-counts">
          {RATING_CHIPS.map(chipButton)}
          {APART_CHIPS.some((c) => (c === 'contacts' ? sim.unprovenCount : counts[c]) > 0) && <span aria-hidden="true" className="mx-1 text-chrome-hint">|</span>}
          {APART_CHIPS.filter((c) => (c === 'contacts' ? sim.unprovenCount : counts[c]) > 0).map(chipButton)}
        </div>
      </div>

      {/* What the answer rests on and what is not checked: one disclosure, closed, its count and what in it is unsure on its
          head. A piece that tips or is not sure is one line above it (the answer's "see below"), which opens it there. */}
      <div className="shrink-0 border-b border-chrome-border">
        {stabState && (
          <button
            type="button"
            data-testid="static-stability-line"
            data-state={stab.tips ? 'tips' : 'unsure'}
            onClick={showStability}
            className={`flex w-full items-center gap-2 px-4 py-1.5 text-left text-xs outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action ${STATE_CLASSES[stabState].soft}`}
          >
            <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATE_CLASSES[stabState].dot}`} />
            <span>{stab.tips ? t('sim.assumptions.stabilityTips', { count: stab.tips }) : t('sim.assumptions.stabilityUnsure', { count: stab.unsure })}</span>
            <span className="text-chrome-secondary underline decoration-dotted underline-offset-2">{t('sim.assumptions.show')}</span>
          </button>
        )}
        <button
          type="button"
          data-testid="static-assumptions-toggle"
          aria-expanded={assumptionsOpen}
          aria-controls="static-assumptions"
          title={t('sim.assumptions.hint')}
          onClick={() => setAssumptionsOpen(!assumptionsOpen)}
          className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-1.5 text-left text-xs text-chrome-secondary outline-none hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-action"
        >
          <svg viewBox="0 0 16 16" className={`h-3 w-3 shrink-0 transition-transform ${assumptionsOpen ? 'rotate-90' : ''}`} aria-hidden="true">
            <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="font-medium text-chrome-text">{t('sim.assumptions.title', { count: assumptions.length })}</span>
          {balanceUnsure && (
            <span className={`inline-flex items-center gap-1 ${STATE_CLASSES.unknown.soft}`} data-testid="static-assumptions-unsure">
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_CLASSES.unknown.dot}`} />{t('sim.assumptions.balanceUnsure')}
            </span>
          )}
          {sim.balance.unknownWeight > 0 && (
            <span className={`inline-flex items-center gap-1 ${STATE_CLASSES.unknown.soft}`}>
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_CLASSES.unknown.dot}`} />{t('sim.assumptions.weightUnknown', { count: sim.balance.unknownWeight })}
            </span>
          )}
        </button>
        <div id="static-assumptions" data-testid="static-assumptions" hidden={!assumptionsOpen}
          className="max-h-[30vh] overflow-y-auto border-t border-chrome-border/60 text-xs">
          {assumptions}
        </div>
      </div>
      {sim.duplicateIds.length > 0 && (
        <div data-testid="static-duplicate-ids" className={`px-4 py-2 border-b border-chrome-border text-xs shrink-0 ${STATE_CLASSES.unknown.soft}`}>
          {t('sim.duplicateIds', { ids: sim.duplicateIds.join(', ') })}
        </div>
      )}

      {/* Table: a fixed layout, so it fits the dialog; a long name is cut (whole on hover), never the rating */}
      <div className="min-h-0 flex-1 overflow-auto" data-testid="static-table-wrap">
        {displayed.length === 0 ? (
          <div className="p-8 text-center text-sm text-chrome-muted">
            {/* no single board stands out, but the balance is unsure: never a plain "no problems" next to it */}
            {onlyIssues || chip ? (balanceUnsure ? t('sim.noIssuesButBalance') : t('sim.noIssues')) : t('sim.noBoards')}
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-xs" data-testid="static-table">
            <colgroup>{COLUMNS.map((c) => <col key={c.key} className={c.width} />)}</colgroup>
            <thead className="sticky top-0 z-10 bg-chrome-deep text-chrome-muted">
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.key} data-col={c.key} className={`border-b border-chrome-border bg-chrome-deep px-2 py-1.5 align-bottom font-medium leading-tight ${c.align}`}>{t(c.head)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayed.map((row) => {
                const { r } = row
                const id = row.board.id
                const spans = rated(r) && r.allowableDeflectionMm > 0
                // calm: a part that is fine and says nothing stays grey
                const quiet = r.status === 'ok' && !r.unsure && !r.loadPath && !jointAir(r) && !looks(row)
                const notes = notesOf.get(id) ?? []
                const open = notes.length > 0 && notesOpen(id)
                const worst = notes.reduce<UiState | null>((m, n) => (n.state && (!m || STATE_RANK[n.state] < STATE_RANK[m]) ? n.state : m), null)
                const notesLabel = open ? t('sim.notesHide') : t('sim.notesShow', { count: notes.length })
                // the row and its notes read as one: the line between them only below the notes
                const td = `px-2 py-1 truncate ${open ? '' : 'border-b border-chrome-border/60'}`
                const span = spans && r.spanMm > 0 ? `${Math.round(r.spanMm)}${r.cantilever ? ` (${t('sim.cantilever')})` : ''}` : '—'
                const minThickness = rated(r) && r.status !== 'ok' && r.minThicknessMm !== null
                  ? (Number.isFinite(r.minThicknessMm) ? String(r.minThicknessMm) : t('sim.thickerNoHelp')) : null
                return (
                  <Fragment key={id}>
                    <tr
                      tabIndex={0}
                      title={t('sim.selectHint')}
                      onClick={() => goTo(id, 2)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) goTo(id, 2) }}
                      data-testid="static-row"
                      data-board-id={id}
                      className={`cursor-pointer hover:bg-chrome-hover focus:bg-chrome-hover outline-none ${quiet ? 'text-chrome-muted' : ''}`}
                    >
                      <td className={`${td} font-medium`}>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="min-w-0 flex-1 truncate" title={w.title(id)}>
                            <PartLabelName label={labels.get(id)} board={row.board} labelClassName="text-chrome-muted font-normal" />
                          </span>
                          {notes.length > 0 && (
                            <button
                              type="button"
                              data-testid="static-notes-toggle"
                              aria-expanded={open}
                              aria-controls={`static-notes-${id}`}
                              aria-label={notesLabel}
                              title={notesLabel}
                              onClick={(e) => { e.stopPropagation(); toggleNotes(id) }}
                              className="inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-[11px] font-normal text-chrome-secondary outline-none hover:bg-chrome-surface hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action"
                            >
                              {worst && worst !== 'ok' && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATE_CLASSES[worst].dot}`} />}
                              <span className="tabular-nums">{notes.length}</span>
                              <svg viewBox="0 0 16 16" className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
                                <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className={td}>{w.badge(r.status)}</td>
                      <td className={`${td} text-right tabular-nums font-semibold ${rated(r) && r.uMax >= 1 ? STATE_CLASSES.critical.soft : ''}`}>
                        {rated(r) ? `${shownPercent(r.uMax, r.gammaM)} %` : '—'}
                      </td>
                      <td className={`${td} text-chrome-muted`} title={saidText(tx, 'assembly', row.assembly, 'name')}><ShownText kind="assembly" owner={row.assembly} path="name" /></td>
                      <td className={`${td} text-right tabular-nums`}>{kgOfN(r.totalLoadN)}</td>
                      <td className={`${td} text-right tabular-nums`} title={span}>{span}</td>
                      <td className={`${td} text-right tabular-nums text-chrome-secondary`}>
                        {rated(r) && r.model !== 'none' && r.uMax > 0 ? location(r) : '—'}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>
                        {spans ? `${num(r.deflectionMm, sagDigits(r.deflectionMm, r.allowableDeflectionMm))} / ${num(r.allowableDeflectionMm, sagDigits(r.deflectionMm, r.allowableDeflectionMm))}` : '—'}
                      </td>
                      <td className={`${td} text-right tabular-nums`} title={minThickness ? `${minThickness} / ${num(r.thicknessMm, 0)}` : undefined}>
                        {minThickness ? <span className={`font-semibold ${STATE_CLASSES[RATING_STATE[r.status]].soft}`}>{minThickness}</span> : '—'}
                        <span className="text-chrome-hint"> / {num(r.thicknessMm, 0)}</span>
                      </td>
                    </tr>
                    {/* what is said about the part, the whole width under its row: it can no longer widen a column */}
                    {open && (
                      <tr data-testid="static-row-notes" data-board-id={id} id={`static-notes-${id}`}>
                        <td colSpan={COLUMNS.length} className="border-b border-chrome-border/60 bg-chrome-deep/50 px-3 pb-2 pt-1 text-xs font-normal leading-snug">
                          <div className="space-y-0.5">{notes.map((n) => n.el)}</div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </Dialog>
  )
}

/** Levels 2 and 3, docked beside the model so the highlighted path and the framed part stay in view */
function FocusPanel({ sim, level, boardId, computing }: { sim: StaticSimulation; level: 2 | 3; boardId: string; computing: boolean }) {
  const w = useStaticWords(sim)
  const { t } = w
  const r = sim.results.get(boardId)!
  const close = (): void => useUIStore.getState().setShowStaticSummary(false)
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="static-focus-title"
      data-testid="static-focus"
      data-level={level}
      className="fixed top-9 right-0 bottom-7 z-40 w-[400px] max-w-[95vw] bg-chrome-bg text-chrome-text border-l border-chrome-border shadow-2xl flex flex-col"
    >
      <div className="px-3 py-2 border-b border-chrome-border shrink-0">
        <div className="flex items-center gap-2">
          <h2 id="static-focus-title" className="text-sm font-semibold flex-1">{t('sim.summaryTitle')}</h2>
          {computing && <span data-testid="static-summary-computing" className={`text-xs text-chrome-muted ${COMPUTING_DOT}`}>{t('layout.hud.staticsPending')}</span>}
          <CloseButton onClose={close} />
        </div>
        <Crumbs level={level} boardId={boardId} w={w} />
        <div className="mt-1.5 flex items-center gap-2 text-xs font-medium" data-testid="static-focus-part">
          <span className="flex-1 min-w-0 truncate">{w.part(boardId)}</span>
          {w.badge(r.status)}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 text-xs space-y-3">
        {level === 2 ? <PathLevel sim={sim} boardId={boardId} w={w} /> : <WhyLevel sim={sim} r={r} w={w} />}
      </div>
      <div className="px-3 py-2 border-t border-chrome-border text-[11px] text-chrome-muted shrink-0">{t('sim.level.escHint')}</div>
    </div>
  )
}

/** Level 2: where the load path breaks — the chain down to the floor, and the other places to look at */
function PathLevel({ sim, boardId, w }: { sim: StaticSimulation; boardId: string; w: Words }) {
  const { t, mmText, title } = w
  const chain = useMemo(() => loadChain(sim, boardId), [sim, boardId])
  const places = useMemo(() => problemPlaces(sim).filter((p) => p.id !== boardId), [sim, boardId])
  const SHOWN_PLACES = 12
  return (
    <>
      <p data-testid="static-path-answer" data-reaches={chain.reachesFloor ? 'true' : 'false'}
        className={chain.reachesFloor ? 'text-chrome-secondary' : `${STATE_CLASSES.critical.soft} font-semibold`}>
        {chain.reachesFloor
          ? t(chain.onlyWall ? 'sim.level.path.reachesWall' : 'sim.level.path.reaches', { count: chain.links.length })
          : t('sim.level.path.ends', { parts: chain.endsIn.map(title).join(', ') })}
      </p>
      <ol className="space-y-1" data-testid="static-chain" aria-label={t('sim.level.path.title')}>
        {chain.links.map((l) => (
          <li key={l.id} data-testid="static-chain-link" data-id={l.id} data-depth={l.depth} data-ends={l.ends ? 'true' : 'false'}
            style={{ paddingLeft: `${l.depth * 14}px` }}>
            <button type="button" onClick={() => goTo(l.id, 3)} title={t('sim.level.path.linkHint')}
              className="w-full flex items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-chrome-hover">
              <span className="flex-1 min-w-0 truncate">{w.part(l.id)}</span>
              {w.badge(l.status)}
            </button>
            <div className="pl-3 text-[11px] text-chrome-muted">
              {l.to.map((x, i) => (
                <div key={i} data-testid="static-chain-to" data-to={x.wall ? 'wall' : x.id ?? 'floor'}>{w.toText(x)}</div>
              ))}
              {l.ends && (
                <div className={STATE_CLASSES.critical.soft} data-testid="static-chain-end">
                  {l.status === 'unsupported' ? t('sim.level.path.endNoSupport') : t('sim.level.path.endNowhere')}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <button type="button" data-testid="static-to-level3" onClick={() => useUIStore.getState().setStaticFocus(3, boardId)}
        className="rounded border border-chrome-border px-2 py-1 hover:bg-chrome-hover">
        {t('sim.level.toWhy')} ›
      </button>
      {places.length > 0 && (
        <section>
          <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.places')}</h3>
          <ul className="space-y-0.5">
            {places.slice(0, SHOWN_PLACES).map((p) => (
              <li key={p.id}>
                <button type="button" data-testid="static-place" data-kind={p.kind} onClick={() => goTo(p.id, 2)}
                  className="w-full flex items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-chrome-hover">
                  <span className="flex-1 min-w-0 truncate">{w.part(p.id)}</span>
                  <span className={STATE_CLASSES[PLACE_STATE[p.kind]].soft}>{t(`sim.level.place.${p.kind}`)}</span>
                </button>
              </li>
            ))}
          </ul>
          {places.length > SHOWN_PLACES && <div className="text-chrome-muted">{t('sim.moreNotes', { count: places.length - SHOWN_PLACES })}</div>}
        </section>
      )}
    </>
  )
}

/** Level 3: why at this part, and what to do — its numbers, where its load goes, what is said about it, the advice */
function WhyLevel({ sim, r, w }: { sim: StaticSimulation; r: BoardStatic; w: Words }) {
  const { t, lang, tr, title, mmText } = w
  const kg = (v: number): string => kgText(v, lang)
  const rated = r.status !== 'unsupported' && r.status !== 'notChecked' && !r.appliance
  const to = useMemo(() => loadChain(sim, r.boardId).links[0]?.to ?? [], [sim, r.boardId])
  const contacts = w.contactsOf.get(r.boardId) ?? []
  const numbers: [string, string][] = [
    [t('sim.colLoad'), kg(r.totalLoadN / GRAVITY)],
    [t('sim.level.ownWeight'), kg(r.ownKg)],
    ...(r.payloadKg ? [[t('sim.boardLoad'), kg(r.payloadKg)] as [string, string]] : []),
    ...(r.placedKg ? [[t('sim.placedLoads'), kg(r.placedKg)] as [string, string]] : []),
    ...(rated && r.spanMm > 0 ? [[t('sim.colSpan'), `${Math.round(r.spanMm)}${r.cantilever ? ` (${t('sim.cantilever')})` : ''}`] as [string, string]] : []),
    ...(rated ? [[t('sim.colUtilisation'), `${shownPercent(r.uMax, r.gammaM)} %${r.governing === 'buckling' ? ` (${t('sim.level.buckling')})` : ''}`] as [string, string]] : []),
    ...(rated && r.allowableDeflectionMm > 0 ? [[t('sim.colDeflection'), `${formatPlain(r.deflectionMm, lang, { digits: sagDigits(r.deflectionMm, r.allowableDeflectionMm) })} / ${formatPlain(r.allowableDeflectionMm, lang, { digits: sagDigits(r.deflectionMm, r.allowableDeflectionMm) })}`] as [string, string]] : []),
    ...(rated ? [[t('sim.deflectionLimit'), deflectionLimitText(r, tr)] as [string, string]] : []),
    [t('sim.colMinThickness'), `${r.minThicknessMm === null ? '—' : Number.isFinite(r.minThicknessMm) ? r.minThicknessMm : t('sim.thickerNoHelp')} / ${Math.round(r.thicknessMm)}`]
  ]
  const advice = adviceFor(r, contacts)
  // its wall fixings as entered, in the assembly instruction's words (utils/assemblyInstructions wallFixingLines)
  const board = w.boards.get(r.boardId)?.board
  const fixings = board ? wallFixingLines([board], (k, p) => t(k, p ?? {}), uiLang(lang), w.tx).map((l) => lineText(l, title)) : []
  const adviceText = (a: Advice): string => {
    switch (a.code) {
      case 'thicker': return t('sim.level.advice.thicker', { min: a.min, now: Math.round(a.now) })
      case 'thickerNoHelp': return t('sim.level.advice.thickerNoHelp')
      case 'support': return t('sim.level.advice.support')
      case 'pathEnds': return t('sim.level.advice.pathEnds', { parts: a.parts.map(title).join(', ') })
      case 'closeGap': return t('sim.level.advice.closeGap', { type: t(`joints.${a.jointType}`), mm: mmText(a.mm), part: title(a.by) })
      case 'pins': return t('sim.level.advice.pins', { kg: mmText(a.kg), cap: mmText(a.cap) })
      case 'wall': return t('sim.level.advice.wall', { kg: mmText(a.kg), cap: mmText(a.cap) })
      case 'wallUnknown': return t('sim.level.advice.wallUnknown')
      case 'notChecked': return t('sim.level.advice.notChecked')
      case 'contact': {
        const other = a.contact.a === r.boardId ? a.contact.b : a.contact.a
        return t('sim.level.advice.contact', { part: title(other), advice: contactText(a.contact, tr, title).advice ?? '' })
      }
      case 'nothing': return t('sim.level.advice.nothing')
    }
  }
  return (
    <>
      <section>
        <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.numbers')}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5" data-testid="static-numbers">
          {numbers.map(([k, v]) => <div key={k} className="contents"><dt className="text-chrome-muted">{k}</dt><dd className="font-mono text-right">{v}</dd></div>)}
        </dl>
      </section>
      <section>
        <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.supports')}</h3>
        <div data-testid="static-supports" className="space-y-0.5">
          {to.length === 0 && <div className={STATE_CLASSES.critical.soft}>{t('sim.level.noSupports')}</div>}
          {to.map((x, i) => (
            <div key={i} data-to={x.wall ? 'wall' : x.id ?? 'floor'}>{w.toText(x)}</div>
          ))}
        </div>
        {/* how each support's capacity is known: proven, exceeded, assumed, not known (decision 0162; services/contactText) */}
        {(r.carriedBy?.length ?? 0) > 0 && (
          <ul className="mt-1 space-y-0.5 text-[11px] text-chrome-secondary" data-testid="static-proof" aria-label={t('sim.proof.title')}>
            {(r.carriedBy ?? []).map((c, i) => (
              <li key={i} data-proof={c.proof} className={c.proof === 'exceeded' ? STATE_CLASSES.critical.soft : c.proof === 'unknown' ? STATE_CLASSES.unknown.soft : ''}>
                {carriedByLines({ carriedBy: [c] }, tr, title, mmText)[0]}
              </li>
            ))}
          </ul>
        )}
      </section>
      {/* the part's wall fixings and what they carry (decision 0091): the only way a wall carries anything */}
      {(fixings.length > 0 || r.wallLoad) && (
        <section data-testid="static-wall-fixings">
          <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.wallFixings')}</h3>
          {r.wallLoad && (
            <div className={r.wallLoad.capacityKg !== undefined && r.wallLoad.kg > r.wallLoad.capacityKg ? STATE_CLASSES.critical.soft : r.wallLoad.capacityKg === undefined ? STATE_CLASSES.unknown.soft : ''}
              data-testid="static-wall-fixings-load">{wallLoadText(r, tr, mmText)}</div>
          )}
          <ul className="space-y-0.5 text-chrome-secondary">{fixings.map((f, i) => <li key={i} data-testid="static-wall-fixing">{f}</li>)}</ul>
        </section>
      )}
      <section>
        <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.said')}</h3>
        <div className="space-y-0.5 [&_div]:text-[11px]" data-testid="static-said">{w.notes(r)}</div>
      </section>
      <section>
        <h3 className={`mb-1 ${SECTION_LABEL_CLASS}`}>{t('sim.level.whatToDo')}</h3>
        <ul className="ml-4 list-disc space-y-0.5" data-testid="static-advice">
          {advice.map((a, i) => <li key={i} data-code={a.code} className={a.code === 'nothing' ? 'text-chrome-muted' : ''}>{adviceText(a)}</li>)}
          {advice.length === 0 && <li className="text-chrome-muted" data-code="none">{t('sim.level.advice.none')}</li>}
        </ul>
        <p className="mt-1 text-[11px] text-chrome-muted">{t('sim.limitsShort')}</p>
      </section>
    </>
  )
}

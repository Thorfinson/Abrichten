import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { collectDrillings, type Drilling, type RowsMode } from '../../utils/drillings'
import { rowSettings, useRowFields, type RowFields } from '../../utils/drillingRows'
import { drillingColor, SOURCE_COLOR } from '../../utils/drillingDiagram'
import { faceDrawing } from '../../utils/faceDrawing'
import { faceSideNames } from '../../utils/cutoutText'
import { partTitle } from '../../utils/partLabel'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { Button, FIELD_CLASS, LABEL_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { Icon } from '../layout/Icon'
import { OutputFrame, OutputReleaseMark, useOutputIsDocked } from '../manufacturing/OutputFrame'
import { useOutputWords } from '../manufacturing/outputWords'
import { useLinkedPart } from '../manufacturing/partRowLink'
import { exportFile } from '../../services/exportFile'
import { numberFieldValue } from '../../utils/units'
import { useReleaseMark } from '../release/ReleaseMark'
import type { ReleaseMark as Mark } from '../../utils/releaseText'
import { diagramScale, drilledParts, drillingDescription, drillingDiagramFile, drillingDiagramFileName, drillingDiagramSvg, drillingListCsv, drillingListFileName, drillingListPrintHtml, drillingParts, pairSayOf, partWordOf, type DrillingPart } from '../../utils/drillingDocument'
import { listTextsLines } from '../../utils/cutListDocument'
import { printTextsOf } from '../../utils/textMarks'
import type { Lang } from '../../types/furniture'
import { drillingTree, holeGroupText, partDiagramScale, worstNote, type DrillingTreePart, type HoleGroup } from '../../utils/drillingTree'
import { treeStep } from '../../utils/treeKeys'
import { printHtml } from '../../utils/printHtml'
import { STATE_CLASSES } from '../../utils/stateColors'
import { PartRef, PartRefs } from '../ui/PartRef'
import { StateDot } from './StepLines'
import { Dot, FoldButton, ROW_NUM, ROW_TD, ROW_TH } from './ListParts'
import type { LineSeg } from '../../utils/assemblyInstructions'

const ROWS_MODES: RowsMode[] = ['pins', 'all', 'off']

type Part = DrillingPart

/**
 * The drilling diagram of one part (spec 05), beside its holes: the SVG of utils/drillingDocument (the part as the shop
 * drawing shows it, every drilling numbered as in the list, coloured by its source, its words on hover) at a scale of
 * its own, so it is as large as its place allows; below it the part's size and its sides, and its export as a file —
 * the file a script writes, at the one scale all the list's diagrams share, with the release mark.
 */
function DrillingDiagram({ board, holes, fileScale, describe, fileName, release, t }: { board: Part; holes: Drilling[]; fileScale: number; describe: (d: Drilling) => string; fileName: string; release: Mark; t: (key: string, o?: Record<string, unknown>) => string }) {
  const drawn = faceDrawing(board)
  // X runs from the left side of the drawing: say what that side is in the room ("hinten" on a side panel)
  const sides = faceSideNames(board, t)
  return (
    <figure className="flex shrink-0 flex-col items-center gap-1 rounded border border-chrome-border bg-chrome-deep/60 p-2" data-testid="drilling-diagram" data-part={board.label} aria-label={t('drilling.diagram')}>
      {/* our own SVG, every text in it escaped (utils/drillingDocument) */}
      <div className="leading-none" dangerouslySetInnerHTML={{ __html: drillingDiagramSvg(board, holes, partDiagramScale(board), describe) }} />
      <figcaption className="text-center text-meta leading-tight">
        <div className="font-mono text-chrome-muted">{drawn.width} × {drawn.height}</div>
        {/* X from the left side, Y from the bottom side: both named in the room */}
        <div className="text-chrome-hint" data-testid="boring-sides">← {sides.left} · {sides.right} → · ↓ {sides.bottom}</div>
        <button type="button" className="mt-0.5 text-meta text-chrome-muted underline-offset-2 hover:text-chrome-text hover:underline" data-testid="drilling-diagram-svg"
          aria-label={`${partTitle(board.label, board.shownName)}: ${t('boring.exportSvg')}`}
          onClick={() => void exportFile(drillingDiagramFile(board, holes, fileScale, describe, release), fileName, 'image/svg+xml')}>{t('boring.exportSvg')}</button>
      </figcaption>
    </figure>
  )
}

/**
 * The settings of the 32 mm rows: shown open when rows are drilled or asked for; folded into one line when no rows are
 * drilled (decision 0270), with the note why there are none under it — and into one quiet line without a note while
 * none are to be expected, because no shelf pins are planned or the rows are off ("32 mm rows: none planned · change",
 * decision 0332; the reason is its tooltip). What the situation needs first, the rest when it is wanted. Opened or
 * folded by the person, it stays so while the panel is open; opened, the note stands with the fields.
 */
function RowSettings({ open: initial, summary, quiet, note, children }: { open: boolean; summary: string; quiet?: string; note?: string; children: React.ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(initial)
  const calm = !open && !!quiet
  return (
    <section data-testid="boring-row-settings" data-open={open || undefined} data-quiet={calm || undefined}>
      <div className={`flex flex-wrap items-baseline gap-x-2 ${calm ? 'text-meta text-chrome-muted' : 'text-xs text-chrome-secondary'}`}>
        <span className="text-chrome-muted">{t('boring.rowSettings')}:</span>
        {!open && <span data-testid="boring-row-summary" title={calm ? note : undefined}>{quiet ?? summary}</span>}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="rounded px-1 font-medium text-info underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-action">
          {calm ? '·' : '—'} {open ? t('order.more.close') : t('workshop.change')}
        </button>
      </div>
      {open && <div className="mt-2">{children}</div>}
      {/* why no rows are drilled: with the fields, or under the summary where rows could be expected */}
      {note && !calm && <p className="mt-2 text-xs italic text-chrome-hint" data-testid="boring-empty">{note}</p>}
    </section>
  )
}

/** Words and parts of a line: the parts as chips (components/ui/PartRef), never as names; in the list's language */
function Segments({ body, lang }: { body: readonly LineSeg[]; lang: Lang }) {
  return <>{body.map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <PartRefs key={i} ids={s.parts} lang={lang} />))}</>
}

const TREE_ROW = 'flex items-center gap-1.5 rounded px-1 py-0.5 text-xs cursor-pointer outline-none hover:bg-chrome-surface/60 focus-visible:bg-action/30'
const partKey = (id: string): string => `p:${id}`
const groupKey = (partId: string, key: string): string => `g:${partId}|${key}`

/**
 * The drilling list (spec 05, decision 0332): every drilling of the parts that count, from the joints and their
 * fasteners, the hardware and the 32 mm rows, from one list (utils/drillings collectDrillings) — the same one the shop
 * drawings and the DXF read. On the screen it has three levels (utils/drillingTree): its parts, folded; under a part
 * its holes grouped by what is the same, with what is not drilled and the part's diagram beside them; under a group the
 * coordinates of its holes. A tree for the keyboard (utils/treeKeys). The print and the CSV keep every hole as a row.
 * The list — its parts, holes, notes and legend — is in the outputs' language (outputWords, spec 13), as it prints; the
 * row settings and filters around it in the window's.
 */
export function BoringPanel() {
  const { t } = useTranslation()
  const { lang, t: ot } = useOutputWords()
  const project = useProjectStore((s) => s.project)
  const showBoringPanel = useUIStore((s) => s.showBoringPanel)
  const setShowBoringPanel = useUIStore((s) => s.setShowBoringPanel)
  // the row settings live in one store, so the shop drawings and the DXF drill the same rows (utils/drillingRows)
  const fields = useRowFields()
  // draft or released for cutting (decision 0080): on the screen and in the CSV
  const release = useReleaseMark(showBoringPanel, lang)
  // one part, or all (decision 0270): the list follows
  const [only, setOnly] = useState('')
  // only the parts with a note that asks for attention (what is not drilled, or not fully)
  const [notedOnly, setNotedOnly] = useState(false)
  // what is unfolded: parts and groups, by their keys
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  // docked beside the model (decision 0328): the part chosen there is unfolded, and the frame brings its row into view
  const docked = useOutputIsDocked()
  const linked = useLinkedPart()
  // (only while the list is shown: a part chosen while another output was open is unfolded when this one opens on it)
  useEffect(() => {
    if (showBoringPanel && linked) setOpen((prev) => (prev.has(partKey(linked)) ? prev : new Set(prev).add(partKey(linked))))
  }, [showBoringPanel, linked])
  // one tab stop for the tree in a dialog: the part the keyboard is on, else the first (docked, the frame keeps it)
  const [stop, setStop] = useState<string | null>(null)
  const tree = useRef<HTMLOListElement>(null)

  const settings = useMemo(() => rowSettings(fields), [fields])
  const plan = useMemo(() => (showBoringPanel ? collectDrillings(project, settings) : null), [showBoringPanel, project, settings])
  // the parts and their holes as the print says them, in the list's language (a part's name with its tag or "†")
  const said = useMemo(() => {
    if (!showBoringPanel || !plan) return null
    const tx = printTextsOf(project, lang)
    const pair = pairSayOf(tx)
    const parts: Part[] = drillingParts(project, tx)
    const listed = drillingTree(parts, plan, ot, lang, pair)
    return { parts, listed, pair, tally: tx.tally() }
  }, [showBoringPanel, project, plan, ot, lang])

  if (!showBoringPanel || !plan || !said) return null
  const { parts, listed, pair } = said

  const partWord = partWordOf(parts)
  const holeCount = listed.reduce((n, p) => n + p.holes.length, 0)
  const rowHoles = listed.reduce((n, p) => n + p.holes.filter((d) => d.source.kind === 'row').length, 0)
  const describe = (p: Part) => (d: Drilling): string => drillingDescription(p, d, ot, lang, partWord, pair)
  // what the list says in the other language and what no person read, as its print says it (spec 13)
  const textsLine = listTextsLines(said.tally, ot)

  // the list as CSV and each diagram as SVG: one builder for the window and a script (utils/drillingDocument)
  const handleExport = () => {
    const csv = drillingListCsv(project, plan, { t: ot, lang, release, csvDelimiter: getCsvDelimiter() })
    void exportFile(csv, drillingListFileName(project, { t: ot, release }), 'text/csv;charset=utf-8;')
  }
  // the list as a print, grouped by part, the same a script writes (utils/drillingDocument)
  const handlePrint = () => printHtml(drillingListPrintHtml(project, plan, { t: ot, lang, release }))

  const field = (label: string, key: keyof Omit<RowFields, 'mode' | 'fromHardware'>, min?: number) => (
    <label>
      <span className={LABEL_CLASS}>{label}</span>
      <input type="number" min={min} value={fields[key]} onChange={(e) => fields.set({ [key]: e.target.value } as Partial<RowFields>)}
        aria-invalid={numberFieldValue(fields[key]) === null || undefined}
        className={`${FIELD_CLASS} w-24 text-right`} />
    </label>
  )

  // the parts with holes: the filter's parts, and the one scale of the diagram files (so they are the files a script writes)
  const drilled = drilledParts(parts, plan)
  const fileScale = diagramScale(drilled)
  const chosen = listed.some((p) => p.part.id === only) ? only : ''
  const noted = listed.filter((p) => worstNote(p.notes).state)
  const shown = listed.filter((p) => (!chosen || p.part.id === chosen) && (!notedOnly || worstNote(p.notes).state))
  const rowsHint = rowHoles > 0 ? null
    : fields.mode === 'off' ? t('boring.noneRowsOff')
    : fields.mode === 'pins' ? (plan.pinsPlanned ? t('boring.nonePinPanels') : t('boring.noneWithoutRows'))
    : t('dlg.boringNoBoards', { min: settings.minHeight ?? '?' })
  // no rows and none to expect — no shelf pins planned, or the rows switched off: one quiet line instead of the
  // settings' summary and a note under it (decision 0332). Hardware that is not drilled on purpose is still said.
  const hardwareOff = !plan.fromHardware && parts.some((p) => p.hardware?.length)
  const quiet = rowHoles === 0 && !plan.rowFieldEmpty && (fields.mode === 'off' || (fields.mode === 'pins' && !plan.pinsPlanned))
    ? [fields.mode === 'off' ? t('boring.off') : t('boring.rowsNonePlanned'), ...(hardwareOff ? [`${t('boring.autoFromHardware')}: ${t('boring.off')}`] : [])].join(' · ')
    : undefined

  const isOpen = (key: string): boolean => open.has(key)
  // a part alone in the list (the filter) is shown unfolded: it is what was asked for
  const partOpen = (id: string): boolean => chosen === id || isOpen(partKey(id))
  const toggle = (key: string): void => setOpen((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next })
  const allKeys = (): string[] => shown.flatMap((p) => [partKey(p.part.id), ...p.groups.map((g) => groupKey(p.part.id, g.key))])
  const allOpen = shown.length > 0 && shown.every((p) => partOpen(p.part.id) && p.groups.every((g) => isOpen(groupKey(p.part.id, g.key))))
  const toggleAll = (): void => setOpen(allOpen ? new Set() : new Set(allKeys()))

  // the tree's keys (utils/treeKeys): ↑ ↓ Home End move, → opens or goes in, ← closes or goes out, Enter and Space as
  // a click. Keys taken here go no further: the arrows never nudge the model's selection (as the frame's own rows).
  const onTreeKey = (e: React.KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const row = e.target instanceof HTMLElement && e.target.getAttribute('role') === 'treeitem' ? e.target : null
    if (!row || !tree.current) return
    const rows = [...tree.current.querySelectorAll<HTMLElement>('[role="treeitem"]')]
    const expanded = (r: HTMLElement): boolean | undefined => (r.hasAttribute('aria-expanded') ? r.getAttribute('aria-expanded') === 'true' : undefined)
    const step = treeStep(rows.map((r) => ({ level: +(r.getAttribute('aria-level') ?? '1') || 1, expanded: expanded(r) })), rows.indexOf(row), e.key)
    if (!step) return
    if (step.choose) {
      if (row.dataset.treeKey) toggle(row.dataset.treeKey)
      // docked, a part's row is the frame's too: it chooses the part in the model on the same key (partRowLink)
      if (!(docked && row.hasAttribute('data-part-id'))) { e.preventDefault(); e.stopPropagation() }
      return
    }
    e.preventDefault()
    e.stopPropagation()
    if (step.toggle && row.dataset.treeKey) toggle(row.dataset.treeKey)
    if (step.focus !== undefined) rows[step.focus]?.focus()
  }
  const onTreeFocus = (e: React.FocusEvent): void => {
    const part = (e.target as HTMLElement).closest<HTMLElement>('[data-tree-part]')?.dataset.treePart
    if (part && part !== stop) setStop(part)
  }
  const stopId = shown.some((p) => p.part.id === stop) ? stop : shown[0]?.part.id

  const groupRow = (p: DrillingTreePart, g: HoleGroup, at: number) => {
    const key = groupKey(p.part.id, g.key)
    const unfolded = isOpen(key)
    return (
      <li key={key} role="none" data-tree-part={p.part.id}>
        <div role="treeitem" aria-level={2} aria-posinset={at + 1} aria-setsize={p.groups.length} aria-expanded={unfolded} tabIndex={-1}
          aria-label={holeGroupText(g, partWord)} data-tree-key={key} data-testid="drilling-group" data-source={g.source} data-diameter={g.diameter} data-count={g.holes.length}
          className={`${TREE_ROW} items-baseline text-chrome-secondary`}
          onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) toggle(key) }}>
          <span className="w-3 shrink-0 self-center text-chrome-muted"><Icon name={unfolded ? 'chevronDown' : 'chevronRight'} className="h-3 w-3" strokeWidth={2.25} /></span>
          {/* the colour of its source, as in the diagram */}
          <span className="inline-block h-2 w-2 shrink-0 self-center rounded-full" style={{ background: drillingColor(g.holes[0]) }} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="font-mono font-semibold tabular-nums text-chrome-text" data-col="count">{g.holes.length} ×</span>{' '}
            <span data-col="kind">{g.kind}</span> Ø <span data-col="diameter">{g.diameter}</span>
            {g.extras.map((x) => <span key={x} data-col="extra">, {x}</span>)}, <span data-col="depth">{g.depth}</span>, <span data-col="into">{g.into}</span>
            <span className="text-chrome-muted"> — </span><span data-col="source"><Segments body={g.from} lang={lang} /></span>
          </span>
        </div>
        {/* its holes as a small table: the number on the part and the place; the other part where the group has several */}
        {unfolded && (
          <table className="mb-1 ml-9 border-collapse text-xs" data-testid="drilling-holes" title={ot('dlg.boringFaceHint')}>
            <thead>
              <tr>
                <th className={`${ROW_TH} text-right`}>{ot('drilling.col.nr')}</th>
                <th className={`${ROW_TH} text-right`}>X (mm)</th>
                <th className={`${ROW_TH} text-right`}>Y (mm)</th>
                {g.partners.length > 1 && <th className={ROW_TH}>{ot('drilling.col.with')}</th>}
              </tr>
            </thead>
            {/* text-ok: the attribute a test finds the part's holes by, its name as the file holds it */}
            <tbody data-part={p.part.label} data-part-name={p.part.name}>
              {g.holes.map((d) => (
                <tr key={d.n} data-source={d.source.kind} title={describe(p.part)(d)}>
                  <td className={`${ROW_NUM} text-chrome-muted`} data-col="n">{d.n}</td>
                  <td className={ROW_NUM} data-col="x">{d.x}</td>
                  <td className={ROW_NUM} data-col="y">{d.y}</td>
                  {g.partners.length > 1 && <td className={ROW_TD} data-col="with">{d.source.kind === 'joint' && <PartRef id={d.source.partnerId} lang={lang} />}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </li>
    )
  }

  return (
    <OutputFrame
      title={t('boring.title')}
      titleId="boring-panel-title"
      onClose={() => setShowBoringPanel(false)}
      size="xl"
      languageSwitch
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted" data-testid="boring-total">
          {ot('cutting.total')}: <span className="font-mono text-chrome-text">{holeCount}</span> {ot('dlg.holes')} · {ot('boring.inParts', { count: drilled.length })}
        </span>
        <Button onClick={handleExport} disabled={holeCount === 0 && plan.notes.length === 0}>{t('cutting.export')}</Button>
        <Button variant="primary" onClick={handlePrint} disabled={holeCount === 0 && plan.notes.length === 0}>{t('cutting.printPdf')}</Button>
      </>}
    >
      <OutputReleaseMark mark={release} className="-mx-4 -mt-4 mb-4" />
      <div className="space-y-3">
        <RowSettings open={rowHoles > 0 || fields.mode === 'all' || plan.rowFieldEmpty} quiet={quiet} note={rowsHint ?? undefined}
          summary={[t(`boring.rowsMode.${fields.mode}`), `${t('boring.autoFromHardware')}: ${plan.fromHardware ? t('boring.on') : t('boring.off')}`].join(' · ')}>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          {field(t('boring.spacing'), 'spacing', 1)}
          {field(t('boring.startOffset'), 'startOffset')}
          {field(t('boring.sideInset'), 'sideInset')}
          {field(t('boring.diameter'), 'diameter')}
          {field(t('boring.depth'), 'depth')}
          {field(t('dlg.minHeight'), 'minHeight')}
          <div title={fields.mode === 'pins' && !plan.pinsPlanned ? t('boring.rowsNoPins') : undefined}>
            {/* label and select side by side, so the options' words do not become part of the label */}
            <label htmlFor="boring-rows-mode" className={LABEL_CLASS}>{t('boring.rows')}</label>
            <select id="boring-rows-mode" value={fields.mode} onChange={(e) => fields.set({ mode: e.target.value as RowsMode })} className={FIELD_CLASS}>
              {ROWS_MODES.map((m) => <option key={m} value={m}>{t(`boring.rowsMode.${m}`)}</option>)}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 pb-1.5 text-xs text-chrome-secondary">
            <input
              type="checkbox"
              checked={plan.fromHardware}
              onChange={(e) => fields.set({ fromHardware: e.target.checked })}
              className={CHECK_CLASS}
            />
            {t('boring.autoFromHardware')}
          </label>
        </div>
        </RowSettings>
        {plan.rowFieldEmpty && <p className={`text-xs ${STATE_CLASSES.unknown.soft}`} data-testid="boring-field-empty">{t('boring.fieldEmpty')}</p>}

        {/* what the list shows: one part or all; only the parts with a note; everything unfolded or folded */}
        {listed.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-chrome-secondary" data-testid="boring-said-once">
            {listed.length > 1 && (
              <label className="flex items-center gap-1.5 text-chrome-muted">
                {t('boring.partFilter')}
                <select value={chosen} onChange={(e) => setOnly(e.target.value)} className={`${FIELD_CLASS} max-w-[16rem]`} data-testid="boring-part-filter">
                  <option value="">{t('boring.allParts', { count: listed.length })}</option>
                  {listed.map((p) => <option key={p.part.id} value={p.part.id}>{partTitle(p.part.label, p.part.shownName)}</option>)}
                </select>
              </label>
            )}
            {noted.length > 0 && <>
              <span className="flex items-center gap-1.5" data-testid="boring-noted-summary">
                <Dot state={noted.some((p) => worstNote(p.notes).state === 'critical') ? 'critical' : 'warning'} />
                {t('boring.notedSummary', { count: noted.length, total: listed.length })}
              </span>
              <label className="flex cursor-pointer select-none items-center gap-1.5">
                <input type="checkbox" checked={notedOnly} onChange={(e) => setNotedOnly(e.target.checked)} className={CHECK_CLASS} data-testid="boring-noted-only" />
                {t('boring.notedOnly')}
              </label>
            </>}
            <span className="ml-auto"><FoldButton open={allOpen} onToggle={toggleAll} testId="drilling-expand-all">{allOpen ? t('boring.foldAll') : t('boring.unfoldAll')}</FoldButton></span>
          </div>
        )}

        {/* the language of the list's texts and what it says in the other one, as its print's head line (spec 13) */}
        {textsLine.head && <p className="text-meta text-chrome-muted" data-testid="boring-texts-line" data-lang={lang}>{textsLine.head}</p>}
        {holeCount === 0 && <p className="text-xs italic text-chrome-hint" data-testid="boring-none">{ot('boring.none')}</p>}
        {shown.length > 0 && (
          <ol ref={tree} role="tree" aria-label={ot('boring.title')} className="border-t border-chrome-border" data-testid="drilling-tree" onKeyDown={onTreeKey} onFocus={onTreeFocus}>
            {shown.map((p, i) => {
              const { part, holes, groups, notes } = p
              const unfolded = partOpen(part.id)
              const worst = worstNote(notes)
              const title = `${partTitle(part.label, part.shownName)} · ${part.assemblyName}`
              return (
                // text-ok: data-part-name, the attribute a test finds the part by, its name as the file holds it
                <li key={part.id} role="none" className="border-b border-chrome-border" data-part={part.label} data-part-name={part.name} data-tree-part={part.id} data-testid="drilling-part-block">
                  {/* a part: its number as a chip, its name, how many holes, and the state of its worst note. It names
                      its part for the row-to-part link of the docked list (data-part-id, decision 0328) */}
                  <div role="treeitem" aria-level={1} aria-posinset={i + 1} aria-setsize={shown.length} aria-expanded={unfolded}
                    {...(docked ? {} : { tabIndex: stopId === part.id ? 0 : -1 })}
                    aria-label={[title, ot('boring.holesOfPart', { count: holes.length }), worst.count ? ot('boring.notesOfPart', { count: worst.count }) : ''].filter(Boolean).join(' – ')}
                    data-part-id={part.id} data-part-head="" data-tree-key={partKey(part.id)} data-testid="drilling-part" title={title}
                    className={`${TREE_ROW} text-chrome-text data-part-selected:bg-action/20`}
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) toggle(partKey(part.id)) }}>
                    <span className="w-3 shrink-0 text-chrome-muted"><Icon name={unfolded ? 'chevronDown' : 'chevronRight'} className="h-3 w-3" strokeWidth={2.25} /></span>
                    <PartRef id={part.id} lang={lang} />
                    {/* the name in the list's language (part-name-ok: the chip in front of it is the part's label) */}
                    <span className="min-w-0 flex-1 truncate">{part.shownName}</span>
                    {worst.state && (
                      <span className="flex shrink-0 items-center gap-1 font-mono text-meta tabular-nums text-chrome-secondary" title={ot('boring.notesOfPart', { count: worst.count })} data-testid="drilling-part-notes" data-state={worst.state}>
                        <StateDot state={worst.state} />{worst.count}
                      </span>
                    )}
                    <span className="w-20 shrink-0 text-right tabular-nums text-chrome-muted" data-testid="drilling-part-holes">{ot('boring.holesOfPart', { count: holes.length })}</span>
                  </div>
                  {unfolded && (
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2 pb-2 pl-4 pt-0.5">
                      <ol role="group" className="min-w-[18rem] flex-1">
                        {groups.map((g, gi) => groupRow(p, g, gi))}
                        {/* what is not drilled on the part, or not fully, and why: a marker in its state's colour, the text in the body colour */}
                        {notes.map((n, ni) => (
                          <li key={`n${ni}`} role="none" className="flex items-baseline gap-1.5 py-0.5 pl-6 text-xs text-chrome-secondary" data-testid="drilling-note" data-source={n.note.source} data-state={n.state}>
                            <span className="w-2 shrink-0 text-center">{n.state ? <StateDot state={n.state} className="align-middle" /> : null}</span>
                            <span className="min-w-0 flex-1 break-words"><Segments body={n.body} lang={lang} /></span>
                          </li>
                        ))}
                      </ol>
                      {holes.length > 0 && (
                        <DrillingDiagram board={part} holes={holes} fileScale={fileScale} describe={describe(part)}
                          fileName={drillingDiagramFileName(project, part, { t: ot, release })} release={release} t={ot} />
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
        {notedOnly && shown.length === 0 && <p className="text-xs italic text-chrome-hint">{t('boring.notedNone')}</p>}

        {/* what the diagrams' colours and strokes mean, and where the drilling sizes come from: once, under the list */}
        <div className="space-y-1 text-meta text-chrome-muted" data-testid="boring-legend">
          {holeCount > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {([['rowLeft', ot('drilling.source.row', { side: ot('dlg.rowLeft') })], ['rowRight', ot('drilling.source.row', { side: ot('dlg.rowRight') })],
                ['hardware', ot('dlg.rowHardware')], ['joint', ot('joints.list')]] as const).map(([k, label]) => (
                <span key={k} className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: SOURCE_COLOR[k] }} />
                  {label}
                </span>
              ))}
              <span>{ot('drilling.hidden')}</span>
              <span>{ot('dlg.boringFaceHint')}</span>
            </div>
          )}
          <p>{ot('drilling.sourceGuide')}</p>
          {textsLine.foot && <p data-testid="boring-texts-foot">{textsLine.foot}</p>}
        </div>
      </div>
    </OutputFrame>
  )
}

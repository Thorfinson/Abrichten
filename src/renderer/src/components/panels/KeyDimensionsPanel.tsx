import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Button, FIELD_CLASS, LABEL_CLASS, TH_CLASS, TD_CLASS, CHECK_CLASS } from '../ui/Dialog'
import { OutputFrame } from '../manufacturing/OutputFrame'
import { useOutputWords } from '../manufacturing/outputWords'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useTexts } from '../../hooks/useTexts'
import { useDraftTexts } from '../../hooks/useDraftTexts'
import { madeIn } from '../../store/textActions'
import { activeAssemblies } from '../../utils/activeParts'
import { partRefs } from '../../utils/partRef'
import { appText, isLang, textsOf, withAppText } from '../../utils/texts'
import { appWords, sayIn } from '../../services/appWords'
import { parseNumber } from '../../utils/units'
import { boardBox } from '../../utils/snap'
import { planAssembly } from '../../utils/assemblySteps'
import { endText, keyDimensionCheck, keyDimensionChecks, keyDimName, keyDimSource, mmText, stateText, toleranceText, type KeyDimCheck } from '../../utils/keyDims'
import { ShownText } from '../ui/ShownText'
import { TextField } from '../ui/TextField'
import { wordsAround } from '../ui/WordsAround'
import { gapReport, oddGaps, type Gap } from '../../utils/gapReport'
import { chainText, toleranceChains, TOLERANCE_KINDS, type ChainState } from '../../utils/toleranceChains'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { CommitInput } from '../ui/CommitInput'
import { PART_FACES, type Board, type KeyDimension, type PartFace } from '../../types/furniture'
import { saidText } from '../../utils/saidText'

/** The state of a key dimension, as the 3D label shows it (decision 0181): within its limits the ok grey (no proof,
 *  never green), outside critical, to mark a warning, not known violet */
const KEY_STATE: Record<KeyDimCheck['state'], UiState> = { ok: 'ok', out: 'critical', mark: 'warning', unknown: 'unknown' }
/** The state of a chain, as the list of findings rates it (utils/findings): expected outside critical, worst case
 *  beyond what is taken up a warning, open or without the workshop's tolerances not known, not judged not checked */
const CHAIN_STATE: Record<ChainState, UiState> = {
  notMeasured: 'notChecked', open: 'unknown', notJudged: 'notChecked', modelOut: 'critical', holds: 'ok', noTolerances: 'unknown',
  compensated: 'ok', beyond: 'warning', uncompensated: 'warning', forecastOut: 'critical'
}
const stateTone = (s: UiState): string => (s === 'ok' ? STATE_CLASSES.ok.text : STATE_CLASSES[s].soft)

/** The form as typed: numbers as text (read with parseNumber), the rest as chosen. Its name and source are texts of the
 *  form's draft in both languages (DimTexts, hooks/useDraftTexts). */
interface Draft {
  id?: string
  aBoard: string; aFace: PartFace
  bBoard: string; bFace: PartFace
  target: string; minus: string; plus: string
  /** '' both sides, else a limit on one side only (decision 0225) */
  limit: '' | 'atLeast' | 'atMost'
  compensatedBy: string
  checkStepId: string
  mark: boolean
}

/** A key dimension's texts as its form edits them: its name and where it comes from, with their translations */
type DimTexts = Pick<KeyDimension, 'name' | 'source' | 'translations'>

const mmField = (v: number | undefined, lang: string): string => (v === undefined ? '' : mmText(v, lang))

function draftOf(d: KeyDimension, lang: string): Draft {
  return {
    id: d.id, aBoard: d.a.boardId, aFace: d.a.face, bBoard: d.b.boardId, bFace: d.b.face,
    target: mmField(d.target, lang), minus: mmField(d.minus, lang), plus: mmField(d.plus, lang), limit: d.limit ?? '',
    compensatedBy: d.compensatedBy ?? '', checkStepId: d.checkStepId ?? '', mark: !!d.mark
  }
}

/** Translations without the records of one text (its field is gone); none left: none */
function withoutPath(t: NonNullable<KeyDimension['translations']>, path: string): KeyDimension['translations'] {
  const out = Object.fromEntries(Object.entries(t).flatMap(([k, block]) => {
    if (!isLang(k) || !block || typeof block !== 'object') return [[k, block]]
    const { [path]: _gone, ...rest } = block as Record<string, unknown>
    return Object.keys(rest).length ? [[k, rest]] : []
  }))
  return Object.keys(out).length ? out as KeyDimension['translations'] : undefined
}

/** The texts of a key dimension for its form: as it holds them (the field an editor writes back) */
function dimTexts(d: KeyDimension): DimTexts {
  // text-ok: the fields a form edits and writes back, with their translations beside them
  return { name: d.name, ...(d.source ? { source: d.source } : {}), ...(d.translations ? { translations: d.translations } : {}) }
}

/** Two faces that face each other across the gap between two parts (the axis with the widest gap), else top/bottom. */
function facingFaces(a: Board, b: Board): [PartFace, PartFace] {
  const A = boardBox(a), B = boardBox(b)
  let best: [PartFace, PartFace] = ['+y', '-y'], gap = -Infinity
  for (const k of ['x', 'y', 'z'] as const) {
    if (B.min[k] - A.max[k] > gap) { gap = B.min[k] - A.max[k]; best = [`+${k}`, `-${k}`] }
    if (A.min[k] - B.max[k] > gap) { gap = A.min[k] - B.max[k]; best = [`-${k}`, `+${k}`] }
  }
  return best
}

// The key dimensions opened at the workshop tolerances (decision 0395): asked for by the one line that states them
// beside the workshop settings (WorkshopTolerancesLine). Kept here, not in the UI store, as the joint dialog keeps its
// target: the panel itself still shows via showKeyDimensionsPanel, as a dialog or docked like every output.
const useAskedFor = create<{ tolerances: number }>(() => ({ tolerances: 0 }))

/** Opens the key dimensions at the workshop tolerances: their block is brought into view, and its first field takes
 *  the focus where they can be changed (the design workspace) */
export function openWorkshopTolerances(): void {
  useAskedFor.setState((s) => ({ tolerances: s.tolerances + 1 }))
  useUIStore.getState().setShowKeyDimensionsPanel(true)
}

/**
 * How exactly the workshop holds a size (Project.tolerances, decision 0226): what the chains are taken with. This block
 * is the one place they are edited; the sheet layout and the bar plan state them in a line whose "change" leads here
 * (decision 0395). They are design: read only in the assembly and in the manufacturing workspace (decision 0320).
 */
function WorkshopTolerances({ locked }: { locked: boolean }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const tolerances = useProjectStore((s) => s.project.tolerances)
  const { readOnly } = useDesignHint()
  const asked = useAskedFor((s) => s.tolerances)
  const block = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!asked) return
    // after the frame's own focus: a dialog takes it when it opens, and hands it back to where it was when it closes
    const frame = requestAnimationFrame(() => {
      useAskedFor.setState({ tolerances: 0 })
      // to the middle of the list's box, not to its edge: the block is read with what stands above and below it
      block.current?.scrollIntoView({ block: 'center' })
      block.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [asked])
  return (
    <div ref={block} className="mt-4 flex flex-wrap items-center gap-3 border-t border-chrome-border pt-3 text-xs" title={locked ? readOnly : undefined} data-testid="workshop-tolerances">
      <span>{t('keyDims.tolerances.label')}</span>
      {TOLERANCE_KINDS.map((field) => (
        <label key={field} className="flex items-center gap-1.5">
          <span className="text-chrome-muted">{t(`keyDims.tolerances.${field}`)}</span>
          <CommitInput key={`${field}-${tolerances?.[field]}`} inputMode="decimal" disabled={locked} value={mmField(tolerances?.[field], lang)}
            aria-label={`${t('keyDims.tolerances.label')}: ${t(`keyDims.tolerances.${field}`)}`} className={`${FIELD_CLASS} w-20`} data-testid={`tolerance-${field}`}
            // design-lock-ok: disabled while the design is read only, and the store refuses the change there
            onCommit={(text) => { const n = parseNumber(text); useProjectStore.getState().setTolerances({ ...tolerances, [field]: n !== null && n >= 0 ? n : undefined }) }} />
        </label>
      ))}
      <span className="text-chrome-muted">{t('keyDims.tolerances.hint')}</span>
    </div>
  )
}

/**
 * Key dimensions (stage 1 of "key dimensions and tolerances", utils/keyDims, decision 0102): every dimension between
 * a face of one part and a face of another that the plan must hold, with its limits, source, the part that takes up
 * a deviation and the assembly step at which it is checked, and whether the model holds it. Added and changed in the
 * design workspace only (store/designLock.ts); the assembly workspace reads them.
 */
export function KeyDimensionsPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const show = useUIStore((s) => s.showKeyDimensionsPanel)
  const setShow = useUIStore((s) => s.setShowKeyDimensionsPanel)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const project = useProjectStore((s) => s.project)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  // the list is an output (spec 13, decision 0431): its words and the project's texts in the outputs' language, chosen
  // in its frame; the form edits in the window's
  const out = useOutputWords()
  const tx = useTexts()
  const [draft, setDraft] = useState<Draft | null>(null)
  // the draft's name and source as typed, and what its text fields did in both languages (hooks/useDraftTexts); the
  // ref is the draft as last typed: a field commits on blur, right before a click on "save" reads it
  const [held, setHeldState] = useState<DimTexts>({ name: '' })
  const heldNow = useRef(held)
  const setHeld = (next: DimTexts): void => { heldNow.current = next; setHeldState(next) }
  const texts = useDraftTexts<DimTexts>('keyDimension', held)
  // a key dimension asked about before it is removed (two steps, as in the room's list)
  const [removing, setRemoving] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  // the gaps there are (utils/gapReport, decision 0225): worked out only while shown; between the visible parts, or all
  const [showGaps, setShowGaps] = useState(false)
  const [allParts, setAllParts] = useState(false)

  const checks = useMemo(() => keyDimensionChecks(project), [project.assemblies, project.keyDimensions, project.assemblySteps, project.textLanguage]) // eslint-disable-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planAssembly(project), [project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  // the chain of parts behind each key dimension, worst case (utils/toleranceChains, decision 0226)
  const chains = useMemo(() => (show ? toleranceChains(project, checks) : []), [show, checks, project.tolerances, project.measured]) // eslint-disable-line react-hooks/exhaustive-deps
  const gaps = useMemo(() => (show && showGaps ? gapReport(project, allParts ? {} : { roles: ['visible'] }) : null), [show, showGaps, allParts, project.assemblies, project.keyDimensions]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null

  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  // the column of the step it is checked at, only when one of them names a step
  const withSteps = checks.some((c) => !!c.dim.checkStepId)
  const byId = new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
  // a part by its label and name: in the window's language for the form and the gaps, in the output's for the list
  const refs = partRefs(project.assemblies, tx), outRefs = partRefs(project.assemblies, out.tx)
  const label = (id: string): string => refs.get(id)?.title ?? t('keyDims.partGone')
  const outLabel = (id: string): string => outRefs.get(id)?.title ?? out.t('keyDims.partGone')
  const stepWords = (id: string | undefined): string => {
    if (!id) return ''
    const i = plan.steps.findIndex((s) => s.step.id === id)
    return i < 0 ? out.t('keyDims.stepMissing') : out.t('keyDims.checkAt', { n: i + 1, title: saidText(out.tx, 'step', plan.steps[i].step, 'title') })
  }
  // a new key dimension is written in the window's language: it says so where the project's texts are in the other
  const newTexts = (name: string): DimTexts => madeIn<DimTexts>({ name }, isLang(project.textLanguage) ? project.textLanguage : undefined, tx.lang)
  const open = (d: Draft, own: DimTexts): void => { setProblem(''); setHeld(own); texts.clear(); setDraft(d) }

  const startNew = (): void => {
    const [a, b] = selected.map((id) => byId.get(id)).filter((x): x is Board => !!x)
    const first = a ?? boards[0], second = b ?? boards[1] ?? first
    if (!first) return
    const [fa, fb] = second && second !== first ? facingFaces(first, second) : (['-y', '+y'] as [PartFace, PartFace])
    open({ aBoard: first.id, aFace: fa, bBoard: second.id, bFace: fb, target: '', minus: '0', plus: '0', limit: '', compensatedBy: '', checkStepId: '', mark: false }, newTexts(''))
  }

  // a gap of the report as a draft: its two faces and its size as the target; the limits are the designer's to give. Its
  // name is the app's words around the two parts' labels and names, in both languages at once, each in its own (decision 0427)
  const fromGap = (g: Gap): void => {
    const name = appText((l) => {
      const named = partRefs(project.assemblies, textsOf(project, l))
      const part = (id: string): string => named.get(id)?.title ?? sayIn(l)('keyDims.partGone')
      return sayIn(l)('keyDims.gaps.name', { a: part(g.a.boardId), b: part(g.b.boardId) })
    })
    open({ aBoard: g.a.boardId, aFace: g.a.face, bBoard: g.b.boardId, bFace: g.b.face,
      target: mmText(g.mm, lang), minus: '', plus: '', limit: '', compensatedBy: '', checkStepId: '', mark: false },
    withAppText('keyDimension', newTexts(''), 'name', name, isLang(project.textLanguage) ? project.textLanguage : undefined, tx.lang))
  }
  const odd = gaps ? new Set(oddGaps(gaps)) : new Set<Gap>()

  /** The draft as a key dimension, or the sentence why not: its texts as the form's text fields left them */
  const read = (d: Draft): KeyDimension | string => {
    const target = parseNumber(d.target)
    if (target === null || target < 0) return t('keyDims.badTarget')
    const limit = (s: string): number | undefined | null => (s.trim() === '' ? undefined : parseNumber(s))
    const minus = limit(d.minus), plus = limit(d.plus)
    if (minus === null || plus === null || (minus ?? 0) < 0 || (plus ?? 0) < 0) return t('keyDims.badLimit')
    const own = texts.ownerOf(heldNow.current)
    // text-ok: the fields the form writes back, in the language they are written in
    const name = own.name.trim(), source = (own.source ?? '').trim()
    // the translation of a source that is no longer there goes with it
    const translations = own.translations && !source ? withoutPath(own.translations, 'source') : own.translations
    const dim: KeyDimension = {
      id: d.id ?? crypto.randomUUID(), name,
      a: { boardId: d.aBoard, face: d.aFace }, b: { boardId: d.bBoard, face: d.bFace }, target,
      ...(minus !== undefined && { minus }), ...(plus !== undefined && { plus }),
      ...(d.limit && { limit: d.limit }),
      ...(source && { source }),
      ...(d.compensatedBy && { compensatedBy: d.compensatedBy }),
      ...(d.checkStepId && { checkStepId: d.checkStepId }),
      ...(d.mark && { mark: true }),
      ...(translations && { translations })
    }
    // no name: the app's word for a key dimension, in both languages at once (decision 0427)
    return name ? dim : withAppText('keyDimension', dim, 'name', appWords('keyDims.defaultName'), isLang(project.textLanguage) ? project.textLanguage : undefined, tx.lang)
  }
  // what the model gives now for the draft's two faces, to take over as the target
  const draftActual = (d: Draft): number | null => {
    const r = read({ ...d, target: d.target.trim() === '' ? '0' : d.target })
    if (typeof r === 'string') return null
    const counts = new Set(boards.map((b) => b.id))
    return keyDimensionCheck(r, 0, byId, counts).actual
  }

  const save = (): void => {
    if (!draft) return
    const r = read(draft)
    if (typeof r === 'string') { setProblem(r); return }
    // design-lock-ok: the form is shown only in the design workspace (locked hides it)
    if (useProjectStore.getState().setKeyDimension(r)) setDraft(null)
  }
  const upd = (u: Partial<Draft>): void => setDraft((d) => (d ? { ...d, ...u } : d))
  const faceOptions = PART_FACES.map((f) => <option key={f} value={f}>{t(`keyDims.face.${f}`)}</option>)
  const partOptions = boards.map((b) => <option key={b.id} value={b.id}>{label(b.id)}</option>)
  // the form's name and source: the window's language, the other a click away (components/ui/TextField)
  const textField = (path: 'name' | 'source', words: string, testId: string, placeholder?: string) => (
    <TextField target={{ keyDimension: draft?.id ?? 'new' }} owner={texts.owner} path={path} actions={texts.actions} label={words} testId={testId}
      onPlain={(text) => setHeld({ ...heldNow.current, [path]: text })} className={FIELD_CLASS} placeholder={placeholder} />
  )

  return (
    <OutputFrame
      title={t('keyDims.title')}
      titleId="key-dimensions-title"
      onClose={() => setShow(false)}
      size="xl"
      languageSwitch
      footer={<>
        {/* one row: the hint gives way, the whole of it in its title */}
        <span className="mr-auto min-w-0 flex-1 truncate text-xs text-chrome-muted" title={locked ? readOnly : t('keyDims.hint')} data-testid="key-dimension-hint">{locked ? readOnly : t('keyDims.hint')}</span>
        {!locked && <Button onClick={startNew} disabled={boards.length === 0} data-testid="key-dimension-add">{t('keyDims.add')}</Button>}
      </>}
    >
      {checks.length === 0 && !draft && <p className="text-sm italic text-chrome-hint">{t('keyDims.none')}</p>}
      {/* the list in the outputs' language (its frame's switch): its words, the names and sources with their marks */}
      {checks.length > 0 && (
        <table className="w-full text-xs" data-testid="key-dimension-table" data-lang={out.lang}>
          <thead><tr>
            <th className={TH_CLASS}>{out.t('keyDims.nr')}</th>
            <th className={TH_CLASS}>{out.t('keyDims.name')}</th>
            <th className={TH_CLASS}>{out.t('keyDims.value')}</th>
            <th className={TH_CLASS}>{out.t('keyDims.between')}</th>
            <th className={TH_CLASS}>{out.t('keyDims.result')}</th>
            {withSteps && <th className={TH_CLASS}>{out.t('keyDims.step')}</th>}
            <th className={TH_CLASS} />
          </tr></thead>
          <tbody>
            {checks.map((c, i) => (
              <tr key={c.dim.id} data-state={c.state}>
                <td className={`${TD_CLASS} font-mono`}>K{c.n}</td>
                <td className={TD_CLASS}>
                  {/* a stated one's name with its marks; a niche size by the app's word (utils/keyDims keyDimName) */}
                  {c.from ? keyDimName(c, out.tx) : <ShownText kind="keyDimension" owner={c.dim} path="name" tx={out.tx} testId="key-dimension-name" />}
                  {/* a niche size an appliance states (decision 0222): derived, edited on the appliance */}
                  {c.from && <div className="text-[11px] text-chrome-muted" data-testid="key-dimension-from">{out.t('keyDims.fromAppliance', { part: outLabel(c.from.boardId) })}</div>}
                  {keyDimSource(c, out.tx) && <div className="text-[11px] text-chrome-muted" data-testid="key-dimension-source">
                    {wordsAround(out.t, 'keyDims.sourceShort', 'source', <ShownText kind="keyDimension" owner={c.dim} path="source" tx={out.tx} />)}</div>}
                  {c.dim.compensatedBy && <div className="text-[11px] text-chrome-muted">{out.t('keyDims.compensatedShort', { part: outLabel(c.dim.compensatedBy) })}</div>}
                </td>
                <td className={`${TD_CLASS} font-mono whitespace-nowrap`}>{toleranceText(c.dim, out.t, out.lang)}</td>
                <td className={TD_CLASS}>
                  {endText(c.dim.a, out.t, outLabel)} – {endText(c.dim.b, out.t, outLabel)}
                  {/* the chain behind it: one word that opens to its links and what follows (decision 0226) */}
                  {chains[i] && chainText(chains[i], out.t, out.lang, outLabel) && (
                    <details className="mt-0.5 text-[11px]" data-testid="key-dimension-chain" data-chain={chains[i].state}>
                      <summary className={`cursor-pointer select-none ${stateTone(CHAIN_STATE[chains[i].state])}`} data-testid="key-dimension-chain-word" data-state={CHAIN_STATE[chains[i].state]}>
                        {out.t(`keyDims.chain.word.${chains[i].state}`)}
                      </summary>
                      <div className="mt-0.5 text-chrome-muted">{chainText(chains[i], out.t, out.lang, outLabel)}</div>
                    </details>
                  )}
                </td>
                <td className={`${TD_CLASS} ${stateTone(KEY_STATE[c.state])}`} data-testid="key-dimension-state" data-tone={KEY_STATE[c.state]}>{stateText(c, out.t, out.lang)}</td>
                {withSteps && <td className={TD_CLASS}>{stepWords(c.dim.checkStepId)}</td>}
                <td className={`${TD_CLASS} whitespace-nowrap`}>
                  {!locked && !c.from && <>
                    <Button size="sm" onClick={() => open(draftOf(c.dim, lang), dimTexts(c.dim))}>{t('keyDims.edit')}</Button>
                    {removing === c.dim.id
                      // design-lock-ok: the button is shown only in the design workspace
                      ? <Button size="sm" variant="danger" onClick={() => { setRemoving(null); useProjectStore.getState().removeKeyDimension(c.dim.id) }} data-testid="key-dimension-remove-confirm">{t('keyDims.removeConfirm')}</Button>
                      : <Button size="sm" variant="ghost" onClick={() => setRemoving(c.dim.id)} aria-label={t('keyDims.remove', { n: c.n })} data-testid="key-dimension-remove">{t('keyDims.removeShort')}</Button>}
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {draft && !locked && (
        <div className="mt-3 grid grid-cols-4 gap-2 rounded border border-chrome-border p-3" data-testid="key-dimension-form">
          <div className="col-span-4"><span className={LABEL_CLASS}>{t('keyDims.name')}</span>
            {textField('name', t('keyDims.name'), 'key-dimension-name-field', t('keyDims.namePlaceholder'))}</div>
          <label className="col-span-3"><span className={LABEL_CLASS}>{t('keyDims.partA')}</span>
            <select className={FIELD_CLASS} value={draft.aBoard} onChange={(e) => upd({ aBoard: e.target.value })}>{partOptions}</select></label>
          <label><span className={LABEL_CLASS}>{t('keyDims.faceA')}</span>
            <select className={FIELD_CLASS} value={draft.aFace} onChange={(e) => upd({ aFace: e.target.value as PartFace })}>{faceOptions}</select></label>
          <label className="col-span-3"><span className={LABEL_CLASS}>{t('keyDims.partB')}</span>
            <select className={FIELD_CLASS} value={draft.bBoard} onChange={(e) => upd({ bBoard: e.target.value })}>{partOptions}</select></label>
          <label><span className={LABEL_CLASS}>{t('keyDims.faceB')}</span>
            <select className={FIELD_CLASS} value={draft.bFace} onChange={(e) => upd({ bFace: e.target.value as PartFace })}>{faceOptions}</select></label>
          <label><span className={LABEL_CLASS}>{t('keyDims.target')}</span>
            <input className={FIELD_CLASS} value={draft.target} onChange={(e) => upd({ target: e.target.value })} inputMode="decimal" /></label>
          <label><span className={LABEL_CLASS}>{t('keyDims.minus')}</span>
            <input className={FIELD_CLASS} value={draft.minus} onChange={(e) => upd({ minus: e.target.value })} inputMode="decimal" /></label>
          <label><span className={LABEL_CLASS}>{t('keyDims.plus')}</span>
            <input className={FIELD_CLASS} value={draft.plus} onChange={(e) => upd({ plus: e.target.value })} inputMode="decimal" /></label>
          <label className="col-span-4"><span className={LABEL_CLASS}>{t('keyDims.limit.label')}</span>
            <select className={FIELD_CLASS} value={draft.limit} onChange={(e) => upd({ limit: e.target.value as Draft['limit'] })} data-testid="key-dimension-limit">
              <option value="">{t('keyDims.limit.both')}</option>
              <option value="atLeast">{t('keyDims.limit.atLeast')}</option>
              <option value="atMost">{t('keyDims.limit.atMost')}</option>
            </select></label>
          <div className="flex items-end">
            <Button size="sm" onClick={() => { const v = draftActual(draft); if (v !== null) upd({ target: mmText(v, lang) }) }} disabled={draftActual(draft) === null}>
              {t('keyDims.fromModel', { mm: draftActual(draft) === null ? '–' : mmText(draftActual(draft)!, lang) })}
            </Button>
          </div>
          <div className="col-span-2"><span className={LABEL_CLASS}>{t('keyDims.source')}</span>
            {textField('source', t('keyDims.source'), 'key-dimension-source-field')}</div>
          <label className="col-span-2"><span className={LABEL_CLASS}>{t('keyDims.compensatedBy')}</span>
            <select className={FIELD_CLASS} value={draft.compensatedBy} onChange={(e) => upd({ compensatedBy: e.target.value })}>
              <option value="">{t('keyDims.noPart')}</option>{partOptions}
            </select></label>
          <label className="col-span-2"><span className={LABEL_CLASS}>{t('keyDims.step')}</span>
            <select className={FIELD_CLASS} value={draft.checkStepId} onChange={(e) => upd({ checkStepId: e.target.value })}>
              <option value="">{t('keyDims.noStep')}</option>
              {plan.steps.map((s, i) => <option key={s.step.id} value={s.step.id}>{`${i + 1} · ${saidText(tx, 'step', s.step, 'title')}`}</option>)}
            </select></label>
          <label className="col-span-2 flex items-center gap-2 self-end text-xs">
            <input type="checkbox" className={CHECK_CLASS} checked={draft.mark} onChange={(e) => upd({ mark: e.target.checked })} />
            {t('keyDims.mark')}
          </label>
          {problem && <p className="col-span-4 text-xs text-danger" role="alert">{problem}</p>}
          <div className="col-span-4 flex justify-end gap-2">
            <Button onClick={() => setDraft(null)}>{t('keyDims.cancel')}</Button>
            <Button variant="primary" onClick={save} data-testid="key-dimension-save">{t('keyDims.save')}</Button>
          </div>
        </div>
      )}

      {/* how exactly the workshop holds a size (Project.tolerances, decision 0226): what the chains are taken with; a
          block of its own, which the one line of the sheet layout and the bar plan opens the panel at (decision 0395) */}
      <WorkshopTolerances locked={locked} />

      {/* the gaps there are between parts that face each other (decision 0225): a report, from which key dimensions are taken */}
      <div className="mt-4 border-t border-chrome-border pt-3" data-testid="gap-report">
        <div className="flex items-center gap-3 text-xs">
          <Button size="sm" onClick={() => setShowGaps((v) => !v)} data-testid="gap-report-toggle">{t(showGaps ? 'keyDims.gaps.hide' : 'keyDims.gaps.show')}</Button>
          {showGaps && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" className={CHECK_CLASS} checked={allParts} onChange={(e) => setAllParts(e.target.checked)} data-testid="gap-report-all" />
              {t('keyDims.gaps.allParts')}
            </label>
          )}
          <span className="text-chrome-muted">{t('keyDims.gaps.hint')}</span>
        </div>
        {gaps && (
          <div className="mt-2">
            <p className="text-xs text-chrome-muted" data-testid="gap-report-summary">
              {gaps.gaps.length === 0
                ? t(allParts ? 'keyDims.gaps.noneAll' : 'keyDims.gaps.noneVisible', { parts: gaps.parts })
                : t('keyDims.gaps.summary', { count: gaps.gaps.length, parts: gaps.parts, sizes: gaps.sizes.map((x) => `${mmText(x.mm, lang)} mm × ${x.count}`).join(' · ') })}
              {gaps.turned.length > 0 && ` ${t('keyDims.gaps.turned', { parts: gaps.turned.map(label).join(', ') })}`}
            </p>
            {gaps.gaps.length > 0 && (
              <table className="mt-1 w-full text-xs" data-testid="gap-table">
                <thead><tr>
                  <th className={TH_CLASS}>{t('keyDims.gaps.gap')}</th>
                  <th className={TH_CLASS}>{t('keyDims.between')}</th>
                  <th className={TH_CLASS}>{t('keyDims.gaps.facing')}</th>
                  <th className={TH_CLASS} />
                </tr></thead>
                <tbody>
                  {gaps.gaps.slice(0, 200).map((g) => {
                    const named = checks.find((c) => c.dim.id === g.keyDimensionId)
                    return (
                      <tr key={`${g.a.boardId}:${g.b.boardId}:${g.axis}`} data-odd={odd.has(g) ? 'true' : undefined}>
                        <td className={`${TD_CLASS} font-mono whitespace-nowrap`}>
                          {mmText(g.mm, lang)}
                          {odd.has(g) && <span className="ml-1 text-chrome-muted" title={t('keyDims.gaps.odd')}>≠</span>}
                        </td>
                        <td className={TD_CLASS}>
                          {endText(g.a, t, label)} – {endText(g.b, t, label)}
                          {g.between.length > 0 && <div className="text-[11px] text-chrome-muted">{t('keyDims.gaps.between', { parts: g.between.map(label).join(', ') })}</div>}
                        </td>
                        <td className={`${TD_CLASS} font-mono whitespace-nowrap`}>{mmText(g.along, lang)} × {mmText(g.across, lang)}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                          {named ? <span className="font-mono" data-testid="gap-named">K{named.n}</span>
                            : !locked && <Button size="sm" onClick={() => fromGap(g)} data-testid="gap-as-key-dimension">{t('keyDims.gaps.take')}</Button>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {gaps.gaps.length > 200 && <p className="mt-1 text-xs text-chrome-muted">{t('keyDims.gaps.more', { count: gaps.gaps.length - 200 })}</p>}
          </div>
        )}
      </div>
    </OutputFrame>
  )
}

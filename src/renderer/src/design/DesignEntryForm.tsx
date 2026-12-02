import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, CHECK_CLASS, FIELD_CLASS } from '../components/ui/Dialog'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { BOARD_ROLES, MACHINING_KINDS, type BoardRole, type MachiningKind, type JointType } from '../types/furniture'
import { roleKey } from '../utils/boardRole'
import { fromMm, parseInput } from '../utils/units'
import {
  CHECK_KINDS, DIMENSION_FIELDS, EDGES, ENTRY_KINDS, HOW_KNOWN, JOINT_TYPES, RELATION_KINDS,
  type CheckKind, type DesignCheck, type DesignEntry, type DesignVariant, type DimensionField, type EntryKind, type HowKnown, type RelationKind
} from './designModel'
import { applyInWindow, writeInWindow } from './designSync'
import { partTitleOf, modelIndex } from './designRefs'
import { printText, textAt, translationOf, type Lang } from '../utils/texts'
import { textLanguageOf } from './designModel'
import { entryPrint, holderLangs } from './entryTexts'

/*
 * Writing an entry in the window (specs 06 and 09): a new entry with its kind, statement, reason, the person's wording
 * and where it is recorded (the provenance's source), date, how it is known, the variants considered, the parts selected in the model, a step it is checked at, a relation to another
 * entry and a criterion; or the same fields of an entry there (its links and relations have buttons of their own on
 * the entry). Everything goes through the actions the script uses (designModel.ts applyDesignAction, via
 * designSync.ts applyInWindow), so the window and the script follow one rule; a refusal is said and the form stays.
 * A text field writes the window's language (decision 0423): a new entry is written in it (and says so where the
 * project's texts are in the other); of an entry written in the other language, the statement, the reason and the
 * variants' texts are its translation into the window's language (translateEntry), the other language's text shown
 * beside each, and variants are added or removed in the entry's own language. The person's wording and the source
 * are quotes: they stay as said.
 */

/** A criterion as the form holds it: text fields as typed, read when saved */
interface CheckDraft {
  kind: CheckKind | ''
  field: DimensionField
  min: string
  max: string
  type: JointType
  machining: MachiningKind
  face: '' | 'min' | 'max'
  edge: '' | (typeof EDGES)[number]
  role: BoardRole
}

interface Draft {
  kind: EntryKind
  statement: string
  reason: string
  wording: string
  /** where it comes from or is recorded: the provenance's source */
  source: string
  date: string
  known: HowKnown | ''
  variants: { text: string; rejected: boolean; reason: string }[]
  check: CheckDraft
  // a new entry only: what it points at and what it relates to
  linkSelection: boolean
  step: string
  relationKind: Exclude<RelationKind, 'supersedes'>
  relationTo: string
}

const EMPTY_CHECK: CheckDraft = { kind: '', field: 'thickness', min: '', max: '', type: 'screw', machining: 'groove', face: '', edge: '', role: 'carcass' }

/** What an entry holds of a text in a language that is not its own: its translation, the text itself where it reads the
 *  same in both, '' where it has none */
function inLang(e: DesignEntry, path: string, lang: Lang): string {
  const r = translationOf(e, path, lang)
  return r ? (r.same ? textAt(e, path).text : r.text ?? '') : ''
}

/** The form's draft of an entry; with `foreign`, its texts in that language, which is not the entry's own */
function draftOf(e: DesignEntry | null, unit: Parameters<typeof fromMm>[1], hasSelection: boolean, foreign: Lang | null = null): Draft {
  const c = e?.check
  const num = (v: number | undefined): string => (v === undefined ? '' : String(fromMm(v, unit)))
  const check: CheckDraft = !c ? EMPTY_CHECK
    : c.kind === 'dimension' ? { ...EMPTY_CHECK, kind: 'dimension', field: c.field, min: num(c.min), max: num(c.max) }
      : c.kind === 'jointType' ? { ...EMPTY_CHECK, kind: 'jointType', type: c.type }
        : c.kind === 'machining' ? { ...EMPTY_CHECK, kind: 'machining', machining: c.machining, face: c.face ?? '', edge: c.edge ?? '' }
          : c.kind === 'role' ? { ...EMPTY_CHECK, kind: 'role', role: c.role } : { ...EMPTY_CHECK, kind: 'stands' }
  const text = (path: string, own: string | undefined): string => (e && foreign ? inLang(e, path, foreign) : own ?? '')
  return {
    // text-ok: the form edits the fields as written in the entry's language; in the other one their translations (`text`, inLang); the wording and the source are quotes, kept as said
    kind: e?.kind ?? 'requirement', statement: text('statement', e?.statement), reason: text('reason', e?.reason), wording: e?.wording ?? '', source: e?.provenance?.source ?? '',
    date: e?.date ?? '', known: e?.known ?? '',
    // text-ok: as above, a variant's fields
    variants: (e?.variants ?? []).map((v, i) => ({ text: text(`variants[${i}].text`, v.text), rejected: !!v.rejected, reason: text(`variants[${i}].reason`, v.reason) })),
    check, linkSelection: hasSelection, step: '', relationKind: 'dependsOn', relationTo: ''
  }
}

/** The criterion as the file holds it, or a problem in words; null: none */
function readCheck(c: CheckDraft, unit: Parameters<typeof parseInput>[1]): DesignCheck | null | { problem: string } {
  switch (c.kind) {
    case '': return null
    case 'dimension': {
      const min = c.min.trim() ? parseInput(c.min, unit) : undefined
      const max = c.max.trim() ? parseInput(c.max, unit) : undefined
      if (min === null) return { problem: 'min' }
      if (max === null) return { problem: 'max' }
      if (min === undefined && max === undefined) return { problem: 'range' }
      return { kind: 'dimension', field: c.field, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) }
    }
    case 'jointType': return { kind: 'jointType', type: c.type }
    case 'machining': return { kind: 'machining', machining: c.machining, ...(c.face ? { face: c.face } : {}), ...(c.edge ? { edge: c.edge } : {}) }
    case 'role': return { kind: 'role', role: c.role }
    case 'stands': return { kind: 'stands' }
  }
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** The form for a new entry (`entry` null) or for the fields of one; `onDone` when written or cancelled */
export function DesignEntryForm({ entry, entries, onDone }: { entry: DesignEntry | null; entries: DesignEntry[]; onDone: () => void }) {
  const { t, i18n } = useTranslation()
  const project = useProjectStore((s) => s.project)
  const selected = useUIStore((s) => s.selectedBoardIds)
  const unit = project.displayUnit
  // the window's language; an entry whose texts are in the other one has them written as its translation here
  const lang: Lang = i18n.language === 'en' ? 'en' : 'de'
  const tl = textLanguageOf(project)
  const langs = entry ? holderLangs(entry, tl) : null
  const foreign = entry && langs && langs.base !== lang ? lang : null
  const [d, setD] = useState<Draft>(() => draftOf(entry, unit, selected.length > 0, foreign))
  /** In a foreign entry: the entry's own text beside a field, as its placeholder ("DE: …") */
  const ownText = (path: string): string | undefined => (entry && foreign && langs && textAt(entry, path).text ? t('texts.entries.form.otherText', { lang: langs.base.toUpperCase(), text: textAt(entry, path).text }) : undefined)
  const [problem, setProblem] = useState('')
  const set = (u: Partial<Draft>): void => setD((x) => ({ ...x, ...u }))
  const setCheck = (u: Partial<CheckDraft>): void => setD((x) => ({ ...x, check: { ...x.check, ...u } }))
  const index = modelIndex(project)
  const parts = selected.filter((id) => index.boards.has(id))
  const steps = project.assemblySteps ?? []
  const others = entries.filter((e) => e.id !== entry?.id && e.status !== 'superseded')

  const save = async (): Promise<void> => {
    setProblem('')
    if (!foreign && !d.statement.trim()) { setProblem(t('design.form.needStatement')); return }
    const check = readCheck(d.check, unit)
    if (check && 'problem' in check) { setProblem(t(`design.form.badCheck.${check.problem}`)); return }
    if (entry && foreign) { await saveForeign(entry, foreign, check); return }
    const source = d.source.trim()
    const variants: DesignVariant[] = d.variants.filter((v) => v.text.trim()).map((v) => ({ text: v.text.trim(), ...(v.rejected ? { rejected: true } : {}), ...(v.reason.trim() ? { reason: v.reason.trim() } : {}) }))
    const fields = {
      kind: d.kind, statement: d.statement.trim(), reason: d.reason.trim() || undefined,
      wording: d.wording.trim() || undefined, date: d.date.trim() || undefined, known: d.known || undefined,
      variants: variants.length ? variants : undefined, check: check ?? undefined
    }
    if (!entry) {
      const links = [...(d.linkSelection ? parts.map((id) => ({ kind: 'part' as const, id })) : []), ...(d.step ? [{ kind: 'step' as const, id: d.step }] : [])]
      const raw = Object.fromEntries(Object.entries({
        ...fields, provenance: source ? { source } : undefined, links: links.length ? links : undefined, relations: d.relationTo ? [{ kind: d.relationKind, to: d.relationTo }] : undefined
      }).filter(([, v]) => v !== undefined))
      if (await applyInWindow('addEntry', [raw])) onDone()
      return
    }
    // only what changed; a field emptied is removed (null)
    const patch: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(fields)) if (!sameJson(v, (entry as unknown as Record<string, unknown>)[k])) patch[k] = v ?? null
    // the source is one field of the provenance: the rest of it stays as written
    // text-ok: the source the form changes, as written (a quote)
    if (source !== (entry.provenance?.source ?? '')) {
      // text-ok: as above
      const { source: _was, ...rest } = entry.provenance ?? {}
      const provenance = { ...rest, ...(source ? { source } : {}) }
      patch.provenance = Object.keys(provenance).length ? provenance : null
    }
    if (!Object.keys(patch).length) { onDone(); return }
    if (await applyInWindow('updateEntry', [entry.id, patch])) onDone()
  }

  /**
   * An entry written in the other language, saved from a form in the window's: its texts as their translation into the
   * window's language (translateEntry, by a person: read), the rest as fields (updateEntry), in one write. A text
   * emptied takes its translation away; the entry's own texts are not touched.
   */
  const saveForeign = async (e: DesignEntry, l: Lang, check: ReturnType<typeof readCheck>): Promise<void> => {
    const texts: Record<string, string | null> = {}
    const put = (path: string, value: string): void => {
      const now = inLang(e, path, l)
      const next = value.trim()
      if (next === now.trim() || (!next && !translationOf(e, path, l))) return
      texts[path] = next || null
    }
    put('statement', d.statement)
    put('reason', d.reason)
    d.variants.forEach((v, i) => { if (e.variants?.[i]) { put(`variants[${i}].text`, v.text); put(`variants[${i}].reason`, v.reason) } })
    const source = d.source.trim()
    // the fields that are no text in a language: as they are in the form; a variant's "rejected" too
    const variants = e.variants?.map((v, i) => {
      if (!!d.variants[i]?.rejected === !!v.rejected) return v
      const { rejected: _r, ...rest } = v
      return d.variants[i]?.rejected ? { ...rest, rejected: true } : rest
    })
    const fields = { kind: d.kind, wording: d.wording.trim() || undefined, date: d.date.trim() || undefined, known: d.known || undefined, check: check ?? undefined, variants }
    const patch: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(fields)) if (!sameJson(v, (e as unknown as Record<string, unknown>)[k])) patch[k] = v ?? null
    // text-ok: as above
    if (source !== (e.provenance?.source ?? '')) {
      // text-ok: as above
      const { source: _was, ...rest } = e.provenance ?? {}
      const provenance = { ...rest, ...(source ? { source } : {}) }
      patch.provenance = Object.keys(provenance).length ? provenance : null
    }
    if (!Object.keys(patch).length && !Object.keys(texts).length) { onDone(); return }
    const written = await writeInWindow((apply) => {
      if (Object.keys(patch).length) apply('updateEntry', [e.id, patch])
      if (Object.keys(texts).length) apply('translateEntry', [e.id, l, texts])
    })
    if (written) onDone()
  }

  const row = 'flex flex-wrap items-center gap-2'
  const label = 'text-chrome-muted'
  return (
    <div className="mb-2 rounded border border-action/60 px-2 py-2 text-xs space-y-1.5" data-testid="design-form" data-id={entry?.id ?? ''} data-writes={foreign ?? ''}>
      {foreign && langs && (
        <p className="text-chrome-muted" data-testid="design-form-foreign">
          {t('texts.entries.form.foreign', { lang: t(`texts.entries.lang.${foreign}`), other: t(`texts.entries.lang.${langs.base}`) })}
        </p>
      )}
      <div className={row}>
        <label className={`${row} gap-1`}><span className={label}>{t('design.form.kind')}</span>
          <select className={FIELD_CLASS} value={d.kind} onChange={(e) => set({ kind: e.target.value as EntryKind })} data-testid="design-form-kind">
            {ENTRY_KINDS.map((k) => <option key={k} value={k}>{t(`design.kind.${k}`)}</option>)}
          </select>
        </label>
        <label className={`${row} gap-1`}><span className={label}>{t('design.form.known')}</span>
          <select className={FIELD_CLASS} value={d.known} onChange={(e) => set({ known: e.target.value as HowKnown | '' })} data-testid="design-form-known">
            <option value="">—</option>
            {HOW_KNOWN.map((k) => <option key={k} value={k}>{t(`design.known.${k}`)}</option>)}
          </select>
        </label>
        <label className={`${row} gap-1`}><span className={label}>{t('design.form.date')}</span>
          <input type="text" className={`${FIELD_CLASS} w-28`} value={d.date} placeholder={t('design.form.datePlaceholder')} onChange={(e) => set({ date: e.target.value })} data-testid="design-form-date" />
        </label>
      </div>
      <input type="text" className={`${FIELD_CLASS} w-full`} value={d.statement} placeholder={ownText('statement') ?? t('design.form.statement')} aria-label={t('design.form.statement')}
        onChange={(e) => set({ statement: e.target.value })} data-testid="design-form-statement" />
      <textarea rows={2} className={`${FIELD_CLASS} w-full`} value={d.reason} placeholder={ownText('reason') ?? t('design.form.entryReason')} aria-label={t('design.form.entryReason')}
        onChange={(e) => set({ reason: e.target.value })} data-testid="design-form-reason" />
      <textarea rows={2} className={`${FIELD_CLASS} w-full`} value={d.wording} placeholder={t('design.form.wording')} aria-label={t('design.form.wording')}
        onChange={(e) => set({ wording: e.target.value })} data-testid="design-form-wording" />
      <input type="text" className={`${FIELD_CLASS} w-full`} value={d.source} placeholder={t('design.form.source')} aria-label={t('design.form.source')}
        onChange={(e) => set({ source: e.target.value })} data-testid="design-form-source" />

      {/* variants considered and rejected */}
      <div className="space-y-1">
        {d.variants.map((v, i) => (
          <div key={i} className={row} data-testid="design-form-variant">
            <input type="text" className={`${FIELD_CLASS} flex-1 min-w-[10rem]`} value={v.text} placeholder={ownText(`variants[${i}].text`) ?? t('design.form.variant')} aria-label={t('design.form.variant')}
              onChange={(e) => set({ variants: d.variants.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} data-testid="design-form-variant-text" />
            <label className={`${row} gap-1`}>
              <input type="checkbox" className={CHECK_CLASS} checked={v.rejected} onChange={(e) => set({ variants: d.variants.map((x, k) => (k === i ? { ...x, rejected: e.target.checked } : x)) })} data-testid="design-form-variant-rejected" />
              {t('design.panel.rejected')}
            </label>
            <input type="text" className={`${FIELD_CLASS} flex-1 min-w-[8rem]`} value={v.reason} placeholder={ownText(`variants[${i}].reason`) ?? t('design.form.reason')} aria-label={t('design.form.reason')}
              onChange={(e) => set({ variants: d.variants.map((x, k) => (k === i ? { ...x, reason: e.target.value } : x)) })} data-testid="design-form-variant-reason" />
            {/* a variant is added or removed in the entry's own language */}
            <Button size="sm" variant="ghost" disabled={!!foreign} onClick={() => set({ variants: d.variants.filter((_, k) => k !== i) })} aria-label={t('design.form.removeVariant')}>✕</Button>
          </div>
        ))}
        <Button size="sm" disabled={!!foreign} onClick={() => set({ variants: [...d.variants, { text: '', rejected: true, reason: '' }] })} data-testid="design-form-variant-add">{t('design.form.addVariant')}</Button>
      </div>

      {/* the criterion the app evaluates on the parts the entry points at */}
      <div className={row}>
        <label className={`${row} gap-1`}><span className={label}>{t('design.check.label')}</span>
          <select className={FIELD_CLASS} value={d.check.kind} onChange={(e) => setCheck({ kind: e.target.value as CheckKind | '' })} data-testid="design-form-check">
            <option value="">{t('design.form.noCheck')}</option>
            {CHECK_KINDS.map((k) => <option key={k} value={k}>{t(`design.form.checkKind.${k}`)}</option>)}
          </select>
        </label>
        {d.check.kind === 'dimension' && <>
          <select className={FIELD_CLASS} value={d.check.field} onChange={(e) => setCheck({ field: e.target.value as DimensionField })} data-testid="design-form-check-field" aria-label={t('design.form.field')}>
            {DIMENSION_FIELDS.map((f) => <option key={f} value={f}>{t(`design.field.${f}`)}</option>)}
          </select>
          <input type="text" className={`${FIELD_CLASS} w-20`} value={d.check.min} placeholder={`${t('design.form.min')} (${unit})`} aria-label={t('design.form.min')} onChange={(e) => setCheck({ min: e.target.value })} data-testid="design-form-check-min" />
          <input type="text" className={`${FIELD_CLASS} w-20`} value={d.check.max} placeholder={`${t('design.form.max')} (${unit})`} aria-label={t('design.form.max')} onChange={(e) => setCheck({ max: e.target.value })} data-testid="design-form-check-max" />
        </>}
        {d.check.kind === 'jointType' && (
          <select className={FIELD_CLASS} value={d.check.type} onChange={(e) => setCheck({ type: e.target.value as JointType })} data-testid="design-form-check-type" aria-label={t('design.form.jointType')}>
            {JOINT_TYPES.map((j) => <option key={j} value={j}>{t(`joints.${j}`)}</option>)}
          </select>
        )}
        {d.check.kind === 'machining' && <>
          <select className={FIELD_CLASS} value={d.check.machining} onChange={(e) => setCheck({ machining: e.target.value as MachiningKind })} aria-label={t('design.form.machining')}>
            {MACHINING_KINDS.map((m) => <option key={m} value={m}>{t(`machining.kind.${m}`)}</option>)}
          </select>
          <select className={FIELD_CLASS} value={d.check.face} onChange={(e) => setCheck({ face: e.target.value as CheckDraft['face'] })} aria-label={t('design.form.face')}>
            <option value="">—</option>
            <option value="min">{t('design.face.min')}</option>
            <option value="max">{t('design.face.max')}</option>
          </select>
          <select className={FIELD_CLASS} value={d.check.edge} onChange={(e) => setCheck({ edge: e.target.value as CheckDraft['edge'] })} aria-label={t('design.form.edge')}>
            <option value="">—</option>
            {EDGES.map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}
          </select>
        </>}
        {d.check.kind === 'role' && (
          <select className={FIELD_CLASS} value={d.check.role} onChange={(e) => setCheck({ role: e.target.value as BoardRole })} aria-label={t('role.label')}>
            {BOARD_ROLES.map((r) => <option key={r} value={r}>{t(roleKey(r))}</option>)}
          </select>
        )}
      </div>

      {/* a new entry: the parts selected in the model, a step it is checked at, a relation */}
      {!entry && (
        <div className={row}>
          <label className={`${row} gap-1`} title={parts.map((id) => partTitleOf(index, id, lang)).join(', ')}>
            <input type="checkbox" className={CHECK_CLASS} checked={d.linkSelection && parts.length > 0} disabled={!parts.length}
              onChange={(e) => set({ linkSelection: e.target.checked })} data-testid="design-form-link-selection" />
            {t('design.form.linkSelection', { count: parts.length })}
          </label>
          <label className={`${row} gap-1`}><span className={label}>{t('design.form.step')}</span>
            <select className={FIELD_CLASS} value={d.step} onChange={(e) => set({ step: e.target.value })} data-testid="design-form-step">
              <option value="">—</option>
              {steps.map((s, i) => <option key={s.id} value={s.id}>{`${i + 1} · ${printText('step', s, 'title', lang, tl)}`}</option>)}
            </select>
          </label>
          {others.length > 0 && (
            <label className={`${row} gap-1`}><span className={label}>{t('design.form.relation')}</span>
              <select className={FIELD_CLASS} value={d.relationKind} onChange={(e) => set({ relationKind: e.target.value as Draft['relationKind'] })} data-testid="design-form-relation-kind" aria-label={t('design.form.relationKind')}>
                {RELATION_KINDS.filter((k) => k !== 'supersedes').map((k) => <option key={k} value={k}>{t(`design.relation.${k}`)}</option>)}
              </select>
              <select className={FIELD_CLASS} value={d.relationTo} onChange={(e) => set({ relationTo: e.target.value })} data-testid="design-form-relation-to" aria-label={t('design.form.relationTo')}>
                <option value="">—</option>
                {others.map((e) => <option key={e.id} value={e.id}>{`${e.id} ${entryPrint(e, 'statement', lang, tl)}`.slice(0, 60)}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      {/* a refused write is an input problem: the danger token, not a state (decision 0181) */}
      {problem && <p className="text-danger-text" data-testid="design-form-problem">{problem}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onDone} data-testid="design-form-cancel">{t('design.form.cancel')}</Button>
        <Button size="sm" variant="primary" onClick={() => { void save() }} data-testid="design-form-save">{entry ? t('design.form.saveEdit') : t('design.form.saveNew')}</Button>
      </div>
    </div>
  )
}

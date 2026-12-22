import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { SEVERITY_STATE, type Severity } from '../../utils/findings'
import { STATE_CLASSES, type UiState } from '../../utils/stateColors'
import { useEntriesHash } from '../../assistant/entries'
import { shownProposal, useProposals, type CheckEffect, type DesignProposal, type EffectFinding, type EntriesProposal, type PartChange } from '../../assistant/proposals'
import { acceptProposal, discardProposal } from '../../assistant/run'
import { handFindings } from '../../assistant/window'
import { useFindings } from '../findings/useFindings'
import { Button, IconButton } from '../ui/Dialog'
import { ShownText } from '../ui/ShownText'
import { RIGHT_COLUMN_PX } from '../layout/layoutRules'
import { UNREAD_MARK } from '../../utils/texts'
import { shortAnswer, type StaticAnswer } from '../../utils/staticLevels'
import { proposalCardPlace, type CardPlace } from './proposalCardPlace'

/*
 * The assistant's proposal, for the person (spec 11 part 3, decision 0343): a card over the canvas while one waits. It
 * says what would change — the parts that would be added, changed and removed, and the change in the app's own words —
 * and what that would do to the checks, and offers the two things only the person does: accept, or discard. Nothing
 * has changed while it shows; the 3D view draws the same proposal (./ProposalPreview3D).
 *
 * A proposal made for another state of the model says so and cannot be accepted; in a workspace that reads the design
 * none can. The effect on the checks is in the checks' own colours (utils/stateColors): a finding that would come is
 * shown as bad as it is. The proposal itself is no state of a check and has none of those colours.
 *
 * It sits in the canvas' top right corner, where no other card of the canvas is anchored, and keeps clear of the
 * cards there are (./proposalCardPlace). The realistic look of the 3D view draws no proposal: while a change waits,
 * the view goes back to the working look, and the card says so.
 */

/** How many lines of a list the card shows before it folds the rest into "and N more" */
const SHOWN = 6

const SIGN: Record<PartChange['what'], string> = { added: '+', changed: '→', removed: '−' }
/** The state whose colour the statics' answer has (utils/staticLevels staticAnswer): never green, "parts hold" is grey */
const VERDICT_STATE: Record<StaticAnswer['verdict'], UiState> = { none: 'notChecked', fails: 'critical', unsure: 'unknown', warnings: 'warning', partsHold: 'ok' }

/** The list of findings the window shows, handed to the assistant's tools whenever it changes (assistant/window.ts):
 *  the card is always there, so the tools read the one list the views show and run no check of their own */
function useHandFindings(): void {
  const list = useFindings()
  const project = useProjectStore((s) => s.project)
  useEffect(() => { handFindings(list, project) }, [list, project])
}

/**
 * Where the card sits in its canvas area (./proposalCardPlace): measured from the area and from the floating
 * properties card, again whenever either changes its size or the properties card comes or goes.
 */
function useCardPlace(ref: React.RefObject<HTMLElement | null>, columnOver: boolean, shown: boolean): CardPlace | null {
  const [place, setPlace] = useState<CardPlace | null>(null)
  useLayoutEffect(() => {
    const area = ref.current?.closest<HTMLElement>('[data-canvas-area]')
    if (!shown || !area) return
    const floatingCard = (): HTMLElement | null => area.querySelector<HTMLElement>('[data-testid="properties-card"][data-docked="false"]')
    const measure = (): void => {
      const floating = floatingCard()
      const next = proposalCardPlace({ width: area.clientWidth, height: area.clientHeight }, columnOver ? RIGHT_COLUMN_PX : 0, floating ? { width: floating.offsetWidth, height: floating.offsetHeight } : null)
      setPlace((p) => (p && p.right === next.right && p.width === next.width && p.maxHeight === next.maxHeight ? p : next))
    }
    const sizes = new ResizeObserver(measure)
    const watch = (): void => {
      sizes.disconnect()
      sizes.observe(area)
      const floating = floatingCard()
      if (floating) sizes.observe(floating)
      measure()
    }
    // the properties card comes and goes with the selection
    const children = new MutationObserver(watch)
    children.observe(area, { childList: true })
    watch()
    return () => { sizes.disconnect(); children.disconnect() }
  }, [ref, columnOver, shown])
  return place
}

function More({ count }: { count: number }) {
  const { t } = useTranslation()
  return count > 0 ? <li className="text-chrome-hint">{t('proposal.more', { count })}</li> : null
}

function FindingRows({ title, list, testId }: { title: string; list: EffectFinding[]; testId: string }) {
  if (!list.length) return null
  return (
    <div className="mt-1" data-testid={testId} data-count={list.length}>
      <div className="text-chrome-muted">{title}</div>
      <ul className="mt-0.5 space-y-0.5">
        {list.slice(0, SHOWN).map((f) => {
          const state = SEVERITY_STATE[f.severity as Severity] ?? 'unknown'
          return (
            <li key={f.key} className="flex gap-1.5" data-severity={f.severity}>
              <span aria-hidden="true" className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${STATE_CLASSES[state].dot}`} />
              <span className={state === 'ok' ? 'text-chrome-secondary' : STATE_CLASSES[state].soft}>{f.text}</span>
            </li>
          )
        })}
        <More count={list.length - SHOWN} />
      </ul>
    </div>
  )
}

function Effect({ p }: { p: DesignProposal }) {
  const { t } = useTranslation()
  const e: CheckEffect | null = p.effect
  if (!e) {
    return (
      <div className={p.effectFailed ? STATE_CLASSES.unknown.soft : 'text-chrome-hint'} data-testid="proposal-effect" data-state={p.effectFailed ? 'failed' : 'pending'}>
        {p.effectFailed ? t('proposal.effectFailed', { why: p.effectFailed }) : t('proposal.effectPending')}
      </div>
    )
  }
  const same = !e.gone.length && !e.come.length && !e.changed.length && !e.keyDimensions.length && e.statics.before === e.statics.after
  // the same few words as the legend's head, and once behind both what neither answer covers (utils/staticLevels, decision 0471)
  const words = (v: StaticAnswer['verdict']): ReturnType<typeof shortAnswer> => shortAnswer(v, (k, o) => t(k, o ?? {}))
  const verdict = (v: StaticAnswer['verdict']): React.ReactNode => <span className={VERDICT_STATE[v] !== 'ok' ? STATE_CLASSES[VERDICT_STATE[v]].soft : ''}>{words(v).answer}</span>
  const notChecked = words(e.statics.after).notChecked ?? words(e.statics.before).notChecked
  return (
    <div data-testid="proposal-effect" data-state="done" data-gone={e.gone.length} data-come={e.come.length} data-changed={e.changed.length} data-key-dims={e.keyDimensions.length}>
      <div data-testid="proposal-statics">{t('proposal.staticsLabel')}: {verdict(e.statics.before)} → {verdict(e.statics.after)}{notChecked && <span className={STATE_CLASSES.notChecked.soft} data-testid="proposal-statics-not-checked"> ({notChecked})</span>}</div>
      {same && <div className="text-chrome-secondary" data-testid="proposal-effect-none">{t('proposal.effectNone')}</div>}
      <FindingRows title={t('proposal.gone', { count: e.gone.length })} list={e.gone} testId="proposal-gone" />
      <FindingRows title={t('proposal.come', { count: e.come.length })} list={e.come} testId="proposal-come" />
      <FindingRows title={t('proposal.changedFindings', { count: e.changed.length })} list={e.changed.map((c) => c.after)} testId="proposal-changed" />
      {e.keyDimensions.length > 0 && (
        <div className="mt-1" data-testid="proposal-key-dims">
          <div className="text-chrome-muted">{t('proposal.keyDims', { count: e.keyDimensions.length })}</div>
          <ul className="mt-0.5 space-y-0.5">
            {e.keyDimensions.slice(0, SHOWN).map((k) => (
              <li key={k.id} data-state-before={k.stateBefore ?? ''} data-state-after={k.stateAfter ?? ''}>
                <div className="text-chrome-hint">{t('proposal.was')}: {k.before ?? t('proposal.notThere')}</div>
                <div className={k.stateAfter === 'out' ? STATE_CLASSES.critical.soft : k.stateAfter === 'unknown' ? STATE_CLASSES.unknown.soft : ''}>{t('proposal.now')}: {k.after ?? t('proposal.notThere')}</div>
              </li>
            ))}
            <More count={e.keyDimensions.length - SHOWN} />
          </ul>
        </div>
      )}
      {e.notWorkedOut.length > 0 && (
        <div className="mt-1 text-chrome-hint" data-testid="proposal-not-worked-out">{t('proposal.notWorkedOut', { kinds: e.notWorkedOut.map((k) => t(`findings.kind.${k}`)).join(', ') })}</div>
      )}
      {e.standsNotWorkedOut > 0 && <div className="text-chrome-hint">{t('proposal.stands', { count: e.standsNotWorkedOut })}</div>}
    </div>
  )
}

function DesignBody({ p }: { p: DesignProposal }) {
  const { t } = useTranslation()
  return (
    <>
      <section data-testid="proposal-changes">
        <h3 className="font-semibold text-chrome-text">{t('proposal.wouldChange')}</h3>
        {p.parts.length === 0 && <div className="text-chrome-secondary">{t('proposal.noParts')}</div>}
        <ul className="mt-0.5 space-y-0.5">
          {p.parts.slice(0, SHOWN * 2).map((c) => (
            <li key={c.id} className="flex gap-1.5" data-testid="proposal-part" data-what={c.what} data-id={c.id} data-moved={c.moved ? 'true' : undefined}
              title={c.counts ? undefined : t('proposal.parts.unticked')}>
              <span aria-hidden="true" className="w-3 shrink-0 text-center font-mono text-ai">{SIGN[c.what]}</span>
              <span className={`min-w-0 flex-1 ${c.what === 'removed' ? 'line-through decoration-chrome-hint' : ''}`}>{c.title}</span>
              <span className="shrink-0 text-chrome-muted">{t(`proposal.parts.${c.what === 'changed' && c.moved ? 'moved' : c.what}`)}{c.counts ? '' : ' *'}</span>
            </li>
          ))}
          <More count={p.parts.length - SHOWN * 2} />
        </ul>
        {p.parts.some((c) => !c.counts) && <div className="mt-0.5 text-chrome-hint">* {t('proposal.parts.unticked')}</div>}
        {p.notes.map((note, i) => <div key={i} className={`mt-1 ${STATE_CLASSES.warning.soft}`} data-testid="proposal-note">{note}</div>)}
        <details className="mt-1">
          <summary className="cursor-pointer text-chrome-muted outline-none hover:text-chrome-text focus-visible:ring-1 focus-visible:ring-action" data-testid="proposal-in-words">{t('proposal.inWords', { count: p.changes.length })}</summary>
          <ul className="mt-0.5 space-y-0.5 text-chrome-secondary" data-testid="proposal-lines">
            {p.changes.slice(0, SHOWN * 5).map((line, i) => <li key={i}>{line}</li>)}
            <More count={p.changes.length - SHOWN * 5} />
          </ul>
        </details>
      </section>
      <section className="mt-2">
        <h3 className="font-semibold text-chrome-text">{t('proposal.effect')}</h3>
        <Effect p={p} />
      </section>
    </>
  )
}

function EntriesBody({ p }: { p: EntriesProposal }) {
  const { t } = useTranslation()
  return (
    <section data-testid="proposal-entries">
      <h3 className="font-semibold text-chrome-text">{t('proposal.entries')}</h3>
      <ul className="mt-0.5 space-y-1">
        {p.entries.slice(0, SHOWN).map((e) => (
          <li key={e.id} data-testid="proposal-entry" data-id={e.id} data-what={e.what}>
            <div>
              <span className="font-mono text-chrome-muted">{e.id}</span>{' '}
              <span className="text-chrome-muted">{e.kind} · {e.status} · {t(e.what === 'added' ? 'proposal.entryAdded' : 'proposal.entryChanged')}</span>
            </div>
            {/* in the window's language, with its marks where the project states its texts' language (spec 13) */}
            <div>{e.shown ? <ShownText shown={e.shown} base={e.base} testId="proposal-entry-statement" /> : e.statement}</div>
            {e.points.length > 0 && <div className="text-chrome-hint">{t('proposal.pointsAt')}: {e.points.join('; ')}</div>}
            {/* what it writes beside the entry's texts in the other language: read by no person until confirmed (decision 0422) */}
            {e.translations && e.translations.length > 0 && (
              <div className="mt-0.5" data-testid="proposal-entry-translations">
                <div className="text-chrome-muted">{t('texts.assistant.translations')}</div>
                <ul>
                  {e.translations.map((x) => (
                    <li key={`${x.lang}:${x.path}`} data-lang={x.lang} data-path={x.path} lang={x.lang}>
                      <span className="font-mono text-chrome-muted">{x.lang.toUpperCase()}</span> · {x.label}{x.quote ? ` (${t('texts.mark.quote')})` : ''}: {x.text === null ? t('texts.field.same') : x.text}<span className="text-chrome-muted"> {UNREAD_MARK}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* the criterion the app checks by rule once a person decides the entry (spec 11 part 5) */}
            {e.criterion && <div className="text-chrome-hint" data-testid="proposal-entry-criterion">{t('design.check.label')}: {e.criterion}</div>}
            {/* the result from the web the entry would hold: where, when, and the passage — never the page (decision 0363) */}
            {e.web && (
              <div className="text-chrome-hint" data-testid="proposal-entry-web">
                <div>{t('design.web.label')}: {e.web.line}</div>
                {e.web.passage && <div className="mt-0.5 border-l-2 border-chrome-divider pl-2 whitespace-pre-wrap break-words">{e.web.passage}</div>}
              </div>
            )}
          </li>
        ))}
        <More count={p.entries.length - SHOWN} />
      </ul>
      {/* a file the person handed over in the conversation: added to the entry and stored whole, if they leave it ticked */}
      {p.files?.map((f) => (
        <label key={f.name} className="mt-1.5 flex items-start gap-1.5" data-testid="proposal-file">
          <input type="checkbox" className="mt-0.5" checked={f.add} onChange={(ev) => useProposals.getState().setFileAdd(p.id, f.name, ev.target.checked)} data-testid="proposal-file-add" />
          <span>{t('proposal.addFile', { name: f.name, entry: f.entryId })}</span>
        </label>
      ))}
      {p.notes?.map((note, i) => <div key={i} className={`mt-1 ${STATE_CLASSES.warning.soft}`} data-testid="proposal-note">{note}</div>)}
    </section>
  )
}

export function ProposalCard({ columnOver = false }: {
  /** The right column lies over the canvas' right edge (App: the layout's column is 'overlay'): the card keeps left of it */
  columnOver?: boolean
} = {}) {
  useHandFindings()
  const { t } = useTranslation()
  const proposal = useProposals(shownProposal)
  const pending = useProposals((s) => s.pending)
  const show = useProposals((s) => s.show)
  const project = useProjectStore((s) => s.project)
  const entriesHash = useEntriesHash()
  const locked = useDesignLocked()
  const lockHint = useDesignHint().readOnly
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLElement | null>(null)
  const place = useCardPlace(ref, columnOver, !!proposal)
  // another project was opened: what was proposed for the one before goes with it (it could never be accepted here)
  useEffect(() => {
    for (const p of pending) if (p.basis.id !== project.id) useProposals.getState().settle(p.id, 'discarded')
  }, [pending, project.id])
  // the realistic look draws no proposal (it shows the piece as it will look, no state and no preview): while a change
  // to the design waits for the model as it is, the 3D view goes back to the working look, and that is said — here
  // and in the line under the view tabs. It is the person's look again once the proposal is accepted or discarded.
  const look = useUIStore((s) => s.viewLook)
  const previewed = !!proposal && proposal.kind === 'design' && project === proposal.basis
  const [lookFor, setLookFor] = useState<string | null>(null)
  const shownId = proposal?.id ?? null
  useEffect(() => {
    if (!previewed || look !== 'realistic' || !shownId) return
    useUIStore.getState().setViewLook('working')
    if (useUIStore.getState().viewLook !== 'working') return
    setLookFor(shownId)
    useUIStore.getState().setExportStatus(t('proposal.workingLook'))
  }, [previewed, look, shownId, t])
  if (!proposal) return null

  // made for another state: never applied, and said (a proposal of entries is bound to the entries file too)
  const stale = project !== proposal.basis || (proposal.kind === 'entries' && entriesHash !== proposal.entriesHash)
  const at = pending.findIndex((p) => p.id === proposal.id)
  const say = (text: string): void => useUIStore.getState().setExportStatus(text)
  const decide = async (run: (id: string) => Promise<{ ok: boolean; text: string }>): Promise<void> => {
    setBusy(true)
    try {
      say((await run(proposal.id)).text)
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside
      ref={ref}
      data-testid="proposal-card"
      data-id={proposal.id}
      data-kind={proposal.kind}
      data-stale={stale ? 'true' : undefined}
      // framing keeps the model clear of it (CameraController, decision 0288)
      data-canvas-inset=""
      aria-label={t('proposal.title')}
      className="absolute z-hud flex flex-col rounded-lg border border-ai/60 bg-chrome-bg/95 text-xs text-chrome-text shadow-2xl"
      // the top right corner, clear of the canvas' other cards (./proposalCardPlace); before it is measured, as in the least model area
      style={place ? { top: place.top, right: place.right, width: place.width, maxHeight: place.maxHeight } : { top: 12, right: 12, width: 272, maxHeight: 'calc(100% - 68px)' }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-chrome-border px-2.5 py-1.5">
        <span className="text-label font-semibold uppercase tracking-wide text-ai-text">{t('proposal.title')}</span>
        <span className="flex-1" />
        {pending.length > 1 && (
          <span className="flex items-center gap-0.5 text-chrome-muted" data-testid="proposal-position">
            <IconButton label={t('proposal.previous')} disabled={at <= 0} onClick={() => show(pending[at - 1].id)}>‹</IconButton>
            <span className="tabular-nums">{t('proposal.position', { n: at + 1, count: pending.length })}</span>
            <IconButton label={t('proposal.next')} disabled={at >= pending.length - 1} onClick={() => show(pending[at + 1].id)}>›</IconButton>
          </span>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
        <div className="mb-1.5 font-medium" data-testid="proposal-title">{proposal.title}</div>
        {stale && <div className={`mb-1.5 rounded border px-1.5 py-1 ${STATE_CLASSES.warning.border} ${STATE_CLASSES.warning.bg} ${STATE_CLASSES.warning.soft}`} data-testid="proposal-stale">{t(proposal.kind === 'design' ? 'proposal.stale' : 'proposal.staleEntries')}</div>}
        {lookFor === proposal.id && <div className="mb-1.5 text-chrome-hint" data-testid="proposal-working-look">{t('proposal.workingLook')}</div>}
        {proposal.kind === 'design' ? <DesignBody p={proposal} /> : <EntriesBody p={proposal} />}
        <div className="mt-2 text-chrome-hint" data-testid="proposal-not-yet">{t(proposal.kind === 'design' ? 'proposal.notYet' : 'proposal.notYetEntries')}</div>
        {proposal.kind === 'design' && proposal.parts.some((c) => c.counts) && <div className="mt-1 text-chrome-hint">{t('proposal.legend')}</div>}
      </div>
      <footer className="flex shrink-0 items-center gap-2 border-t border-chrome-border px-2.5 py-1.5">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => { void decide(discardProposal) }} title={t('proposal.discardTitle')} data-testid="proposal-discard">{t('proposal.discard')}</Button>
        <span className="flex-1" />
        <Button size="sm" variant="primary" disabled={busy || stale || locked} onClick={() => { void decide(acceptProposal) }}
          title={stale ? t(proposal.kind === 'design' ? 'proposal.stale' : 'proposal.staleEntries') : locked ? lockHint : t(proposal.kind === 'design' ? 'proposal.acceptTitle' : 'proposal.acceptEntriesTitle')} data-testid="proposal-accept">{t('proposal.accept')}</Button>
      </footer>
    </aside>
  )
}

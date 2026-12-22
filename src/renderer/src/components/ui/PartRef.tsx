import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { partRefs, partRefTooltip, shownPartRefs, sortedPartIds, PART_REFS_SHOWN } from '../../utils/partRef'
import { useTexts } from '../../hooks/useTexts'
import type { Lang } from '../../types/furniture'
import { showFindingPart } from '../findings/findingJump'

/*
 * A part named by its number (decision 0322). Where a line or a row refers to a part, it shows this chip instead of
 * the part's name: the label the cutting list numbers the part by ("Regal 2", utils/partRef), in the monospace of the
 * lists, in the window's language ("Shelf 2"; the number is the same). Its tooltip is the full name with the cut size; a click selects and frames the part in the model, as a click
 * on a finding does (components/findings/findingJump: in the assembly workspace a part of a later step is shown at its
 * step, in the design a part the eye hid comes back). It is a button whose accessible name is the full name, so the
 * keyboard and a screen reader get what the eye gets on hover. What is written on the cut piece stands behind the label
 * ("Regal 2 · 3b", decision 0467). It knows no workspace and no list: the step panel, the
 * findings and the workshop lists can all use it.
 */

const CHIP = 'inline-block align-baseline font-mono text-meta leading-4 px-1 rounded whitespace-nowrap bg-white/10 text-chrome-text hover:bg-white/20 outline-none focus-visible:ring-2 focus-visible:ring-action'
const FOLD = 'inline-block align-baseline font-mono text-meta leading-4 px-1 rounded whitespace-nowrap text-chrome-secondary hover:text-chrome-text hover:bg-white/10 outline-none focus-visible:ring-2 focus-visible:ring-action'

/** One part by its number; `onPick` replaces what a click does (default: select and frame it in the model). `lang`: in
 *  an output's language (a list in the outputs' language, spec 13); missing: the window's */
export function PartRef({ id, onPick, className = '', lang }: { id: string; onPick?: (id: string) => void; className?: string; lang?: Lang }) {
  const { t, i18n } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const selected = useUIStore((s) => s.selectedBoardIds.includes(id))
  const tx = useTexts(lang)
  const info = partRefs(assemblies, tx).get(id)
  // a part that is no longer in the project: its id, as text (nothing to select)
  if (!info) return <span className="font-mono text-meta text-chrome-muted" data-testid="part-ref-gone">{id}</span>
  const written = info.mark && t('partRef.mark', { mark: info.mark })
  return (
    <button type="button" className={`${CHIP} ${selected ? 'ring-1 ring-action' : ''} ${className}`}
      title={partRefTooltip(info, unit, i18n.language)} aria-label={info.title} aria-description={written && `${partRefTooltip(info, unit, i18n.language)} · ${written}`} aria-pressed={selected}
      onClick={() => (onPick ? onPick(id) : showFindingPart({ partIds: [id] }))}
      data-testid="part-ref" data-part={id}>{info.label}{info.mark && <> · <b title={written} data-testid="part-ref-mark">{info.mark}</b></>}</button>
  )
}

/**
 * Several parts by their numbers, in the order of their labels: up to `max` chips, then "+N", which unfolds the rest
 * in place. `count`: the words of their number ("98 parts") — the list then starts folded to those words alone, for a
 * long list that is information (the parts not checked at a step), and unfolds to every chip.
 */
export function PartRefs({ ids, max = PART_REFS_SHOWN, count, onPick, lang }: { ids: readonly string[]; max?: number; count?: string; onPick?: (id: string) => void; lang?: Lang }) {
  const { t } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const [open, setOpen] = useState(false)
  const sorted = sortedPartIds(assemblies, ids)
  if (count && !open) {
    return (
      <button type="button" className={FOLD} aria-expanded={false} title={t('partRef.show')} onClick={() => setOpen(true)} data-testid="part-refs-count">
        {count} <span aria-hidden="true">▸</span>
      </button>
    )
  }
  const { shown, more } = shownPartRefs(sorted, open, max)
  return (
    <span data-testid="part-refs" data-count={sorted.length}>
      {shown.map((id, i) => <span key={id}>{i > 0 ? ' ' : ''}<PartRef id={id} onPick={onPick} lang={lang} /></span>)}
      {more > 0 && <> <button type="button" className={FOLD} aria-expanded={false} aria-label={t('partRef.more', { count: more })} title={t('partRef.more', { count: more })}
        onClick={() => setOpen(true)} data-testid="part-refs-more">+{more}</button></>}
      {open && (count || sorted.length > max + 1) && <> <button type="button" className={FOLD} aria-expanded={true} aria-label={t('partRef.less')} title={t('partRef.less')}
        onClick={() => setOpen(false)} data-testid="part-refs-less"><span aria-hidden="true">◂</span></button></>}
    </span>
  )
}

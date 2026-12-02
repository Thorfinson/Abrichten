import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FastenerLine } from '../../utils/assemblySteps'
import { fastenerLabel, type Translate } from '../../utils/assemblyInstructions'
import { fastenerGroups } from '../../utils/assemblyLevels'
import { ShownText } from '../ui/ShownText'

const GRIP = 'shrink-0 text-chrome-hint hover:text-chrome-text w-4 text-center'

/**
 * The fixings of a step, from its joints (utils/assemblySteps fastenerLines): one line per kind, size and joint note
 * while they are few. A step with many lines groups those of the same kind and size (utils/assemblyLevels
 * fastenerGroups): the group says its pieces, its lines unfold in place. "›" opens the hand move of a line (level 3).
 */
export function StepFasteners({ lines, onOpen }: { lines: readonly FastenerLine[]; onOpen: (index: number) => void }) {
  const { t, i18n } = useTranslation()
  const tr = t as unknown as Translate
  const lang = i18n.language as 'de' | 'en'
  const [open, setOpen] = useState<readonly string[]>([])
  const groups = fastenerGroups(lines, (l) => fastenerLabel(l, tr, lang))
  // with a group in the list, a line of its own stands in line with the groups' words
  const grouped = groups.some((g) => g.lines.length > 1)
  const row = (x: { line: FastenerLine; index: number }, label: string, inGroup: boolean) => (
    <li key={x.index} className={`flex items-start gap-1 ${inGroup || grouped ? 'pl-3' : ''}`} data-testid="assembly-step-fastener">
      <span className="flex-1 min-w-0 break-words">
        <span className="font-mono font-bold tabular-nums text-chrome-text">{x.line.qty} ×</span> {inGroup ? null : label}
        {/* the joints' note in the window's language with its marks; the lines are grouped by the note as stored */}
        {x.line.noteOf && <span className="text-chrome-muted">{inGroup ? ' ' : ', '}<ShownText kind="joint" owner={x.line.noteOf} path="note" /></span>}
        {inGroup && !x.line.noteOf && <span className="text-chrome-muted"> {t('montage.fastenerPlain')}</span>}
      </span>
      <button type="button" className={GRIP} onClick={() => onOpen(x.index)}
        title={t('montage.level.open')} aria-label={`${t('montage.level.open')}: ${label}`} data-testid="assembly-open-fastener">›</button>
    </li>
  )
  return (
    <ul className="space-y-0.5 text-meta text-chrome-secondary" data-testid="assembly-step-fasteners">
      {groups.map((g) => {
        if (g.lines.length === 1) return row(g.lines[0], g.label, false)
        const on = open.includes(g.label)
        return (
          <li key={g.label} data-testid="assembly-step-fastener-group" data-lines={g.lines.length}>
            <button type="button" className="w-full flex items-baseline gap-1 text-left hover:text-chrome-text" aria-expanded={on}
              onClick={() => setOpen(on ? open.filter((x) => x !== g.label) : [...open, g.label])}>
              <span aria-hidden="true" className="w-2 shrink-0 text-chrome-hint">{on ? '▾' : '▸'}</span>
              <span className="flex-1 min-w-0"><span className="font-mono font-bold tabular-nums text-chrome-text">{g.qty} ×</span> {g.label}</span>
              <span className="shrink-0 text-chrome-muted">{t('montage.fastenerLines', { count: g.lines.length })}</span>
            </button>
            {on && <ul className="mt-0.5 space-y-0.5">{g.lines.map((x) => row(x, g.label, true))}</ul>}
          </li>
        )
      })}
    </ul>
  )
}

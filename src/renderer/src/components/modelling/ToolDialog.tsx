import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, FIELD_CLASS, LABEL_CLASS } from '../ui/Dialog'
import { useModellingStore } from '../../store/useModellingStore'
import { useProjectStore } from '../../store/useProjectStore'
import { usePartLabels } from '../../hooks/usePartLabels'
import { partTitle } from '../../utils/partLabel'
import type { NumberField } from '../../hooks/useNumberField'

/**
 * The frame of every modelling tool's dialog (decisions 0150–0158): the app's one dialog look, closed by its × button,
 * a click beside it, or Esc — handled here, since the tools keep their own small store (store/useModellingStore) and
 * the window's Esc closes only the UI store's panels.
 */
export function ToolDialog({ title, testId, children, footer, className = 'w-[720px]' }: { title: string; testId: string; children: ReactNode; footer?: ReactNode; className?: string }) {
  const close = useModellingStore((s) => s.close)
  return (
    <div data-testid={testId} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close() } }}>
      <Dialog title={title} onClose={close} className={className} footer={footer}>{children}</Dialog>
    </div>
  )
}

/** A labelled browser number field of a tool's dialog (read with numberFieldValue, hooks/useNumberField) */
export function NumField({ label, field, unit = 'mm', testId, className = 'w-24' }: { label: string; field: NumberField; unit?: string; testId?: string; className?: string }) {
  return (
    <label className="flex flex-col">
      <span className={LABEL_CLASS}>{label}</span>
      <span className="flex items-center gap-1">
        <input type="number" value={field.text} onChange={field.onChange} aria-label={label} aria-invalid={field.value === null || undefined}
          className={`${FIELD_CLASS} ${className} text-right`} data-testid={testId} />
        {unit && <span className="text-xs text-chrome-hint">{unit}</span>}
      </span>
    </label>
  )
}

/** A part as every list names it: its label and its name ("Regal 2 Boden"), by id; the id when it is gone */
export function usePartTitle(): (id: string) => string {
  const labels = usePartLabels()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  return (id) => {
    const b = assemblies.flatMap((a) => a.boards).find((x) => x.id === id)
    return b ? partTitle(labels.get(id), b.name) : id
  }
}

/** The room axes as the tools offer them: height, left to right, depth */
export function useAxisWords(): Record<'x' | 'y' | 'z', string> {
  const { t } = useTranslation()
  return { x: t('modelling.axis.x'), y: t('modelling.axis.y'), z: t('modelling.axis.z') }
}

import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { Button, CloseButton, Dialog, IconButton, type DialogProps } from '../ui/Dialog'
import { Icon } from '../layout/Icon'
import { ReleaseMark } from '../release/ReleaseMark'
import type { ReleaseMark as Mark } from '../../utils/releaseText'
import { useOutputModelShown, useOutputSlot } from './OutputDock'
import { OutputLanguageSwitch } from './OutputLanguageSwitch'
import { PART_ROW_CLASSES, usePartRowLink } from './partRowLink'

/*
 * The outer frame of a workshop output's panel (decision 0328): the cut list, the bar plan, the sheet layout, the
 * drilling list, the shop drawings, the order list, the workshop binder, the plan set and the key dimensions.
 *
 * - In the design and assembly workspaces it is the one dialog (components/ui/Dialog), as before: same size, title,
 *   footer and Esc.
 * - In the manufacturing workspace it is docked in the main area beside the model (OutputDock): a region named by the
 *   output's title, with a header (the title, the model's switch, the close), the panel's body and its footer. It is
 *   no modal: no backdrop, no focus trap, and Esc does not close it (store topModal leaves it out).
 *
 * A panel passes its footer without a close button: the dialog adds "Schließen" as its last button, the docked pane
 * closes with the × of its header. Its release band is OutputReleaseMark: shown in the dialog, left out where docked.
 */

/** An output's panel shows docked (the manufacturing workspace), not as a dialog */
export const useOutputIsDocked = (): boolean => useUIStore((s) => s.workspace === 'manufacturing')

export type OutputFrameProps = Pick<DialogProps, 'title' | 'titleId' | 'onClose' | 'children' | 'footer' | 'headerExtra' | 'size' | 'tall' | 'bodyClassName'> & {
  /** The output is in the output language (outputWords): its words and the project's texts, on screen and on paper.
   *  The frame then shows the language switch in its header. An output turns it on as it prints its texts through the
   *  resolver (spec 13); the last step of spec 13 makes the switch the frame's own, on every output. */
  languageSwitch?: boolean
}

export function OutputFrame({ footer, languageSwitch = false, ...props }: OutputFrameProps) {
  const { t } = useTranslation()
  const docked = useOutputIsDocked()
  const headerExtra = languageSwitch ? <><OutputLanguageSwitch />{props.headerExtra}</> : props.headerExtra
  if (docked) return <DockedOutput footer={footer} {...props} headerExtra={headerExtra} />
  return <Dialog {...props} headerExtra={headerExtra} footer={<>{footer}<Button onClick={props.onClose}>{t('ui.close')}</Button></>} />
}

function DockedOutput({ title, titleId, onClose, children, footer, headerExtra, bodyClassName = 'overflow-y-auto p-4' }: Omit<OutputFrameProps, 'languageSwitch'>) {
  const { t } = useTranslation()
  const slot = useOutputSlot((s) => s.slot)
  const generatedId = useId()
  const labelId = titleId ?? `output-title-${generatedId}`
  const [pane, setPane] = useState<HTMLElement | null>(null)
  // a row and its part are linked (partRowLink): the rows that name their part choose it, and follow the model's selection
  const link = usePartRowLink(pane)
  const modelShown = useOutputModelShown()
  const setModelShown = useUIStore((s) => s.setOutputModelShown)
  if (!slot) return null
  // closed with its ×, the pane goes and takes the focus with it: it is handed back to the output's entry in the
  // column, the index it was opened from (a dialog hands it back the same way, hooks/useKeyboard useDialogFocus)
  const close = (): void => {
    const entry = document.querySelector<HTMLElement>('[data-output-index] [aria-current="true"]')
    onClose()
    entry?.focus({ preventScroll: true })
  }
  return createPortal(
    <section
      ref={setPane}
      role="region"
      aria-labelledby={labelId}
      data-testid="output-pane"
      className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-chrome-bg text-chrome-text select-text [color-scheme:dark] ${PART_ROW_CLASSES}`}
      onClick={link.onClick}
      onKeyDown={link.onKeyDown}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-chrome-border px-3">
        <h2 id={labelId} className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        {headerExtra}
        {/* the model beside the output: a linked view one can put away to read the output at full width */}
        <IconButton label={t('manufacturing.modelBeside')} aria-pressed={modelShown} onClick={() => setModelShown(!modelShown)} data-testid="output-model-toggle"
          className={modelShown ? 'bg-chrome-surface text-chrome-text!' : ''}>
          <Icon name="sidebar" className="h-3.5 w-3.5 -scale-x-100" />
        </IconButton>
        <CloseButton onClose={close} size="sm" testId="output-close" />
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
      {/* the output's buttons, at a pane's size: a dialog's footer buttons are larger than a docked pane has room for */}
      {footer && (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 border-t border-chrome-border px-3 py-1.5 [&_button]:px-2.5 [&_button]:py-1 [&_button]:text-xs" data-testid="output-footer">
          {footer}
        </div>
      )}
    </section>,
    slot
  )
}

/**
 * The release state as a band inside an output (components/release/ReleaseMark) — in a dialog only. Docked in the
 * manufacturing workspace the workspace's band right above the pane says the state, with the way to the release gate,
 * and the column's release card says what changed since a release (decision 0329): one state, said once. What is
 * printed, and its preview, keep every mark (the paper is read without the window).
 */
export function OutputReleaseMark({ mark, className }: { mark: Mark; className?: string }) {
  const docked = useOutputIsDocked()
  if (docked) return null
  return <ReleaseMark mark={mark} className={className} />
}

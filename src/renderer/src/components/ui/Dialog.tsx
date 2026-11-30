import { useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { useTranslation } from 'react-i18next'
import { useDialogFocus } from '../../hooks/useKeyboard'

/*
 * The one dialog look of the app (dark "Warm Zinc" chrome).
 *
 *   <Dialog title="Zuschnittliste" onClose={close} size="xl"
 *           headerExtra={<Badge/>}
 *           footer={<>
 *             <span className="mr-auto text-xs text-chrome-muted">3 Teile</span>
 *             <Button onClick={print}>PDF drucken</Button>
 *             <Button variant="primary" onClick={exportCsv}>CSV</Button>
 *           </>}>
 *     …scrolling body…
 *   </Dialog>
 *
 * - Render it only while the dialog is open (`if (!show) return null` in the
 *   panel): mounting moves focus in and traps Tab, unmounting hands focus back
 *   (useDialogFocus).
 * - Esc is NOT handled here: useKeyboard closes the topmost modal centrally.
 *   A field whose Esc cancels its own edit calls e.preventDefault().
 * - A click beside the panel (pressed and released there) and the × button call onClose.
 * - Header and footer stay put; only the body scrolls (max 85vh).
 * - Four widths (decision 0296): sm 480, md 640 (the default), lg 900, xl 1180 px, never wider than the window;
 *   `tall` for a document or a long list (85vh). `placement="right"` is a drawer at the window's right edge between
 *   the toolbar and the status bar (the panel hub). No other overlay covers the window (tests/unit/dialogs.test.mjs).
 * - Exactly one `primary` Button per dialog. Read-only panels close with a
 *   secondary "Schließen" (t('ui.close')); "Abbrechen" only discards a form.
 */

export interface DialogProps {
  /** Heading text; also the accessible name of the dialog */
  title: ReactNode
  /** × button and backdrop click */
  onClose: () => void
  /** Scrolling body */
  children: ReactNode
  /** Footer row (right-aligned flex; give a left item `mr-auto`). Omitted: no footer. */
  footer?: ReactNode
  /** Controls in the header row, left of the × button */
  headerExtra?: ReactNode
  /** Width: sm 480, md 640 (default), lg 900, xl 1180 px; never wider than the window */
  size?: DialogSize
  /** A document or a long list: the panel takes 85 % of the window's height */
  tall?: boolean
  /** 'right': a drawer at the window's right edge, between the toolbar and the status bar, over a lighter backdrop */
  placement?: 'centre' | 'right'
  /** Replaces the body's default 'overflow-y-auto p-4' (e.g. for side-by-side panes) */
  bodyClassName?: string
  /** id for the title element; generated when omitted */
  titleId?: string
  /** 'alertdialog' for errors that need an answer */
  role?: 'dialog' | 'alertdialog'
  /** false keeps the dialog open on a backdrop click (default true) */
  closeOnBackdrop?: boolean
}

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl'

/** The four widths of a dialog (decision 0296) */
export const DIALOG_SIZE_CLASS: Record<DialogSize, string> = { sm: 'w-[480px]', md: 'w-[640px]', lg: 'w-[900px]', xl: 'w-[1180px]' }

export function Dialog({
  title, onClose, children, footer, headerExtra, size = 'md', tall = false, placement = 'centre',
  bodyClassName = 'overflow-y-auto p-4', titleId, role = 'dialog', closeOnBackdrop = true
}: DialogProps) {
  const generatedId = useId()
  const labelId = titleId ?? `dlg-title-${generatedId}`
  const ref = useDialogFocus<HTMLDivElement>(true)
  const right = placement === 'right'
  // a click beside the panel closes it only when it also began there: a text selection dragged out of the panel
  // ends on the backdrop, and must not close it
  const downOnBackdrop = useRef(false)

  return (
    <div
      className={right ? 'fixed inset-0 z-50 bg-black/30' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4'}
      onPointerDown={(e) => { downOnBackdrop.current = e.target === e.currentTarget }}
      onClick={(e) => { if (closeOnBackdrop && downOnBackdrop.current && e.target === e.currentTarget) onClose() }}
    >
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-labelledby={labelId}
        tabIndex={-1}
        className={`flex flex-col overflow-hidden bg-chrome-bg text-chrome-text shadow-2xl outline-none select-text [color-scheme:dark] ${right
          ? 'fixed top-9 right-0 bottom-7 w-72 border-l border-chrome-border'
          : `max-h-[85vh] max-w-full rounded-lg border border-chrome-border ${DIALOG_SIZE_CLASS[size]}${tall ? ' h-[85vh]' : ''}`}`}
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-chrome-border px-4 py-3">
          <h2 id={labelId} className="flex-1 truncate text-sm font-semibold">{title}</h2>
          {headerExtra}
          <CloseButton onClose={onClose} />
        </div>

        <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>

        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-chrome-border px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * The × of a dialog's header: a 28 px target with a focus ring. Also the close of a panel docked beside the model that
 * is no modal (the statics view's levels 2 and 3, the list of findings, the step panel), of the properties card and of
 * the statics legend, so every close looks the same (decision 0296): `size="sm"` (24 px) in a compact header, `label`
 * where closing says more than "Schließen" (the card deselects, the step panel leaves the workspace).
 */
export function CloseButton({ onClose, label, size = 'md', testId }: {
  onClose: () => void
  /** The accessible name and tooltip; default "Schließen" */
  label?: string
  size?: 'sm' | 'md'
  testId?: string
}) {
  const { t } = useTranslation()
  const name = label ?? t('ui.close')
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label={name}
      title={name}
      data-testid={testId}
      className={`-mr-1 flex ${size === 'sm' ? 'h-6 w-6' : 'h-7 w-7'} shrink-0 items-center justify-center rounded text-chrome-muted outline-none hover:bg-chrome-hover hover:text-chrome-text focus-visible:ring-2 focus-visible:ring-action`}
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
        <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  )
}

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one main action · secondary: everything else ·
   *  danger: destructive · ghost: low-key inline action (icons, "bearbeiten") */
  variant?: ButtonVariant
  /** xs: 24 px high, 11 px — a compact panel (the step panel, the parts column); sm; md: a dialog's footer */
  size?: ButtonSize
}

export type ButtonSize = 'xs' | 'sm' | 'md'

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:   'bg-action text-action-text enabled:hover:bg-action-hover',
  secondary: 'bg-chrome-surface text-chrome-text enabled:hover:bg-chrome-hover',
  danger:    'text-danger enabled:hover:bg-danger-dim/50 enabled:hover:text-danger-text',
  ghost:     'text-chrome-secondary enabled:hover:bg-chrome-hover enabled:hover:text-chrome-text'
}

const SIZE_CLASS: Record<ButtonSize, string> = { xs: 'h-6 px-2 text-meta', sm: 'px-2 py-1 text-xs', md: 'px-3.5 py-1.5 text-sm' }

/** The classes of a Button, for a raw `<button>` that cannot be one (a const shared by many sites) */
export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md'): string {
  return `inline-flex items-center justify-center gap-1.5 rounded font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-action disabled:cursor-not-allowed disabled:opacity-40 ${VARIANT_CLASS[variant]} ${SIZE_CLASS[size]}`
}

export function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...props} />
}

/**
 * A button that shows only a sign (×, ‹, ›, an icon): its name is required, as its accessible name and its tooltip
 * (decision 0297), so no button is named by nothing or by its tooltip alone.
 */
export function IconButton({ label, variant = 'ghost', size = 'xs', className = '', ...props }: Omit<ButtonProps, 'aria-label' | 'title'> & { label: string }) {
  return <Button variant={variant} size={size} aria-label={label} title={label} className={`${size === 'xs' ? 'w-6 px-0!' : ''} ${className}`} {...props} />
}

/** Text inputs, number inputs and selects inside a dialog: 12 px; the border turns the action blue with a ring on focus */
export const FIELD_CLASS =
  'rounded border border-chrome-border bg-chrome-deep px-2 py-1 text-xs text-chrome-text outline-none placeholder:text-chrome-hint focus:border-action focus-visible:ring-1 focus-visible:ring-action disabled:opacity-50'

/** The same field, dense: the properties card, the step panel, the statics legend (11 px). Every field shows its focus. */
export const FIELD_SM_CLASS =
  'rounded border border-chrome-border bg-chrome-deep px-1.5 py-0.5 text-meta text-chrome-text outline-none placeholder:text-chrome-hint focus:border-action focus-visible:ring-1 focus-visible:ring-action disabled:opacity-50'

/** A text or number field on the one recipe; `dense` for a compact panel */
export function TextField({ dense = false, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { dense?: boolean }) {
  return <input className={`${dense ? FIELD_SM_CLASS : FIELD_CLASS} ${className}`} {...props} />
}

/** A select on the one recipe; `dense` for a compact panel */
export function Select({ dense = false, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { dense?: boolean }) {
  return <select className={`${dense ? FIELD_SM_CLASS : FIELD_CLASS} ${className}`} {...props} />
}

/** The one uppercase label (decision 0297): a section, a group, a column's head — the `section-label` utility of
 *  index.css (10 px, semibold, uppercase, wider tracking) in the hint grey */
export const SECTION_LABEL_CLASS = 'section-label text-chrome-hint'

/** Field label above an input */
export const LABEL_CLASS = 'mb-1 block text-xs text-chrome-muted'

/** Table header cell / body cell (table: 'w-full border-collapse text-xs') */
export const TH_CLASS = 'border-b border-chrome-border bg-chrome-deep px-2 py-1.5 text-left font-medium text-chrome-muted'
export const TD_CLASS = 'border-b border-chrome-border px-2 py-1'

/** Checkbox / radio tint */
export const CHECK_CLASS = 'h-3.5 w-3.5 accent-action'

/** One option of a segmented choice (unit, preset …); pair it with aria-pressed */
export function segmentClass(active: boolean): string {
  return `rounded border px-2.5 py-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-action ${active
    ? 'border-action bg-action/20 text-chrome-text'
    : 'border-chrome-border bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover hover:text-chrome-text'}`
}

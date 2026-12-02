/**
 * A part as the app names it: its label ("Regal 2", utils/partLabel) in front of
 * its name. Every place that shows a part uses this (or partTitle for plain text),
 * so paper and screen always match; tests/unit/part-name-guard.test.mjs checks it.
 */
export function PartName({ label, name, labelClassName = 'opacity-70' }: {
  label: string | undefined
  /** The name; or the name with its marks in two languages (components/ui/PartTitle) */
  name: React.ReactNode
  /** Look of the label; the name keeps the surrounding text style */
  labelClassName?: string
}) {
  return (
    <>
      {label && <span className={`font-mono ${labelClassName}`} data-testid="part-name-label">{label}</span>}
      {label ? ' ' : ''}{name}
    </>
  )
}

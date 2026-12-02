import { useEffect, useRef } from 'react'
import { TextField, type TextFieldProps } from '../ui/TextField'

/**
 * A text field that opens in place of a name for one edit (spec 13; decision 0424): the project's name in the toolbar,
 * an assembly's name and short word in the parts column. It is the text field of every text a person writes
 * (components/ui/TextField: the window's language, the other language behind its chip), taking the focus when it
 * opens and closing when the focus leaves it — after Enter, Esc or a click elsewhere; a click on its chip or into the
 * other language keeps it open. Its keys and clicks stay its own: the tree's keys and the row's click do not see them.
 */
export function InlineTextField({ onDone, boxClassName = '', ...field }: TextFieldProps & { onDone: () => void; boxClassName?: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const input = box.current?.querySelector<HTMLInputElement>('input')
    input?.focus()
    input?.select()
  }, [])
  return (
    <div ref={box} className={boxClassName}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onDone() }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onDone() } e.stopPropagation() }}>
      <TextField {...field} />
    </div>
  )
}

import { useState } from 'react'
import { numberFieldValue } from '../utils/units'

export interface NumberField {
  /** What the field shows, as typed */
  text: string
  /** The number in it; null when it is empty or no number — an empty field is never 0 */
  value: number | null
  /** For the input's onChange */
  onChange: (e: { target: { value: string } }) => void
  /** Set it from code (a preset, a value taken from the selection) */
  set: (v: number) => void
}

/**
 * A browser number field (type="number") of a dialog that holds no project data: the text is kept
 * as typed, so the field can be cleared and retyped, and the value is read with numberFieldValue
 * (utils/units.ts). The dialog decides what an empty field means — never a silent 0.
 */
export function useNumberField(initial: number): NumberField {
  const [text, setText] = useState(String(initial))
  return { text, value: numberFieldValue(text), onChange: (e) => setText(e.target.value), set: (v) => setText(String(v)) }
}

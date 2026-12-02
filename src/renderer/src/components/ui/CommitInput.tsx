import { useEffect, useRef, useState } from 'react'

export interface CommitInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur' | 'onKeyDown' | 'onFocus'> {
  value: string | number
  /** Called once with the edited text — on blur or Enter, only if it changed */
  onCommit: (text: string) => void
}

export interface CommitTextAreaProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onBlur' | 'onKeyDown' | 'onFocus'> {
  value: string
  /** Called once with the edited text — on blur or Ctrl+Enter, only if it changed */
  onCommit: (text: string) => void
}

/**
 * A field's local draft, committed once — on blur, or the key that ends an edit — and only if it changed: the one way
 * CommitInput and CommitTextArea edit. Esc puts the stored value back; an outside change (undo, drag …) shows while
 * the field is not being edited; a field unmounted while editing (another board got selected) keeps the edit; a
 * rejected edit (not a number) shows the stored value again.
 */
function useCommitDraft<E extends HTMLInputElement | HTMLTextAreaElement>(value: string | number, onCommit: (text: string) => void, ends: (e: React.KeyboardEvent<E>) => boolean) {
  const [draft, setDraft] = useState(String(value))
  const focused = useRef(false)
  const live = useRef({ draft, value, onCommit })
  live.current = { draft, value, onCommit }

  // Follow outside changes (undo, drag, …) unless the user is editing
  useEffect(() => {
    if (!focused.current) setDraft(String(value))
  }, [value])

  const commit = (): void => {
    const { draft: d, value: v, onCommit: fn } = live.current
    if (d !== String(v)) fn(d)
  }

  // Unmounted while editing (e.g. another board got selected): keep the edit
  useEffect(() => () => { if (focused.current) commit() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    value: draft,
    onFocus: () => { focused.current = true },
    onChange: (e: React.ChangeEvent<E>) => setDraft(e.target.value),
    onBlur: () => {
      if (!focused.current) return // Esc already reverted
      focused.current = false
      commit()
      // A rejected edit (e.g. not a number) leaves the stored value: show it again
      requestAnimationFrame(() => { if (!focused.current) setDraft(String(live.current.value)) })
    },
    onKeyDown: (e: React.KeyboardEvent<E>) => {
      if (ends(e)) e.currentTarget.blur()
      else if (e.key === 'Escape') {
        e.preventDefault()   // Esc reverts the field; it must not also deselect the board
        focused.current = false
        setDraft(String(live.current.value))
        e.currentTarget.blur()
      }
    }
  }
}

/**
 * Input that edits a local draft and commits it once, on blur or Enter, so
 * typing a name or a number is one undo step (and one scene update) instead
 * of one per keystroke. Esc puts the stored value back.
 */
export function CommitInput({ value, onCommit, ...rest }: CommitInputProps) {
  const draft = useCommitDraft<HTMLInputElement>(value, onCommit, (e) => e.key === 'Enter')
  return <input {...rest} {...draft} />
}

/** The same for a text of several lines: Enter starts a new line; Ctrl+Enter (⌘+Enter) or leaving the field commits it. */
export function CommitTextArea({ value, onCommit, rows = 2, ...rest }: CommitTextAreaProps) {
  const draft = useCommitDraft<HTMLTextAreaElement>(value, onCommit, (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey))
  return <textarea rows={rows} {...rest} {...draft} />
}

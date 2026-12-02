import { useMemo, useRef, useState } from 'react'
import type { Lang } from '../types/furniture'
import { useProjectStore } from '../store/useProjectStore'
import { writeText, type TextHolder, type TextOwner } from '../utils/texts'
import { storeTextActions, useTexts, type TextActions, type TextTarget } from './useTexts'

/*
 * Texts typed in a dialog that is saved as a whole (spec 13; decision 0424): the joint dialog, the wall fixings, a
 * material's grade. A text field (components/ui/TextField) writes at once; in such a dialog what is typed waits for
 * "Save", and "Cancel" drops it. The texts the fields write in a language stated are kept here, in the order written,
 * and the dialog's owner is shown with them; saving hands them to the store's setTexts, in the same undo step as the
 * rest of the dialog (store/undoStep inOneUndoStep). A project that states no language for its texts writes through
 * the dialog's own draft (the field's `onPlain`), as before.
 */

/** One text written in the dialog: its path in the owner, the language it was written in, the text (null: taken away) */
export interface DraftText { path: string; lang: Lang; text: string | null }

export interface DraftTexts<T> {
  /** The owner with the texts written so far: what the dialog's fields show */
  owner: T
  /** The actions the dialog's text fields write through: setTexts waits here; stating the language and confirming
   *  are acts of their own and go to the store at once */
  actions: TextActions | null
  /** `base` with the texts written so far, as they are at this moment (for an owner the dialog makes: a new joint) */
  ownerOf(base: T): T
  /** Writes the texts that wait to the store for `target`, in the order written (call it inside the dialog's undo step) */
  save(target: TextTarget): void
  /** Drops what waits (the dialog was cancelled, or opens anew) */
  clear(): void
}

const PERSON = { by: 'person' } as const

/** The texts a dialog's fields write for `base` (the owner as the dialog holds it, with its own draft), until saved */
export function useDraftTexts<T extends TextHolder & object>(kind: TextOwner, base: T): DraftTexts<T> {
  const tx = useTexts()
  const store = storeTextActions()
  const [written, setWritten] = useState<DraftText[]>([])
  // read at the moment of saving: a field commits on blur, right before the click on "Save" is handled
  const live = useRef<DraftText[]>([])
  const applied = (from: T, list: readonly DraftText[]): T => list.reduce<T>((o, w) => {
    try { return writeText(kind, o, w.path, w.lang, w.text, PERSON, tx.textLanguage) } catch { return o }
  }, from)
  const owner = useMemo(() => applied(base, written), [kind, base, written, tx.textLanguage]) // eslint-disable-line react-hooks/exhaustive-deps
  const actions: TextActions | null = store && {
    setTexts: (_target, lang, texts) => {
      live.current = [...live.current, ...Object.entries(texts).map(([path, text]) => ({ path, lang, text }))]
      setWritten(live.current)
    },
    setTextLanguage: store.setTextLanguage,
    confirmTexts: store.confirmTexts
  }
  const clear = (): void => {
    live.current = []
    setWritten([])
  }
  const save = (target: TextTarget): void => {
    const { setTexts } = useProjectStore.getState()
    for (const w of live.current) setTexts(target, w.lang, { [w.path]: w.text })
    clear()
  }
  return { owner, actions, ownerOf: (from) => applied(from, live.current), save, clear }
}

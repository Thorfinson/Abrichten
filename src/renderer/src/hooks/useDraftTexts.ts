import { useMemo, useRef, useState } from 'react'
import type { Lang } from '../types/furniture'
import { useProjectStore } from '../store/useProjectStore'
import { confirmTexts, writeText, type TextHolder, type TextOwner } from '../utils/texts'
import { storeTextActions, useTexts, type TextActions, type TextTarget } from './useTexts'

/*
 * Texts typed in a form that is saved as a whole (spec 13; decisions 0424, 0435): the joint dialog, the wall fixings, a
 * material's grade, a room element, a key dimension. A text field (components/ui/TextField) writes at once; in such a
 * form what is typed waits for "Save", and "Cancel" drops it. What the fields do in a language stated — a text written,
 * texts read and confirmed ("Read, says the same") — is kept here in the order done, and the form's owner is shown with
 * it, by the one rule of a text and its other language (utils/texts writeText, confirmTexts). Saving hands it on in one
 * of two ways, in the same undo step as the rest of the form: to the store's setTexts and confirmTexts for an object the
 * store holds (`save`), or into the object the form saves whole (`ownerOf`: a new joint, a room element, a key
 * dimension). Stating the language of the project's texts is an act of its own and goes to the store at once. A project
 * that states no language for its texts writes through the form's own draft (the field's `onPlain`), as before.
 */

/** One thing done in the form: a text written in a language (null: taken away), or texts read and confirmed */
export type DraftText =
  | { path: string; lang: Lang; text: string | null }
  | { confirm: true; lang: Lang; paths?: string[] }

export interface DraftTexts<T> {
  /** The owner with what was done so far: what the form's fields show */
  owner: T
  /** The actions the form's text fields write through: writing and confirming wait here; stating the language goes to
   *  the store at once */
  actions: TextActions | null
  /** `base` with what was done so far, as it is at this moment: for an object the form saves whole (read at "Save": a
   *  field commits on blur, right before the click is handled) */
  ownerOf(base: T): T
  /** Hands what waits to the store for `target`, in the order done (call it inside the form's undo step) */
  save(target: TextTarget): void
  /** Drops what waits (the form was cancelled, or opens anew) */
  clear(): void
}

const PERSON = { by: 'person' } as const

/** What a form's text fields do for `base` (the owner as the form holds it, with its own draft), until it is saved */
export function useDraftTexts<T extends TextHolder & object>(kind: TextOwner, base: T): DraftTexts<T> {
  const tx = useTexts()
  const store = storeTextActions()
  const [done, setDone] = useState<DraftText[]>([])
  // read at the moment of saving: a field commits on blur, right before the click on "Save" is handled
  const live = useRef<DraftText[]>([])
  const applied = (from: T, list: readonly DraftText[]): T => list.reduce<T>((o, w) => {
    try {
      return 'confirm' in w ? confirmTexts(kind, o, w.paths, tx.textLanguage) : writeText(kind, o, w.path, w.lang, w.text, PERSON, tx.textLanguage)
    } catch { return o }   // a text whose holder the form has not (a value not given yet) is not written
  }, from)
  const owner = useMemo(() => applied(base, done), [kind, base, done, tx.textLanguage]) // eslint-disable-line react-hooks/exhaustive-deps
  const add = (more: DraftText[]): void => {
    live.current = [...live.current, ...more]
    setDone(live.current)
  }
  const actions: TextActions | null = store && {
    setTexts: (_target, lang, texts) => add(Object.entries(texts).map(([path, text]) => ({ path, lang, text }))),
    setTextLanguage: store.setTextLanguage,
    confirmTexts: (_target, lang, paths) => add([{ confirm: true, lang, ...(paths ? { paths } : {}) }])
  }
  const clear = (): void => {
    live.current = []
    setDone([])
  }
  const save = (target: TextTarget): void => {
    const s = useProjectStore.getState()
    for (const w of live.current) {
      if ('confirm' in w) s.confirmTexts(target, w.lang, w.paths)
      else s.setTexts(target, w.lang, { [w.path]: w.text })
    }
    clear()
  }
  return { owner, actions, ownerOf: (from) => applied(from, live.current), save, clear }
}

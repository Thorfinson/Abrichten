import { useCallback, useMemo, useRef, useState } from 'react'
import { useProjectStore } from '../store/useProjectStore'
import { confirmTexts, isLang, writeText, type TextHolder, type TextOwner } from '../utils/texts'
import type { TextActions } from './useTexts'

/**
 * The texts of an object a form edits before it is saved (spec 13): a room element in the room's editor, a key
 * dimension in its form. The text fields (components/ui/TextField) write a draft of the object, by the one rule of a
 * text and its other language (utils/texts writeText, confirmTexts: a person's writing, read), and the form saves it
 * whole with the rest — one undo step, as before. The language of the project's texts is stated in the project at once
 * (the store's own action). `current()` is the draft as last written: a field commits on blur, right before a click on
 * "save" reads it.
 */
export function useDraftTexts<T extends TextHolder & object>(kind: TextOwner, initial: () => T): {
  draft: T
  current: () => T
  set: (next: T) => void
  actions: TextActions
} {
  const stated = useProjectStore((s) => s.project.textLanguage)
  const textLanguage = isLang(stated) ? stated : undefined
  const [draft, setState] = useState<T>(initial)
  const ref = useRef(draft)
  const set = useCallback((next: T): void => { ref.current = next; setState(next) }, [])
  const actions = useMemo<TextActions>(() => ({
    setTexts: (_target, lang, texts) => {
      let next = ref.current
      for (const [path, text] of Object.entries(texts)) {
        // a text whose holder the draft has not (a value not given yet) is not written
        try { next = writeText(kind, next, path, lang, text, { by: 'person' }, textLanguage) } catch { /* not held */ }
      }
      set(next)
    },
    setTextLanguage: (lang) => useProjectStore.getState().setTextLanguage(lang),
    confirmTexts: (_target, _lang, paths) => set(confirmTexts(kind, ref.current, paths, textLanguage))
  }), [kind, textLanguage, set])
  return { draft, current: () => ref.current, set, actions }
}

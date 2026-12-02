import i18n from '../i18n'
import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { keyCombo } from '../utils/shortcutKeys'
import { isDesignLocked, tellDesignLocked } from '../store/designLock'
import { textsRefusal } from '../store/textActions'
import type { Lang } from '../types/furniture'

/**
 * "Teilenummern neu vergeben" (cutting list, command palette): asks first, because
 * parts already labelled in the workshop no longer match afterwards. One undo step.
 */
export function renumberPartsAsked(): boolean {
  // the numbers belong to the design: in the assembly workspace say so before asking
  if (isDesignLocked()) { tellDesignLocked('change'); return false }
  if (!window.confirm(i18n.t('partLabel.renumberConfirm'))) return false
  useProjectStore.getState().renumberParts()
  useUIStore.getState().setExportStatus(i18n.t('partLabel.renumbered', { undo: keyCombo('Z', ['cmd']) }))
  return true
}

/** Change an assembly's short word; a word another assembly already uses is refused with a message. */
export function setShortNameTold(assemblyId: string, value: string): boolean {
  if (isDesignLocked()) { tellDesignLocked('change'); return false }
  const ok = useProjectStore.getState().setAssemblyShortName(assemblyId, value)
  if (!ok) useUIStore.getState().setExportStatus(i18n.t('partLabel.taken', { word: value.trim() }))
  return ok
}

/**
 * Change an assembly's short word in a language, in a project that states the language of its texts (spec 13,
 * decision 0424): the label's word in that language ("Regal 2" / "Shelf 2"). A word another assembly with parts has in
 * that language is refused with the same message; empty takes the word of that language away (the label then takes the
 * first word of the name there).
 */
export function setShortWordTold(assemblyId: string, lang: Lang, value: string | null): boolean {
  if (isDesignLocked()) { tellDesignLocked('change'); return false }
  const st = useProjectStore.getState()
  const target = { assembly: assemblyId }
  const texts = { shortName: value?.trim() ? value : null }
  const why = textsRefusal(st.project, target, lang, texts)
  if (why?.why === 'wordTaken') { useUIStore.getState().setExportStatus(i18n.t('partLabel.taken', { word: why.word })); return false }
  return st.setTexts(target, lang, texts)
}

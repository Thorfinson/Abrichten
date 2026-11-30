import { useTranslation } from 'react-i18next'
import { designLockedIn, useUIStore } from '../store/useUIStore'
import { readOnlyHintText } from '../store/designLock'
import type { Project } from '../types/furniture'
import { keyCombo } from '../utils/shortcutKeys'

/** The shortcut back to the design workspace (⌘1), named in every hint. */
export const designKey = (): string => keyCombo('1', ['cmd'])

/**
 * The design is read-only now (the assembly or the manufacturing workspace, store/designLock.ts). A control
 * that would change the design is left out or greyed while this is true; the project
 * store refuses such a change anyway, this keeps the screen honest about it.
 * `field`: a control that changes only that field of the project asks for it — the workshop settings are read only in
 * the assembly workspace and change in the manufacturing workspace (decision 0320); the store's sets answer.
 */
export function useDesignLocked(field?: keyof Project): boolean {
  return useUIStore((s) => designLockedIn(s, field))
}

/** "im Entwurf (⌘1)" and the longer read-only tooltip, in the current language; the tooltip names the workspace shown
 *  (the assembly or the manufacturing workspace, store/designLock.ts readOnlyHintText). */
export function useDesignHint(): { inDesign: string; readOnly: string; hint: string } {
  const { t } = useTranslation()
  const workspace = useUIStore((s) => s.workspace)
  const key = designKey()
  return { inDesign: t('designLock.inDesign', { key }), readOnly: readOnlyHintText((k, v) => t(k, v), workspace), hint: t('designLock.hint', { key }) }
}

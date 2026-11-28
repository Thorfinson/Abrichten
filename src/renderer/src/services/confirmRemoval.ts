import i18n from '../i18n'
import { useProjectStore } from '../store/useProjectStore'
import { boardsLeftWithoutHardware, boardsLeftWithoutMaterial } from '../utils/usage'

/**
 * Ask before deleting a project material or hardware item that boards still use:
 * the question says how many boards, and that undo brings it back.
 * Not a lock: the user may still delete. True when nothing uses it or the user agrees.
 * The panels delete only through here (guard in tests/unit/delete-in-use.test.mjs).
 */
export function confirmRemoval(kind: 'material' | 'hardware', id: string, name: string): boolean {
  const project = useProjectStore.getState().project
  const count = kind === 'material' ? boardsLeftWithoutMaterial(project, id) : boardsLeftWithoutHardware(project, id)
  if (count === 0) return true
  return window.confirm(i18n.t(kind === 'material' ? 'func.confirmRemoveMaterial' : 'func.confirmRemoveHardware', { count, name }))
}

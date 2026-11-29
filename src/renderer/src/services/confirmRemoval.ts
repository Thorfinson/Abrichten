import { useProjectStore } from '../store/useProjectStore'
import { useModellingStore } from '../store/useModellingStore'
import { hardwareUsers, materialUsers, needsReplacement } from '../utils/replaceItem'
import { isDesignLocked, tellDesignLocked } from '../store/designLock'

/**
 * Deleting a project material or hardware item (decision 0156, replacing the question of decision 0012): an item that
 * nothing uses — or that a built-in item with the same id takes over — is deleted at once; one that parts use is not:
 * the replacement dialog opens (components/modelling/ReplaceItemDialog), which moves every user to another item first
 * and deletes it in the same step, or, for hardware, takes it off the parts. Without a replacement it stays — a part is
 * never left with a material that is gone (S23). True when it was deleted now.
 * In the assembly workspace the design is read-only (store/designLock.ts): nothing is asked or deleted, the user is
 * told where it belongs, and the answer is false.
 * The panels delete only through here (guard in tests/unit/delete-in-use.test.mjs).
 */
export function askRemoval(kind: 'material' | 'hardware', id: string, name: string): boolean {
  if (isDesignLocked()) { tellDesignLocked('change'); return false }
  const store = useProjectStore.getState()
  const users = kind === 'material' ? materialUsers(store.project, id) : hardwareUsers(store.project, id)
  if (!needsReplacement(users)) {
    if (kind === 'material') store.removeCustomMaterial(id)
    else store.removeCustomHardware(id)
    return true
  }
  useModellingStore.getState().askReplace({ kind, id, name })
  return false
}

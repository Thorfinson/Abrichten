import { useEffect, useRef } from 'react'
import { useUIStore, topModal, WORKSPACES } from '../store/useUIStore'
import { useProjectStore } from '../store/useProjectStore'
import type { ToolMode, ViewMode } from '../types/measurement'
import { openProjectFile, saveProjectFile, confirmDiscardChanges } from '../services/projectFile'
import { isDragActive, cancelTransform } from '../utils/transformLock'
import { cancelDragHistory } from '../utils/dragHistory'
import { isCmdKey, noCmdKey, keyName, digitOf, isLetterKey } from '../utils/shortcutKeys'
import { undo, redo } from '../services/history'
import { isDesignLocked, tellDesignLocked } from '../store/designLock'
import { dimAlong, viewAxes } from '../utils/dimensionLines'
import { resizeFromFace } from '../utils/projection'
import type { MenuCommand } from '../../../shared/projectFile'

/** A dialog the UI store doesn't track (e.g. the assembly drawer's joint
 *  dialog) is open — every modal in the app sets aria-modal. */
function domModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null
}

export function useKeyboard() {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Already handled by the focused component (palette input, context menu, drawer …).
      // A field whose Esc cancels its own edit must preventDefault, or Esc below also
      // closes the dialog around it / deselects the board.
      if (e.defaultPrevented) return

      // A text field keeps its own typing, undo and select all; any other control (a checkbox, a
      // slider, a list) keeps only the plain keys it reacts to (Space, arrows, letters), and Ctrl
      // shortcuts such as undo stay the app's there
      const target = e.target instanceof Element ? e.target : null
      const typing = editsText(target)
      const control = typing || isFormControl(target)

      // "Ctrl" below is Ctrl, or ⌘ on macOS; plain letters fire without either
      // (utils/shortcutKeys). Letters compare in lower case: ⇧ / Caps Lock.
      const cmd = isCmdKey(e)
      const plain = noCmdKey(e)
      const k = keyName(e)

      // Undo, redo and select all outside a text field are the app's, also where
      // they do nothing (during a drag, under a dialog). Left to the browser — on
      // macOS the Edit menu, src/main/appMenu.ts — Ctrl+Z would undo the last
      // edit of a text field that no longer has focus.
      if (cmd && !typing && (k === 'z' || k === 'y' || k === 'a')) e.preventDefault()

      // Esc during a gizmo / board drag cancels it and restores the pre-drag state
      if (e.key === 'Escape' && isDragActive()) {
        e.preventDefault()
        cancelTransform()
        cancelDragHistory()
        return
      }
      // Every other shortcut waits for the drag to end: switching mode, tool or
      // view, deleting or undoing would pull the dragged object out from under it
      if (isDragActive()) return

      const ui = useUIStore.getState()
      const proj = useProjectStore.getState()
      const modal = topModal(ui)

      // Esc closes the topmost modal — also from a text field inside it
      // (fields that handle Esc themselves, like the palette's, prevent default)
      if (e.key === 'Escape' && modal) {
        e.preventDefault()
        ui.closeTopModal()
        return
      }

      // Esc in the AI chat closes it, also from its text field. The chat is a side panel, not a modal
      // (the model stays usable beside it): it is the one dialog without aria-modal
      if (e.key === 'Escape' && ui.showChatPanel && target?.closest('[role="dialog"]:not([aria-modal="true"])')) {
        e.preventDefault()
        ui.setShowChatPanel(false)
        return
      }

      // Ctrl+S: save project — also from a text field (what was typed is handed over first) and
      // while a modal is open (it changes nothing on screen)
      if (cmd && k === 's') {
        e.preventDefault()
        saveWithFocus()
        return
      }

      // Don't intercept when user is typing in a text field; a checkbox or slider keeps its plain keys
      if (typing) return
      if (control && !cmd && !e.altKey) return

      // In the assembly workspace a shortcut that would change the design does nothing
      // but say where it works (store/designLock.ts) — no half step, no stray selection
      const designOnly = (): boolean => {
        if (!isDesignLocked()) return false
        e.preventDefault()
        tellDesignLocked('change')
        return true
      }

      // A modal is open: ? closes the shortcut overlay (Esc see above), and
      // every other global shortcut is off until it is closed — arrows scroll
      // its list instead of nudging boards, Del doesn't delete the selection
      // behind it, Ctrl+O doesn't swap the project under it.
      if (modal || domModalOpen()) {
        if (e.key === '?' && modal === 'showShortcutsOverlay') {
          e.preventDefault()
          ui.closeTopModal()
        }
        return
      }

      // View switching: Alt+1/2/3/4 — by physical key, ⌥1 types "¡" on macOS
      const viewMap: Record<string, ViewMode> = { '1': 'front', '2': 'side', '3': 'top', '4': '3d' }
      const digit = digitOf(e)
      if (e.altKey && digit && viewMap[digit]) {
        e.preventDefault()
        ui.setActiveView(viewMap[digit])
        return
      }

      // Tool shortcuts: 1-4 (without Alt)
      const toolMap: Record<string, ToolMode> = {
        '1': 'select',
        '2': 'measure',
        '3': 'angle',
        '4': 'area'
      }
      if (!e.altKey && plain && toolMap[e.key]) {
        e.preventDefault()
        ui.setActiveTool(toolMap[e.key])
        return
      }

      // J: open joint creation dialog when 2 boards selected
      if (k === 'j' && plain) {
        if (ui.selectedBoardIds.length === 2 && ui.selectedAssemblyId) {
          if (designOnly()) return
          e.preventDefault()
          ui.setShowJointDialog(true)
        }
        return
      }

      // Ctrl+A: select all boards in current assembly
      if (cmd && k === 'a') {
        e.preventDefault()
        if (ui.selectedAssemblyId) {
          ui.selectAllBoards(ui.selectedAssemblyId)
        }
        return
      }

      // ⌘1 / ⌘2: workspaces design, assembly — by physical key like ⌥1–4
      const wsDigit = cmd && !e.altKey && !e.shiftKey ? digitOf(e) : null
      if (wsDigit && WORKSPACES[Number(wsDigit) - 1]) {
        e.preventDefault()
        ui.setWorkspace(WORKSPACES[Number(wsDigit) - 1])
        return
      }

      // Escape: deselect + reset tool
      if (e.key === 'Escape') {
        e.preventDefault()
        ui.deselectAll()
        ui.setActiveTool('select')
        ui.clearMeasurements()
        return
      }

      // Shift+F10 / context-menu key: the board context menu for the selection,
      // opened over the middle of the canvas
      if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
        if (ui.selectedBoardIds.length > 0 && ui.selectedAssemblyId) {
          e.preventDefault()
          const rect = document.querySelector('canvas')?.getBoundingClientRect()
          ui.setContextMenu({
            x: rect ? Math.round(rect.left + rect.width / 2) : Math.round(window.innerWidth / 2),
            y: rect ? Math.round(rect.top + rect.height / 2) : Math.round(window.innerHeight / 2),
            boardId: ui.selectedBoardIds[0],
            assemblyId: ui.selectedAssemblyId
          })
        }
        return
      }

      // Delete / Backspace: remove selected boards
      if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selectedBoardIds.length > 0 && ui.selectedAssemblyId) {
        if (designOnly()) return
        e.preventDefault()
        if (ui.selectedBoardIds.length === 1) {
          proj.removeBoard(ui.selectedAssemblyId, ui.selectedBoardIds[0])
        } else {
          proj.removeBoards(ui.selectedAssemblyId, ui.selectedBoardIds)
        }
        ui.deselectAll()
        return
      }

      // Arrow keys: nudge selected boards (translate) OR resize (scale mode)
      if (e.key.startsWith('Arrow') && ui.selectedBoardIds.length > 0 && ui.selectedAssemblyId) {
        if (designOnly()) return
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1 // mm

        // Scale mode: arrows resize selected boards along the axes of the active view. The size that lies
        // along that axis on screen changes (a part turned 90° grows its width upwards), and the face on
        // the arrow's side moves while the opposite face stays put (utils/dimensionLines dimAlong)
        if (ui.transformMode === 'scale') {
          const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
          const sign = (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 1
          const axes = viewAxes(ui.activeView)
          const axis = horizontal ? axes.h : axes.v

          const delta = sign * step
          const assembly = proj.project.assemblies.find((a) => a.id === ui.selectedAssemblyId)
          if (!assembly) return
          for (const bid of ui.selectedBoardIds) {
            const b = assembly.boards.find((x) => x.id === bid)
            if (!b) continue
            const { dim, sign: face } = dimAlong(b, axis)
            const current = b[dim]
            const next = Math.max(1, current + delta)
            if (next !== current) {
              const position = resizeFromFace(b, dim, face, next)
              const moved = position.x !== b.position.x || position.y !== b.position.y || position.z !== b.position.z
              proj.updateBoard(ui.selectedAssemblyId, bid, moved ? { [dim]: next, position } : { [dim]: next })
            }
          }
          return
        }

        // Translate mode (default): nudge position
        const delta = { x: 0, y: 0, z: 0 }
        switch (e.key) {
          case 'ArrowLeft':  delta.x = -step; break
          case 'ArrowRight': delta.x = step; break
          case 'ArrowUp':    delta.y = step; break
          case 'ArrowDown':  delta.y = -step; break
        }
        proj.nudgeBoards(ui.selectedAssemblyId, ui.selectedBoardIds, delta)
        return
      }

      // G: translate mode (3D) — not when Alt is held (Alt+G = grid toggle)
      if (k === 'g' && plain && !e.altKey) {
        e.preventDefault()
        ui.setTransformMode('translate')
        return
      }

      // R: rotate mode (3D) — avoid Ctrl+R (browser reload)
      if (k === 'r' && plain) {
        e.preventDefault()
        ui.setTransformMode('rotate')
        return
      }

      // T: scale mode (axis-locked resize via arrow keys)
      if (k === 't' && plain && !e.altKey) {
        e.preventDefault()
        ui.setTransformMode('scale')
        return
      }

      // + / -: size of the dimension labels (the camera zooms with the wheel / F)
      if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        ui.setZoom(ui.zoom * 1.1)
        return
      }
      if (e.key === '-' && plain) {
        e.preventDefault()
        ui.setZoom(ui.zoom / 1.1)
        return
      }

      // Ctrl+Z: undo
      if (cmd && k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
        return
      }

      // Ctrl+Shift+Z or Ctrl+Y: redo
      if (cmd && ((k === 'z' && e.shiftKey) || k === 'y')) {
        e.preventDefault()
        redo()
        return
      }

      // F: fit view
      if (k === 'f' && plain) {
        e.preventDefault()
        ui.triggerFitView()
        return
      }

      // Ctrl+O: open project (with save-before-open guard)
      if (cmd && k === 'o') {
        e.preventDefault()
        if (!confirmDiscardChanges('open')) return
        void openProjectFile()
        return
      }

      // D / Ctrl+D: duplicate selected boards (not Win+D, the system's)
      if (k === 'd' && !e.altKey && (plain || cmd)) {
        e.preventDefault()
        if (ui.selectedBoardIds.length > 0 && ui.selectedAssemblyId) {
          if (designOnly()) return
          if (ui.selectedBoardIds.length === 1) {
            const newId = proj.duplicateBoard(ui.selectedAssemblyId, ui.selectedBoardIds[0])
            if (newId) ui.selectBoard(ui.selectedAssemblyId, newId)
          } else {
            const newIds = proj.duplicateBoards(ui.selectedAssemblyId, ui.selectedBoardIds)
            useUIStore.setState({ selectedBoardIds: newIds })
          }
        }
        return
      }

      // S: toggle snap
      if (k === 's' && plain) {
        e.preventDefault()
        ui.toggleSnap()
        return
      }

      // Alt+G: toggle grid — by physical key too, ⌥G types "©" on macOS
      if (e.altKey && plain && isLetterKey(e, 'g')) {
        e.preventDefault()
        ui.toggleGrid()
        return
      }

      // B: toggle assembly drawer
      if (k === 'b' && plain && !e.altKey) {
        e.preventDefault()
        ui.setShowAssemblyDrawer(!ui.showAssemblyDrawer)
        return
      }

      // ?: toggle shortcuts overlay
      if (e.key === '?' && plain) {
        e.preventDefault()
        ui.setShowShortcutsOverlay(!ui.showShortcutsOverlay)
        return
      }
    }

    window.addEventListener('keydown', handler)
    const offMenu = window.electronAPI?.onMenuCommand?.(runMenuCommand)
    return () => { window.removeEventListener('keydown', handler); offMenu?.() }
  }, [])
}

/** Input types that edit text, with their own caret, undo and select all. A checkbox, radio, slider,
 *  colour or button input does not: undo there is the app's. */
const TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'text', 'search', 'email', 'password', 'url', 'tel', 'number', 'date', 'datetime-local', 'month', 'time', 'week'
])

/** Focus in a field that keeps its own typing (its own undo): the same test for the keys and the menu */
export function editsText(el: Element | null): boolean {
  if (!el) return false
  if (el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable) return true
  return el.tagName === 'INPUT' && TEXT_INPUT_TYPES.has((el as HTMLInputElement).type)
}

/** Any form control: its plain keys (Space, arrows, letters) are its own */
const isFormControl = (el: Element | null): boolean =>
  el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT'

/**
 * Save, also from a text field: the field hands over what was typed first, as a Mac document ends
 * editing before it saves (the fields here take their value on blur, synchronously), so the file has
 * it. Then the field gets the focus back: the next Backspace edits the field, not the selected part.
 */
function saveWithFocus(): void {
  const el = document.activeElement
  if (!editsText(el)) { void saveProjectFile(); return }
  ;(el as HTMLElement).blur()
  void saveProjectFile()
  if (el && el.isConnected) (el as HTMLElement).focus()
}

/**
 * A command from the macOS menu (src/main/appMenu.ts): a click on Ablage › Speichern or Bearbeiten ›
 * Widerrufen / Wiederholen / Alles auswählen, or its key when the page left the key alone (⌘Z, ⌘S in a text
 * field). The same rules as for the key: nothing during a drag; save also under a dialog; undo, redo and select
 * all are the field's while a text field has focus, else the app's, and nothing while a dialog is open.
 */
export function runMenuCommand(command: MenuCommand): void {
  // Every shortcut waits for the drag to end (the key handler above). The page leaves ⌘S alone during a
  // drag, so macOS hands it to the menu and it arrives here: saving now would write the half-moved part
  // and mark that state as saved
  if (isDragActive()) return
  if (command === 'save') {
    // a click on File › Save, or ⌘S when the page left the key alone
    saveWithFocus()
    return
  }
  if (editsText(document.activeElement)) {
    // the field's own undo or select all, what the roles of the menu did before (webContents.undo, selectAll)
    document.execCommand(command)
    return
  }
  const ui = useUIStore.getState()
  if (topModal(ui) || domModalOpen()) return
  // Bearbeiten › Alles auswählen: the parts of the selected assembly, as ⌘A (E34: the role selected the page's text)
  if (command === 'selectAll') {
    if (ui.selectedAssemblyId) ui.selectAllBoards(ui.selectedAssemblyId)
    return
  }
  if (command === 'undo') undo()
  else redo()
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Focus handling for a modal dialog: moves focus into the dialog when it opens
 * (onto the dialog itself unless a child already took it, e.g. via autoFocus),
 * keeps Tab / Shift+Tab inside it, and hands focus back to whatever had it
 * when the dialog closes. Put the returned ref on the element carrying
 * role="dialog" and give that element tabIndex={-1}.
 */
export function useDialogFocus<T extends HTMLElement>(open: boolean): React.RefObject<T | null> {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!el.contains(document.activeElement)) el.focus()

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return
      const active = document.activeElement
      // Focus sits in another (stacked) dialog — that one traps it
      if (active?.closest('[aria-modal="true"]') && !el.contains(active)) return
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null)
      if (items.length === 0) { e.preventDefault(); el.focus(); return }
      const first = items[0]
      const last = items[items.length - 1]
      if (!el.contains(active) || (e.shiftKey && (active === first || active === el))) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous?.isConnected) previous.focus()
    }
  }, [open])
  return ref
}

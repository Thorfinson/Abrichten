import { keyCombo } from './shortcutKeys'

/**
 * The one table of the app's keyboard shortcuts (decision 0299): what each key is called and what it does. The
 * shortcut overview (components/overlays/ShortcutsOverlay), the HUD's shortcut lines (components/overlays/ContextHUD),
 * the command palette's key hints (components/layout/CommandPalette) and the properties card's tooltips read their keys
 * and names here, so they cannot disagree. A key is handled in hooks/useKeyboard.ts; change it there and here. Ctrl and
 * Alt read ⌘ and ⌥ on macOS (utils/shortcutKeys keyCombo). Mouse and trackpad gestures are no keys: the overview lists
 * them from the input words. Pure, so unit tests can import it.
 */

type T = (key: string, values?: Record<string, unknown>) => string

interface Shortcut {
  /** The key as it is shown */
  keys: (t: T) => string
  /** What it does, as the overview says it */
  label: (t: T) => string
  /** What it does in the HUD's few words, where they differ */
  short?: (t: T) => string
}

const word = (key: string, values?: Record<string, unknown>) => (t: T): string => t(key, values)
const plain = (k: string) => (): string => k

export const SHORTCUTS = {
  fit: { keys: plain('F'), label: word('shortcuts.fit'), short: word('layout.hud.keys.fit') },
  snap: { keys: plain('S'), label: word('shortcuts.snap') },
  grid: { keys: () => keyCombo('G', ['alt']), label: word('shortcuts.grid') },
  tree: { keys: plain('B'), label: word('shortcuts.tree'), short: word('layout.hud.keys.tree') },
  palette: { keys: () => keyCombo('K', ['cmd']), label: word('shortcuts.palette'), short: word('layout.hud.keys.allTools') },
  overlay: { keys: plain('?'), label: word('shortcuts.overlay'), short: word('layout.hud.keys.allKeys') },
  deselect: { keys: plain('Esc'), label: word('shortcuts.deselect'), short: word('layout.hud.keys.deselect') },
  labelSize: { keys: plain('+ / −'), label: word('ui.labelSize') },
  open: { keys: () => keyCombo('O', ['cmd']), label: word('shortcuts.open') },
  save: { keys: () => keyCombo('S', ['cmd']), label: word('shortcuts.save') },
  undo: { keys: () => keyCombo('Z', ['cmd']), label: word('shortcuts.undo') },
  redo: { keys: () => keyCombo('Z', ['cmd', 'shift']), label: (t: T) => t('shortcuts.redo', { key: keyCombo('Y', ['cmd']) }) },
  move: { keys: plain('G'), label: word('shortcuts.move'), short: word('layout.hud.keys.move') },
  rotate: { keys: plain('R'), label: word('shortcuts.rotate'), short: word('layout.hud.keys.rotate') },
  scale: { keys: plain('T'), label: word('shortcuts.scale'), short: word('layout.hud.keys.scale') },
  nudge: { keys: plain('↑↓←→'), label: word('shortcuts.nudge1'), short: word('layout.hud.keys.nudge') },
  nudge10: { keys: plain('⇧+↑↓←→'), label: word('shortcuts.nudge10') },
  duplicate: { keys: plain('D'), label: word('shortcuts.duplicate'), short: word('layout.hud.keys.duplicate') },
  delete: { keys: word('dlg.delKey'), label: word('shortcuts.delete'), short: word('layout.hud.keys.delete') },
  join: { keys: plain('J'), label: word('shortcuts.join'), short: word('layout.hud.keys.join') },
  // the same keys while several parts are selected: they act on all of them
  duplicateAll: { keys: plain('D'), label: word('board.duplicateAll'), short: word('layout.hud.keys.duplicateAll') },
  deleteAll: { keys: word('dlg.delKey'), label: word('board.deleteAll'), short: word('layout.hud.keys.deleteAll') },
  selectAssembly: { keys: () => keyCombo('A', ['cmd']), label: word('shortcuts.selectAssembly') },
  boardMenu: { keys: plain('⇧+F10'), label: word('ui.boardMenu') },
  tools: { keys: plain('1–4'), label: (t: T) => `${t('tools.select')} / ${t('tools.measure')} / ${t('tools.angle')} / ${t('tools.area')}`, short: word('layout.hud.keys.tool') },
  toolsSelectMeasure: { keys: plain('1 / 2'), label: (t: T) => `${t('tools.select')} / ${t('tools.measure')}` },
  toolsAngleArea: { keys: plain('3 / 4'), label: (t: T) => `${t('tools.angle')} / ${t('tools.area')}` },
  viewFront: { keys: () => keyCombo('1', ['alt']), label: word('views.front') },
  viewSide: { keys: () => keyCombo('2', ['alt']), label: word('views.side') },
  viewTop: { keys: () => keyCombo('3', ['alt']), label: word('views.top') },
  view3d: { keys: () => keyCombo('4', ['alt']), label: word('views.3d') },
  workspaceDesign: { keys: () => keyCombo('1', ['cmd']), label: (t: T) => `${t('workspace.label')}: ${t('workspace.design')}` },
  workspaceAssembly: { keys: () => keyCombo('2', ['cmd']), label: (t: T) => `${t('workspace.label')}: ${t('workspace.assembly')}` },
  workspaceManufacturing: { keys: () => keyCombo('3', ['cmd']), label: (t: T) => `${t('workspace.label')}: ${t('workspace.manufacturing')}` }
} satisfies Record<string, Shortcut>

export type ShortcutId = keyof typeof SHORTCUTS

/** The key of a shortcut as it is shown ("F", "Ctrl+K", "⌘K", "Entf") */
export const shortcutKeys = (id: ShortcutId, t: T): string => SHORTCUTS[id].keys(t)

/** What a shortcut does, as the overview says it */
export const shortcutLabel = (id: ShortcutId, t: T): string => SHORTCUTS[id].label(t)

/** What a shortcut does in the HUD's few words (its overview words where it has none of its own) */
export const shortcutShort = (id: ShortcutId, t: T): string => {
  const s: Shortcut = SHORTCUTS[id]
  return (s.short ?? s.label)(t)
}

/** A button's tooltip that names its shortcut: "Duplizieren (D)" */
export const withShortcut = (label: string, id: ShortcutId, t: T): string => `${label} (${shortcutKeys(id, t)})`

/** The overview's groups, in its three columns: general and file; a selected part (and the trackpad); tools and views
 *  (and the mouse) */
export const SHORTCUT_GROUPS: { id: 'general' | 'file' | 'selected' | 'toolsViews'; items: ShortcutId[] }[] = [
  { id: 'general', items: ['fit', 'snap', 'grid', 'tree', 'palette', 'overlay', 'deselect', 'labelSize'] },
  { id: 'file', items: ['open', 'save', 'undo', 'redo'] },
  { id: 'selected', items: ['move', 'rotate', 'scale', 'nudge', 'nudge10', 'duplicate', 'delete', 'join', 'selectAssembly', 'boardMenu'] },
  { id: 'toolsViews', items: ['toolsSelectMeasure', 'toolsAngleArea', 'viewFront', 'viewSide', 'viewTop', 'view3d', 'workspaceDesign', 'workspaceAssembly', 'workspaceManufacturing'] }
]

/** The HUD's shortcut lines for what is selected: nothing, one part, two parts, more */
export const HUD_SHORTCUTS: Record<'none' | 'one' | 'two' | 'many', ShortcutId[]> = {
  none: ['fit', 'tools', 'palette', 'tree', 'overlay'],
  one: ['move', 'rotate', 'scale', 'nudge', 'duplicate', 'delete'],
  two: ['join', 'move', 'scale', 'duplicate', 'delete'],
  many: ['move', 'scale', 'duplicateAll', 'deleteAll', 'deselect']
}

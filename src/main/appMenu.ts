import type { BaseWindow, MenuItemConstructorOptions } from 'electron'
import type { MenuCommand } from '../shared/projectFile'

/** What a menu item asks the page to do: the same as its key (src/renderer/src/hooks/useKeyboard.ts runMenuCommand) */
export type { MenuCommand }

/**
 * The macOS application menu. Windows and Linux get none (src/main/index.ts).
 *
 * macOS always has a menu bar, and Menu.setApplicationMenu(null) does not empty
 * it: Electron's default menu stays, with View › Reload (⌘R), Toggle Developer
 * Tools (⌥⌘I) and zoom. This one replaces it:
 *
 * - the app menu: hide (⌘H), quit (⌘Q)
 * - File: save (⌘S), the app's own save, named "Speichern" as everywhere in the app
 * - Edit: undo (⌘Z) and redo (⇧⌘Z) are the app's: the page undoes its last edit,
 *   or, with a text field in focus, the field's typing. Select all (⌘A) too: the
 *   parts of the selected assembly, as the key, or a text field's text (the role
 *   selected the page's text instead, E34). Copy, paste … in text
 *   fields are roles: macOS hands ⌘C, ⌘V there to the menu, not to the field
 * - Window: minimize (⌘M), close (⌘W)
 *
 * One press acts once (E9): the page acts on ⌘S, ⌘Z, ⇧⌘Z and ⌘A only after
 * preventDefault, and leaves the key alone wherever it does not act on it (a text
 * field's undo and select all, ⌘S during a drag), so either the page or the menu
 * acts, never both (tests/e2e/130-menu-once.spec.ts, with this template).
 *
 * The page sees a key first; the menu gets it only when the page leaves it alone
 * (no preventDefault). So ⌘S, ⌘Z and ⇧⌘Z reach the app either way: from the page
 * (hooks/useKeyboard.ts) or from the menu (a click, or the key the page left
 * alone, as ⌘Z in a text field), which sends the command to the page
 * (menu:command), where the same rules apply as for the key. Undo and redo are
 * not the roles undo and redo: with those, a click on Bearbeiten › Widerrufen undid
 * only the typing of a text field, never a change to the design, and the menu
 * had no Save. Give no item an accelerator
 * of the app's other shortcuts — ⌘O, ⌘K, ⌘D: a menu item would take the key from
 * the page whenever the page does not handle it, e.g. under a dialog.
 */
export function appMenuTemplate(
  german: boolean,
  name = 'Abrichten',
  send: (command: MenuCommand, window: BaseWindow | undefined) => void = () => {}
): MenuItemConstructorOptions[] {
  const t = (de: string, en: string): string => (german ? de : en)
  const command = (c: MenuCommand) => (_item: unknown, window: BaseWindow | undefined): void => send(c, window)
  return [
    {
      label: name,
      submenu: [
        { role: 'about', label: t(`Über ${name}`, `About ${name}`) },
        { type: 'separator' },
        { role: 'hide', label: t(`${name} ausblenden`, `Hide ${name}`) },
        { role: 'hideOthers', label: t('Andere ausblenden', 'Hide Others') },
        { role: 'unhide', label: t('Alle einblenden', 'Show All') },
        { type: 'separator' },
        { role: 'quit', label: t(`${name} beenden`, `Quit ${name}`) }
      ]
    },
    {
      label: t('Ablage', 'File'),
      submenu: [
        { label: t('Speichern …', 'Save …'), accelerator: 'CmdOrCtrl+S', click: command('save') }
      ]
    },
    {
      label: t('Bearbeiten', 'Edit'),
      submenu: [
        { label: t('Widerrufen', 'Undo'), accelerator: 'CmdOrCtrl+Z', click: command('undo') },
        { label: t('Wiederholen', 'Redo'), accelerator: 'Shift+CmdOrCtrl+Z', click: command('redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Ausschneiden', 'Cut') },
        { role: 'copy', label: t('Kopieren', 'Copy') },
        { role: 'paste', label: t('Einsetzen', 'Paste') },
        { role: 'pasteAndMatchStyle', label: t('Einsetzen und Stil anpassen', 'Paste and Match Style') },
        { role: 'delete', label: t('Löschen', 'Delete') },
        { label: t('Alles auswählen', 'Select All'), accelerator: 'CmdOrCtrl+A', click: command('selectAll') }
      ]
    },
    {
      label: t('Fenster', 'Window'),
      submenu: [
        { role: 'minimize', label: t('Im Dock ablegen', 'Minimize') },
        { role: 'close', label: t('Fenster schließen', 'Close Window') }
      ]
    }
  ]
}

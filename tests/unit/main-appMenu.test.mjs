// Guards the macOS application menu (src/main/appMenu.ts): never Electron's Reload / Developer Tools; File ›
// Save (⌘S) and Edit › Undo / Redo (⌘Z, ⇧⌘Z) are the app's commands, sent to the page; the rest are roles,
// and no other item brings an accelerator that could take the app's shortcuts (⌘O, ⌘K …) from the page.
// Before, undo and redo were the roles undo and redo,
// whose click undoes only a text field's typing, never a change to the design; there was no Save. E34: Save says
// "Speichern" as the rest of the app, and Select All is the app's (the parts you can see), not the role (the page's text).
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { appMenuTemplate } = await import('../../src/main/appMenu.ts')

const items = (template) => template.flatMap((top) => top.submenu).filter((i) => i.type !== 'separator')

test('the menu is the app menu, File, Edit and Window; besides the app\'s commands only roles', () => {
  const template = appMenuTemplate(false)
  assert.deepEqual(template.map((top) => top.label), ['Abrichten', 'File', 'Edit', 'Window'])
  assert.deepEqual(items(template).map((i) => i.role ?? i.label), [
    'about', 'hide', 'hideOthers', 'unhide', 'quit',
    'Save …',
    'Undo', 'Redo', 'cut', 'copy', 'paste', 'pasteAndMatchStyle', 'delete', 'Select All',
    'minimize', 'close'
  ])
})

// E34: the menu said "Sichern …" where the app says "Speichern", and its role "Select All" selected the page's text
// instead of the parts; select all is the app's command now, as its key (the field's text in a text field)
test('⌘S, ⌘Z, ⇧⌘Z and ⌘A send the app\'s save, undo, redo and select all to the window the menu was used in', () => {
  const sent = []
  const win = { id: 7 }
  const template = appMenuTemplate(true, 'Abrichten', (command, window) => sent.push([command, window]))
  const byKey = Object.fromEntries(items(template).filter((i) => i.accelerator).map((i) => [i.accelerator, i]))
  assert.deepEqual(Object.keys(byKey).sort(), ['CmdOrCtrl+A', 'CmdOrCtrl+S', 'CmdOrCtrl+Z', 'Shift+CmdOrCtrl+Z'])
  for (const [key, label] of [['CmdOrCtrl+S', 'Speichern …'], ['CmdOrCtrl+Z', 'Widerrufen'], ['Shift+CmdOrCtrl+Z', 'Wiederholen'], ['CmdOrCtrl+A', 'Alles auswählen']]) {
    assert.equal(byKey[key].label, label)
    assert.equal(byKey[key].role, undefined, `${label}: the app's command, not a role`)
    byKey[key].click(byKey[key], win, {})
  }
  assert.deepEqual(sent, [['save', win], ['undo', win], ['redo', win], ['selectAll', win]])
})

test('no other item brings an accelerator or a click handler of its own', () => {
  for (const german of [false, true]) {
    for (const item of items(appMenuTemplate(german)).filter((i) => i.role)) {
      assert.equal(item.accelerator, undefined, item.role)
      assert.equal(item.click, undefined, item.role)
    }
  }
})

test('labels follow the system language like the unsaved-changes dialog', () => {
  const de = appMenuTemplate(true)
  assert.deepEqual(de.map((top) => top.label), ['Abrichten', 'Ablage', 'Bearbeiten', 'Fenster'])
  const byRole = Object.fromEntries(items(de).map((i) => [i.role ?? i.label, i.label]))
  assert.equal(byRole.quit, 'Abrichten beenden')
  assert.equal(byRole.paste, 'Einsetzen')
  assert.equal(byRole.Widerrufen, 'Widerrufen')
})

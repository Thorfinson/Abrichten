import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { ALT_KEY, CMD_KEY } from '../../utils/canvasInput'
import { keyCombo } from '../../utils/shortcutKeys'
import { Dialog, Button, SECTION_LABEL_CLASS } from '../ui/Dialog'

/** One shortcut: the key in a column of its own width, so every label starts at the same place */
function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="contents" data-testid="shortcut-row">
      <kbd className="justify-self-start rounded border border-chrome-border bg-chrome-surface px-1.5 py-0.5 font-mono text-[10px] text-chrome-secondary whitespace-nowrap">
        {keys}
      </kbd>
      <span className="self-center text-xs text-chrome-secondary" data-testid="shortcut-label">{label}</span>
    </div>
  )
}

function Group({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <section className="mb-4 last:mb-0">
      <h3 className={`mb-1.5 ${SECTION_LABEL_CLASS}`}>{label}</h3>
      <div className="grid grid-cols-[7.5rem_1fr] items-start gap-x-3 gap-y-1">{children}</div>
      {hint && <p className="mt-1.5 text-[11px] leading-snug text-chrome-hint">{hint}</p>}
    </section>
  )
}

/**
 * The shortcut overview, the one place where every key, mouse and trackpad gesture is listed (decision 0280; the
 * settings link here instead of keeping a list of their own). On the shared dialog, with a close button; toggled by
 * the `?` key, and Esc closes it (hooks/useKeyboard.ts). Every entry mirrors a handler in hooks/useKeyboard.ts
 * (Ctrl+K: CommandPalette); mouse and trackpad gestures mirror CameraController / utils/canvasInput.
 * Ctrl / Alt read ⌘ / ⌥ on macOS (utils/shortcutKeys).
 */
export function ShortcutsOverlay() {
  const { t } = useTranslation()
  const show = useUIStore((s) => s.showShortcutsOverlay)
  const setShow = useUIStore((s) => s.setShowShortcutsOverlay)

  if (!show) return null
  const close = (): void => setShow(false)

  return (
    <Dialog
      title={t('shortcuts.title')}
      titleId="shortcuts-title"
      onClose={close}
      className="w-[920px]"
      footer={<>
        <span className="mr-auto text-xs text-chrome-hint">{t('shortcuts.closeHint')}</span>
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      {/* three columns of about the same length: general and file; a selected part and the trackpad; tools,
          views and the mouse */}
      <div className="grid grid-cols-3 gap-x-8">
        <div>
          <Group label={t('shortcuts.group.general')}>
            <ShortcutRow keys="F" label={t('shortcuts.fit')} />
            <ShortcutRow keys="S" label={t('shortcuts.snap')} />
            <ShortcutRow keys={keyCombo('G', ['alt'])} label={t('shortcuts.grid')} />
            <ShortcutRow keys="B" label={t('shortcuts.tree')} />
            <ShortcutRow keys={keyCombo('K', ['cmd'])} label={t('shortcuts.palette')} />
            <ShortcutRow keys="?" label={t('shortcuts.overlay')} />
            <ShortcutRow keys="Esc" label={t('shortcuts.deselect')} />
            <ShortcutRow keys="+ / −" label={t('ui.labelSize')} />
          </Group>
          <Group label={t('shortcuts.group.file')}>
            <ShortcutRow keys={keyCombo('O', ['cmd'])} label={t('shortcuts.open')} />
            <ShortcutRow keys={keyCombo('S', ['cmd'])} label={t('shortcuts.save')} />
            <ShortcutRow keys={keyCombo('Z', ['cmd'])} label={t('shortcuts.undo')} />
            <ShortcutRow keys={keyCombo('Z', ['cmd', 'shift'])} label={t('shortcuts.redo', { key: keyCombo('Y', ['cmd']) })} />
          </Group>
        </div>

        <div>
          <Group label={t('shortcuts.group.selected')}>
            <ShortcutRow keys="G" label={t('shortcuts.move')} />
            <ShortcutRow keys="R" label={t('shortcuts.rotate')} />
            <ShortcutRow keys="T" label={t('shortcuts.scale')} />
            <ShortcutRow keys="↑↓←→" label={t('shortcuts.nudge1')} />
            <ShortcutRow keys="⇧+↑↓←→" label={t('shortcuts.nudge10')} />
            <ShortcutRow keys="D" label={t('shortcuts.duplicate')} />
            <ShortcutRow keys={t('dlg.delKey')} label={t('shortcuts.delete')} />
            <ShortcutRow keys="J" label={t('shortcuts.join')} />
            <ShortcutRow keys={keyCombo('A', ['cmd'])} label={t('shortcuts.selectAssembly')} />
            <ShortcutRow keys="⇧+F10" label={t('ui.boardMenu')} />
          </Group>
          <Group label={t('input.trackpad')} hint={t('input.settingHint')}>
            <ShortcutRow keys={t('input.twoFinger')} label={t('input.pan')} />
            <ShortcutRow keys={t('input.pinch')} label={t('input.zoomToPointer')} />
            <ShortcutRow keys={`${CMD_KEY} + ${t('input.twoFinger')}`} label={t('shortcuts.zoom')} />
            <ShortcutRow keys={`${ALT_KEY} + ${t('input.twoFinger')}`} label={t('input.orbit3d')} />
          </Group>
        </div>

        <div>
          <Group label={t('shortcuts.group.toolsViews')}>
            <ShortcutRow keys="1 / 2" label={`${t('tools.select')} / ${t('tools.measure')}`} />
            <ShortcutRow keys="3 / 4" label={`${t('tools.angle')} / ${t('tools.area')}`} />
            <ShortcutRow keys={keyCombo('1', ['alt'])} label={t('views.front')} />
            <ShortcutRow keys={keyCombo('2', ['alt'])} label={t('views.side')} />
            <ShortcutRow keys={keyCombo('3', ['alt'])} label={t('views.top')} />
            <ShortcutRow keys={keyCombo('4', ['alt'])} label={t('views.3d')} />
            <ShortcutRow keys={keyCombo('1', ['cmd'])} label={`${t('workspace.label')}: ${t('workspace.design')}`} />
            <ShortcutRow keys={keyCombo('2', ['cmd'])} label={`${t('workspace.label')}: ${t('workspace.assembly')}`} />
            <ShortcutRow keys={keyCombo('3', ['cmd'])} label={`${t('workspace.label')}: ${t('workspace.manufacturing')}`} />
          </Group>
          {/* one layout for mouse and trackpad, no middle button (utils/canvasInput cameraDragFor, decision 0256) */}
          <Group label={t('shortcuts.group.mouse')} hint={t('input.noMiddle')}>
            <ShortcutRow keys={t('input.wheel')} label={t('input.zoomToPointer')} />
            <ShortcutRow keys={t('input.rightDrag')} label={t('input.orbit3dPan2d')} />
            <ShortcutRow keys={t('input.shiftRightDrag')} label={t('input.pan')} />
            <ShortcutRow keys={t('input.rightClick')} label={t('input.contextMenu')} />
            <ShortcutRow keys={`${ALT_KEY} + ${t('input.drag')}`} label={t('input.orbit3dPan2d')} />
            <ShortcutRow keys={`⇧${ALT_KEY} + ${t('input.drag')}`} label={t('input.pan')} />
            <ShortcutRow keys={`${CMD_KEY}+${t('shortcuts.click')}`} label={t('shortcuts.addToSelection')} />
          </Group>
        </div>
      </div>
    </Dialog>
  )
}

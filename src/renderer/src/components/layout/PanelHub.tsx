import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { Icon } from './Icon'
import { SwitchTrack } from './Switch'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useModellingStore } from '../../store/useModellingStore'
import { IS_WEB_PAGE } from '../../services/webPage'
import { useReleaseMark } from '../release/ReleaseMark'
import { STATE_CLASSES } from '../../utils/stateColors'
import { HUB_AI, HUB_GROUPS, type HubItem } from './panelHubItems'
import { Dialog, SECTION_LABEL_CLASS } from '../ui/Dialog'

/**
 * The panel hub: every tool, check, output and document, grouped (components/layout/panelHubItems.ts,
 * decision 0281). Each item has the name its panel's dialog has, its own icon and a one-line description that is
 * never cut without the whole of it in the row's tooltip. The release gate stands first under "Production", with its state.
 */
export function PanelHub() {
  const { t } = useTranslation()
  const showPanelHub = useUIStore((s) => s.showPanelHub)
  const setShowPanelHub = useUIStore((s) => s.setShowPanelHub)
  // the switches show their state; read here so the hub follows them while it stays open
  const showStaticOverlay = useUIStore((s) => s.showStaticOverlay)
  const showCollisionOverlay = useUIStore((s) => s.showCollisionOverlay)
  const showAssemblyDims = useUIStore((s) => s.showAssemblyDims)
  const switches = { showStaticOverlay, showCollisionOverlay, showAssemblyDims }
  const locked = useDesignLocked()
  const { inDesign, readOnly } = useDesignHint()
  // the state of the release, read only while the hub is open (a drag changes the project at every step)
  const release = useReleaseMark(showPanelHub)

  if (!showPanelHub) return null

  const ui = (): Record<string, unknown> => useUIStore.getState() as unknown as Record<string, unknown>
  const run = (item: HubItem): void => {
    const a = item.action
    if (a.kind === 'switch') { (ui()[a.toggle] as () => void)(); return }   // the hub stays open to show the new state
    if (a.kind === 'panel') (ui()[a.setter] as (v: boolean) => void)(true)
    else if (a.kind === 'modelling') useModellingStore.getState().open('hub')
    else if (a.kind === 'assembly') useUIStore.getState().setWorkspace('assembly')
    else useUIStore.getState().setShowChatPanel(true)
    setShowPanelHub(false)
  }
  const switchOn = (item: HubItem): boolean | undefined =>
    item.action.kind === 'switch' ? !!switches[item.action.flag as keyof typeof switches] : undefined

  const row = (item: HubItem, off: boolean, offTitle?: string) => {
    const on = switchOn(item)
    const isSwitch = on !== undefined
    const label = t(item.labelKey)
    const desc = t(item.descKey)
    const released = release.state === 'released'
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => run(item)}
        disabled={off}
        title={off ? offTitle : `${label} – ${desc}`}
        role={isSwitch ? 'switch' : undefined}
        aria-checked={isSwitch ? on : undefined}
        data-testid={`hub-${item.id}`}
        className="group w-full flex items-center gap-3 px-4 py-1 hover:bg-chrome-surface transition-colors text-left disabled:opacity-40 disabled:hover:bg-transparent"
      >
        <span className={`w-7 h-7 flex items-center justify-center rounded-md shrink-0 transition-colors ${
          on ? 'bg-action/25 text-chrome-text' : item.id === 'ai' ? 'bg-ai-dim text-ai-text' : 'bg-chrome-deep text-chrome-secondary group-hover:text-chrome-text'
        }`}>
          <Icon name={item.icon} />
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-xs font-medium ${item.id === 'ai' ? 'text-ai-text' : 'text-chrome-text'}`} data-testid="hub-label">{label}</span>
          {item.releaseState
            // the state of the outputs, in the colour of the release mark: loud until released (decision 0181)
            ? <span className={`block text-[11px] leading-snug ${released ? STATE_CLASSES.released.soft : STATE_CLASSES.draft.soft}`} data-testid="hub-release-state" data-state={release.state}>{release.title}</span>
            : <span className="block truncate text-[11px] leading-snug text-chrome-muted" data-testid="hub-desc">{desc}</span>}
        </span>
        {isSwitch && <SwitchTrack on={on!} tone="action" />}
      </button>
    )
  }

  return (
    // a drawer at the window's right edge: the one dialog, placed right (components/ui/Dialog.tsx, decision 0296)
    <Dialog title={t('hub.title')} titleId="panel-hub-title" onClose={() => setShowPanelHub(false)} placement="right" bodyClassName="overflow-y-auto py-2">
          {HUB_GROUPS.map((group) => (
            <div key={group.id} className="mb-2" role="group" aria-labelledby={`hub-group-${group.id}`} data-testid={`hub-group-${group.id}`}>
              <div id={`hub-group-${group.id}`} className={`px-4 pt-1.5 pb-1 ${SECTION_LABEL_CLASS}`}>
                {t(`hub.group.${group.id}`)}
                {locked && group.design && <span className="ml-1.5 normal-case tracking-normal font-normal">· {inDesign}</span>}
              </div>
              {group.items.map((item) => row(item, locked && !!group.design, readOnly))}
            </div>
          ))}

          {/* the assistant is the desktop app's: the web page has none, so the hub does not offer it (decision 0279) */}
          {!IS_WEB_PAGE && (
            <div className="border-t border-chrome-border mt-2 pt-2">
              {row(HUB_AI, locked, readOnly)}
            </div>
          )}
    </Dialog>
  )
}

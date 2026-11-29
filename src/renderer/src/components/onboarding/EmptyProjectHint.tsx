import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { Button } from '../ui/Dialog'
import { Icon } from '../layout/Icon'
import sampleProject from '../../assets/sample-project.json'
import type { Project } from '../../types/furniture'
import { webPage } from '../../services/webPage'
import { confirmDiscardChanges, openExample } from '../../services/projectFile'
import { addPresetBoard } from '../../services/presetBoard'
import { boardPresets } from '../../data/board-presets'

/**
 * The empty canvas says what to do (review 1.4): a hint in its middle with three ways to start — a carcass from the
 * Korpus generator, a single board, or an example (the kitchen on the web page, the small sample in the desktop
 * app). It is there while the project has no part at all and goes with the first one. Only in the design
 * workspace, where those actions work (store/designLock.ts); it never covers a dialog (z-20, under the cards).
 */
export function EmptyProjectHint() {
  const { t } = useTranslation()
  const empty = useProjectStore((s) => s.project.assemblies.every((a) => a.boards.length === 0))
  const welcome = useUIStore((s) => !s.hasSeenWelcome)
  const locked = useDesignLocked()
  if (!empty || welcome || locked) return null

  const example = webPage?.examples[0]
  const korpus = (): void => useUIStore.getState().setShowKorpusPanel(true)
  const board = (): void => {
    const preset = boardPresets.find((p) => p.id === 'brett')
    addPresetBoard('brett', { board: preset ? t(preset.labelKey) : '', assembly: `${t('sidebar.newAssemblyName')} 1` })
  }
  const startExample = (): void => {
    if (!confirmDiscardChanges('open')) return
    if (example) {
      void openExample(example).then((loaded) => { if (loaded) useUIStore.getState().setActiveView('3d') })
      return
    }
    useProjectStore.getState().loadProject(sampleProject as unknown as Project)
    useUIStore.getState().setActiveView('3d')
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
      <div role="region" aria-labelledby="empty-project-title" data-testid="empty-project-hint"
        className="pointer-events-auto max-w-md rounded-lg border border-chrome-border bg-chrome-bg/95 px-5 py-4 text-center shadow-xl">
        <h2 id="empty-project-title" className="text-sm font-semibold text-chrome-text">{t('dlg.emptyTitle')}</h2>
        <p className="mt-1 text-xs leading-relaxed text-chrome-muted">{t('dlg.emptyText')}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Button variant="primary" size="sm" onClick={korpus} data-testid="empty-korpus"><Icon name="cabinet" className="h-3.5 w-3.5" />{t('dlg.emptyKorpus')}</Button>
          <Button size="sm" onClick={board} data-testid="empty-board"><Icon name="plus" className="h-3.5 w-3.5" />{t('dlg.emptyBoard')}</Button>
          <Button size="sm" onClick={startExample} data-testid="empty-example">
            {example ? t('dlg.welcomeKitchenExample') : t('dlg.emptySample')}
          </Button>
        </div>
      </div>
    </div>
  )
}

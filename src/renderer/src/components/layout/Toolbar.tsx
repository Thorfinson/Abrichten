import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openProjectFile, saveProjectFile, confirmDiscardChanges } from '../../services/projectFile'
import { useStore } from 'zustand'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useAssistantReady } from '../../assistant/keyStates'
import { Icon } from './Icon'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import { IS_MAC } from '../../utils/canvasInput'
import { keyCombo } from '../../utils/shortcutKeys'
import { undo, redo } from '../../services/history'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useTexts } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { ShownText } from '../ui/ShownText'
import { InlineTextField } from './InlineTextField'

function Sep() {
  return <div className="w-px h-4 bg-chrome-divider shrink-0" />
}

function Btn({
  onClick, title, children, className = '', disabled = false, ariaLabel
}: {
  onClick: () => void; title?: string; children: React.ReactNode
  className?: string; disabled?: boolean; ariaLabel?: string
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`h-7 shrink-0 px-2.5 rounded text-xs font-medium transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  )
}

export function Toolbar() {
  const { t } = useTranslation()

  const project              = useProjectStore((s) => s.project)
  const setProjectName       = useProjectStore((s) => s.setProjectName)
  const resetProject         = useProjectStore((s) => s.resetProject)
  const setSettingsOpen      = useUIStore((s) => s.setSettingsOpen)
  const showChatPanel        = useUIStore((s) => s.showChatPanel)
  const setShowChatPanel     = useUIStore((s) => s.setShowChatPanel)
  const setShowCommandPalette = useUIStore((s) => s.setShowCommandPalette)
  const showAssemblyDrawer   = useUIStore((s) => s.showAssemblyDrawer)
  const setShowAssemblyDrawer = useUIStore((s) => s.setShowAssemblyDrawer)
  const showPanelHub         = useUIStore((s) => s.showPanelHub)
  const setShowPanelHub      = useUIStore((s) => s.setShowPanelHub)

  const [editingName, setEditingName] = useState(false)
  const tx = useTexts()

  const temporalStore = useProjectStore.temporal
  const undoCount = useStore(temporalStore, (s) => s.pastStates.length)
  const redoCount = useStore(temporalStore, (s) => s.futureStates.length)
  // undo and redo keep to the design lock (services/history.ts); the AI builds parts, so not in assembly
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()

  const handleNew = () => {
    if (!confirmDiscardChanges('new')) return
    resetProject()
    useUIStore.getState().deselectAll()
  }

  const handleOpen = async () => {
    if (!confirmDiscardChanges('open')) return
    await openProjectFile()
  }

  const handleSave = () => { void saveProjectFile() }

  const apiKeyConfigured = useAssistantReady()

  return (
    <div data-testid="toolbar" className="h-9 bg-chrome-bg border-b border-chrome-border text-chrome-text flex items-center px-3 gap-1.5 shrink-0 select-none">

      {/* Assembly drawer toggle */}
      <button
        onClick={() => setShowAssemblyDrawer(!showAssemblyDrawer)}
        title={t('layout.toolbar.drawerTitle')}
        aria-label={t('layout.toolbar.drawer')}
        aria-pressed={showAssemblyDrawer}
        className={`h-7 w-7 shrink-0 flex items-center justify-center rounded transition-colors ${
          showAssemblyDrawer
            ? 'bg-action text-action-text'
            : 'text-chrome-muted hover:bg-chrome-surface hover:text-chrome-text'
        }`}
      >
        <Icon name="sidebar" />
      </button>

      {/* Brand: gives way below 1280 px, before the workspace names do (review 6.1) */}
      <span className="hidden xl:inline font-semibold text-info text-sm tracking-tight shrink-0">
        {t('app.title')}
      </span>

      <Sep />

      {/* Project new + name */}
      <Btn
        onClick={handleNew}
        title={t('actions.new')}
        className="bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover hover:text-chrome-text"
      >
        {t('actions.new')}
      </Btn>

      {editingName ? (
        // in the window's language, the other behind its chip (spec 13); what opens below floats over the canvas
        <div className="relative h-7 w-60 min-w-0 shrink">
          <InlineTextField
            target={{ project: true }} owner={project} path="name" required
            onPlain={(v) => setProjectName(v.trim())}
            onDone={() => setEditingName(false)}
            label={t('layout.toolbar.projectName')} testId="toolbar-project-name-field"
            boxClassName="absolute left-0 top-0 z-50 w-60 rounded bg-chrome-bg"
            className="h-7 w-full text-xs bg-chrome-surface text-chrome-text border border-action rounded px-2 min-w-0 outline-none focus-visible:ring-1 focus-visible:ring-action"
          />
        </div>
      ) : (
        // the name takes the free space of the toolbar and is the first thing cut when there is none (review 6.1); in
        // the window's language with its marks
        <span
          data-testid="toolbar-project-name"
          className="text-chrome-secondary cursor-pointer hover:text-chrome-text text-xs min-w-16 shrink truncate px-1 py-0.5 rounded hover:bg-chrome-surface"
          title={`${plainShown(tx.shown('project', project, 'name'))} · ${t('layout.toolbar.renameHint')}`}
          onDoubleClick={() => setEditingName(true)}
        >
          <ShownText kind="project" owner={project} path="name" tx={tx} />
        </span>
      )}

      <Sep />

      {/* Undo / Redo */}
      <button
        onClick={() => undo()}
        disabled={undoCount === 0}
        title={`${t('actions.undo')} (${keyCombo('Z', ['cmd'])}) — ${t('layout.toolbar.historySteps', { count: undoCount })}`}
        aria-label={t('actions.undo')}
        className="h-7 w-8 shrink-0 flex items-center justify-center rounded text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text disabled:opacity-30 disabled:cursor-not-allowed transition-colors relative"
      >
        <Icon name="undo" />
        {undoCount > 0 && (
          <sup className="absolute top-0.5 right-0.5 text-[8px] leading-none text-chrome-muted font-mono">
            {undoCount > 9 ? '9+' : undoCount}
          </sup>
        )}
      </button>
      <button
        onClick={() => redo()}
        disabled={redoCount === 0}
        title={`${t('actions.redo')} (${keyCombo('Z', ['cmd', 'shift'])}) — ${t('layout.toolbar.historySteps', { count: redoCount })}`}
        aria-label={t('actions.redo')}
        className="h-7 w-8 shrink-0 flex items-center justify-center rounded text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text disabled:opacity-30 disabled:cursor-not-allowed transition-colors relative"
      >
        <Icon name="redo" />
        {redoCount > 0 && (
          <sup className="absolute top-0.5 right-0.5 text-[8px] leading-none text-chrome-muted font-mono">
            {redoCount > 9 ? '9+' : redoCount}
          </sup>
        )}
      </button>

      <Sep />

      {/* File ops */}
      <Btn
        onClick={handleOpen}
        title={`${t('actions.open')} (${keyCombo('O', ['cmd'])})`}
        className="bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover hover:text-chrome-text"
      >
        {t('actions.open')}
      </Btn>
      <Btn
        onClick={handleSave}
        title={`${t('actions.save')} (${keyCombo('S', ['cmd'])})`}
        className="border border-chrome-divider text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text hover:border-chrome-hover"
      >
        {t('actions.save')}
      </Btn>

      {/* Workspaces, centred between the file group and the search. Never narrower than the switcher with its
          names: the space it gives up comes from the project name (review 6.1) */}
      <div className="flex-1 flex justify-center px-2" data-testid="toolbar-workspaces">
        <WorkspaceSwitcher />
      </div>

      {/* ⌘K Search pill */}
      <button
        onClick={() => setShowCommandPalette(true)}
        title={t('layout.toolbar.searchTitle', { shortcut: keyCombo('K', ['cmd']) })}
        aria-label={t('layout.toolbar.searchTitle', { shortcut: keyCombo('K', ['cmd']) })}
        className="h-7 shrink-0 flex items-center gap-2 px-3 rounded-full border border-chrome-divider bg-chrome-surface text-chrome-muted hover:border-chrome-hover hover:text-chrome-secondary hover:bg-chrome-hover transition-colors xl:min-w-[140px] cursor-pointer"
      >
        <Icon name="search" className="w-3.5 h-3.5" />
        {/* below 1280 px the pill keeps its icon and key only */}
        <span className="hidden xl:inline flex-1 text-left text-[11px]">
          {t('layout.toolbar.search')}
        </span>
        <kbd className="text-label bg-chrome-bg border border-chrome-divider px-1.5 py-0.5 rounded text-chrome-muted">
          {IS_MAC ? '⌘K' : 'Ctrl K'}
        </kbd>
      </button>

      {/* Panel hub: calculators, analysis, production, export */}
      <button
        onClick={() => setShowPanelHub(!showPanelHub)}
        title={t('layout.toolbar.panels')}
        aria-label={t('layout.toolbar.panelsShort')}
        aria-pressed={showPanelHub}
        className={`h-7 shrink-0 flex items-center gap-1.5 px-2.5 rounded text-xs font-medium transition-colors ${
          showPanelHub
            ? 'bg-action text-action-text'
            : 'bg-chrome-surface text-chrome-secondary hover:bg-chrome-hover hover:text-chrome-text'
        }`}
      >
        <Icon name="panels" className="w-3.5 h-3.5" />
        <span className="hidden xl:inline">{t('layout.toolbar.panelsShort')}</span>
      </button>

      <Sep />

      {/* AI: in the desktop app and on the web page, with a person's own key (spec 11, decision 0347) */}
      {(
        <Btn
          onClick={() => setShowChatPanel(!showChatPanel)}
          disabled={locked}
          ariaLabel={t('ai.title')}
          className={`shrink-0 flex items-center gap-1.5 ${showChatPanel
            ? 'bg-ai text-ai-text'
            : 'bg-chrome-surface text-ai-text hover:bg-ai-dim hover:text-ai-text'
          }`}
          title={locked ? readOnly : !apiKeyConfigured ? t('layout.toolbar.configureKey') : t('ai.title')}
        >
          <Icon name="ai" className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t('ai.title')}</span>
        </Btn>
      )}

      {/* Settings */}
      <button
        onClick={() => setSettingsOpen(true)}
        title={t('settings.title')}
        aria-label={t('settings.title')}
        className="h-7 w-7 shrink-0 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface transition-colors"
      >
        <Icon name="settings" />
      </button>

    </div>
  )
}

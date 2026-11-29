import { useEffect } from 'react'
import { Toolbar } from './components/layout/Toolbar'
import { StatusBar, SaveToast } from './components/layout/StatusBar'
import { CommandPalette } from './components/layout/CommandPalette'
import { ViewTabs } from './components/layout/ViewTabs'
import { SettingsDialog } from './components/layout/SettingsDialog'
import { AssemblyDrawer } from './components/layout/AssemblyDrawer'
import { UnifiedCanvas } from './components/UnifiedCanvas'
import { CuttingList } from './components/panels/CuttingList'
import { ChatPanel } from './components/ai/ChatPanel'
import { ContextMenu } from './components/ui/ContextMenu'
import { ParametersPanel } from './components/panels/ParametersPanel'
import { HardwarePanel } from './components/panels/HardwarePanel'
import { BoringPanel } from './components/panels/BoringPanel'
import { NestingPanel } from './components/panels/NestingPanel'
import { CostPanel } from './components/panels/CostPanel'
import { OrderListPanel } from './components/panels/OrderListPanel'
import { TolerancePanel } from './components/panels/TolerancePanel'
import { ShopDrawingsPanel } from './components/panels/ShopDrawingsPanel'
import { KeyDimensionsPanel } from './components/panels/KeyDimensionsPanel'
import { PlanSetPanel } from './components/panels/PlanSetPanel'
import { BinderPanel } from './components/panels/BinderPanel'
import { KorpusPanel } from './components/panels/KorpusPanel'
import { DrawerCalcPanel } from './components/panels/DrawerCalcPanel'
import { HingeCalcPanel } from './components/panels/HingeCalcPanel'
import { JointDialog } from './components/panels/JointDialog'
import { PanelHub } from './components/layout/PanelHub'
import { StaticSummaryPanel } from './components/panels/StaticSummaryPanel'
import { MeasurementPanel } from './components/panels/MeasurementPanel'
import { MaterialsPanel } from './components/panels/MaterialsPanel'
import { RoomPanel } from './components/panels/RoomPanel'
import { ModellingDialogs } from './components/modelling/ModellingDialogs'
import { DesignModule } from './design/DesignModule'
import { ReleasePanel } from './components/release/ReleasePanel'
import { WelcomeDialog } from './components/onboarding/WelcomeDialog'
import { EmptyProjectHint } from './components/onboarding/EmptyProjectHint'
import { ChangedFileDialog } from './components/onboarding/ChangedFileDialog'
import { LoadChangesDialog } from './components/onboarding/LoadChangesDialog'
import { FileChecksDialog } from './components/onboarding/FileChecksDialog'
import { FloatingPropertiesCard } from './components/overlays/FloatingPropertiesCard'
import { AssemblyModePanel } from './components/panels/AssemblyModePanel'
import { AssemblyBand, AssemblyStepList, AssemblyTimeline } from './components/panels/AssemblyWorkspace'
import { ContextHUD } from './components/overlays/ContextHUD'
import { FindingsPanel } from './components/findings/FindingsPanel'
import { ManufacturingBand, ManufacturingColumn } from './components/manufacturing/ManufacturingWorkspace'
import { ShortcutsOverlay } from './components/overlays/ShortcutsOverlay'
import { QuadLayout } from './components/layout/QuadLayout'
import { ToolStrip } from './components/tools/ToolStrip'
import { useUIStore } from './store/useUIStore'
import { useProjectStore, isProjectDirty } from './store/useProjectStore'
import { useKeyboard } from './hooks/useKeyboard'
import { useAutoSave } from './hooks/useAutoSave'
import { restoreAutoSave } from './services/projectFile'
import { useUnsavedChanges } from './hooks/useUnsavedChanges'
import { StaticLegend } from './components/overlays/StaticLegend'
import { WebPageNotice } from './components/web/WebPageNotice'
import { IS_WEB_PAGE } from './services/webPage'
import { lockedNoticeText, setDesignLockedNotice } from './store/designLock'
import i18n from './i18n'

export default function App() {
  useKeyboard()
  useAutoSave()
  useUnsavedChanges()
  const unsaved = useProjectStore(isProjectDirty)
  const showChatPanel = useUIStore((s) => s.showChatPanel)
  const viewLayout    = useUIStore((s) => s.viewLayout)
  const workspace     = useUIStore((s) => s.workspace)

  // Restore project from IndexedDB on startup (an unreadable save is kept as a backup)
  useEffect(() => { restoreAutoSave() }, [])

  // A change the store refuses says why: where it belongs, or that the file could not hold it
  // (store/designLock.ts; a script reports the same sentence)
  useEffect(() => setDesignLockedNotice((kind) => useUIStore.getState().setExportStatus(
    lockedNoticeText((key, values) => i18n.t(key, values), kind)
  )), [])

  // Every project load — sample, open file, restore, new — frames the model.
  // A loaded or new project always brings its own id.
  useEffect(() => useProjectStore.subscribe((state, prev) => {
    if (state.project.id !== prev.project.id) useUIStore.getState().triggerFitView()
  }), [])

  return (
    <div className="flex flex-col h-screen w-screen bg-chrome-deep text-gray-900 select-none">
      {/* Top toolbar */}
      <Toolbar />
      {/* On the web page only: what it is, that it keeps nothing, what only the desktop app does (decision 0240) */}
      <WebPageNotice />
      {/* Assembly workspace: which step is shown, how to leave */}
      <AssemblyBand />
      {/* Manufacturing workspace: the release state, the design read only, how to leave (decision 0182) */}
      <ManufacturingBand />

      <div className="flex-1 flex min-h-0">
        {/* Parts column (tree or groups); in the assembly workspace the list of steps */}
        <AssemblyDrawer />
        <AssemblyStepList />
        <ManufacturingColumn />

        <main className="flex-1 flex flex-col min-w-0">
          {/* View tabs */}
          <ViewTabs />

          {/* Canvas area — overlays positioned absolutely inside */}
          <div className="flex-1 relative overflow-hidden bg-canvas">
            {viewLayout === 'quad' ? <QuadLayout /> : <UnifiedCanvas />}
            {/* an empty project says how to start; it goes with the first part */}
            <EmptyProjectHint />
            {/* Floating cards over the canvas (z-30) */}
            <ToolStrip />
            {/* Messages sit at the top of the canvas, under the view tabs: they never cover a control */}
            <SaveToast />
            <FloatingPropertiesCard />
            <ContextHUD />
            <AssemblyTimeline />
            {/* Static legend (renders only while the static overlay is on); in the
                assembly workspace above the step timeline, so colour and legend go together */}
            <div className={`absolute ${workspace === 'assembly' ? 'bottom-28' : 'bottom-3'} left-1/2 -translate-x-1/2 z-30`}>
              <StaticLegend />
            </div>
          </div>
        </main>

        {/* Right column of the assembly workspace: the shown step */}
        <AssemblyModePanel />
        {/* The one list of findings, docked beside the model in every workspace (decision 0180) */}
        <FindingsPanel />
      </div>

      {/* Status bar, with the unsaved-changes marker */}
      <StatusBar unsaved={unsaved} />

      {/* AI drawer (fixed, overlays the canvas) */}
      {showChatPanel && workspace === 'design' && !IS_WEB_PAGE && <ChatPanel />}

      {/* Modals & overlays */}
      <ShortcutsOverlay />
      <CommandPalette />
      <SettingsDialog />
      <CuttingList />
      <ContextMenu />
      <ParametersPanel />
      <HardwarePanel />
      <BoringPanel />
      <NestingPanel />
      <CostPanel />
      <OrderListPanel />
      <TolerancePanel />
      <ShopDrawingsPanel />
      <KeyDimensionsPanel />
      <PlanSetPanel />
      <BinderPanel />
      <KorpusPanel />
      <DrawerCalcPanel />
      <HingeCalcPanel />
      <JointDialog />
      <PanelHub />
      <StaticSummaryPanel />
      <MeasurementPanel />
      <MaterialsPanel />
      <RoomPanel />
      {/* the modelling tools: bulk edits, split, notch, joints from contacts, checks, variants, replace before delete */}
      <ModellingDialogs />
      {/* the optional design module: entries beside the project file (design/), nothing without them */}
      <DesignModule />
      {/* the release gate opens over the output it was asked from (decision 0080) */}
      <ReleasePanel />
      <WelcomeDialog />
      <ChangedFileDialog />
      <LoadChangesDialog />
      {/* the outputs against each other, and what the unsaved changes do to them (decision 0172) */}
      <FileChecksDialog />
    </div>
  )
}

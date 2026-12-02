import { useEffect } from 'react'
import { Toolbar } from './components/layout/Toolbar'
import { StatusBar, SaveToast } from './components/layout/StatusBar'
import { CommandPalette } from './components/layout/CommandPalette'
import { ViewTabs } from './components/layout/ViewTabs'
import { SettingsDialog } from './components/layout/SettingsDialog'
import { AssemblyDrawer } from './components/layout/AssemblyDrawer'
import { UnifiedCanvas } from './components/UnifiedCanvas'
import { CuttingList } from './components/panels/CuttingList'
import { BarPlanPanel } from './components/panels/BarPlanPanel'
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
import { TextsPanel } from './components/panels/TextsPanel'
import { MaterialsPanel } from './components/panels/MaterialsPanel'
import { RoomPanel } from './components/panels/RoomPanel'
import { ModellingDialogs } from './components/modelling/ModellingDialogs'
import { DesignModule } from './design/DesignModule'
import { SaveBundleDialog } from './components/bundle/SaveBundleDialog'
import { ReleasePanel } from './components/release/ReleasePanel'
import { WelcomeDialog } from './components/onboarding/WelcomeDialog'
import { EmptyProjectHint } from './components/onboarding/EmptyProjectHint'
import { ChangedFileDialog } from './components/onboarding/ChangedFileDialog'
import { LoadChangesDialog } from './components/onboarding/LoadChangesDialog'
import { FileChecksDialog } from './components/onboarding/FileChecksDialog'
import { FloatingPropertiesCard } from './components/overlays/FloatingPropertiesCard'
import { AssemblyModePanel } from './components/panels/AssemblyModePanel'
import { AssemblyBand, AssemblyStepList, AssemblyTimeline } from './components/panels/AssemblyWorkspace'
import { ManufacturingBand, ManufacturingColumn } from './components/manufacturing/ManufacturingWorkspace'
import { OutputDock } from './components/manufacturing/OutputDock'
import { ShortcutsOverlay } from './components/overlays/ShortcutsOverlay'
import { QuadLayout } from './components/layout/QuadLayout'
import { ToolStrip } from './components/tools/ToolStrip'
import { useUIStore } from './store/useUIStore'
import { useProjectStore } from './store/useProjectStore'
import { useKeyboard } from './hooks/useKeyboard'
import { useAutoSave } from './hooks/useAutoSave'
import { restoreAutoSave } from './services/projectFile'
import { useUnsaved, useUnsavedChanges } from './hooks/useUnsavedChanges'
import { WebPageNotice } from './components/web/WebPageNotice'
import { ProposalCard } from './components/assistant/ProposalCard'
import { CanvasBottomBar } from './components/layout/CanvasBottomBar'
import { RightColumn, useCanvasLayout } from './components/layout/RightColumn'
import { lockedNoticeText, setDesignLockedNotice } from './store/designLock'
import i18n from './i18n'

export default function App() {
  useKeyboard()
  useAutoSave()
  useUnsavedChanges()
  const unsaved = useUnsaved()
  const viewLayout    = useUIStore((s) => s.viewLayout)
  // where the right column, the properties card and the bottom bar go (components/layout/RightColumn, decision 0287)
  const layout = useCanvasLayout()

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
    <div className="flex flex-col h-screen w-screen bg-chrome-deep text-chrome-text">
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

        {/* The main area. In the manufacturing workspace an open output docks here, beside the model, with a divider one
            can drag; the model can be put away, and is framed again when its canvas changes (decision 0328) */}
        <div ref={layout.areaRef} className="relative flex-1 flex min-w-0">
        <OutputDock modelShown={layout.modelShown} />
        <main className={`flex-1 flex-col min-w-0 ${layout.modelShown ? 'flex' : 'hidden'}`} data-testid="model-area">
          {/* View tabs */}
          <ViewTabs />

          {/* Canvas area — overlays positioned inside, in the named layers of index.css (decision 0286) */}
          <div className="flex-1 relative overflow-hidden bg-canvas" data-canvas-area="">
            {viewLayout === 'quad' ? <QuadLayout /> : <UnifiedCanvas />}
            {/* an empty project says how to start; it goes with the first part */}
            <EmptyProjectHint />
            {/* Floating cards over the canvas (the HUD layer) */}
            <ToolStrip />
            {/* Messages sit at the top of the canvas, under the view tabs: they never cover a control */}
            <SaveToast />
            {/* a proposal of the assistant, while one waits for the person: what would change, accept or discard (decision 0343) */}
            <ProposalCard columnOver={layout.column === 'overlay'} />
            {/* the properties card floats while no right column is open, or in a wide window (decision 0287) */}
            {layout.cardFloats && <FloatingPropertiesCard />}
            {/* one bar along the bottom: the HUD, the statics legend; it leaves the card and the timeline their places */}
            <CanvasBottomBar reserveRight={layout.reserveRight} />
            {/* the assembly timeline places itself (bottom-14, centred); the bar stands above its band there */}
            <AssemblyTimeline />
            {/* the right column, laid over the canvas' edge when docking it would leave the canvas too narrow */}
            {layout.column === 'overlay' && <RightColumn overlay cardDocked={layout.cardDocked} />}
          </div>
        </main>
        </div>

        {/* Right column of the assembly workspace: the shown step */}
        <AssemblyModePanel />
        {/* The one list of findings (decision 0180), the assistant and, in a narrow window, the properties card:
            docked beside the model, one at a time (decision 0287) */}
        {layout.column === 'docked' && <RightColumn overlay={false} cardDocked={layout.cardDocked} />}
      </div>

      {/* Status bar, with the unsaved-changes marker */}
      <StatusBar unsaved={unsaved} />

      {/* Modals & overlays */}
      <ShortcutsOverlay />
      <CommandPalette />
      <SettingsDialog />
      <CuttingList />
      <BarPlanPanel />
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
      <TextsPanel />
      <MaterialsPanel />
      <RoomPanel />
      {/* the modelling tools: bulk edits, split, notch, joints from contacts, checks, variants, replace before delete */}
      <ModellingDialogs />
      {/* the optional design module: entries beside the project file (design/), nothing without them */}
      <DesignModule />
      {/* the project's folder as one zip file, in the desktop app (decision 0357) */}
      <SaveBundleDialog />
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

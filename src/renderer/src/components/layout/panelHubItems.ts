import type { IconName } from './Icon'

/*
 * What the panel hub lists (components/layout/PanelHub.tsx, decision 0281), as data. Each item that opens a panel is
 * named by that panel's own title key — the key its dialog shows as its title (`titleIn` names the file) — so the
 * hub and the dialog never call one document by two names, and a document renamed in one place is renamed in both.
 * One icon per item. The release gate stands at the top of "Production" with its state, the group right after the
 * design tools; the key dimensions, an editable list of checks, stand with the checks under "Analysis".
 * Guard: tests/unit/panel-hub.test.mjs.
 */

/** A panel opened by its store switch (store/useUIStore), an overlay turned on or off, or one of a few own actions */
export type HubAction =
  | { kind: 'panel'; setter: string }
  | { kind: 'switch'; flag: string; toggle: string }
  | { kind: 'modelling' }
  | { kind: 'assembly' }
  | { kind: 'ai' }

export interface HubItem {
  id: string
  icon: IconName
  /** The panel's own title key (or, for an overlay switch, its name) */
  labelKey: string
  descKey: string
  action: HubAction
  /** The source whose dialog shows `labelKey` as its title; missing for a switch and an own action */
  titleIn?: string
  /** Shows the release state beside its name (the release gate) */
  releaseState?: true
}

export interface HubGroup {
  id: 'design' | 'analysis' | 'production' | 'export'
  /** Tools that change the design: greyed in the assembly workspace (store/designLock.ts) */
  design?: true
  items: HubItem[]
}

const panel = (setter: string): HubAction => ({ kind: 'panel', setter })

export const HUB_GROUPS: HubGroup[] = [
  {
    id: 'design',
    design: true,
    items: [
      { id: 'korpus', icon: 'cabinet', labelKey: 'korpus.title', descKey: 'hub.desc.korpus', action: panel('setShowKorpusPanel'), titleIn: 'components/panels/KorpusPanel.tsx' },
      { id: 'drawer', icon: 'drawer', labelKey: 'drawer.title', descKey: 'hub.desc.drawer', action: panel('setShowDrawerCalcPanel'), titleIn: 'components/panels/DrawerCalcPanel.tsx' },
      { id: 'hinge', icon: 'hinge', labelKey: 'hinge.title', descKey: 'hub.desc.hinge', action: panel('setShowHingeCalcPanel'), titleIn: 'components/panels/HingeCalcPanel.tsx' },
      { id: 'tolerance', icon: 'tolerance', labelKey: 'tolerance.title', descKey: 'hub.desc.tolerance', action: panel('setShowTolerancePanel'), titleIn: 'components/panels/TolerancePanel.tsx' },
      { id: 'parameters', icon: 'parameters', labelKey: 'parameters.title', descKey: 'hub.desc.parameters', action: panel('setShowParametersPanel'), titleIn: 'components/panels/ParametersPanel.tsx' },
      // the materials dialog still writes its title in place (MaterialsPanel.tsx); materials.title says the same words
      { id: 'materials', icon: 'materials', labelKey: 'materials.title', descKey: 'hub.desc.materials', action: panel('setShowMaterialsPanel') },
      // the modelling tools (decisions 0150–0158): bulk edit by a plane, split, notch, joints from contacts, checks, variants
      { id: 'modelling', icon: 'modelling', labelKey: 'modelling.hub.title', descKey: 'modelling.hub.desc', action: { kind: 'modelling' }, titleIn: 'components/modelling/ModellingDialogs.tsx' }
    ]
  },
  // right after the design tools: the release gate is on screen without scrolling, also at 1280 × 720
  {
    id: 'production',
    items: [
      // the release gate of the workshop outputs (decision 0080), first and with its state: never a false OK
      { id: 'release', icon: 'release', labelKey: 'release.title', descKey: 'release.hubDesc', action: panel('setShowReleasePanel'), titleIn: 'components/release/ReleasePanel.tsx', releaseState: true },
      { id: 'cutting', icon: 'cutList', labelKey: 'cutting.title', descKey: 'hub.desc.cutting', action: panel('setShowCuttingList'), titleIn: 'components/panels/CuttingList.tsx' },
      // an output of its own, right after the cut list (decision 0383)
      { id: 'barPlan', icon: 'bars', labelKey: 'cutting.barPlan', descKey: 'hub.desc.barPlan', action: panel('setShowBarPlanPanel'), titleIn: 'components/panels/BarPlanPanel.tsx' },
      { id: 'nesting', icon: 'nesting', labelKey: 'nesting.title', descKey: 'hub.desc.nesting', action: panel('setShowNestingPanel'), titleIn: 'components/panels/NestingPanel.tsx' },
      { id: 'boring', icon: 'boring', labelKey: 'boring.title', descKey: 'hub.desc.boring', action: panel('setShowBoringPanel'), titleIn: 'components/panels/BoringPanel.tsx' },
      { id: 'hardware', icon: 'hardware', labelKey: 'hardware.title', descKey: 'hub.desc.hardware', action: panel('setShowHardwarePanel'), titleIn: 'components/panels/HardwarePanel.tsx' }
    ]
  },
  {
    id: 'analysis',
    items: [
      // every check in one list, docked beside the model (decision 0180)
      { id: 'findings', icon: 'findings', labelKey: 'findings.title', descKey: 'findings.desc', action: panel('setShowFindingsPanel') },
      { id: 'staticSummary', icon: 'staticSummary', labelKey: 'sim.summaryTitle', descKey: 'hub.desc.staticSummary', action: panel('setShowStaticSummary'), titleIn: 'components/panels/StaticSummaryPanel.tsx' },
      { id: 'staticOverlay', icon: 'statics', labelKey: 'hub.staticOverlay', descKey: 'hub.desc.staticOverlay', action: { kind: 'switch', flag: 'showStaticOverlay', toggle: 'toggleStaticOverlay' } },
      { id: 'collisionOverlay', icon: 'collision', labelKey: 'hub.collisionOverlay', descKey: 'hub.desc.collisionOverlay', action: { kind: 'switch', flag: 'showCollisionOverlay', toggle: 'toggleCollisionOverlay' } },
      { id: 'assemblyDims', icon: 'dimension', labelKey: 'layout.hud.assemblyDims', descKey: 'layout.hud.assemblyDimsDesc', action: { kind: 'switch', flag: 'showAssemblyDims', toggle: 'toggleAssemblyDims' } },
      // an editable list of checks: with the checks, not with the exports
      { id: 'keyDims', icon: 'keyDims', labelKey: 'keyDims.title', descKey: 'keyDims.desc', action: panel('setShowKeyDimensionsPanel'), titleIn: 'components/panels/KeyDimensionsPanel.tsx' },
      // the room (spec 07): its list, and in the design workspace its editing and import
      { id: 'room', icon: 'room', labelKey: 'room.panel.title', descKey: 'room.hubDesc', action: panel('setShowRoomPanel'), titleIn: 'components/panels/RoomPanel.tsx' },
      { id: 'measurements', icon: 'measure', labelKey: 'measurements.title', descKey: 'hub.desc.measurements', action: panel('setShowMeasurementPanel'), titleIn: 'components/panels/MeasurementPanel.tsx' }
    ]
  },
  {
    id: 'export',
    items: [
      { id: 'cost', icon: 'cost', labelKey: 'cost.title', descKey: 'hub.desc.cost', action: panel('setShowCostPanel'), titleIn: 'components/panels/CostPanel.tsx' },
      { id: 'order', icon: 'cart', labelKey: 'order.title', descKey: 'hub.desc.order', action: panel('setShowOrderListPanel'), titleIn: 'components/panels/OrderListPanel.tsx' },
      { id: 'shopDrawings', icon: 'drawings', labelKey: 'shopDrawings.title', descKey: 'hub.desc.shopDrawings', action: panel('setShowShopDrawingsPanel'), titleIn: 'components/panels/ShopDrawingsPanel.tsx' },
      { id: 'planSet', icon: 'planSet', labelKey: 'planSet.title', descKey: 'planSet.desc', action: panel('setShowPlanSetPanel'), titleIn: 'components/panels/PlanSetPanel.tsx' },
      { id: 'binder', icon: 'binder', labelKey: 'binder.title', descKey: 'binder.desc', action: panel('setShowBinderPanel'), titleIn: 'components/panels/BinderPanel.tsx' },
      { id: 'assembly', icon: 'assembly', labelKey: 'montage.modeTitle', descKey: 'montage.modeDesc', action: { kind: 'assembly' } }
    ]
  }
]

/** The assistant, below the groups; the desktop app's only (decision 0240) */
export const HUB_AI: HubItem = { id: 'ai', icon: 'ai', labelKey: 'ai.title', descKey: 'hub.desc.ai', action: { kind: 'ai' } }

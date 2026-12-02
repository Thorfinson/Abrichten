import type { IconName } from './Icon'
import { PANEL_OUTPUTS, WORKSHOP_OUTPUTS_TITLE_KEY, type PanelOutput } from '../manufacturing/workshopOutputs'

/*
 * What the panel hub lists (components/layout/PanelHub.tsx, decision 0281), as data. Each item that opens a panel is
 * named by that panel's own title key — the key its dialog shows as its title (`titleIn` names the file) — so the
 * hub and the dialog never call one document by two names, and a document renamed in one place is renamed in both.
 * One icon per item.
 *
 * The workshop outputs stand in one group, under the name and in the order the manufacturing workspace's column has,
 * each with the column's name, description and icon: the group reads the one list of the outputs
 * (components/manufacturing/workshopOutputs, decision 0388) and keeps none of its own. They were split across
 * "Production" and "Export & Reports". What is in the group and is no output of the list:
 *  - the release gate, first and with its state — the state every output carries, as the column has it above its
 *    outputs. The group comes right after the design tools, so the gate is on screen without scrolling at 1280 × 720;
 *  - the assembly workspace, last: the way to the one workshop document that is made in a workspace, not in a panel,
 *    the assembly instruction.
 * The hardware catalogue and the cost estimate are read, not handed to the workshop: they stand under "Analysis", where
 * the command palette has had them.
 * Guard: tests/unit/panel-hub.test.mjs, tests/unit/workshop-outputs.test.mjs.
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
  id: 'design' | 'outputs' | 'analysis'
  /** The group's heading */
  labelKey: string
  /** Tools that change the design: greyed in the assembly workspace (store/designLock.ts) */
  design?: true
  items: HubItem[]
}

const panel = (setter: string): HubAction => ({ kind: 'panel', setter })

/** A workshop output's item: everything of it is the list's */
const output = (o: PanelOutput): HubItem => ({ id: o.id, icon: o.icon, labelKey: o.nameKey, descKey: o.descKey, action: panel(o.panel.setter), titleIn: o.panel.titleIn })

export const HUB_GROUPS: HubGroup[] = [
  {
    id: 'design',
    labelKey: 'hub.group.design',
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
    id: 'outputs',
    labelKey: WORKSHOP_OUTPUTS_TITLE_KEY,
    items: [
      // the release gate of the workshop outputs (decision 0080), first and with its state: never a false OK
      { id: 'release', icon: 'release', labelKey: 'release.title', descKey: 'release.hubDesc', action: panel('setShowReleasePanel'), titleIn: 'components/release/ReleasePanel.tsx', releaseState: true },
      // the outputs that have a panel, as the one list has them: the DXF has none, the column exports it at once
      ...PANEL_OUTPUTS.map(output),
      // the assembly instruction is made in its workspace
      { id: 'assembly', icon: 'assembly', labelKey: 'montage.modeTitle', descKey: 'montage.modeDesc', action: { kind: 'assembly' } }
    ]
  },
  {
    id: 'analysis',
    labelKey: 'hub.group.analysis',
    items: [
      // every check in one list, docked beside the model (decision 0180)
      { id: 'findings', icon: 'findings', labelKey: 'findings.title', descKey: 'findings.desc', action: panel('setShowFindingsPanel') },
      { id: 'staticSummary', icon: 'staticSummary', labelKey: 'sim.summaryTitle', descKey: 'hub.desc.staticSummary', action: panel('setShowStaticSummary'), titleIn: 'components/panels/StaticSummaryPanel.tsx' },
      { id: 'staticOverlay', icon: 'statics', labelKey: 'hub.staticOverlay', descKey: 'hub.desc.staticOverlay', action: { kind: 'switch', flag: 'showStaticOverlay', toggle: 'toggleStaticOverlay' } },
      { id: 'collisionOverlay', icon: 'collision', labelKey: 'hub.collisionOverlay', descKey: 'hub.desc.collisionOverlay', action: { kind: 'switch', flag: 'showCollisionOverlay', toggle: 'toggleCollisionOverlay' } },
      { id: 'assemblyDims', icon: 'dimension', labelKey: 'layout.hud.assemblyDims', descKey: 'layout.hud.assemblyDimsDesc', action: { kind: 'switch', flag: 'showAssemblyDims', toggle: 'toggleAssemblyDims' } },
      // the room (spec 07): its list, and in the design workspace its editing and import
      { id: 'room', icon: 'room', labelKey: 'room.panel.title', descKey: 'room.hubDesc', action: panel('setShowRoomPanel'), titleIn: 'components/panels/RoomPanel.tsx' },
      { id: 'measurements', icon: 'measure', labelKey: 'measurements.title', descKey: 'hub.desc.measurements', action: panel('setShowMeasurementPanel'), titleIn: 'components/panels/MeasurementPanel.tsx' },
      // every text of the project and its entries in both languages (decision 0442): read in every workspace, written where each text may change
      { id: 'texts', icon: 'texts', labelKey: 'texts.panel.title', descKey: 'texts.panel.desc', action: panel('setShowTextsPanel'), titleIn: 'components/panels/TextsPanel.tsx' },
      // read, not handed to the workshop: the catalogue with what is put on the parts, and what the piece costs
      { id: 'hardware', icon: 'hardware', labelKey: 'hardware.title', descKey: 'hub.desc.hardware', action: panel('setShowHardwarePanel'), titleIn: 'components/panels/HardwarePanel.tsx' },
      { id: 'cost', icon: 'cost', labelKey: 'cost.title', descKey: 'hub.desc.cost', action: panel('setShowCostPanel'), titleIn: 'components/panels/CostPanel.tsx' }
    ]
  }
]

/** The assistant, below the groups; the desktop app's only (decision 0240) */
export const HUB_AI: HubItem = { id: 'ai', icon: 'ai', labelKey: 'ai.title', descKey: 'hub.desc.ai', action: { kind: 'ai' } }

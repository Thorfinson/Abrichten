import type { IconName } from '../layout/Icon'
import type { OutputFlag, UIState } from '../../store/useUIStore'

/*
 * The workshop outputs as one list (decisions 0387, 0388): which they are, in which order, and for each its one name,
 * its one description, its icon and the panel that shows it. Three places list the outputs and read this list: the
 * manufacturing workspace's column (ManufacturingWorkspace), the Panels menu (components/layout/panelHubItems) and
 * the command palette (components/layout/CommandPalette). They had three lists of their own, in three groupings: the
 * menu split the outputs across "Production" and "Export & Reports", the palette across "Analyse" and "Export", and
 * each had its own descriptions — the menu's said of the drilling list "hardware and 32 mm rows per part", though it
 * lists every hole.
 *  - An output with a panel is named by that panel's own title key, the key its dialog and the workshop binder's
 *    section show (decision 0269), so no place calls a document by a name of its own.
 *  - The DXF has no panel: the column exports it at once. It keeps a name of its own, and the menu and the palette,
 *    which open panels, do not list it.
 * Pure data, so a unit test can import it. Guard: tests/unit/workshop-outputs.test.mjs.
 */

/** A switch of the store that shows or closes a panel */
type PanelSetter = { [K in keyof UIState]: UIState[K] extends (show: boolean) => void ? K : never }[keyof UIState]

export interface WorkshopOutput {
  /** Its id in the column (`manufacturing-out-<id>`), in the menu (`hub-<id>`), in the palette (`command-<id>`) and
   *  among the outputs that findings concern (workshopKinds OUTPUT_KINDS) */
  id: string
  /** Its one name: the title key of its panel; the DXF's own */
  nameKey: string
  /** One line on what it holds and how it leaves the app */
  descKey: string
  icon: IconName
  /** The panel that shows it: its show-flag (store/useUIStore OUTPUT_FLAGS), the switch that opens it, and the source
   *  whose dialog shows `nameKey` as its title. Missing for the DXF */
  panel?: { flag: OutputFlag; setter: PanelSetter; titleIn: string }
  /** Words the command palette finds it by, beside its name and description */
  keywords: readonly string[]
}

/** The name of the list itself: the heading of the column's index, of the menu's group and of the palette's */
export const WORKSHOP_OUTPUTS_TITLE_KEY = 'manufacturing.outputs'

export const WORKSHOP_OUTPUTS = [
  { id: 'cutList', nameKey: 'cutting.title', descKey: 'manufacturing.out.cutListDesc', icon: 'cutList',
    panel: { flag: 'showCuttingList', setter: 'setShowCuttingList', titleIn: 'components/panels/CuttingList.tsx' },
    keywords: ['zuschnitt', 'cutting', 'list', 'liste', 'teile', 'parts', 'dxf'] },
  // an output of its own, right after the cut list (decision 0383)
  { id: 'barPlan', nameKey: 'cutting.barPlan', descKey: 'manufacturing.out.barPlanDesc', icon: 'bars',
    panel: { flag: 'showBarPlanPanel', setter: 'setShowBarPlanPanel', titleIn: 'components/panels/BarPlanPanel.tsx' },
    keywords: ['stangenplan', 'stange', 'stangen', 'stangenware', 'leiste', 'latte', 'kantholz', 'bar', 'bars', 'plan', 'batten', 'rail', 'stock'] },
  // the names it has had are search words, so someone who types one still finds it (decision 0386)
  { id: 'nesting', nameKey: 'nesting.title', descKey: 'manufacturing.out.nestingDesc', icon: 'nesting',
    panel: { flag: 'showNestingPanel', setter: 'setShowNestingPanel', titleIn: 'components/panels/NestingPanel.tsx' },
    keywords: ['nesting', 'platte', 'plattenbelegung', 'plattenzuschnitt', 'plattenaufteilung', 'zuschnittoptimierung', 'sheet', 'layout', 'verschnitt', 'optimize'] },
  // "Bohrbild" was in the names it has had (decisions 0269, 0387)
  { id: 'drilling', nameKey: 'boring.title', descKey: 'manufacturing.out.drillingDesc', icon: 'boring',
    panel: { flag: 'showBoringPanel', setter: 'setShowBoringPanel', titleIn: 'components/panels/BoringPanel.tsx' },
    keywords: ['bohren', 'bohrbild', 'boring', 'drilling', '32mm', 'export', 'cnc'] },
  { id: 'drawings', nameKey: 'shopDrawings.title', descKey: 'manufacturing.out.drawingsDesc', icon: 'drawings',
    panel: { flag: 'showShopDrawingsPanel', setter: 'setShowShopDrawingsPanel', titleIn: 'components/panels/ShopDrawingsPanel.tsx' },
    keywords: ['zeichnung', 'drawing', 'plan', 'werkstatt', 'shop', 'dxf', 'pdf'] },
  { id: 'dxf', nameKey: 'manufacturing.out.dxf', descKey: 'manufacturing.out.dxfDesc', icon: 'drawings', keywords: [] },
  { id: 'order', nameKey: 'order.title', descKey: 'manufacturing.out.orderDesc', icon: 'cart',
    panel: { flag: 'showOrderListPanel', setter: 'setShowOrderListPanel', titleIn: 'components/panels/OrderListPanel.tsx' },
    keywords: ['bestellung', 'bestellliste', 'order', 'einkauf', 'purchase', 'artikelnummer', 'article', 'zubehör', 'accessories'] },
  { id: 'binder', nameKey: 'binder.title', descKey: 'manufacturing.out.binderDesc', icon: 'binder',
    panel: { flag: 'showBinderPanel', setter: 'setShowBinderPanel', titleIn: 'components/panels/BinderPanel.tsx' },
    keywords: ['werkstattmappe', 'mappe', 'werkstatt', 'binder', 'workshop', 'druck', 'print', 'pdf', 'etikett', 'label', 'deckblatt', 'cover'] },
  { id: 'planSet', nameKey: 'planSet.title', descKey: 'manufacturing.out.planSetDesc', icon: 'planSet',
    panel: { flag: 'showPlanSetPanel', setter: 'setShowPlanSetPanel', titleIn: 'components/panels/PlanSetPanel.tsx' },
    keywords: ['plansatz', 'plan', 'ansicht', 'schnitt', 'maßkette', 'grundriss', 'elevation', 'section', 'view', 'dimension', 'chain', 'revision'] },
  { id: 'keyDims', nameKey: 'keyDims.title', descKey: 'manufacturing.out.keyDimsDesc', icon: 'keyDims',
    panel: { flag: 'showKeyDimensionsPanel', setter: 'setShowKeyDimensionsPanel', titleIn: 'components/panels/KeyDimensionsPanel.tsx' },
    keywords: ['schlüsselmaß', 'maß', 'toleranz', 'key', 'dimension', 'tolerance', 'prüfmaß', 'check', 'anzeichnen', 'mark'] }
] as const satisfies readonly WorkshopOutput[]

export type WorkshopOutputId = (typeof WORKSHOP_OUTPUTS)[number]['id']

/** An output that has a panel: what the Panels menu and the command palette list */
export type PanelOutput = Extract<(typeof WORKSHOP_OUTPUTS)[number], { panel: object }>

/** The outputs with a panel, in the list's order */
export const PANEL_OUTPUTS: readonly PanelOutput[] = WORKSHOP_OUTPUTS.filter((o): o is PanelOutput => 'panel' in o)

/** The text key of an output's name */
export const outputNameKey = (id: WorkshopOutputId): string => WORKSHOP_OUTPUTS.find((o) => o.id === id)!.nameKey

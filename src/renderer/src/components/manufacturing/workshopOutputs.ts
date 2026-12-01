/*
 * The workshop outputs as one list (decision 0387): what the manufacturing workspace's column lists, in its order, each
 * with its one name. An output with a panel is named by that panel's own title key — the key its dialog and the
 * workshop binder's section show (decision 0269) — so the column never calls a document by a name of its own: its
 * entry for the drilling list read "Bohrliste und Bohrbilder" and opened the "Bohrliste". The DXF has no panel (it is
 * exported at once) and keeps a name of its own. Pure data, so a unit test can import it
 * (tests/unit/workshop-outputs.test.mjs).
 */

export interface WorkshopOutput {
  /** Its id in the column (`manufacturing-out-<id>`) and among the outputs that findings concern (workshopKinds OUTPUT_KINDS) */
  id: string
  /** Its one name: the title key of its panel; the DXF's own */
  nameKey: string
}

export const WORKSHOP_OUTPUTS = [
  { id: 'cutList', nameKey: 'cutting.title' },
  // an output of its own, right after the cut list (decision 0383)
  { id: 'barPlan', nameKey: 'cutting.barPlan' },
  { id: 'nesting', nameKey: 'nesting.title' },
  { id: 'drilling', nameKey: 'boring.title' },
  { id: 'drawings', nameKey: 'shopDrawings.title' },
  { id: 'dxf', nameKey: 'manufacturing.out.dxf' },
  { id: 'order', nameKey: 'order.title' },
  { id: 'binder', nameKey: 'binder.title' },
  { id: 'planSet', nameKey: 'planSet.title' },
  { id: 'keyDims', nameKey: 'keyDims.title' }
] as const satisfies readonly WorkshopOutput[]

export type WorkshopOutputId = (typeof WORKSHOP_OUTPUTS)[number]['id']

/** The text key of an output's name */
export const outputNameKey = (id: WorkshopOutputId): string => WORKSHOP_OUTPUTS.find((o) => o.id === id)!.nameKey

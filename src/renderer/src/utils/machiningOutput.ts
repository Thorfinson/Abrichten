import type { Board, Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { collectDrillings, type DrillingPlan, type RowSettings } from './drillings'
import { drillingLine, pairSayOf } from './drillingText'
import { partPaperNotes } from './drillingNotes'
import { describeMachining, jointMachining, type JointMachining } from './machining'
import { partLabelsIn, partTitle } from './partLabel'
import { textsOf, type Texts } from './texts'
import type { DxfWorkshop } from './dxf'

type T = (key: string, options?: Record<string, unknown>) => string

/** What the workshop outputs read besides the parts: the drillings and machining, and the words they are said in */
export interface WorkshopOutput {
  plan: DrillingPlan
  fromJoints: JointMachining
  /** each part's machining and drillings in words, for the DXF (worked out when first read) */
  readonly dxf: DxfWorkshop
  /** a part's label and name by id, in the language of the words */
  name: (id: string) => string
  machiningText: (boardId: string) => { n: number; text: string; warn: boolean }[]
}

/**
 * What the workshop outputs (cut list, shop drawings, DXF) read besides the parts themselves, worked out once:
 * the drillings from the one list (utils/drillings), the machining the joints ask for (utils/machining), and for
 * the DXF each part's machining and drillings in words. `name`: a part's label and name by id.
 * `tx`: the texts a part is named by (spec 13) — a print's (utils/textMarks printTextsOf), so what the lines name is
 * counted with the print's other texts; without it, the project's texts in `lang`.
 */
export function workshopOutput(project: Project, t: T, lang: 'de' | 'en', rows?: RowSettings, tx?: Texts): WorkshopOutput {
  return workshopWords(project, collectDrillings(project, rows), jointMachining(project), t, lang, tx ?? textsOf(project, lang))
}

/**
 * The same drillings and machining in a print's words and texts: a document takes the workshop output it is handed and
 * says it through its own resolver, so the part names in its lines are counted with its other texts. Only the words are
 * made again; the drillings and the machining are the ones handed in.
 */
export const workshopFor = (w: Pick<WorkshopOutput, 'plan' | 'fromJoints'>, project: Project, t: T, lang: 'de' | 'en', tx: Texts): WorkshopOutput =>
  workshopWords(project, w.plan, w.fromJoints, t, lang, tx)

function workshopWords(project: Project, plan: DrillingPlan, joints: JointMachining, t: T, lang: 'de' | 'en', tx: Texts): WorkshopOutput {
  const labels = partLabelsIn(project.assemblies, tx)
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const byId = new Map<string, Board>(boards.map((b) => [b.id, b]))
  const name = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), tx('board', b, 'name')) : id }
  const cache = new Map<string, { n: number; text: string; warn: boolean }[]>()
  const machiningText = (id: string) => {
    if (!cache.has(id)) { const b = byId.get(id); cache.set(id, b ? describeMachining(b, joints, t, name) : []) }
    return cache.get(id)!
  }
  // the DXF's lines: every part's, so worked out only for the DXF that reads them
  let dxf: DxfWorkshop | undefined
  const dxfLines = (): DxfWorkshop => {
    const lines = new Map<string, string[]>()
    // a fitting's name as the output says it, counted once (utils/drillingText pairSayOf)
    const pair = pairSayOf(tx)
    for (const b of boards) {
      const l = [
        ...machiningText(b.id).map((m) => `M${m.n} ${m.text}`),
        ...(plan.byBoard.get(b.id) ?? []).map((d) => drillingLine(b, d, t, lang, name, pair)),
        // what is not drilled or in another fastener's way: the file goes to the machine without the list
        ...partPaperNotes(plan, b.id, t, lang, name, pair).map((n) => `! ${n.text}`)
      ]
      if (l.length) lines.set(b.id, l)
    }
    return { drillings: plan.byBoard, fromJoints: joints, lines }
  }
  return {
    plan, fromJoints: joints, name, machiningText,
    get dxf() { dxf ??= dxfLines(); return dxf }
  }
}

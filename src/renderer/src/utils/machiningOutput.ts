import type { Project } from '../types/furniture'
import { activeAssemblies } from './activeParts'
import { collectDrillings, type DrillingPlan, type RowSettings } from './drillings'
import { drillingLine } from './drillingText'
import { describeMachining, jointMachining, type JointMachining } from './machining'
import { partLabels, partTitle } from './partLabel'
import type { DxfWorkshop } from './dxf'

type T = (key: string, options?: Record<string, unknown>) => string

/**
 * What the workshop outputs (cut list, shop drawings, DXF) read besides the parts themselves, worked out once:
 * the drillings from the one list (utils/drillings), the machining the joints ask for (utils/machining), and for
 * the DXF each part's machining and drillings in words. `name`: a part's label and name by id.
 */
export function workshopOutput(project: Project, t: T, lang: 'de' | 'en', rows?: RowSettings): {
  plan: DrillingPlan
  fromJoints: JointMachining
  dxf: DxfWorkshop
  name: (id: string) => string
  machiningText: (boardId: string) => { n: number; text: string; warn: boolean }[]
} {
  const plan = collectDrillings(project, rows)
  const joints = jointMachining(project)
  const labels = partLabels(project.assemblies)
  const boards = activeAssemblies(project).flatMap((a) => a.boards)
  const byId = new Map(boards.map((b) => [b.id, b]))
  const name = (id: string): string => { const b = byId.get(id); return b ? partTitle(labels.get(id), b.name) : id }
  const cache = new Map<string, { n: number; text: string; warn: boolean }[]>()
  const machiningText = (id: string) => {
    if (!cache.has(id)) { const b = byId.get(id); cache.set(id, b ? describeMachining(b, joints, t, name) : []) }
    return cache.get(id)!
  }
  const lines = new Map<string, string[]>()
  for (const b of boards) {
    const l = [
      ...machiningText(b.id).map((m) => `M${m.n} ${m.text}`),
      ...(plan.byBoard.get(b.id) ?? []).map((d) => drillingLine(b, d, t, lang, name))
    ]
    if (l.length) lines.set(b.id, l)
  }
  return { plan, fromJoints: joints, dxf: { drillings: plan.byBoard, fromJoints: joints, lines }, name, machiningText }
}

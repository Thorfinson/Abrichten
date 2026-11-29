import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Html, Line } from '@react-three/drei'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useViewHidden } from '../../hooks/useViewHidden'
import { planAssembly } from '../../utils/assemblySteps'
import { boardBox } from '../../utils/snap'
import { keyDimensionChecks, stateText, toleranceText, type KeyDimCheck } from '../../utils/keyDims'
import { HTML_Z_RANGE, sceneLabelStyle } from '../canvasTheme'
import type { Board } from '../../types/furniture'
import type { RoomAxis } from '../../utils/cutoutPlace'
import { STATE_COLORS } from '../../utils/stateColors'

/** The state colours (utils/stateColors, decision 0181): within its limits grey (no proof), outside critical, provisional
 *  (to mark) a warning, not checked unknown — never green */
const COLOR = { ok: STATE_COLORS.ok.soft, out: STATE_COLORS.critical.screen, mark: STATE_COLORS.warning.screen, unknown: STATE_COLORS.unknown.screen } as const
const ON_TOP = 11
const AXES: RoomAxis[] = ['x', 'y', 'z']

/** The line of a key dimension in the room: along its axis between the two faces, across it in the middle of where
 *  the two parts overlap (or between their middles). */
function dimensionLine(c: KeyDimCheck, a: Board, b: Board): [[number, number, number], [number, number, number]] | null {
  if (!c.axis || !c.at) return null
  const A = boardBox(a), B = boardBox(b)
  const across = (k: RoomAxis): number => {
    const lo = Math.max(A.min[k], B.min[k]), hi = Math.min(A.max[k], B.max[k])
    return lo <= hi ? (lo + hi) / 2 : (A.min[k] + A.max[k] + B.min[k] + B.max[k]) / 4
  }
  const point = (v: number): [number, number, number] => AXES.map((k) => (k === c.axis ? v : across(k))) as [number, number, number]
  return [point(c.at[0]), point(c.at[1])]
}

/**
 * Key dimensions on the parts (utils/keyDims): a line between the two faces with the toleranced value and whether the
 * model holds it, coloured by its state. In the assembly workspace only those checked at the shown step, as the check
 * of that step. Parts the view hides take their key dimensions with them.
 */
export function KeyDimensions3D() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const project = useProjectStore((s) => s.project)
  const workspace = useUIStore((s) => s.workspace)
  const assemblyStep = useUIStore((s) => s.assemblyStep)
  const hidden = useViewHidden()
  const checks = useMemo(() => keyDimensionChecks(project), [project.assemblies, project.keyDimensions]) // eslint-disable-line react-hooks/exhaustive-deps
  const stepId = useMemo(() => {
    if (workspace !== 'assembly') return null
    const plan = planAssembly(project)
    return plan.steps[Math.min(assemblyStep, Math.max(0, plan.steps.length - 1))]?.step.id ?? ''
  }, [workspace, assemblyStep, project.assemblies, project.assemblySteps]) // eslint-disable-line react-hooks/exhaustive-deps
  if (checks.length === 0) return null
  const byId = new Map(project.assemblies.flatMap((x) => x.boards).map((b) => [b.id, b]))
  return (
    <group>
      {checks.map((c) => {
        if (stepId !== null && c.dim.checkStepId !== stepId) return null
        const a = byId.get(c.dim.a.boardId), b = byId.get(c.dim.b.boardId)
        if (!a || !b || hidden.has(a.id) || hidden.has(b.id)) return null
        const line = dimensionLine(c, a, b)
        if (!line) return null
        const mid: [number, number, number] = [0, 1, 2].map((i) => (line[0][i] + line[1][i]) / 2) as [number, number, number]
        const color = COLOR[c.state]
        const head = stepId !== null ? `${t('keyDims.checkNow')} ` : ''
        return (
          <group key={c.dim.id}>
            <Line points={line} color={color} lineWidth={1.5} dashed={c.state !== 'ok' && c.state !== 'out'} dashSize={6} gapSize={4} transparent depthTest={false} renderOrder={ON_TOP} />
            <Html position={mid} center style={{ pointerEvents: 'none' }} zIndexRange={HTML_Z_RANGE}>
              <span style={sceneLabelStyle(color, 10)} data-testid="key-dimension-label" data-state={c.state}>
                {`${head}K${c.n} ${c.dim.name}: ${toleranceText(c.dim, t, lang)} · ${stateText(c, t, lang)}`}
              </span>
            </Html>
          </group>
        )
      })}
    </group>
  )
}

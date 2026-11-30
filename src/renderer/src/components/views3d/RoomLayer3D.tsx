import { useMemo } from 'react'
import { RoomGeometry3D } from './RoomGeometry3D'
import { RoomFindings3D } from './RoomFindings3D'
import { RoomGap3D } from './RoomGap3D'
import { useUIStore } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { roomAtStep } from '../../utils/roomAtStep'

/**
 * Everything of the room (spec 07) in the scene, the same in every view (front, side, top, 3D): the room's
 * elements and keep-free zones, where parts reach into them, and the gaps of the selected part to the walls.
 * Shown or hidden by its own switch (store/useUIStore showRoom, the "Raum" light in the HUD). The room is
 * reference geometry: it is never a part, never counted, never picked.
 * In the assembly workspace only what the shown step needs (decision 0289): the walls its parts are fixed to by name.
 */
export function RoomLayer3D() {
  const assembly = useUIStore((s) => s.workspace === 'assembly')
  if (assembly) return <RoomAtStep3D />
  return (
    <>
      <RoomGeometry3D />
      <RoomFindings3D />
      <RoomGap3D />
    </>
  )
}

/** The room in the assembly workspace: the walls the shown step's parts are fixed to by name, nothing else. The shown
 *  step is the planned step of that index (utils/assemblySteps planAssembly keeps their order). */
function RoomAtStep3D() {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const steps = useProjectStore((s) => s.project.assemblySteps)
  const stepIndex = useUIStore((s) => s.assemblyStep)
  const only = useMemo(() => {
    const list = steps ?? []
    const step = list[Math.min(stepIndex, list.length - 1)]
    return step ? roomAtStep(assemblies.flatMap((a) => a.boards), step.boardIds) : new Set<string>()
  }, [assemblies, steps, stepIndex])
  return only.size ? <RoomGeometry3D only={only} /> : null
}

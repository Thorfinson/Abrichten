import { RoomGeometry3D } from './RoomGeometry3D'
import { RoomFindings3D } from './RoomFindings3D'
import { RoomGap3D } from './RoomGap3D'

/**
 * Everything of the room (spec 07) in the scene, the same in every view (front, side, top, 3D): the room's
 * elements and keep-free zones, where parts reach into them, and the gaps of the selected part to the walls.
 * Shown or hidden by its own switch (store/useUIStore showRoom, the "Raum" light in the HUD). The room is
 * reference geometry: it is never a part, never counted, never picked.
 */
export function RoomLayer3D() {
  return (
    <>
      <RoomGeometry3D />
      <RoomFindings3D />
      <RoomGap3D />
    </>
  )
}

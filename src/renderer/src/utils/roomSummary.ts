import { isCutoutUnknown, type RoomReport } from './roomChecks'

/**
 * The room list's first line (components/panels/RoomPanel.tsx, decision 0282): how many conflicts, how many within a
 * tolerance, how many unknown, over the findings against the room and the cutouts with a purpose. A conflict is a
 * part in an element or its keep-free zone, a cutout blocked, lost or naming an element that is missing; within a
 * tolerance is a part or a cutout that keeps off only within the element's tolerance; unknown is every answer that
 * waits for an open value. Together they are the room's counts (utils/roomChecks roomCounts): problems are the
 * conflicts and the tolerances.
 */
export interface RoomSummary {
  conflicts: number
  tolerance: number
  unknown: number
}

export function roomSummary(report: RoomReport): RoomSummary {
  const s: RoomSummary = { conflicts: 0, tolerance: 0, unknown: 0 }
  for (const f of report.findings) {
    if (f.state === 'conflict') s.conflicts++
    else if (f.state === 'tolerance') s.tolerance++
    else s.unknown++
  }
  for (const c of report.purposes) {
    if (c.state === 'blocked' || c.state === 'lost' || c.state === 'missing') s.conflicts++
    else if (c.state === 'tolerance') s.tolerance++
    else if (isCutoutUnknown(c)) s.unknown++
  }
  return s
}

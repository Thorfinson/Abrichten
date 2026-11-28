import type { JointType } from '../../types/furniture'

/**
 * One colour per joint type, for the joint markers and their legend in the HUD. Every type has its own
 * (the record is checked against JointType); red is left to collisions. Before, eight of the then eleven types
 * drew the same grey and the table named three types the app does not have.
 */
export const JOINT_COLORS: Record<JointType, string> = {
  butt: '#94a3b8',          // slate
  miter: '#f472b6',         // pink
  dado: '#b45309',          // brown
  rabbet: '#eab308',        // yellow
  dowel: '#6366f1',         // indigo
  biscuit: '#10b981',       // emerald
  screw: '#f59e0b',         // amber
  pocket_screw: '#8b5cf6',  // violet
  dovetail: '#14b8a6',      // teal
  lap: '#0ea5e9',           // sky
  glued: '#84cc16',         // lime
  bed: '#a8a29e',           // stone: an elastic bed only presses
  loose: '#22d3ee'          // cyan: laid in loose, holds nothing
}

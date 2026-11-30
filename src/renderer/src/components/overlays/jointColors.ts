import type { JointType } from '../../types/furniture'

/**
 * One colour per joint type, for the joint markers and their legend in the HUD. Every type has its own
 * (the record is checked against JointType); red is left to collisions, and no type takes a state's colour, a
 * workspace's or the craft accent (decision 0298). Before, eight of the then eleven types
 * drew the same grey and the table named three types the app does not have.
 */
export const JOINT_COLORS: Record<JointType, string> = {
  butt: '#f5f5f4',          // stone white
  miter: '#e879f9',         // fuchsia
  dado: '#9a3412',          // rust
  rabbet: '#eab308',        // yellow
  dowel: '#6366f1',         // indigo
  biscuit: '#a16207',       // olive
  screw: '#f97316',         // orange
  pocket_screw: '#8b5cf6',  // violet
  dovetail: '#14b8a6',      // teal
  lap: '#0ea5e9',           // sky
  glued: '#84cc16',         // lime
  bed: '#a8a29e',           // stone: an elastic bed only presses
  loose: '#a5f3fc'          // pale cyan: laid in loose, holds nothing
}

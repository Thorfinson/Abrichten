/*
 * Parts turned at an angle in the statics (decision 0309). The check takes every part as its box along the room's axes;
 * a part turned by other than 90° is larger as that box than it is. Where it touches another part, the contact the
 * statics found between the boxes is narrowed to where the real boxes meet (utils/orientedBox clipToBox), or dropped
 * where they do not: a beam above a diagonal does not rest on the diagonal's bounding box over its whole span, only where
 * the diagonal's corner reaches it, if it does.
 */
import type { Board } from '../types/furniture'
import type { ContactSupport, Rect, StaticBox } from './static-fe'
import { clipToBox, orientedBox, turnedAtAngle } from '../utils/orientedBox'

/** Air up to this between two parts is rounding: they touch (services/static-sim CONTACT_LIMITS.touchMm) */
const TOUCH_MM = 0.5

/** What realContacts reads and changes of a part (services/static-sim Member) */
interface TurnedMember { index: number; raw: Board; box: StaticBox; supports: (ContactSupport & { by: number; area: number; gap?: number })[] }

const overlapRect = (p: Rect, q: Rect): Rect | null => {
  const r = { x0: Math.max(p.x0, q.x0), x1: Math.min(p.x1, q.x1), z0: Math.max(p.z0, q.z0), z1: Math.min(p.z1, q.z1) }
  return r.x1 >= r.x0 && r.z1 >= r.z0 ? r : null
}

/**
 * Narrows every support between a part turned at an angle and another to where their real boxes meet (within the touch
 * limit, or the explained gap it was counted across), and drops it where they do not meet at all.
 */
export function realContacts(members: TurnedMember[]): void {
  const turned = members.map((m) => turnedAtAngle(m.raw))
  for (const m of members) {
    if (!m.supports.some((s) => s.by >= 0 && (turned[m.index] || turned[s.by]))) continue
    m.supports = m.supports.flatMap((s) => {
      if (s.by < 0 || (!turned[m.index] && !turned[s.by])) return [s]
      const o = members[s.by]
      const tol = (s.gap ?? 0) + TOUCH_MM
      // where the turned one's real box lies at the other's box, both ways where both are turned
      const near = [turned[s.by] ? clipToBox(orientedBox(o.raw), m.box, tol) : null, turned[m.index] ? clipToBox(orientedBox(m.raw), o.box, tol) : null]
      if (near.some((r, k) => r === null && (k === 0 ? turned[s.by] : turned[m.index]))) return []
      const regions = near.filter((r): r is StaticBox => r !== null)
      const box = regions.reduce((p, q) => ({ x0: Math.max(p.x0, q.x0), x1: Math.min(p.x1, q.x1), y0: Math.max(p.y0, q.y0), y1: Math.min(p.y1, q.y1), z0: Math.max(p.z0, q.z0), z1: Math.min(p.z1, q.z1) }))
      const rect = overlapRect(s.rect, { x0: box.x0 - TOUCH_MM, x1: box.x1 + TOUCH_MM, z0: box.z0 - TOUCH_MM, z1: box.z1 + TOUCH_MM })
      if (!rect) return []
      const y0 = s.kind === 'joint' || s.kind === 'end' ? Math.max(s.y0, box.y0 - TOUCH_MM) : s.y0
      const y1 = s.kind === 'joint' || s.kind === 'end' ? Math.max(y0, Math.min(s.y1, box.y1 + TOUCH_MM)) : s.y1
      const area = s.kind === 'below' ? (rect.x1 - rect.x0) * (rect.z1 - rect.z0) : Math.max(1, Math.max(rect.x1 - rect.x0, rect.z1 - rect.z0)) * Math.max(1, y1 - y0)
      return [{ ...s, rect, y0, y1, area: Math.max(area, 1e-6) }]
    })
  }
}

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import { usePartLabels } from './usePartLabels'
import { partTitle } from '../utils/partLabel'
import type { RoomWords } from '../utils/roomText'

/** The words for the room in the window (utils/roomText): the language, the unit, and a part with its label
 *  and name (utils/partLabel partTitle). Recomputed when the parts, the room or the language change. */
export function useRoomWords(): RoomWords {
  const { t, i18n } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const room = useProjectStore((s) => s.project.room)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const labels = usePartLabels()
  return useMemo(() => {
    const boards = new Map(assemblies.flatMap((a) => a.boards).map((b) => [b.id, b]))
    return {
      t: (key, values) => t(key, values),
      unit, lang: i18n.language, room,
      part: (id) => partTitle(labels.get(id), boards.get(id)?.name ?? id)
    }
  }, [assemblies, room, unit, labels, t, i18n.language])
}

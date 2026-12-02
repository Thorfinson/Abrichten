import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../store/useProjectStore'
import { useTexts } from './useTexts'
import { partRefs } from '../utils/partRef'
import type { RoomWords } from '../utils/roomText'

/** The words for the room in the window (utils/roomText): the language, the unit, a part with its label and name
 *  (utils/partRef: in the window's language, with its tag where the name stands in the other), and the project's texts
 *  in the window's language (spec 13: an element's name, a zone's, a cut-out's purpose). Recomputed when the parts, the
 *  room or the language change. */
export function useRoomWords(): RoomWords {
  const { t, i18n } = useTranslation()
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const room = useProjectStore((s) => s.project.room)
  const unit = useProjectStore((s) => s.project.displayUnit)
  const tx = useTexts()
  return useMemo(() => {
    const refs = partRefs(assemblies, tx)
    return {
      t: (key, values) => t(key, values),
      unit, lang: i18n.language, room, tx,
      part: (id) => refs.get(id)?.title ?? id,
      board: (id) => refs.get(id)?.board
    }
  }, [assemblies, room, unit, tx, t, i18n.language])
}

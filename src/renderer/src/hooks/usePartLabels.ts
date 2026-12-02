import { useMemo } from 'react'
import { useProjectStore } from '../store/useProjectStore'
import { partLabelsIn } from '../utils/partLabel'
import { useTexts } from './useTexts'

/** The part labels ("Regal 2" / "Shelf 2") of the current project by board id, in the window's language (the word
 *  follows the language, the number stays: utils/partLabel partLabelIn); recomputed only when the parts or the
 *  language change. */
export function usePartLabels(): Map<string, string> {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const tx = useTexts()
  return useMemo(() => partLabelsIn(assemblies, tx), [assemblies, tx])
}

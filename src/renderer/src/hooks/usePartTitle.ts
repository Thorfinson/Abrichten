import { useMemo } from 'react'
import { useProjectStore } from '../store/useProjectStore'
import { partRefs, type PartRefInfo } from '../utils/partRef'
import { useTexts } from './useTexts'

/**
 * Every part of the project by id, as the window names it (spec 13, decision 0424): its label and its name in the
 * window's language, the name with its language and state (utils/partRef). Worked out once per version of the parts
 * and language.
 */
export function usePartRefs(): Map<string, PartRefInfo> {
  const assemblies = useProjectStore((s) => s.project.assemblies)
  const tx = useTexts()
  return useMemo(() => partRefs(assemblies, tx), [assemblies, tx])
}

/**
 * A part as running text names it, by id: its label and its name in the window's language, the name with its tag
 * where it stands in the other language and "†" where no person read it ("Shelf 2 Seite links [DE]"); the id when the
 * part is gone. For a tooltip, an option, a sentence; where marks can stand beside it: components/ui/PartTitle.
 */
export function usePartTitle(): (id: string) => string {
  const refs = usePartRefs()
  return (id) => refs.get(id)?.title ?? id
}

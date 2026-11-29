import { useMemo } from 'react'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignWords } from '../../design/designUi'
import { useDesignStore } from '../../design/useDesignStore'
import { designReport } from '../../design/designChecks'
import type { DesignFinding } from '../../utils/findings'
import { designFindingsOf } from './designFindingList'

/**
 * The design module in the list of findings (decision 0180): the entries in use that are not OK yet, handed to the list
 * as its own type (utils/findings DesignFinding), so the list never reads the module (decision 0070). Null without an
 * entries file. The one other place the list reaches the module: opening an entry in its panel. The rule itself is
 * designFindingsOf (./designFindingList), which the export command reads too.
 */
export { designFindingsOf }

/** The entries not OK yet, as findings, worked out when the entries or the model change; null without an entries file */
export function useDesignFindings(): DesignFinding[] | null {
  const design = useDesignStore((s) => s.design)
  const project = useProjectStore((s) => s.project)
  const words = useDesignWords()
  return useMemo(() => (design ? designFindingsOf(designReport(design, project), words) : null), [design, project, words.lang]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Opens a design entry in the entries panel */
export function openDesignEntry(entryId: string): void {
  useDesignStore.getState().setShowPanel(true, entryId)
}

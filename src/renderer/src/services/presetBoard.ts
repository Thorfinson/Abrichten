import { useProjectStore } from '../store/useProjectStore'
import { useUIStore } from '../store/useUIStore'
import { boardPresets, presetToBoard } from '../data/board-presets'
import { isDesignLocked, tellDesignLocked } from '../store/designLock'
import { writingLanguage } from '../store/textSource'
import { appText, appWordIn } from '../utils/texts'
import { appNamed, appWords, sayIn } from './appWords'

/**
 * One board from a preset, added to the selected assembly, else the first, else a new one, and selected: what the
 * command palette's presets and the empty project's "Add a board" do (components/layout/CommandPalette.tsx,
 * components/onboarding/EmptyProjectHint.tsx). The board is named by its preset and a new assembly "Baugruppe 1", the
 * app's words in both languages (services/appWords, decision 0427). Returns the new board's id, or null when the preset
 * is unknown or the store refused (the design lock).
 */
export function addPresetBoard(presetId: string): string | null {
  const preset = boardPresets.find((p) => p.id === presetId)
  if (!preset) return null
  // a change of the design: in the assembly workspace it says where it belongs (store/designLock.ts)
  if (isDesignLocked()) { tellDesignLocked('change'); return null }
  const proj = useProjectStore.getState()
  const ui = useUIStore.getState()
  // Pick target assembly: current selection → first existing → create new
  let aId = ui.selectedAssemblyId
  if (!aId || !proj.project.assemblies.some((a) => a.id === aId)) aId = proj.project.assemblies[0]?.id ?? null
  if (!aId) {
    const words = appText((l) => `${sayIn(l)('sidebar.newAssemblyName')} 1`)
    aId = proj.addAssembly(appWordIn(words, writingLanguage() ?? 'de'), undefined, words)
  }
  if (!aId) return null
  const id = proj.addBoard(aId, appNamed('board', { ...presetToBoard(preset), name: '' }, appWords(preset.labelKey)))
  if (id) ui.selectBoard(aId, id)
  return id || null
}

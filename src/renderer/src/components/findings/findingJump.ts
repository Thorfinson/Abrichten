import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore, viewHiddenIds } from '../../store/useUIStore'
import { stepIndexOf } from '../../utils/assemblySteps'
import type { Finding } from '../../utils/findings'
import { openDesignEntry } from './designFindings'
import { useFileChecks } from '../onboarding/FileChecksDialog'
import { useModellingStore } from '../../store/useModellingStore'
import { activeJoints } from '../../utils/activeParts'
import { openJointEditor } from '../panels/JointDialog'

/**
 * Following a finding (decision 0180): to its part — selected and framed in every view, shown where the eye hid it,
 * at its step in the assembly workspace — and to its detail, the view of its check. One place, for the list of findings
 * and the manufacturing workspace.
 */

/** Selects and frames the finding's parts (the first one selected; a selection lies in one assembly) */
export function showFindingPart(f: Pick<Finding, 'partIds'>): boolean {
  const project = useProjectStore.getState().project
  const ui = useUIStore.getState()
  const known = new Set(project.assemblies.flatMap((a) => a.boards.map((b) => b.id)))
  const ids = f.partIds.filter((id) => known.has(id))
  if (!ids.length) return false
  // in the assembly workspace the part is seen at the step it goes in (later steps are hidden)
  if (ui.workspace === 'assembly') {
    const at = stepIndexOf(project.assemblySteps).get(ids[0])
    if (at !== undefined && at > ui.assemblyStep) ui.setAssemblyStep(at)
  } else if (ids.some((id) => ui.hiddenParts.includes(id))) {
    // asked to show it: what the eye hid comes back
    ui.setPartsHidden(ids, false)
  }
  const now = useUIStore.getState()
  const hidden = viewHiddenIds(project, now)
  const first = ids.find((id) => !hidden.has(id))
  if (first) {
    const asm = project.assemblies.find((a) => a.boards.some((b) => b.id === first))
    if (asm) now.selectBoard(asm.id, first)
  }
  now.frameParts(ids)
  return true
}

/** Opens the view of the finding's check, and shows its part where the view is the model itself */
export function openFindingDetail(f: Finding): void {
  const ui = useUIStore.getState()
  const d = f.detail
  switch (d.view) {
    case 'statics':
      ui.setShowStaticSummary(true)
      ui.setStaticFocus(3, d.boardId)
      ui.frameParts([d.boardId])
      return
    case 'stability':
      ui.setShowStaticSummary(true)
      return
    case 'collision':
      if (!ui.showCollisionOverlay) ui.toggleCollisionOverlay()
      showFindingPart(f)
      return
    case 'room':
      ui.setShowRoomPanel(true)
      return
    case 'drillings':
      ui.setShowBoringPanel(true)
      return
    case 'joint': {
      // the joint dialog is a tool of the design: there the side a bracket sits on is stated (decision 0376)
      if (ui.workspace !== 'design') ui.setWorkspace('design')
      showFindingPart(f)
      const owner = activeJoints(useProjectStore.getState().project).find((j) => j.joint.id === d.jointId)
      if (owner) openJointEditor(owner.ownerId, d.jointId)
      return
    }
    case 'card':
      // the properties card is the design's: there it shows the part's machining, cut-outs, finish, installation
      if (ui.workspace !== 'design') ui.setWorkspace('design')
      showFindingPart(f)
      return
    case 'step':
      if (ui.workspace !== 'assembly') ui.setWorkspace('assembly')
      useUIStore.getState().setAssemblyStep(d.step)
      showFindingPart(f)
      return
    case 'keyDimensions':
      ui.setShowKeyDimensionsPanel(true)
      return
    case 'sameMaterial':
      // the groups, what most of each have and the reasons (components/modelling/SameMaterialDialog, decision 0152)
      useModellingStore.getState().open('sameMaterial')
      return
    case 'design':
      openDesignEntry(d.entryId)
      return
    case 'release':
      ui.setShowReleasePanel(true)
      return
    case 'crossChecks':
      // the cross-checks sit with the outputs they compare, in the manufacturing workspace (decision 0182); every
      // check and difference is listed in the file checks (decision 0172)
      ui.setWorkspace('manufacturing')
      showFindingPart(f)
      useFileChecks.getState().show('cross')
      return
  }
}

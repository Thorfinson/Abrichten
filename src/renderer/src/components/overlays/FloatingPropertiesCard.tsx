import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { activeJoints } from '../../utils/activeParts'
import { assemblyPath } from '../../utils/assemblyTree'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { materials, getMaterialById } from '../../data/materials'
import { DimInput, Vec3Input } from '../layout/DimensionInputs'
import { openJointEditor } from '../panels/JointDialog'
import { BoardLoadField, BoardWeightField } from './BoardLoadField'
import { boardFace, edgeBandingLengthMm } from '../../utils/boardFace'
import { parseNumber } from '../../utils/units'
import { EDGE_KEYS, edgeSides, faceDrawing, type EdgeKey, type SheetSide } from '../../utils/faceDrawing'
import { worldAligned } from '../../utils/projection'
import { roleKey } from '../../utils/boardRole'
import { partLabel } from '../../utils/partLabel'
import { usePartLabels } from '../../hooks/usePartLabels'
import { PartName } from '../ui/PartName'
import { BOARD_ROLES, type Board, type BoardCutout, type BoardRole, type EdgeBanding, type Fastener, type MaterialCategory, type Vec3 } from '../../types/furniture'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { CommitInput } from '../ui/CommitInput'
import { CutoutEditor } from './CutoutEditor'
import { RoomPartSection } from './RoomPartSection'
import { DesignPartSection } from '../../design/DesignPartSection'
import { PartFindingsSection } from '../findings/PartFindingsSection'
import { MachiningEditor } from './MachiningEditor'
import { PartFrontFields } from './PartFrontFields'
import { PartOriginField } from './PartOriginField'
import { PartFinishField } from './PartFinishField'
import { ApplianceInstallationFields } from './ApplianceInstallationFields'
import { PartModellingFields } from '../modelling/PartModellingFields'
import { boardWithFront } from '../../utils/partFront'
import { jointMachiningOf } from '../../utils/machining'
import { partTitle } from '../../utils/partLabel'
import { cleanName } from '../../utils/validateProject'
import { CARD_FIELDS, askedFields, cardFieldFacts, fieldIsSet, fieldWaits, waitingFields, type CardFieldId, type CardSection } from '../../utils/cardFields'
import { useFindings } from '../findings/useFindings'
import { CardField, MoreFields, type ShowField } from './CardField'

/** Dark <option>/<optgroup> styling so native dropdowns are readable on the
 *  glass card (Chromium renders option lists with the OS-default white bg,
 *  which made white-on-white text unreadable). */
const OPTION_DARK = 'bg-gray-800 text-white'
const OPTGROUP_DARK = 'bg-gray-800 text-white/50'

// ── Collapsible sections (open state remembered per viewer) ─────────────────

type SectionId = 'geometry' | 'transform' | 'material' | 'edges' | 'cutouts' | 'machining' | 'joints' | 'installation'
/** A section, or "more": the fields that wait at their default, shown in every section (utils/cardFields, decision 0251) */
type FoldId = SectionId | 'more'

const SECTIONS_KEY = 'abrichten-card-sections'
const DEFAULT_OPEN: Record<FoldId, boolean> = {
  geometry: true, transform: false, material: true, edges: true, cutouts: false, machining: false, joints: true, installation: true,
  // calm by default: a field that is not set waits under "+ N more"
  more: false
}

function loadOpenSections(): Record<FoldId, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}')
    if (!saved || typeof saved !== 'object') return DEFAULT_OPEN
    const valid = Object.entries(saved).filter(([k, v]) => k in DEFAULT_OPEN && typeof v === 'boolean')
    return { ...DEFAULT_OPEN, ...Object.fromEntries(valid) }
  } catch {
    return DEFAULT_OPEN
  }
}

function useOpenSections(): [Record<FoldId, boolean>, (id: FoldId) => void] {
  const [open, setOpen] = useState(loadOpenSections)
  const toggle = (id: FoldId): void => setOpen((prev) => {
    const next = { ...prev, [id]: !prev[id] }
    try { localStorage.setItem(SECTIONS_KEY, JSON.stringify(next)) } catch { /* storage blocked: keep it for this session */ }
    return next
  })
  return [open, toggle]
}

interface SectionProps {
  id: SectionId
  title: string
  open: boolean
  onToggle: (id: SectionId) => void
  /** Shown in the header while collapsed, e.g. the dimensions */
  summary?: string
  /** Header button on the right, e.g. "+ new" (shown while collapsed too) */
  action?: React.ReactNode
  children: React.ReactNode
}

function Section({ id, title, open, onToggle, summary, action, children }: SectionProps) {
  return (
    <div className="px-3 py-1">
      <div className={`flex items-center gap-1 ${open ? 'mb-1.5' : ''}`}>
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={open}
          aria-controls={`card-section-${id}`}
          className="group flex-1 min-w-0 flex items-center gap-1 text-left rounded outline-none focus-visible:ring-1 focus-visible:ring-action"
        >
          <svg aria-hidden viewBox="0 0 8 8" className={`w-2 h-2 shrink-0 text-white/35 group-hover:text-white/60 transition-transform ${open ? 'rotate-90' : ''}`}>
            <path d="M2.5 1 L5.5 4 L2.5 7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-[9px] font-bold text-white/30 group-hover:text-white/60 uppercase tracking-widest shrink-0">{title}</span>
          {!open && summary && <span className="ml-auto pl-1 text-[9px] text-white/45 truncate">{summary}</span>}
        </button>
        {action}
      </div>
      {open && <div id={`card-section-${id}`}>{children}</div>}
    </div>
  )
}

const SIDE_PLACE: Record<SheetSide, string> = {
  top: 'top-0 left-5 right-5 h-4',
  bottom: 'bottom-0 left-5 right-5 h-4',
  left: 'left-0 top-5 bottom-5 w-4 [writing-mode:vertical-rl] rotate-180',
  right: 'right-0 top-5 bottom-5 w-4 [writing-mode:vertical-rl]'
}

/**
 * Edge banding as a face diagram, laid out like the shop drawing (utils/faceDrawing): a
 * standing part upright, a lying one seen from above, the wall side at the top. Each bar
 * toggles its edge E1–E4.
 */
function EdgeBandingPicker({ board, show, onChange }: { board: Board; show: ShowField; onChange: (eb: EdgeBanding) => void }) {
  const { t } = useTranslation()
  const face = boardFace(board)
  const drawing = faceDrawing(board)
  const sideOf = edgeSides(board)
  const eb = board.edgeBanding ?? {}
  const len = (k: EdgeKey): number => (k === 'e1' || k === 'e2' ? face.u : face.v)
  return (
    <div>
      <CardField id="edgeBanding" show={show}>
      <div className="relative h-24" data-testid="edge-picker">
        <div className="absolute inset-5 rounded-sm border border-white/10 bg-white/5 flex items-center justify-center text-[9px] text-white/40 font-mono">
          {drawing.width} × {drawing.height}
        </div>
        {EDGE_KEYS.map((k) => {
          const on = !!eb[k]
          const label = `${k.toUpperCase()} · ${len(k)}`
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              data-edge={k}
              data-side={sideOf[k]}
              title={t('func.edgeTitle', { edge: k.toUpperCase(), len: len(k) })}
              onClick={() => onChange({ ...eb, [k]: !on })}
              className={`absolute ${SIDE_PLACE[sideOf[k]]} flex items-center justify-center rounded-sm text-[9px] font-mono leading-none transition-colors outline-none focus-visible:ring-1 focus-visible:ring-action ${
                on ? 'bg-accent text-chrome-deep font-bold' : 'bg-white/8 text-white/45 hover:bg-white/15 hover:text-white/80'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>
      <div className="text-[9px] text-white/40 mt-0.5">
        {t('func.edgesTotal', { len: edgeBandingLengthMm(board) })}
      </div>
      </CardField>
      {/* the band's thickness: each banded edge is sawn this much smaller (utils/cuttingDims cutFace) */}
      <CardField id="edgeThickness" show={show}>
      <label className="mt-1 flex items-center gap-1.5 text-[9px] text-white/40" title={t('board.edgeThicknessTitle')}>
        {t('board.edgeThickness')}
        <input
          key={eb.thickness ?? ''}
          defaultValue={eb.thickness ?? ''}
          inputMode="decimal"
          placeholder="—"
          aria-label={t('board.edgeThickness')}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          onBlur={(e) => {
            const text = e.target.value.trim()
            const v = text === '' ? undefined : parseNumber(text)
            // empty removes it; a number above 0 and up to 10 mm is kept; anything else falls back
            if (v === undefined) { if (eb.thickness !== undefined) { const { thickness: _gone, ...rest } = eb; onChange(rest) } }
            else if (v !== null && v > 0 && v <= 10 && v !== eb.thickness) onChange({ ...eb, thickness: v })
            else e.target.value = String(eb.thickness ?? '')
          }}
          className="w-12 text-right text-[10px] bg-white/8 border border-white/15 text-white rounded px-1 py-0.5 outline-none"
        />
        mm
      </label>
      </CardField>
    </div>
  )
}

/** Grain direction: none, or along one of the two face axes (never the thickness). */
function GrainPicker({ board, hasGrain, onChange }: { board: Board; hasGrain: boolean; onChange: (g: Board['grainDirection']) => void }) {
  const { t } = useTranslation()
  const face = boardFace(board)
  const options = [
    { value: undefined, label: t('board.grainNone'), title: t('board.grainNone') },
    ...([[face.uAxis, face.u], [face.vAxis, face.v]] as const).map(([axis, len]) => ({
      value: axis,
      label: t('func.grainAlong', { len }),
      title: t('func.grainAlongTitle', { len, axis: t(`board.${axis}`) })
    }))
  ]
  return (
    <div>
      <div className="flex gap-1" role="group" aria-label={t('board.grainDirection')}>
        {options.map((o) => {
          const on = board.grainDirection === o.value
          return (
            <button
              key={o.value ?? 'none'}
              type="button"
              aria-pressed={on}
              title={o.title}
              onClick={() => onChange(o.value)}
              className={`flex-1 min-w-0 truncate text-[10px] py-1 rounded transition-colors outline-none focus-visible:ring-1 focus-visible:ring-action ${
                on ? 'bg-action text-action-text' : 'bg-white/8 text-white/60 hover:bg-white/15 hover:text-white'
              }`}
            >
              {o.label}
            </button>
          )
        })}
      </div>
      {!hasGrain && (
        <div className="text-[9px] text-white/40 mt-0.5">{t('func.grainNoMaterialGrain')}</div>
      )}
    </div>
  )
}

const MIXED_ROLE = '__mixed'

/** Part role (Bauteilart) dropdown; `mixed` when the selected boards differ (shown, not selectable). */
function RolePicker({ value, mixed = false, onChange }: { value: BoardRole | undefined; mixed?: boolean; onChange: (r: BoardRole | undefined) => void }) {
  const { t } = useTranslation()
  return (
    <div>
      <select
        value={mixed ? MIXED_ROLE : value ?? ''}
        onChange={(e) => {
          const v = e.target.value
          if (v !== MIXED_ROLE) onChange(v === '' ? undefined : (v as BoardRole))
        }}
        className="w-full text-[10px] bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none"
        aria-label={t('role.label')}
      >
        {mixed && <option value={MIXED_ROLE} disabled className={OPTION_DARK}>{t('role.mixed')}</option>}
        <option value="" className={OPTION_DARK}>{t('role.none')}</option>
        {BOARD_ROLES.map((r) => (
          <option key={r} value={r} className={OPTION_DARK}>{t(roleKey(r))}</option>
        ))}
      </select>
      {value && !mixed && <div className="text-[9px] text-white/40 mt-0.5">{t(`role.hint_${value}`)}</div>}
    </div>
  )
}

/** Whether the properties card shows: one or more parts selected in the design (the assembly and manufacturing
 *  workspaces read the design only, store/designLock.ts). App and the right column place it by this. */
export function useCardShown(): boolean {
  const locked = useDesignLocked()
  const shown = useUIStore((s) => s.selectedBoardIds.length > 0 && !!s.selectedAssemblyId)
  const assemblyId = useUIStore((s) => s.selectedAssemblyId)
  const exists = useProjectStore((s) => s.project.assemblies.some((a) => a.id === assemblyId))
  return !locked && shown && exists
}

/** Where the card sits (decision 0287): floating over the canvas' bottom-right corner, or docked as a tab of the right
 *  column — then it fills its pane and the column gives it its width */
const FLOAT_SINGLE = 'absolute bottom-4 right-4 z-hud w-60 max-h-[calc(100%-2rem)] rounded-xl border border-white/10 shadow-2xl bg-gray-900/92 backdrop-blur-md text-white flex flex-col'
const FLOAT_MULTI = 'absolute bottom-4 right-4 z-hud w-52 rounded-xl border border-white/10 shadow-2xl bg-gray-900/92 backdrop-blur-md text-white flex flex-col overflow-hidden'
const DOCKED = 'w-full flex-1 min-h-0 bg-gray-900/92 text-white flex flex-col overflow-y-auto'

/**
 * The properties card: shown when one or more boards are selected; hosts the most common editing actions (name,
 * dimensions, material, duplicate, delete). It floats over the bottom-right corner of the canvas, or, docked, fills the
 * part's tab in the right column (components/layout/RightColumn, decision 0287).
 */
export function FloatingPropertiesCard({ docked = false }: { docked?: boolean } = {}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'

  const project              = useProjectStore((s) => s.project)
  const updateBoard          = useProjectStore((s) => s.updateBoard)
  const duplicateBoard       = useProjectStore((s) => s.duplicateBoard)
  const duplicateBoards      = useProjectStore((s) => s.duplicateBoards)
  const removeBoard          = useProjectStore((s) => s.removeBoard)
  const removeBoards         = useProjectStore((s) => s.removeBoards)
  const moveBoardsToAssembly = useProjectStore((s) => s.moveBoardsToAssembly)
  const setBoardsRole        = useProjectStore((s) => s.setBoardsRole)
  const removeJoint          = useProjectStore((s) => s.removeJoint)

  const selectedBoardIds    = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId  = useUIStore((s) => s.selectedAssemblyId)
  const deselectAll         = useUIStore((s) => s.deselectAll)
  const selectBoard         = useUIStore((s) => s.selectBoard)
  const setShowJointDialog  = useUIStore((s) => s.setShowJointDialog)
  const showStaticOverlay   = useUIStore((s) => s.showStaticOverlay)
  const [openSections, toggleSection] = useOpenSections()
  const labels = usePartLabels()
  // the card edits the design: the assembly workspace does not show it (store/designLock.ts)
  const locked = useDesignLocked()
  // the findings ask for a field now and then (utils/cardFields askedFields); one list for every place (useFindings)
  const findings = useFindings()
  // a field once shown for the selected part stays while it is selected: set back to its default, it does not vanish
  // under the pointer
  const shownFor = useRef<{ boardId: string; ids: Set<CardFieldId> }>({ boardId: '', ids: new Set() })

  if (locked || selectedBoardIds.length === 0 || !selectedAssemblyId) return null

  const assembly = project.assemblies.find((a) => a.id === selectedAssemblyId)
  if (!assembly) return null

  const parameters = project.parameters ?? {}
  const unit = project.displayUnit
  const assemblies = project.assemblies

  // Move all selected boards to another building group, keeping them selected.
  const handleChangeAssembly = (toAssemblyId: string) => {
    if (toAssemblyId === assembly.id) return
    const movedIds = [...selectedBoardIds]
    moveBoardsToAssembly(assembly.id, movedIds, toAssemblyId)
    useUIStore.setState({ selectedAssemblyId: toAssemblyId, selectedBoardIds: movedIds })
  }

  /** Building-group dropdown shared by single- and multi-board views. */
  const assemblyPicker = assemblies.length > 1 ? (
    <div className="px-3 py-1">
      <div className="text-[9px] font-bold text-white/30 uppercase tracking-widest mb-1.5">
        {lang === 'de' ? 'Baugruppe' : 'Building group'}
      </div>
      <select
        value={assembly.id}
        onChange={(e) => handleChangeAssembly(e.target.value)}
        className="w-full text-[10px] bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none"
        title={lang === 'de' ? 'In andere Baugruppe verschieben' : 'Move to another building group'}
      >
        {assemblies.map((a) => (
          <option key={a.id} value={a.id} className={OPTION_DARK}>{assemblyPath(assemblies, a.id)}</option>
        ))}
      </select>
    </div>
  ) : null

  const selectedBoards = assembly.boards.filter((b) => selectedBoardIds.includes(b.id))

  // ── Multi-board view ──────────────────────────────────────────────────────
  if (selectedBoards.length !== 1) {
    const count = selectedBoards.length
    const handleDupAll = () => { duplicateBoards(assembly.id, selectedBoardIds); deselectAll() }
    const handleDelAll = () => { removeBoards(assembly.id, selectedBoardIds); deselectAll() }
    const roles = new Set(selectedBoards.map((b) => b.role))

    return (
      <div
        className={docked ? DOCKED : FLOAT_MULTI}
        data-testid="properties-card"
        data-docked={docked ? 'true' : 'false'}
        // floating, framing keeps the model clear of it (CameraController, decision 0288)
        data-canvas-inset={docked ? undefined : ''}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-white/8">
          <span className="text-[11px] text-white/70 flex-1">
            {count}&thinsp;{lang === 'de' ? 'Teile gewählt' : 'parts selected'}
          </span>
          <button
            onClick={deselectAll}
            className="text-white/40 hover:text-white/80 text-sm leading-none w-5 h-5 flex items-center justify-center rounded hover:bg-white/10"
            title={t('ui.deselect')}
            aria-label={t('ui.deselect')}
          >×</button>
        </div>

        {/* Building group */}
        {assemblyPicker}

        {/* Part role for all selected boards */}
        {count > 0 && (
          <div className="px-3 py-1">
            <div className="text-[9px] font-bold text-white/30 uppercase tracking-widest mb-1.5">{t('role.label')}</div>
            <RolePicker
              value={roles.size === 1 ? selectedBoards[0].role : undefined}
              mixed={roles.size > 1}
              onChange={(role) => setBoardsRole(assembly.id, selectedBoards.map((b) => b.id), role)}
            />
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-1 p-2">
          {count === 2 && (
            <button
              onClick={() => setShowJointDialog(true)}
              className="flex-1 text-[10px] font-medium py-1.5 rounded bg-info/20 text-info hover:bg-info/30 transition-colors"
              title={lang === 'de' ? 'Verbinden (J)' : 'Join boards (J)'}
            >
              ↔ {lang === 'de' ? 'Verbinden' : 'Join'}
            </button>
          )}
          <button
            onClick={handleDupAll}
            className="flex-1 text-[10px] font-medium py-1.5 rounded bg-white/8 text-white/70 hover:bg-white/15 transition-colors"
            title={lang === 'de' ? 'Alle duplizieren' : 'Duplicate all'}
          >⧉</button>
          <button
            onClick={handleDelAll}
            className="flex-1 text-[10px] font-medium py-1.5 rounded bg-white/8 text-danger hover:bg-danger-dim/40 transition-colors"
            title={lang === 'de' ? 'Alle löschen' : 'Delete all'}
          >✕</button>
        </div>
      </div>
    )
  }

  // ── Single board view ─────────────────────────────────────────────────────
  const board = selectedBoards[0]
  // the part as the outputs name its edges: with its assembly's front when it states none (utils/partFront)
  const shown = boardWithFront(assemblies, board)
  const mat = getMaterialById(board.materialId, project.customMaterials)
  const customMaterials = project.customMaterials ?? []
  const categories: MaterialCategory[] = ['solid_wood', 'panel', 'stone', 'glass', 'metal']

  // Dimension edits via the numeric inputs anchor at the board's centre:
  // a face-handle drag picks a specific side, but a typed value has no
  // "chosen side" — so we keep the centre fixed and grow/shrink symmetrically.
  // (Face-handle drags update board.position themselves, so their pre-shifted
  //  position passes through this unchanged.)
  const handleUpdate = (updates: Partial<Board>) => {
    const dimToAxis: Record<'width' | 'height' | 'depth', 'x' | 'y' | 'z'> = {
      width: 'x', height: 'y', depth: 'z'
    }
    const hasExplicitPosition = updates.position !== undefined
    if (!hasExplicitPosition) {
      const newPos = { ...board.position }
      let shifted = false
      for (const dim of ['width', 'height', 'depth'] as const) {
        const next = updates[dim]
        if (typeof next === 'number' && next !== board[dim]) {
          newPos[dimToAxis[dim]] -= (next - board[dim]) / 2
          shifted = true
        }
      }
      if (shifted) {
        updates = { ...updates, position: newPos }
      }
    }
    updateBoard(assembly.id, board.id, updates)
  }

  const handleDuplicate = () => {
    const newId = duplicateBoard(assembly.id, board.id)
    if (newId) selectBoard(assembly.id, newId)
  }

  const handleDelete = () => {
    removeBoard(assembly.id, board.id)
    deselectAll()
  }

  const handleRotate90 = () => {
    const rot: Vec3 = { ...board.rotation, y: ((board.rotation.y ?? 0) + 90) % 360 }
    handleUpdate({ rotation: rot })
  }

  // ── Cutouts: their own editor (CutoutEditor, utils/cutoutPlace) ──────────
  const cutouts = board.cutouts ?? []

  // Joints may span assemblies: collect from all visible ones, remember the owner for removal
  const boardJoints = activeJoints(project)
    .filter(({ joint }) => joint.boardA === board.id || joint.boardB === board.id)
    .map(({ joint, ownerId }) => ({ j: joint, ownerId }))
  const allBoards = assemblies.flatMap((a) => a.boards)
  const fastenerLabel = (f: Fastener) => `${f.quantity}× ${t(`joints.f_${f.type}`)} ${f.diameter}×${f.length}`
  const edgeCount = Object.values(board.edgeBanding ?? {}).filter(Boolean).length
  // its own machining steps and what its joints ask for (a dado's groove, a miter), utils/machining
  const jointSteps = jointMachiningOf(assemblies)
  const machCount = (board.machining?.length ?? 0) + (jointSteps.grooves.get(board.id)?.length ?? 0) + (jointSteps.miters.get(board.id)?.length ?? 0)

  const sectionProps = (id: SectionId) => ({ id, open: openSections[id], onToggle: toggleSection })
  const fmt = (v: number) => String(Math.round(v * 10) / 10)

  // which fields show (utils/cardFields, decision 0251): what is set, what a check asks about, and the rest under
  // "+ N more" — one fold for every section, remembered with the sections
  const facts = cardFieldFacts(project, assembly, board, askedFields(findings?.findings, board.id))
  const kept = shownFor.current.boardId === board.id ? shownFor.current.ids : new Set<CardFieldId>()
  for (const d of CARD_FIELDS) if (d.shows === 'whenSet' && fieldIsSet(d.id, facts)) kept.add(d.id)
  shownFor.current = { boardId: board.id, ids: kept }
  const allFields = openSections.more
  const show: ShowField = (id) => allFields || kept.has(id) || !fieldWaits(id, facts)
  const more = (section: CardSection) => (
    <MoreFields count={waitingFields(section, facts).filter((id) => !kept.has(id)).length} open={allFields} onToggle={() => toggleSection('more')} />
  )

  return (
    <div
      className={docked ? DOCKED.replace(' overflow-y-auto', '') : FLOAT_SINGLE}
      data-testid="properties-card"
      data-docked={docked ? 'true' : 'false'}
      // floating, framing keeps the model clear of it (CameraController, decision 0288)
      data-canvas-inset={docked ? undefined : ''}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header: color swatch + name + close */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/8 shrink-0">
        <span
          className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
          style={{ background: board.color }}
        />
        <span className="shrink-0 font-mono text-[10px] text-white/60" data-testid="card-part-label" title={t('partLabel.nrTitle')}>
          {labels.get(board.id) ?? partLabel(assembly, board)}
        </span>
        <CardField id="name" show={show} className="flex-1 min-w-0 flex">
        <CommitInput
          key={board.id}
          type="text" /* part-name-ok: the field edits the name; the label stands just before it */
          value={board.name}
          // the name as the file check keeps it (one line, no spaces at the ends): saving and reopening change nothing
          onCommit={(name) => updateBoard(assembly.id, board.id, { name: cleanName(name, board.name) })} /* part-name-ok: the old name stays when the field is emptied */
          className="flex-1 bg-transparent text-[11px] font-medium text-white outline-none min-w-0 truncate"
          title={lang === 'de' ? 'Name bearbeiten' : 'Edit name'}
          aria-label={lang === 'de' ? 'Name' : 'Name'}
        />
        </CardField>
        <button
          onClick={deselectAll}
          className="text-white/40 hover:text-white/80 text-sm leading-none w-5 h-5 flex items-center justify-center rounded hover:bg-white/10 shrink-0"
          title={t('ui.deselect')}
          aria-label={t('ui.deselect')}
        >×</button>
      </div>

      {/* Scrolls inside the card, so it never covers more than the canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto py-1">
        {/* Geometry */}
        <Section
          {...sectionProps('geometry')}
          title={lang === 'de' ? 'Geometrie' : 'Geometry'}
          summary={`${fmt(board.width)} × ${fmt(board.height)} × ${fmt(board.depth)}`}
        >
          {/* Wrap DimInput in a dark-styled div; DimInput uses its own gray/white classes */}
          <CardField id="sizes" show={show} className="[&_input]:bg-white/8 [&_input]:border-white/15 [&_input]:text-white [&_label]:text-white/50 [&_span]:text-white/40">
            <DimInput
              label={lang === 'de' ? 'Breite' : 'Width'}
              value={board.width}
              field="width"
              formula={board.widthFormula}
              unit={unit}
              parameters={parameters}
              lang={lang}
              onUpdate={handleUpdate}
            />
            <DimInput
              label={lang === 'de' ? 'Höhe' : 'Height'}
              value={board.height}
              field="height"
              formula={board.heightFormula}
              unit={unit}
              parameters={parameters}
              lang={lang}
              onUpdate={handleUpdate}
            />
            <DimInput
              label={lang === 'de' ? 'Tiefe' : 'Depth'}
              value={board.depth}
              field="depth"
              formula={board.depthFormula}
              unit={unit}
              parameters={parameters}
              lang={lang}
              onUpdate={handleUpdate}
            />
          </CardField>
        </Section>

        {/* Transform: Position + Rotation */}
        <Section
          {...sectionProps('transform')}
          title={t('func.transform')}
          summary={`${fmt(board.position.x)}, ${fmt(board.position.y)}, ${fmt(board.position.z)}`}
        >
          <CardField id="position" show={show}>
            <div className="text-[9px] text-white/40 mb-1">{lang === 'de' ? 'Position (mm)' : 'Position (mm)'}</div>
            <div className="[&_input]:bg-white/8 [&_input]:border-white/15 [&_input]:text-white [&_span]:text-white/40">
              <Vec3Input
                name="position"
                value={board.position}
                onChange={(pos) => handleUpdate({ position: pos })}
              />
            </div>
          </CardField>
          <CardField id="rotation" show={show}>
            <div className="text-[9px] text-white/40 mb-1 mt-2">{lang === 'de' ? 'Rotation (°)' : 'Rotation (°)'}</div>
            <div className="[&_input]:bg-white/8 [&_input]:border-white/15 [&_input]:text-white [&_span]:text-white/40">
              <Vec3Input
                name="rotation"
                value={board.rotation}
                onChange={(rot) => handleUpdate({ rotation: rot })}
              />
            </div>
          </CardField>
          {/* where its front faces: the names of its edges and faces follow it (decision 0131) */}
          <PartFrontFields assembly={assembly} board={board} assemblies={assemblies} show={show} />
          {more('transform')}
        </Section>

        {/* Material + grain + part role */}
        <Section
          {...sectionProps('material')}
          title={lang === 'de' ? 'Material' : 'Material'}
          summary={(mat ? (lang === 'de' ? mat.name : mat.nameEn) : board.materialId) + (board.role ? ` · ${t(roleKey(board.role))}` : '')}
        >
          <CardField id="material" show={show} className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-sm shrink-0 border border-white/20"
              style={{ background: mat?.color ?? board.color ?? '#888' }}
            />
            <select
              value={board.materialId}
              onChange={(e) => {
                const m = getMaterialById(e.target.value, customMaterials)
                if (m) handleUpdate({ materialId: m.id, color: m.color })
              }}
              className="flex-1 min-w-0 text-[10px] bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none"
              aria-label={lang === 'de' ? 'Material' : 'Material'}
            >
              {customMaterials.length > 0 && (
                <optgroup label={lang === 'de' ? 'Eigene' : 'Custom'} className={OPTGROUP_DARK}>
                  {customMaterials.map((m) => (
                    <option key={m.id} value={m.id} className={OPTION_DARK}>{lang === 'de' ? m.name : m.nameEn}</option>
                  ))}
                </optgroup>
              )}
              {categories.map((cat) => (
                <optgroup key={cat} label={cat} className={OPTGROUP_DARK}>
                  {materials.filter((m) => m.category === cat).map((m) => (
                    <option key={m.id} value={m.id} className={OPTION_DARK}>{lang === 'de' ? m.name : m.nameEn}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </CardField>
          <CardField id="grain" show={show}>
            <div className="text-[9px] text-white/40 mt-2 mb-1">{t('board.grainDirection')}</div>
            <GrainPicker
              board={board}
              hasGrain={mat?.grain ?? false}
              onChange={(grainDirection) => handleUpdate({ grainDirection })}
            />
          </CardField>
          {/* the sheet thickness: the smallest dimension unless the part names another (utils/boardFace) */}
          <CardField id="thicknessAxis" show={show}>
          <div className="text-[9px] text-white/40 mt-2 mb-1">{t('board.thicknessAxis')}</div>
          <select
            value={board.thicknessAxis ?? ''}
            onChange={(e) => handleUpdate({ thicknessAxis: (e.target.value || undefined) as Board['thicknessAxis'] })}
            className="w-full text-[10px] bg-white/8 border border-white/15 text-white rounded px-1.5 py-1 outline-none"
            aria-label={t('board.thicknessAxis')}
            title={t('board.thicknessAxisTitle')}
          >
            <option value="" className={OPTION_DARK}>{t('board.thicknessAuto', { mm: boardFace({ width: board.width, height: board.height, depth: board.depth }).thickness })}</option>
            {(['width', 'height', 'depth'] as const).map((axis) => (
              <option key={axis} value={axis} className={OPTION_DARK}>{t(`board.${axis}`)} · {board[axis]} mm</option>
            ))}
          </select>
          </CardField>
          <CardField id="role" show={show}>
            <div className="text-[9px] text-white/40 mt-2 mb-1">{t('role.label')}</div>
            <RolePicker value={board.role} onChange={(role) => setBoardsRole(assembly.id, [board.id], role)} />
          </CardField>
          {/* where it comes from: stock, bought, the supplier's cut, after a site survey, bought ready (decision 0135) */}
          <CardField id="origin" show={show}>
            <PartOriginField assemblyId={assembly.id} board={board} />
          </CardField>
          {/* its surface finish, or its role's, and glue on a face that takes none (decision 0136) */}
          <PartFinishField assemblyId={assembly.id} board={board} show={show} />
          {/* the tolerance it takes up, and why its material differs from its role's (decisions 0153, 0152) */}
          <PartModellingFields assemblyId={assembly.id} board={board} show={show} />
          {/* Weight of the part for the load simulation (statics mode; an appliance from its datasheet) */}
          {showStaticOverlay && (
            <CardField id="weight" show={show} className="mt-2">
              <BoardWeightField assemblyId={assembly.id} board={board} />
            </CardField>
          )}
          {/* Payload on this board for the load simulation (statics mode, lying boards only —
              the simulation puts payloads on horizontal members) */}
          {showStaticOverlay && boardFace(worldAligned(board)).thicknessAxis === 'height' && (
            <CardField id="load" show={show} className="mt-2">
              <BoardLoadField assemblyId={assembly.id} board={board} />
            </CardField>
          )}
          {more('material')}
        </Section>

        {/* An appliance's installation requirements and what the furniture around it gives (decision 0137) */}
        {(board.role === 'appliance' || board.installation) && (
          <Section {...sectionProps('installation')} title={t('install.title')}>
            <CardField id="installation" show={show}>
              <ApplianceInstallationFields assemblyId={assembly.id} board={board} />
            </CardField>
          </Section>
        )}

        {/* Edge banding */}
        <Section
          {...sectionProps('edges')}
          title={t('board.edgeBanding')}
          summary={edgeCount > 0 ? t('func.edgesSummary', { count: edgeCount }) : t('board.grainNone')}
        >
          <EdgeBandingPicker board={shown} show={show} onChange={(edgeBanding) => handleUpdate({ edgeBanding })} />
          {more('edges')}
        </Section>

        {/* Cutouts */}
        <Section
          {...sectionProps('cutouts')}
          title={t('board.cutouts')}
          summary={cutouts.length > 0 ? String(cutouts.length) : undefined}
        >
          <CardField id="cutouts" show={show}>
            <CutoutEditor board={shown} onChange={(next) => handleUpdate({ cutouts: next.length ? next : undefined })} />
          </CardField>
        </Section>

        {/* Machining: grooves, rebates, chamfers, rounds (and what the joints ask for, read-only) */}
        <Section
          {...sectionProps('machining')}
          title={t('machining.title')}
          summary={machCount > 0 ? String(machCount) : undefined}
        >
          <CardField id="machining" show={show}>
            <MachiningEditor
              board={shown}
              joints={jointSteps}
              label={(id) => { const p = allBoards.find((b) => b.id === id); return p ? partTitle(labels.get(id), p.name) : id }}
              onChange={(next) => handleUpdate({ machining: next.length ? next : undefined })}
            />
          </CardField>
        </Section>

        {/* Joints touching this board — click one to edit it, ✕ removes it */}
        {boardJoints.length > 0 && (
          <Section {...sectionProps('joints')} title={t('joints.list')} summary={String(boardJoints.length)}>
            <CardField id="joints" show={show}>
            {boardJoints.map(({ j, ownerId }) => {
              const partnerId = j.boardA === board.id ? j.boardB : j.boardA
              const partner = allBoards.find((b) => b.id === partnerId)
              const detail = [...j.fasteners.map(fastenerLabel), j.note].filter(Boolean).join(', ')
              return (
                <div key={j.id} className="flex items-start gap-1 mb-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => openJointEditor(ownerId, j.id)}
                    className="flex-1 min-w-0 text-left text-white/70 rounded px-1 -mx-1 hover:bg-white/10 hover:text-white outline-none focus-visible:ring-1 focus-visible:ring-action"
                    title={t('func.jointEdit')}
                  >
                    <span className="block truncate">{t(`joints.${j.type}`)} · {partner ? <PartName label={labels.get(partner.id)} name={partner.name} /> : '?'}</span>
                    {detail && <span className="block truncate text-white/40" title={detail}>{detail}</span>}
                  </button>
                  <button
                    onClick={() => removeJoint(ownerId, j.id)}
                    className="text-white/40 hover:text-danger text-[11px] leading-none shrink-0 pt-0.5"
                    title={t('joints.delete')}
                    aria-label={t('joints.delete')}
                  >✕</button>
                </div>
              )
            })}
            </CardField>
          </Section>
        )}

        {/* What the checks find about this part, from the one list of findings (decisions 0180, 0211) */}
        <PartFindingsSection boardId={board.id} />

        {/* The room (spec 07): gaps to the walls, what it hits, its cutouts' purposes */}
        <RoomPartSection board={board} />

        {/* The design module (specs 06, 09): the entries about this part; only with an entries file */}
        <DesignPartSection board={board} />

        {/* Building group */}
        {assemblyPicker && <CardField id="buildingGroup" show={show}>{assemblyPicker}</CardField>}
      </div>

      {/* Action buttons */}
      <div className="flex gap-1 px-2 py-2 border-t border-white/8 shrink-0">
        <button
          onClick={handleDuplicate}
          title={lang === 'de' ? 'Duplizieren (D)' : 'Duplicate (D)'}
          className="flex-1 text-[10px] font-medium py-1.5 rounded bg-white/8 text-white/70 hover:bg-white/15 transition-colors"
        >
          ⧉ {lang === 'de' ? 'Kopie' : 'Dupe'}
        </button>
        <button
          onClick={handleRotate90}
          title={lang === 'de' ? '90° drehen' : 'Rotate 90°'}
          className="flex-1 text-[10px] font-medium py-1.5 rounded bg-white/8 text-white/70 hover:bg-white/15 transition-colors"
        >
          ↻ 90°
        </button>
        <button
          onClick={handleDelete}
          title={lang === 'de' ? 'Löschen (Del)' : 'Delete (Del)'}
          className="flex-1 text-[10px] font-medium py-1.5 rounded bg-white/8 text-danger hover:bg-danger-dim/40 transition-colors"
        >
          ✕ {lang === 'de' ? 'Löschen' : 'Delete'}
        </button>
      </div>
    </div>
  )
}

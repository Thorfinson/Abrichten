import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react'
import { STATE_CLASSES } from '../../utils/stateColors'
import { useTranslation } from 'react-i18next'
import { useProjectStore, type AssemblyDrop } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { boardPresets, presetToBoard } from '../../data/board-presets'
import { getMaterialById } from '../../data/materials'
import { weightOfParts } from '../../services/static-sim'
import type { Assembly, Board, JointType, Material } from '../../types/furniture'
import { subtreeIds, ancestorIds, assemblyPathIn } from '../../utils/assemblyTree'
import { computeJointPosition } from '../../utils/geometry'
import { Button, Dialog } from '../ui/Dialog'
import { PopupMenu, type MenuEntry } from '../ui/ContextMenu'
import { treeStep } from '../../utils/treeKeys'
import { groupBoards } from '../../utils/boardGroups'
import { cleanShortName, doubledWordsIn, shortNameIn } from '../../utils/partLabel'
import { usePartLabels } from '../../hooks/usePartLabels'
import { usePartRefs } from '../../hooks/usePartTitle'
import { storeTextActions, useTexts, type TextActions } from '../../hooks/useTexts'
import { plainShown } from '../../utils/textMarks'
import { PartTitle } from '../ui/PartTitle'
import { ShownText } from '../ui/ShownText'
import { InlineTextField } from './InlineTextField'
import { setShortNameTold, setShortWordTold } from '../../services/partNumbers'
import type { DrawerGroupBy } from '../../store/useUIStore'
import { Icon } from './Icon'
import { useDesignLocked } from '../../hooks/useDesignLocked'
import { EyeToggle, HighlightToggle } from '../ui/PartsToggles'
import { CountsCheck } from '../ui/CountsCheck'
import { assemblyCounts } from '../../utils/activeParts'
import { numberFieldValue } from '../../utils/units'
import { appNamed, appWords, sayIn } from '../../services/appWords'
import { appText, appWordIn } from '../../utils/texts'

function assemblyStats(boards: Board[], customMaterials?: Material[]) {
  if (boards.length === 0) return null

  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity

  for (const b of boards) {
    minX = Math.min(minX, b.position.x)
    maxX = Math.max(maxX, b.position.x + b.width)
    minY = Math.min(minY, b.position.y)
    maxY = Math.max(maxY, b.position.y + b.height)
    minZ = Math.min(minZ, b.position.z)
    maxZ = Math.max(maxZ, b.position.z + b.depth)
  }
  // a part whose weight is not known is counted apart, never guessed into the sum
  const weight = weightOfParts(boards, (b) => getMaterialById(b.materialId, customMaterials))

  return {
    w: Math.round(maxX - minX),
    h: Math.round(maxY - minY),
    d: Math.round(maxZ - minZ),
    kg: Math.round(weight.kg * 10) / 10,
    unknownWeight: weight.unknown
  }
}

const presetGroups = [
  { labelKey: 'materials.solid_wood', ids: ['brett', 'dachlatte', 'kantholz', 'leiste', 'bohle'] },
  { labelKey: 'materials.panel', ids: ['regal-seite', 'regal-boden', 'rueckwand', 'multiplex-platte'] },
  { labelKey: 'materials.stone', ids: ['arbeitsplatte-granit', 'arbeitsplatte-keramik', 'fensterbank'] },
  { labelKey: 'presets.appliances', ids: ['herd', 'kochfeld', 'spuele', 'geschirrspueler'] }
]

export function AssemblyDrawer() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'

  const shown   = useUIStore((s) => s.showAssemblyDrawer)
  const workspace = useUIStore((s) => s.workspace)
  // parts the eye hides: their rows are dimmed (the eye itself says it, too)
  const hiddenParts = useUIStore((s) => s.hiddenParts)
  const hiddenSet = useMemo(() => new Set(hiddenParts), [hiddenParts])
  // the assembly workspace shows its steps in this column instead (AssemblyStepList)
  const show = shown && workspace !== 'assembly'
  const groupBy = useUIStore((s) => s.drawerGroupBy)
  const setDrawerGroupBy = useUIStore((s) => s.setDrawerGroupBy)
  const [closedGroups, setClosedGroups] = useState<Set<string>>(new Set())

  const project = useProjectStore((s) => s.project)
  // assemblies whose tick is on: only their parts are in the view at all
  const counting = useMemo(() => new Set(project.assemblies.filter(assemblyCounts).map((a) => a.id)), [project.assemblies])
  const addAssembly = useProjectStore((s) => s.addAssembly)
  const addBoard = useProjectStore((s) => s.addBoard)
  const removeAssembly = useProjectStore((s) => s.removeAssembly)
  const renameAssembly = useProjectStore((s) => s.renameAssembly)
  const moveAssembly = useProjectStore((s) => s.moveAssembly)
  const moveBoardsToAssembly = useProjectStore((s) => s.moveBoardsToAssembly)
  const toggleAssemblyVisibility = useProjectStore((s) => s.toggleAssemblyVisibility)
  const addJoint = useProjectStore((s) => s.addJoint)
  const selectBoard = useUIStore((s) => s.selectBoard)
  const selectAllBoards = useUIStore((s) => s.selectAllBoards)
  const toggleBoardSelection = useUIStore((s) => s.toggleBoardSelection)
  const deselectAll = useUIStore((s) => s.deselectAll)
  const selectedBoardIds = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)

  const [presetMenuOpen, setPresetMenuOpen] = useState<string | null>(null)
  const [assemblyMenu, setAssemblyMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renamingAssemblyId, setRenamingAssemblyId] = useState<string | null>(null)
  const [editingShortId, setEditingShortId] = useState<string | null>(null)
  // part labels ("Regal 2" / "Shelf 2": the word follows the window's language, the number stays; spec 13) and short
  // words two assemblies share in this language (their labels would repeat)
  const labels = usePartLabels()
  const tx = useTexts()
  const refs = usePartRefs()
  const doubled = useMemo(() => new Set(doubledWordsIn(project.assemblies, tx).map((w) => w.toLocaleLowerCase('de'))), [project.assemblies, tx])
  // the short word is written in the window's language once the project states the language of its texts; a word another
  // assembly has there is refused with a message (services/partNumbers)
  const shortWordActions = useMemo((): TextActions | null => {
    const store = storeTextActions()
    return store && { ...store, setTexts: (target, l, texts) => { if ('assembly' in target) setShortWordTold(target.assembly, l, texts.shortName ?? null) } }
  }, [])
  // a name as plain text, in the window's language with its tag where it has none (a tooltip, an accessible name)
  const nameOf = (a: Assembly): string => plainShown(tx.shown('assembly', a, 'name'))
  const [customFormAssemblyId, setCustomFormAssemblyId] = useState<string | null>(null)
  const [customW, setCustomW] = useState('600')
  const [customH, setCustomH] = useState('18')
  const [customD, setCustomD] = useState('400')
  const menuRef = useRef<HTMLDivElement>(null)
  const boardItemRefs = useRef<Map<string, HTMLDivElement>>(new Map())


  const dragSrcId = useRef<string | null>(null)
  const boardDrag = useRef<{ fromAssemblyId: string; boardIds: string[] } | null>(null)
  const [dropHint, setDropHint] = useState<{ id: string; where: AssemblyDrop } | null>(null)
  // Groups start collapsed; the group of a selected board (and every group above it) opens automatically
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (selectedBoardIds.length === 0 || !selectedAssemblyId) return
    const open = [selectedAssemblyId, ...ancestorIds(useProjectStore.getState().project.assemblies, selectedAssemblyId)]
    setExpandedIds((prev) => (open.every((id) => prev.has(id)) ? prev : new Set([...prev, ...open])))
  }, [selectedAssemblyId, selectedBoardIds])

  // Scroll the selected board into view once it is rendered (its group may open first)
  const lastScrolledId = useRef<string | null>(null)
  useEffect(() => {
    if (selectedBoardIds.length !== 1) { lastScrolledId.current = null; return }
    const id = selectedBoardIds[0]
    if (lastScrolledId.current === id) return
    const el = boardItemRefs.current.get(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    lastScrolledId.current = id
  }, [selectedBoardIds, expandedIds])

  const [jointDialog, setJointDialog] = useState<{
    assemblyId: string; boardAId: string; boardBId: string
  } | null>(null)
  const [jointType, setJointType] = useState<JointType>('dado')
  // the assembly menu and the joint dialog float outside the column: the assembly
  // workspace (which only reads the design) closes them (store/designLock.ts)
  const locked = useDesignLocked()
  useEffect(() => { if (locked) { setAssemblyMenu(null); setJointDialog(null) } }, [locked])

  // Esc closes the joint dialog (and only it — preventDefault keeps the
  // global Esc from also deselecting or closing the drawer)
  useEffect(() => {
    if (!jointDialog) return
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setJointDialog(null)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [jointDialog])

  useEffect(() => {
    if (!presetMenuOpen) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPresetMenuOpen(null)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [presetMenuOpen])


  // a new assembly's name, the app's words in both languages (services/appWords, decision 0427): "Baugruppe 3" / "Assembly 3"
  const newAssemblyWords = () => appText((l) => `${sayIn(l)('sidebar.newAssemblyName')} ${project.assemblies.length + 1}`)
  const handleAddAssembly = () => {
    const words = newAssemblyWords()
    const id = addAssembly(appWordIn(words, tx.lang), undefined, words)
    selectBoard(id, null)
  }

  const handleAddPreset = (assemblyId: string, presetId: string) => {
    const preset = boardPresets.find((p) => p.id === presetId)
    if (!preset) return
    const boardData = presetToBoard(preset)
    // the name a new part is given: the preset's, the app's words in both languages (services/appWords, decision 0427)
    const id = addBoard(assemblyId, appNamed('board', { ...boardData, name: '' }, appWords(preset.labelKey)))
    selectBoard(assemblyId, id)
    setPresetMenuOpen(null)
  }

  const handleAddSubAssembly = (parentId: string) => {
    const words = newAssemblyWords()
    const id = addAssembly(appWordIn(words, tx.lang), parentId, words)
    setExpandedIds((prev) => new Set(prev).add(parentId))
    if (id) selectBoard(id, null)
    setAssemblyMenu(null)
  }

  const handleDeleteAssembly = (id: string) => {
    if (selectedAssemblyId && subtreeIds(project.assemblies, id).has(selectedAssemblyId)) deselectAll()
    removeAssembly(id)
    setAssemblyMenu(null)
  }

  const handleStartRename = (id: string) => {
    setRenamingAssemblyId(id)
    setAssemblyMenu(null)
  }

  const handleAddCustomBoard = (assemblyId: string) => {
    const w = numberFieldValue(customW) ?? NaN
    const h = numberFieldValue(customH) ?? NaN
    const d = numberFieldValue(customD) ?? NaN
    if (isNaN(w) || isNaN(h) || isNaN(d) || w <= 0 || h <= 0 || d <= 0) return
    // its name the app's words in both languages (services/appWords, decision 0427)
    const id = addBoard(assemblyId, appNamed('board', {
      name: '',
      width: w, height: h, depth: d,
      materialId: 'buche', color: '#D4A574',
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 }
    }, appText((l) => sayIn(l)('board.customBoard').replace('...', ''))))
    selectBoard(assemblyId, id)
    setCustomFormAssemblyId(null)
    setPresetMenuOpen(null)
  }

  // the rows as a tree for the keyboard (utils/treeKeys, decision 0297): one tab stop, the row last focused (else the
  // first); ↑ ↓ Home End move, → ← open, close or move in and out, Enter or Space choose as a click does (with Ctrl:
  // added to the selection). Keys in a field or a button of a row stay theirs; the window's shortcuts do not see these.
  const treeRef = useRef<HTMLDivElement>(null)
  const treeFocus = useRef<string | null>(null)
  useLayoutEffect(() => {
    const rows = [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])]
    const stop = rows.find((r) => r.dataset.treeKey === treeFocus.current) ?? rows[0]
    for (const r of rows) r.tabIndex = r === stop ? 0 : -1
  })
  const onTreeFocus = (e: React.FocusEvent): void => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]')
    if (!row || !treeRef.current?.contains(row)) return
    treeFocus.current = row.dataset.treeKey ?? null
    for (const r of treeRef.current.querySelectorAll<HTMLElement>('[role="treeitem"]')) r.tabIndex = r === row ? 0 : -1
  }
  const onTreeKey = (e: React.KeyboardEvent): void => {
    const row = e.target as HTMLElement
    if (row.getAttribute('role') !== 'treeitem') return
    const rows = [...(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])]
    const expanded = (r: HTMLElement): boolean | undefined => (r.hasAttribute('aria-expanded') ? r.getAttribute('aria-expanded') === 'true' : undefined)
    const step = treeStep(rows.map((r) => ({ level: +(r.getAttribute('aria-level') ?? '1') || 1, expanded: expanded(r) })), rows.indexOf(row), e.key)
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    if (step.focus !== undefined) rows[step.focus]?.focus()
    if (step.toggle) (row.querySelector<HTMLElement>('[data-tree-toggle]') ?? row).click()
    if (step.choose) row.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey }))
  }

  const closeAssemblyMenu = useCallback(() => setAssemblyMenu(null), [])
  const assemblyMenuEntries = (id: string): MenuEntry[] => {
    const assembly = project.assemblies.find((a) => a.id === id)
    const ids = new Set(assembly?.boards.map((b) => b.id) ?? [])
    const selectedInAssembly = selectedBoardIds.filter((b) => ids.has(b))
    return [
      { id: 'rename', label: t('sidebar.renameAssembly'), onSelect: () => handleStartRename(id) },
      ...((assembly?.boards.length ?? 0) > 0 ? [{ id: 'short', label: t('partLabel.editShortName'), onSelect: () => { setEditingShortId(id); setAssemblyMenu(null) } }] : []),
      { id: 'counts', label: t('counts.toggle'), onSelect: () => { toggleAssemblyVisibility(id); setAssemblyMenu(null) } },
      { id: 'sub', label: t('sidebar.addSubAssembly'), onSelect: () => handleAddSubAssembly(id) },
      ...(assembly?.parentId ? [{ id: 'top', label: t('sidebar.moveToTopLevel'), onSelect: () => { moveAssembly(id, null, 'inside'); setAssemblyMenu(null) } }] : []),
      { id: 'all', label: t('sidebar.selectAllBoards'), onSelect: () => handleSelectAllInAssembly(id) },
      ...(selectedInAssembly.length === 2 ? [{ id: 'joint', label: t('sidebar.addJoint'), separated: true, onSelect: () => {
        setJointDialog({ assemblyId: id, boardAId: selectedInAssembly[0], boardBId: selectedInAssembly[1] })
        setAssemblyMenu(null)
      } }] : []),
      { id: 'delete', label: t('sidebar.deleteAssembly'), danger: true, onSelect: () => handleDeleteAssembly(id) }
    ]
  }

  const handleSelectAllInAssembly = (id: string) => {
    selectAllBoards(id)
    setAssemblyMenu(null)
  }

  const handleAssemblyContextMenu = (e: React.MouseEvent, assemblyId: string) => {
    e.preventDefault()
    setAssemblyMenu({ id: assemblyId, x: e.clientX, y: e.clientY })
  }

  // Dragging a group onto a header: top quarter = before, bottom quarter = after, middle = into it.
  // Boards dropped anywhere on a group move into that group.
  const dropZone = (e: React.DragEvent): AssemblyDrop => {
    const r = e.currentTarget.getBoundingClientRect()
    const f = (e.clientY - r.top) / r.height
    return f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside'
  }
  const showDropHint = (id: string, where: AssemblyDrop) =>
    setDropHint((h) => (h?.id === id && h.where === where ? h : { id, where }))
  const dropBoards = (assemblyId: string) => {
    if (!boardDrag.current) return
    const { fromAssemblyId, boardIds } = boardDrag.current
    if (fromAssemblyId !== assemblyId) moveBoardsToAssembly(fromAssemblyId, boardIds, assemblyId)
  }
  const handleDragEnd = () => {
    boardDrag.current = null
    dragSrcId.current = null
    setDropHint(null)
  }
  const handleHeaderDragOver = (e: React.DragEvent, id: string) => {
    const src = dragSrcId.current
    if (!boardDrag.current && (!src || subtreeIds(project.assemblies, src).has(id))) return   // not into itself
    e.preventDefault()
    e.stopPropagation()
    showDropHint(id, boardDrag.current ? 'inside' : dropZone(e))
  }
  const handleHeaderDrop = (e: React.DragEvent, id: string) => {
    e.preventDefault()
    e.stopPropagation()
    const src = dragSrcId.current
    if (boardDrag.current) dropBoards(id)
    else if (src && src !== id) {
      const where = dropZone(e)
      moveAssembly(src, id, where)
      if (where === 'inside') setExpandedIds((prev) => new Set(prev).add(id))
    }
    handleDragEnd()
  }

  const handleCreateJoint = () => {
    if (!jointDialog) return
    const assembly = project.assemblies.find((a) => a.id === jointDialog.assemblyId)
    const boardA = assembly?.boards.find((b) => b.id === jointDialog.boardAId)
    const boardB = assembly?.boards.find((b) => b.id === jointDialog.boardBId)
    if (!boardA || !boardB) return
    addJoint(jointDialog.assemblyId, {
      type: jointType,
      boardA: jointDialog.boardAId,
      boardB: jointDialog.boardBId,
      position: computeJointPosition(boardA, boardB),
      fasteners: []
    })
    setJointDialog(null)
  }

  /** One tree level: header row, then (when open) stats, subgroups, own boards, add-board menu. */
  const renderNode = (assembly: Assembly, depth: number): React.ReactNode => {
    const open = expandedIds.has(assembly.id)
    const children = project.assemblies.filter((c) => c.parentId === assembly.id)
    const subtree = subtreeIds(project.assemblies, assembly.id)
    const stats = assemblyStats(project.assemblies.filter((a) => subtree.has(a.id)).flatMap((a) => a.boards), project.customMaterials)
    const hint = dropHint?.id === assembly.id ? dropHint.where : null
    const dim = !assemblyCounts(assembly) ? 'opacity-40' : ''
    // the eye of the group: every part of it and its subgroups that counts (unticked parts are not in the view anyway)
    const viewIds = project.assemblies.filter((a) => subtree.has(a.id) && assemblyCounts(a)).flatMap((a) => a.boards.map((b) => b.id))
    return (
      <div
        key={assembly.id}
        className={depth === 0 ? 'mb-3' : 'mb-1'}
        onDragOver={(e) => {
          if (!boardDrag.current) return
          e.preventDefault()
          e.stopPropagation()
          showDropHint(assembly.id, 'inside')
        }}
        onDrop={(e) => {
          if (!boardDrag.current) return
          e.preventDefault()
          e.stopPropagation()
          dropBoards(assembly.id)
          handleDragEnd()
        }}
      >
        <div
          data-assembly-id={assembly.id}
          draggable
          onDragStart={(e) => {
            e.stopPropagation()
            dragSrcId.current = assembly.id
            e.dataTransfer.effectAllowed = 'move'
          }}
          onDragOver={(e) => handleHeaderDragOver(e, assembly.id)}
          onDrop={(e) => handleHeaderDrop(e, assembly.id)}
          onDragEnd={handleDragEnd}
          className={`group text-[13px] font-medium px-1.5 py-1 rounded cursor-pointer flex items-center gap-1 ${
            selectedAssemblyId === assembly.id && selectedBoardIds.length === 0
              ? 'bg-action/25 text-chrome-text'
              : 'text-chrome-text hover:bg-chrome-surface'
          } ${hint === 'inside' ? 'ring-2 ring-action-hover' : ''} ${
            hint === 'before' ? 'shadow-[inset_0_2px_0_0_#60a5fa]' : hint === 'after' ? 'shadow-[inset_0_-2px_0_0_#60a5fa]' : ''
          }`}
          onClick={() => selectBoard(assembly.id, null)}
          onContextMenu={(e) => handleAssemblyContextMenu(e, assembly.id)}
          role="treeitem"
          aria-level={depth + 1}
          aria-expanded={open}
          aria-selected={selectedAssemblyId === assembly.id && selectedBoardIds.length === 0}
          data-tree-key={`a:${assembly.id}`}
        >
          <button
            data-tree-toggle=""
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation()
              setExpandedIds((prev) => {
                const next = new Set(prev)
                next.has(assembly.id) ? next.delete(assembly.id) : next.add(assembly.id)
                return next
              })
            }}
            className="shrink-0 w-4 h-4 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text"
            title={t(open ? 'sidebar.collapse' : 'sidebar.expand')}
            aria-label={t(open ? 'sidebar.collapse' : 'sidebar.expand')}
            aria-expanded={open}
          >
            <Icon name={open ? 'chevronDown' : 'chevronRight'} className="w-3 h-3" strokeWidth={2.25} />
          </button>
          <span
            className="shrink-0 hidden group-hover:inline text-chrome-hint hover:text-chrome-secondary cursor-grab active:cursor-grabbing select-none mr-0.5"
            title={t('sidebar.dragHint')}
          >⠿</span>
          {/* the tick (counts, a variant) leads; the eye and X-ray (only the view) close the row */}
          <CountsCheck assembly={assembly} />
          {/* the name in the window's language with its marks; renamed in that language, the other behind the chip */}
          {renamingAssemblyId === assembly.id ? (
            <InlineTextField
              target={{ assembly: assembly.id }} owner={assembly} path="name" required
              onPlain={(text) => renameAssembly(assembly.id, text.trim())}
              onDone={() => setRenamingAssemblyId(null)}
              label={t('sidebar.renameAssembly')} testId="assembly-name-field" boxClassName="flex-1 min-w-0"
              className="w-full min-w-0 text-xs bg-chrome-deep text-chrome-text border border-action-hover rounded px-1 py-0 outline-none focus-visible:ring-1 focus-visible:ring-action"
            />
          ) : (
            <span className={`flex-1 min-w-0 truncate ${!assemblyCounts(assembly) ? 'opacity-50' : ''}`} title={nameOf(assembly)}>
              <ShownText kind="assembly" owner={assembly} path="name" tx={tx} testId="assembly-name" />
            </span>
          )}
          {/* Short word of the part labels in the window's language ("Regal" → Regal 1, Regal 2 …; "Shelf" → Shelf 1 …);
              only where there are parts */}
          {assembly.boards.length > 0 && (editingShortId === assembly.id ? (
            <InlineTextField
              target={{ assembly: assembly.id }} owner={assembly} path="shortName" actions={shortWordActions}
              onPlain={(text) => setShortNameTold(assembly.id, text)}
              onDone={() => setEditingShortId(null)}
              label={t('partLabel.shortName')} placeholder={shortNameIn(assembly, tx)} testId="short-name-field" boxClassName="w-28 shrink-0"
              className="w-full min-w-0 text-meta font-mono bg-chrome-deep text-chrome-text border border-action-hover rounded px-1 py-0 outline-none focus-visible:ring-1 focus-visible:ring-action"
            />
          ) : (() => {
            const word = shortNameIn(assembly, tx)
            const twice = doubled.has(word.toLocaleLowerCase('de'))
            // not set in this language: the first word of the name, shown as a suggestion (dashed, italic)
            const own = tx.shown('assembly', assembly, 'shortName')
            const suggested = !(own.own && cleanShortName(own.text))
            return (
              <button
                type="button"
                data-testid={`short-name-${assembly.id}`}
                data-suggested={suggested}
                onClick={(e) => { e.stopPropagation(); setEditingShortId(assembly.id) }}
                className={`shrink-0 truncate rounded px-1 text-label font-mono font-normal border ${suggested ? 'max-w-[3.5rem]' : 'max-w-[5.5rem]'} ${
                  twice ? `border-transparent ${STATE_CLASSES.warning.bg} ${STATE_CLASSES.warning.soft}`
                    : suggested ? 'border-dashed border-chrome-divider italic text-chrome-hint hover:text-chrome-text'
                    : 'border-transparent bg-chrome-surface text-chrome-muted hover:text-chrome-text'
                }`}
                title={twice ? t('partLabel.doubled', { word })
                  : suggested ? t('partLabel.shortNameSuggested', { word, example: `${word} 1` })
                  : t('partLabel.shortNameTitle', { example: `${word} 1, ${word} 2` })}
                aria-label={`${t('partLabel.shortName')}: ${word}`}
              >
                {word}
              </button>
            )
          })())}
          <EyeToggle ids={viewIds} name={nameOf(assembly)} />
          <HighlightToggle ids={viewIds} name={nameOf(assembly)} />
        </div>

        {open && (
          <div className="ml-3 mt-1">
            {stats && (
              <div className={`text-meta text-chrome-hint px-2 py-0.5 font-mono ${dim}`}>
                {stats.w}×{stats.h}×{stats.d}mm · {stats.kg}kg{stats.unknownWeight > 0 && ` (${t('modelling.variants.unknownWeight', { count: stats.unknownWeight })})`}
              </div>
            )}

            {children.map((c) => renderNode(c, depth + 1))}

            <div className={dim}>
              {assembly.boards.map((board) => (
                <div
                  key={board.id}
                  ref={(el) => {
                    if (el) boardItemRefs.current.set(board.id, el)
                    else boardItemRefs.current.delete(board.id)
                  }}
                  title={`${refs.get(board.id)?.title ?? board.id} · ${board.width}×${board.height}×${board.depth}mm`}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation()
                    const ids = selectedBoardIds.includes(board.id)
                      ? assembly.boards.filter((b) => selectedBoardIds.includes(b.id)).map((b) => b.id)
                      : [board.id]
                    boardDrag.current = { fromAssemblyId: assembly.id, boardIds: ids }
                  }}
                  onDragEnd={handleDragEnd}
                  className={`group/row text-xs px-2 py-1 rounded cursor-pointer flex items-center gap-1.5 ${
                    selectedBoardIds.includes(board.id)
                      ? 'bg-action/25 text-chrome-text'
                      : 'text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text'
                  } ${hiddenSet.has(board.id) ? 'opacity-50' : ''}`}
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey) {
                      toggleBoardSelection(assembly.id, board.id)
                    } else {
                      selectBoard(assembly.id, board.id)
                    }
                  }}
                  role="treeitem"
                  aria-level={depth + 2}
                  aria-selected={selectedBoardIds.includes(board.id)}
                  data-tree-key={`b:${board.id}`}
                >
                  <span
                    className="inline-block w-2 h-2 rounded-sm shrink-0 border border-white/30"
                    style={{ backgroundColor: board.color }}
                  />
                  <div className="flex-1 min-w-0">
                    {/* the name in the window's language with its marks; the label leads the line below */}
                    <div className="truncate leading-tight"><ShownText kind="board" owner={board} path="name" tx={tx} testId="part-row-name" /></div>
                    <div className={`truncate text-meta font-mono leading-tight ${
                      selectedBoardIds.includes(board.id) ? 'text-info' : 'text-chrome-hint'
                    }`}>
                      <span className="text-chrome-secondary" data-testid="part-label">{labels.get(board.id)}</span> · {board.width}×{board.height}×{board.depth}
                    </div>
                  </div>
                  <EyeToggle quiet ids={assemblyCounts(assembly) ? [board.id] : []} name={refs.get(board.id)?.title ?? board.id} />
                  <HighlightToggle quiet ids={assemblyCounts(assembly) ? [board.id] : []} name={refs.get(board.id)?.title ?? board.id} />
                </div>
              ))}
            </div>

            {/* Add board — preset picker */}
            <div className="relative mt-1" ref={presetMenuOpen === assembly.id ? menuRef : undefined}>
              <button
                onClick={() => setPresetMenuOpen(presetMenuOpen === assembly.id ? null : assembly.id)}
                className="text-xs text-info hover:text-info-text px-2 py-1"
              >
                + {t('sidebar.addBoard')}
              </button>

              {presetMenuOpen === assembly.id && (
                <div className="absolute left-0 top-full z-50 bg-chrome-bg text-chrome-text rounded-lg shadow-2xl border border-chrome-border py-1 w-52 max-h-80 overflow-y-auto">
                  {presetGroups.map((group) => (
                    <div key={group.labelKey}>
                      <div className="px-3 py-1 section-label text-chrome-hint">
                        {t(group.labelKey)}
                      </div>
                      {group.ids.map((pid) => {
                        const preset = boardPresets.find((p) => p.id === pid)
                        if (!preset) return null
                        return (
                          <button
                            key={preset.id}
                            onClick={() => handleAddPreset(assembly.id, preset.id)}
                            className="w-full text-left px-3 py-1.5 text-xs text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text flex items-center gap-2"
                          >
                            <span
                              className="inline-block w-3 h-3 rounded-sm shrink-0 border border-chrome-border"
                              style={{ backgroundColor: preset.color }}
                            />
                            <span className="flex-1 truncate">{t(preset.labelKey)}</span>
                            <span className="text-meta text-chrome-hint whitespace-nowrap">
                              {preset.width}x{preset.height}x{preset.depth}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  ))}
                  {/* Custom board */}
                  <div className="border-t border-chrome-border mt-1 pt-1">
                    {customFormAssemblyId === assembly.id ? (
                      <div className="px-3 py-2">
                        <div className="section-label text-chrome-hint mb-1">{t('board.customBoard')}</div>
                        {[
                          { label: t('board.width'), state: customW, setter: setCustomW },
                          { label: t('board.height'), state: customH, setter: setCustomH },
                          { label: t('board.depth'), state: customD, setter: setCustomD }
                        ].map(({ label, state, setter }) => (
                          <div key={label} className="flex items-center gap-1 mb-1">
                            <label className="text-meta text-chrome-muted w-10 shrink-0">{label}</label>
                            <input
                              type="number"
                              value={state}
                              onChange={(e) => setter(e.target.value)}
                              className="flex-1 min-w-0 text-xs bg-chrome-deep text-chrome-text border border-chrome-border rounded px-1 py-0.5 outline-none focus:border-action-hover"
                            />
                            <span className="text-meta text-chrome-hint">mm</span>
                          </div>
                        ))}
                        <div className="flex gap-1 mt-1">
                          <button
                            onClick={() => handleAddCustomBoard(assembly.id)}
                            className="flex-1 text-xs bg-action text-action-text rounded py-0.5 hover:bg-action-hover"
                          >
                            + {t('sidebar.addBoard')}
                          </button>
                          <button
                            onClick={() => setCustomFormAssemblyId(null)}
                            aria-label={t('actions.cancel')}
                            title={t('actions.cancel')}
                            className="text-xs text-chrome-muted hover:text-chrome-text px-2"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setCustomFormAssemblyId(assembly.id)}
                        className="w-full text-left px-3 py-1.5 text-xs text-chrome-muted hover:bg-chrome-surface hover:text-chrome-text"
                      >
                        {t('board.customBoard')}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      {/* Docked column left of the canvas — the view tabs, canvas and HUD
          shift right while it is open. Toggle via the toolbar or `B`. The
          component stays mounted while hidden so the tree keeps its state. */}
      {show && (
        <aside
          aria-label={t('layout.drawer.title')}
          className="w-72 shrink-0 bg-chrome-bg text-chrome-text border-r border-chrome-border flex flex-col min-h-0 select-none"
        >
          <div className="flex items-center gap-2 h-8 px-3 border-b border-chrome-border shrink-0">
            <h3 className="section-label text-chrome-hint">{groupBy === 'assembly' ? t('layout.drawer.title') : t('workspace.parts')}</h3>
            <label htmlFor="drawer-group-by" className="ml-auto text-meta text-chrome-muted">{t('workspace.groupBy')}</label>
            <select
              id="drawer-group-by"
              value={groupBy}
              onChange={(e) => setDrawerGroupBy(e.target.value as DrawerGroupBy)}
              className="text-[11px] bg-chrome-surface text-chrome-text border border-chrome-divider rounded px-1 py-0.5 outline-none focus:border-action-hover"
              data-testid="drawer-group-by"
            >
              <option value="assembly">{t('workspace.groupAssembly')}</option>
              <option value="role">{t('workspace.groupRole')}</option>
              <option value="material">{t('workspace.groupMaterial')}</option>
            </select>
            {groupBy === 'assembly' && <button
              onClick={handleAddAssembly}
              aria-label={t('ui.addAssembly')}
              title={t('ui.addAssembly')}
              className="w-6 h-6 flex items-center justify-center rounded text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text"
            >
              <Icon name="plus" />
            </button>}
          </div>

          {/* Assemblies & boards: a tree for the keyboard */}
          <div ref={treeRef} role="tree" aria-label={t('layout.drawer.title')} onKeyDown={onTreeKey} onFocus={onTreeFocus}
            className="px-2 py-2 flex-1 overflow-y-auto">
            {groupBy === 'assembly' && project.assemblies.filter((a) => !a.parentId).map((a) => renderNode(a, 0))}
            {groupBy !== 'assembly' && groupBoards(project.assemblies, groupBy, project.customMaterials, lang).map((g) => {
              const open = !closedGroups.has(g.key)
              return (
                <div key={g.key} className="mb-1" data-testid={`part-group-${g.key}`}>
                  <div className="flex items-center gap-1 pr-1">
                  <button
                    type="button"
                    role="treeitem"
                    aria-level={1}
                    aria-expanded={open}
                    data-tree-key={`g:${g.key}`}
                    onClick={() => setClosedGroups((prev) => {
                      const next = new Set(prev)
                      if (next.has(g.key)) next.delete(g.key); else next.add(g.key)
                      return next
                    })}
                    className="flex-1 min-w-0 flex items-center gap-1.5 px-1.5 py-1 rounded text-xs font-medium text-chrome-text hover:bg-chrome-surface"
                  >
                    <Icon name={open ? 'chevronDown' : 'chevronRight'} className="w-3 h-3" strokeWidth={2.25} />
                    <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: g.color }} />
                    <span className="flex-1 text-left truncate">{g.labelIsKey ? t(g.label) : g.label}</span>
                    <span className="text-meta font-mono text-chrome-muted tabular-nums">{g.items.length}</span>
                  </button>
                  <EyeToggle ids={g.items.filter((i) => counting.has(i.assemblyId)).map((i) => i.board.id)} name={g.labelIsKey ? t(g.label) : g.label} />
                  <HighlightToggle ids={g.items.filter((i) => counting.has(i.assemblyId)).map((i) => i.board.id)} name={g.labelIsKey ? t(g.label) : g.label} />
                  </div>
                  {open && g.items.map(({ assemblyId, board }) => (
                    <div
                      key={board.id}
                      ref={(el) => {
                        if (el) boardItemRefs.current.set(board.id, el)
                        else boardItemRefs.current.delete(board.id)
                      }}
                      title={`${assemblyPathIn(project.assemblies, assemblyId, tx)} · ${board.width}×${board.height}×${board.depth}mm`}
                      className={`group/row ml-4 text-xs px-2 py-1 rounded cursor-pointer flex items-center gap-1.5 ${
                        selectedBoardIds.includes(board.id)
                          ? 'bg-action/25 text-chrome-text'
                          : 'text-chrome-secondary hover:bg-chrome-surface hover:text-chrome-text'
                      } ${hiddenSet.has(board.id) || !counting.has(assemblyId) ? 'opacity-50' : ''}`}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) toggleBoardSelection(assemblyId, board.id)
                        else selectBoard(assemblyId, board.id)
                      }}
                      role="treeitem"
                      aria-level={2}
                      aria-selected={selectedBoardIds.includes(board.id)}
                      data-tree-key={`b:${board.id}`}
                    >
                      <span className="inline-block w-2 h-2 rounded-sm shrink-0 border border-white/30" style={{ backgroundColor: board.color }} />
                      <div className="flex-1 min-w-0">
                        {/* the name in the window's language with its marks; the label leads the line below */}
                        <div className="truncate leading-tight"><ShownText kind="board" owner={board} path="name" tx={tx} testId="part-row-name" /></div>
                        <div className={`truncate text-meta font-mono leading-tight ${selectedBoardIds.includes(board.id) ? 'text-info' : 'text-chrome-hint'}`}>
                          <span className="text-chrome-secondary" data-testid="part-label">{labels.get(board.id)}</span> · {board.width}×{board.height}×{board.depth}
                        </div>
                      </div>
                      <EyeToggle quiet ids={counting.has(assemblyId) ? [board.id] : []} name={refs.get(board.id)?.title ?? board.id} />
                      <HighlightToggle quiet ids={counting.has(assemblyId) ? [board.id] : []} name={refs.get(board.id)?.title ?? board.id} />
                    </div>
                  ))}
                </div>
              )
            })}

            {project.assemblies.length === 0 && (
              <button
                onClick={handleAddAssembly}
                className="w-full text-left text-xs text-chrome-muted hover:text-chrome-text px-1.5 py-1"
              >
                + {t('sidebar.addAssembly')}
              </button>
            )}
          </div>
        </aside>
      )}

      {/* Assembly context menu: the shared menu (components/ui/ContextMenu PopupMenu) */}
      {assemblyMenu && !locked && (
        <PopupMenu x={assemblyMenu.x} y={assemblyMenu.y} label={t('sidebar.assemblyMenu')} onClose={closeAssemblyMenu} testId="assembly-menu"
          entries={assemblyMenuEntries(assemblyMenu.id)} />
      )}

      {/* Joint creation dialog */}
      {jointDialog && !locked && (() => {
        const assembly = project.assemblies.find((a) => a.id === jointDialog.assemblyId)
        const boardA = assembly?.boards.find((b) => b.id === jointDialog.boardAId)
        const boardB = assembly?.boards.find((b) => b.id === jointDialog.boardBId)
        const jointTypes: { value: JointType; label: string }[] = [
          { value: 'dado',     label: t('joints.dado') },
          { value: 'rabbet',   label: t('joints.rabbet') },
          { value: 'butt',     label: t('joints.butt') },
          { value: 'miter',    label: t('joints.miter') },
          { value: 'dovetail', label: t('joints.dovetail') }
        ]
        return (
          <Dialog
            title={t('sidebar.createJoint')}
            titleId="drawer-joint-title"
            onClose={() => setJointDialog(null)}
            size="sm"
            bodyClassName="overflow-y-auto p-4 flex flex-col gap-3"
            footer={<>
              <Button onClick={() => setJointDialog(null)}>{t('actions.cancel')}</Button>
              <Button variant="primary" onClick={handleCreateJoint}>{t('sidebar.createJoint')}</Button>
            </>}
          >
                <div className="text-xs text-chrome-muted">
                  <div><span className="font-medium text-chrome-secondary">A:</span> <PartTitle id={boardA?.id ?? jointDialog.boardAId} /></div>
                  <div><span className="font-medium text-chrome-secondary">B:</span> <PartTitle id={boardB?.id ?? jointDialog.boardBId} /></div>
                </div>
                <div>
                  <label className="text-xs text-chrome-muted block mb-1">{t('sidebar.jointType')}</label>
                  <div className="flex flex-col gap-1">
                    {jointTypes.map((jt) => (
                      <label key={jt.value} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="jointType"
                          value={jt.value}
                          checked={jointType === jt.value}
                          onChange={() => setJointType(jt.value)}
                          className="accent-action"
                        />
                        <span className="text-xs text-chrome-secondary">{jt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
          </Dialog>
        )
      })()}
    </>
  )
}

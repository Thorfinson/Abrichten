import { useState, useEffect, useRef, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { openProjectFile, saveProjectFile, confirmDiscardChanges, exportForFormat, exportSetAsideAutoSave, openExample } from '../../services/projectFile'
import { canSaveBundle, useSaveBundle } from '../bundle/SaveBundleDialog'
import { useDesignStore } from '../../design/useDesignStore'
import { webPage } from '../../services/webPage'
import { WRITABLE_FORMATS } from '../../utils/fileFormat'
import { useFileChecks } from '../onboarding/FileChecksDialog'
import { FORMAT_VERSION } from '../../../../shared/projectFile'
import { renumberPartsAsked } from '../../services/partNumbers'
import { useUIStore, topModal } from '../../store/useUIStore'
import { useProjectStore } from '../../store/useProjectStore'
import { boardPresets, type BoardPreset } from '../../data/board-presets'
import { addPresetBoard as addPreset } from '../../services/presetBoard'
import { assistantReady } from '../../assistant/keyStates'
import { useDialogFocus } from '../../hooks/useKeyboard'
import { isDragActive } from '../../utils/transformLock'
import { isCmdKey, keyName, keyCombo } from '../../utils/shortcutKeys'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useModellingStore, type ModellingTool } from '../../store/useModellingStore'
import { KEY_DIMS_SHOWN } from '../../utils/keyDimView'
import { orderByCategory, presetSides, type PaletteCategory } from '../../utils/paletteOrder'
import { formatNumber } from '../../utils/units'
import { SECTION_LABEL_CLASS } from '../ui/Dialog'
import { shortcutKeys } from '../../utils/shortcuts'

// ── Command definition ────────────────────────────────────────────────────────

type Category = PaletteCategory

interface Command {
  id: string
  label: string
  description: string
  category: Category
  keywords?: string[]
  shortcut?: string
  /** Changes the design: listed but greyed in the assembly workspace (store/designLock.ts) */
  design?: boolean
  action: () => void
}

// The categories' names are text keys (palette.category.<category>), drawn in the one section-label style;
// their order is utils/paletteOrder CATEGORY_ORDER: the board presets come after every panel and tool

// ── Palette ──────────────────────────────────────────────────────────────────

export function CommandPalette() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const show = useUIStore((s) => s.showCommandPalette)
  const setShow = useUIStore((s) => s.setShowCommandPalette)
  const selectedBoardIds   = useUIStore((s) => s.selectedBoardIds)
  const selectedAssemblyId = useUIStore((s) => s.selectedAssemblyId)

  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dialogRef = useDialogFocus<HTMLDivElement>(show)

  // Open on Ctrl+K / ⌘K — not on top of another modal or mid-drag
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isCmdKey(e) && keyName(e) === 'k') {
        e.preventDefault()
        const top = topModal(useUIStore.getState())
        if ((top && top !== 'showCommandPalette') || isDragActive()) return
        setShow(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [setShow])

  // Global Escape — closes palette regardless of which element has focus
  useEffect(() => {
    if (!show) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setShow(false) }
    }
    window.addEventListener('keydown', handler, true) // capture so it beats input's own onKeyDown
    return () => window.removeEventListener('keydown', handler, true)
  }, [show, setShow])

  // Focus input when opened
  useEffect(() => {
    if (show) {
      setQuery('')
      setActiveIdx(0)
      setTimeout(() => inputRef.current?.focus(), 10)
    }
  }, [show])

  // ── Build command list ──────────────────────────────────────────────────────
  // Actions read the store when they run: the list is memoized per opening,
  // so a snapshot taken at render time would be stale (e.g. showChatPanel).
  const ui = () => useUIStore.getState()
  // the modelling tools (decisions 0150–0158) open their own dialogs (store/useModellingStore)
  const tool = (name: ModellingTool) => { setShow(false); useModellingStore.getState().open(name) }
  const handleOpen = async () => {
    setShow(false)
    if (!confirmDiscardChanges('open')) return
    await openProjectFile()
  }
  const handleSave = async () => {
    setShow(false)
    await saveProjectFile()
  }

  // one board from a preset, as the empty project's "Add a board" adds it (services/presetBoard.ts)
  const addPresetBoard = (presetId: string) => {
    setShow(false)
    const preset = boardPresets.find((p) => p.id === presetId)
    if (!preset) return
    addPreset(presetId, { board: t(preset.labelKey), assembly: `${t('sidebar.newAssemblyName')} 1` })
  }

  // Every board preset is surfaced as a palette command
  const PALETTE_PRESET_IDS = boardPresets.map((p) => p.id)
  const presetCommands: Command[] = PALETTE_PRESET_IDS
    .map((id) => boardPresets.find((p) => p.id === id))
    .filter((p): p is BoardPreset => !!p)
    .map((p): Command => {
      // which number is the thickness: the two larger sides, then the thickness (utils/paletteOrder presetSides)
      const s = presetSides(p)
      const n = (v: number): string => formatNumber(v, 'mm', lang)
      return {
      id: `add-${p.id}`,
      category: 'preset' as Category,
      design: true,
      label: t(p.labelKey),
      description: t('palette.presetSize', { a: n(s.a), b: n(s.b), t: n(s.t) }),
      keywords: [p.id, p.labelKey, 'board', 'brett', 'platte', 'add', 'einfügen', 'hinzufügen', 'einzeln'],
      action: () => addPresetBoard(p.id),
    } })

  const commands: Command[] = useMemo(() => [
    // Create — single boards from presets (listed after every panel and tool: utils/paletteOrder)
    ...presetCommands,
    { id: 'korpus', category: 'create', design: true,
      label: t('korpus.title'),
      description: t('palette.desc.korpus'),
      keywords: ['schrank', 'cabinet', 'korpus', 'carcass', 'box', 'generate'],
      action: () => { setShow(false); ui().setShowKorpusPanel(true) } },

    // Calc
    { id: 'drawer', category: 'calc', design: true,
      label: t('drawer.title'),
      description: t('hub.desc.drawer'),
      keywords: ['schublade', 'drawer', 'blum', 'tandem', 'legrabox', 'slide', 'führung', 'runner', 'auszug'],
      action: () => { setShow(false); ui().setShowDrawerCalcPanel(true) } },
    { id: 'hinge', category: 'calc', design: true,
      label: t('hinge.title'),
      description: 'CLIP top · Sensys · Tiomos · Bohrbild',
      keywords: ['scharnier', 'hinge', 'blum', 'clip', 'topf', 'boring'],
      action: () => { setShow(false); ui().setShowHingeCalcPanel(true) } },
    { id: 'tolerance', category: 'calc', design: true,
      label: t('tolerance.title'),
      description: t('hub.desc.tolerance'),
      keywords: ['toleranz', 'tolerance', 'spiel', 'clearance', 'luft', 'gap'],
      action: () => { setShow(false); ui().setShowTolerancePanel(true) } },

    // the modelling tools (decisions 0150–0158)
    { id: 'modelling', category: 'create', design: true, label: t('modelling.hub.title'), description: t('modelling.hub.desc'),
      keywords: ['modellieren', 'modelling', 'werkzeug', 'tool'], action: () => tool('hub') },
    { id: 'plane-edit', category: 'create', design: true, label: t('modelling.plane.title'), description: t('modelling.plane.desc'),
      keywords: ['ebene', 'plane', 'strecken', 'stretch', 'höhe', 'height', 'verschieben', 'move', 'arbeitshöhe', 'worktop'], action: () => tool('plane') },
    { id: 'contacts', category: 'create', design: true, label: t('modelling.contacts.title'), description: t('modelling.contacts.desc'),
      keywords: ['verbindung', 'joint', 'kontakt', 'contact', 'berühren', 'touch'], action: () => tool('contacts') },
    { id: 'same-material', category: 'analyse', label: t('modelling.sameMaterial.title'), description: t('modelling.sameMaterial.desc'),
      keywords: ['material', 'werkstoff', 'gleich', 'same', 'funktion', 'function', 'bauteilart', 'role'], action: () => tool('sameMaterial') },
    { id: 'variants', category: 'analyse', label: t('modelling.variants.title'), description: t('modelling.variants.desc'),
      keywords: ['variante', 'variant', 'vergleich', 'compare'], action: () => tool('variants') },

    // Analyse
    { id: 'cost', category: 'analyse',
      label: t('cost.title'),
      description: t('hub.desc.cost'),
      keywords: ['kosten', 'cost', 'preis', 'price', 'kalkulation', 'budget'],
      action: () => { setShow(false); ui().setShowCostPanel(true) } },
    { id: 'order', category: 'analyse',
      label: t('order.title'),
      description: t('hub.desc.order'),
      keywords: ['bestellung', 'bestellliste', 'order', 'einkauf', 'purchase', 'artikelnummer', 'article', 'zubehör', 'accessories'],
      action: () => { setShow(false); ui().setShowOrderListPanel(true) } },
    { id: 'boring', category: 'analyse',
      label: t('boring.title'),
      description: t('palette.desc.boring'),
      keywords: ['bohren', 'boring', 'drilling', '32mm', 'export', 'cnc'],
      action: () => { setShow(false); ui().setShowBoringPanel(true) } },
    { id: 'hardware', category: 'analyse',
      label: t('hardware.title'),
      description: t('palette.desc.hardware'),
      keywords: ['beschlag', 'hardware', 'fitting', 'catalogue', 'katalog'],
      action: () => { setShow(false); ui().setShowHardwarePanel(true) } },
    // the room (spec 07): its list, editing and import from JSON
    { id: 'room', category: 'analyse',
      label: t('room.panel.title'),
      description: t('room.hubDesc'),
      keywords: ['raum', 'room', 'wand', 'wall', 'steckdose', 'socket', 'freiraum', 'json', 'import'],
      action: () => { setShow(false); ui().setShowRoomPanel(true) } },
    { id: 'parameters', category: 'analyse', design: true,
      label: t('parameters.title'),
      description: t('palette.desc.parameters'),
      keywords: ['parameter', 'parametric', 'formel', 'formula', 'variable'],
      action: () => { setShow(false); ui().setShowParametersPanel(true) } },

    // Export
    { id: 'cutting', category: 'export',
      label: t('cutting.title'),
      description: t('palette.desc.cutting'),
      keywords: ['zuschnitt', 'cutting', 'list', 'liste', 'teile', 'parts'],
      action: () => { setShow(false); ui().setShowCuttingList(true) } },
    { id: 'bar-plan', category: 'export',
      label: t('cutting.barPlan'),
      description: t('hub.desc.barPlan'),
      keywords: ['stangenplan', 'stange', 'stangen', 'stangenware', 'leiste', 'latte', 'kantholz', 'bar', 'bars', 'plan', 'batten', 'rail', 'stock'],
      action: () => { setShow(false); ui().setShowBarPlanPanel(true) } },
    { id: 'nesting', category: 'export',
      label: t('nesting.title'),
      description: t('hub.desc.nesting'),
      // the names it has had are search words, so someone who types one still finds it (decision 0386)
      keywords: ['nesting', 'platte', 'plattenbelegung', 'plattenzuschnitt', 'plattenaufteilung', 'zuschnittoptimierung', 'sheet', 'layout', 'verschnitt', 'optimize'],
      action: () => { setShow(false); ui().setShowNestingPanel(true) } },
    { id: 'assembly', category: 'export',
      label: t('montage.modeTitle'),
      description: t('montage.modeDesc'),
      keywords: ['montage', 'assembly', 'anleitung', 'instructions', 'schritte', 'steps', 'aufbau', 'ikea'],
      action: () => { setShow(false); ui().setWorkspace('assembly') } },
    { id: 'workspace-design', category: 'view',
      label: `${t('workspace.label')}: ${t('workspace.design')}`,
      description: t('workspace.designDesc'),
      keywords: ['entwurf', 'design', 'modell', 'model', 'arbeitsbereich', 'workspace'],
      action: () => { setShow(false); ui().setWorkspace('design') } },
    // the workshop outputs, the release and the cross-checks together; the design read only (decision 0182)
    { id: 'workspace-manufacturing', category: 'view',
      label: `${t('workspace.label')}: ${t('workspace.manufacturing')}`,
      description: t('workspace.manufacturingDesc'),
      keywords: ['fertigung', 'manufacturing', 'werkstatt', 'workshop', 'produktion', 'production', 'arbeitsbereich', 'workspace', 'zuschnitt', 'dxf'],
      action: () => { setShow(false); ui().setWorkspace('manufacturing') } },
    // every check in one list (decision 0180), docked beside the model in every workspace
    { id: 'findings', category: 'analyse',
      label: t('findings.title'),
      description: t('findings.desc'),
      keywords: ['befund', 'befunde', 'finding', 'findings', 'prüfung', 'check', 'fehler', 'problem', 'warnung', 'warning', 'liste', 'list'],
      action: () => { setShow(false); ui().setShowFindingsPanel(true) } },
    { id: 'drawings', category: 'export',
      label: t('shopDrawings.title'),
      description: t('palette.desc.drawings'),
      keywords: ['zeichnung', 'drawing', 'plan', 'werkstatt', 'shop', 'dxf', 'pdf'],
      action: () => { setShow(false); ui().setShowShopDrawingsPanel(true) } },
    // the release gate of the workshop outputs (decision 0080): opens in both workspaces, releasing waits for Design
    { id: 'release', category: 'export',
      label: t('release.title'),
      description: t('release.hubDesc'),
      keywords: ['freigabe', 'freigeben', 'release', 'entwurf', 'draft', 'werkstatt', 'workshop'],
      action: () => { setShow(false); ui().setShowReleasePanel(true) } },
    { id: 'key-dimensions', category: 'export',
      label: t('keyDims.title'),
      description: t('keyDims.desc'),
      keywords: ['schlüsselmaß', 'maß', 'toleranz', 'key', 'dimension', 'tolerance', 'prüfmaß', 'check', 'anzeichnen', 'mark'],
      action: () => { setShow(false); ui().setShowKeyDimensionsPanel(true) } },
    { id: 'plan-set', category: 'export',
      label: t('planSet.title'),
      description: t('planSet.desc'),
      keywords: ['plansatz', 'plan', 'ansicht', 'schnitt', 'maßkette', 'grundriss', 'elevation', 'section', 'view', 'dimension', 'chain', 'revision'],
      action: () => { setShow(false); ui().setShowPlanSetPanel(true) } },
    { id: 'binder', category: 'export',
      label: t('binder.title'),
      description: t('binder.desc'),
      keywords: ['werkstattmappe', 'mappe', 'werkstatt', 'binder', 'workshop', 'druck', 'print', 'pdf', 'etikett', 'label', 'deckblatt', 'cover'],
      action: () => { setShow(false); ui().setShowBinderPanel(true) } },
    { id: 'renumber-parts', category: 'export', design: true,
      label: t('partLabel.renumber'),
      description: t('partLabel.renumberHint'),
      keywords: ['nummer', 'nummern', 'teilenummer', 'number', 'renumber', 'kurzwort', 'werkstatt', 'etikett', 'label'],
      action: () => { setShow(false); renumberPartsAsked() } },

    // View
    { id: 'toggle-static', category: 'view',
      label: t('palette.toggleStatic'),
      description: t('palette.toggleStaticDesc'),
      keywords: ['statik', 'static', 'overlay', 'deflection', 'durchbiegung'],
      action: () => { setShow(false); ui().toggleStaticOverlay() } },
    { id: 'toggle-color-by-role', category: 'view',
      label: t('palette.toggleRole'),
      description: t('palette.toggleRoleDesc'),
      keywords: ['bauteilart', 'rolle', 'role', 'farbe', 'colour', 'color', 'einfärben', 'fertigung'],
      action: () => { setShow(false); ui().toggleColorByRole() } },
    { id: 'toggle-collision', category: 'view',
      label: t('palette.toggleCollision'),
      description: t('palette.toggleCollisionDesc'),
      keywords: ['kollision', 'collision', 'overlap', 'intersect'],
      action: () => { setShow(false); ui().toggleCollisionOverlay() } },
    { id: 'toggle-joints', category: 'view',
      label: t('palette.toggleJoints'),
      description: t('palette.toggleJointsDesc'),
      keywords: ['verbindung', 'joint', 'dado', 'rabbet', 'marker'],
      action: () => { setShow(false); ui().toggleJointMarkers() } },
    // what the views draw of the key dimensions (utils/keyDimView, decision 0250), the same three settings as their HUD light
    ...KEY_DIMS_SHOWN.map((shown): Command => ({ id: `key-dims-shown-${shown}`, category: 'view',
      label: `${t('keyDims.view.label')}: ${t(`keyDims.view.${shown}`)}`,
      description: t('keyDims.view.paletteDesc'),
      keywords: ['schlüsselmaß', 'schlüsselmaße', 'maß', 'key', 'dimension', 'beschriftung', 'label', 'ansicht', 'view', shown === 'none' ? 'aus' : shown === 'all' ? 'alle' : 'grenzen'],
      action: () => { setShow(false); ui().setKeyDimsShown(shown) } })),
    { id: 'fit-view', category: 'view',
      label: t('palette.fitView'),
      description: t('palette.fitViewDesc'),
      keywords: ['fit', 'zoom', 'view', 'ansicht', 'einpassen', 'alle'],
      shortcut: shortcutKeys('fit', t),
      action: () => { setShow(false); ui().triggerFitView() } },

    // File
    { id: 'open', category: 'file',
      label: t('actions.open'),
      description: t('palette.desc.open'),
      keywords: ['open', 'öffnen', 'load', 'laden', 'file', 'datei'],
      shortcut: shortcutKeys('open', t),
      action: handleOpen },
    { id: 'save', category: 'file',
      label: t('actions.save'),
      description: t('palette.desc.save'),
      keywords: ['save', 'speichern', 'export', 'file', 'datei'],
      shortcut: shortcutKeys('save', t),
      action: handleSave },
    // the project's folder as one zip file (decision 0357); on the web page "Save" itself hands the bundle over
    ...(canSaveBundle() ? [{ id: 'save-bundle', category: 'file' as Category,
      label: t('bundle.save.command'),
      description: t('bundle.save.commandDesc'),
      keywords: ['bundle', 'bündel', 'zip', 'save', 'speichern', 'anhänge', 'attachments', 'weitergeben', 'share'],
      action: () => { setShow(false); useSaveBundle.getState().show() } }] : []),
    // the entries beside the project: opens their panel, also before there are any — the first entry is written there
    // and makes the entries file (decision 0362)
    { id: 'design-entries', category: 'analyse',
      label: t('design.panel.title'),
      description: t('design.panel.command'),
      keywords: ['entwurf', 'einträge', 'entries', 'entscheidung', 'decision', 'anforderung', 'requirement', 'frage', 'question', 'messung', 'measurement', 'quelle', 'source'],
      action: () => { setShow(false); useDesignStore.getState().setShowPanel(true) } },
    // the outputs against each other, and what the unsaved changes do to them (decision 0172)
    { id: 'file-cross-check', category: 'analyse',
      label: t('fileChecks.crossCommand'),
      description: t('fileChecks.crossCommandDesc'),
      keywords: ['check', 'prüfen', 'abgleich', 'outputs', 'ausgaben', 'dxf', 'zuschnitt', 'bestellung', 'cross'],
      action: () => { setShow(false); useFileChecks.getState().show('cross') } },
    { id: 'file-impact', category: 'analyse',
      label: t('fileChecks.impactCommand'),
      description: t('fileChecks.impactCommandDesc'),
      keywords: ['impact', 'auswirkung', 'änderung', 'change', 'vergleich', 'compare'],
      action: () => { setShow(false); useFileChecks.getState().show('impact') } },
    // an auto-save set aside at a start because it no longer loaded, given back as a file to mend (E14)
    // the web page's published example, opened as a file is (decision 0240); none in the desktop app
    ...(webPage?.examples ?? []).map((name) => ({
      id: `example-${name}`, category: 'file' as Category,
      label: t('webPage.openExample'),
      description: t('webPage.openExampleNamed', { name }),
      keywords: ['example', 'beispiel', 'demo', name],
      action: () => { setShow(false); if (confirmDiscardChanges('open')) void openExample(name) }
    })),
    { id: 'set-aside-auto-save', category: 'file',
      label: t('store.setAsideCommand'),
      description: t('store.setAsideCommandDesc'),
      keywords: ['backup', 'sicherung', 'unreadable', 'unlesbar', 'restore', 'wiederherstellen', 'auto-save'],
      action: () => { setShow(false); void exportSetAsideAutoSave() } },
    // a copy for an app of an older file format, without what that format does not know (decision 0170)
    ...WRITABLE_FORMATS.filter((v) => v < FORMAT_VERSION).map((version) => ({
      id: `save-format-${version}`, category: 'file' as Category,
      label: t('fileFormat.exportCommand', { version }),
      description: t('fileFormat.exportCommandDesc', { version }),
      keywords: ['format', 'version', 'older', 'älter', 'export', 'kompatibel', 'compatible', 'datei', 'file'],
      action: () => { setShow(false); void exportForFormat(version) }
    })),
    ...(assistantReady() ? [{
      id: 'ai', category: 'file' as Category, design: true,
      label: t('ai.title'),
      description: t('palette.desc.ai'),
      keywords: ['ai', 'ki', 'chat', 'assistant', 'claude', 'gpt'],
      action: () => { setShow(false); ui().setShowChatPanel(!ui().showChatPanel) }
    }] : []),
    { id: 'settings', category: 'file',
      label: t('settings.title'),
      description: t('palette.desc.settings'),
      keywords: ['settings', 'einstellungen', 'preferences', 'language', 'sprache', 'api'],
      action: () => { setShow(false); ui().setSettingsOpen(true) } },
  // Rebuilt on every opening so e.g. the AI command appears once an API key is set
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [lang, show])

  // Board-context commands — depend on selection state
  const boardCommands: Command[] = useMemo(() => {
    if (selectedBoardIds.length === 0 || !selectedAssemblyId) return []
    const aId = selectedAssemblyId
    const bIds = selectedBoardIds
    const proj = useProjectStore.getState()
    const cmds: Command[] = [
      { id: 'sel-dup', category: 'board', design: true,
        label: t('palette.duplicate'),
        description: t('palette.duplicateDesc', { count: bIds.length }),
        shortcut: shortcutKeys('duplicate', t),
        action: () => {
          setShow(false)
          if (bIds.length === 1) proj.duplicateBoard(aId, bIds[0])
          else proj.duplicateBoards(aId, bIds)
        } },
      { id: 'sel-del', category: 'board', design: true,
        label: t('palette.delete'),
        description: t('palette.deleteDesc', { count: bIds.length }),
        shortcut: shortcutKeys('delete', t),
        action: () => {
          setShow(false)
          if (bIds.length === 1) proj.removeBoard(aId, bIds[0])
          else proj.removeBoards(aId, bIds)
          useUIStore.getState().deselectAll()
        } },
    ]
    // the modelling tools on the selection (decision 0151)
    if (bIds.length === 1) cmds.push({ id: 'sel-split', category: 'board', design: true, label: t('modelling.split.title'), description: t('modelling.split.desc'), action: () => tool('split') })
    if (bIds.length === 2) cmds.push({ id: 'sel-notch', category: 'board', design: true, label: t('modelling.notch.title'), description: t('modelling.notch.desc'), action: () => tool('notch') })
    if (bIds.length >= 2) cmds.push({ id: 'sel-contacts', category: 'board', design: true, label: t('modelling.contacts.title'), description: t('modelling.contacts.desc'), action: () => tool('contacts') })
    if (bIds.length === 2) {
      cmds.push({
        id: 'sel-join', category: 'board', design: true,
        label: t('palette.join'),
        description: t('palette.joinDesc'),
        shortcut: shortcutKeys('join', t),
        action: () => { setShow(false); ui().setShowJointDialog(true) },
      })
    }
    return cmds
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBoardIds, selectedAssemblyId, lang])

  // In the assembly workspace the commands that change the design stay findable, greyed,
  // saying where they work; choosing one does nothing (it never switches silently)
  const locked = useDesignLocked()
  const { inDesign } = useDesignHint()
  const isOff = (c: Command): boolean => locked && !!c.design

  // Filter
  const allCommands = [...boardCommands, ...commands]
  const q = query.toLowerCase().trim()
  const filtered = orderByCategory(q === ''
    ? allCommands
    : allCommands.filter((c) => {
        const haystack = [c.label, c.description, ...(c.keywords ?? [])].join(' ').toLowerCase()
        return q.split(/\s+/).every((token) => haystack.includes(token))
      }))

  // Reset active index when results change
  useEffect(() => { setActiveIdx(0) }, [q])

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setShow(false); return }
    // Focus stays in the search field; the list is navigated with the arrows
    if (e.key === 'Tab') { e.preventDefault(); return }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const chosen = filtered[activeIdx]
      if (chosen && !isOff(chosen)) chosen.action()
    }
  }

  // Scroll active item into view
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${activeIdx}"]`) as HTMLElement
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx])

  if (!show) return null

  // Group results by category, in the order of utils/paletteOrder (filtered is sorted by it)
  const grouped: Partial<Record<Category, Command[]>> = {}
  for (const cmd of filtered) {
    if (!grouped[cmd.category]) grouped[cmd.category] = []
    grouped[cmd.category]!.push(cmd)
  }

  return (
    <div className="fixed inset-0 z-[500] flex items-start justify-center pt-[12vh]">
      {/* Backdrop — a click outside just closes the palette */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
        onMouseDown={() => setShow(false)}
      />

      {/* Dialog */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('ui.commandPalette')}
        tabIndex={-1}
        className="relative w-full max-w-[560px] bg-chrome-deep border border-chrome-border rounded-xl shadow-2xl overflow-hidden outline-none"
      >

        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-chrome-border">
          <svg className="w-4 h-4 text-chrome-muted shrink-0" fill="none" viewBox="0 0 20 20">
            <path d="M13 13l3.5 3.5M8.5 15a6.5 6.5 0 100-13 6.5 6.5 0 000 13z"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={t('ui.commandPalette')}
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={filtered[activeIdx] ? `command-${filtered[activeIdx].id}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('palette.placeholder')}
            className="flex-1 bg-transparent text-sm text-chrome-text placeholder-chrome-hint outline-none"
          />
          <kbd className="text-label bg-chrome-bg border border-chrome-border px-1.5 py-0.5 rounded text-chrome-muted shrink-0">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} id="command-palette-list" role="listbox" aria-label={t('ui.commandPalette')} className="max-h-[60vh] overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-chrome-hint">
              {t('palette.noResults')}
            </div>
          ) : (
            Object.entries(grouped).map(([cat, cmds]) => {
              const name = t(`palette.category.${cat}`)
              return (
                <div key={cat} role="group" aria-label={name} data-testid="palette-group" data-category={cat}>
                  <div aria-hidden="true" className={`px-4 pt-2 pb-0.5 ${SECTION_LABEL_CLASS}`}>
                    {name}
                  </div>
                  {cmds!.map((cmd) => {
                    const globalIdx = filtered.indexOf(cmd)
                    const isActive = globalIdx === activeIdx
                    const off = isOff(cmd)
                    return (
                      <button
                        key={cmd.id}
                        id={`command-${cmd.id}`}
                        role="option"
                        aria-selected={isActive}
                        tabIndex={-1}
                        data-idx={globalIdx}
                        aria-disabled={off || undefined}
                        onClick={off ? undefined : cmd.action}
                        onMouseEnter={() => setActiveIdx(globalIdx)}
                        className={`w-full text-left px-4 py-2 flex items-center gap-3 transition-colors ${
                          isActive ? 'bg-chrome-surface' : 'hover:bg-chrome-bg'
                        }`}
                      >
                        <div className="flex-1 min-w-0">
                          <div className={`text-sm font-medium ${off ? 'text-chrome-hint' : isActive ? 'text-chrome-text' : 'text-chrome-secondary'}`}>
                            {cmd.label}
                          </div>
                          <div className={`text-xs mt-0.5 truncate ${isActive ? 'text-chrome-muted' : 'text-chrome-hint'}`}>
                            {cmd.description}
                          </div>
                        </div>
                        {off ? (
                          <span className="ml-auto text-meta text-chrome-hint shrink-0" data-testid="command-in-design">{inDesign}</span>
                        ) : cmd.shortcut && (
                          <span className="ml-auto text-label font-mono text-chrome-hint bg-chrome-surface px-1.5 py-0.5 rounded border border-chrome-border shrink-0">
                            {cmd.shortcut}
                          </span>
                        )}
                        {isActive && !off && (
                          <kbd className="text-label bg-chrome-hover border border-chrome-divider px-1.5 py-0.5 rounded text-chrome-muted shrink-0">
                            ↵
                          </kbd>
                        )}
                      </button>
                    )
                  })}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

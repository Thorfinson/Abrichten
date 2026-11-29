import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../store/useUIStore'
import { useDialogFocus } from '../../hooks/useKeyboard'
import { Icon, type IconName } from './Icon'
import { SwitchTrack } from './Switch'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { useModellingStore } from '../../store/useModellingStore'
import { IS_WEB_PAGE } from '../../services/webPage'

interface PanelItem {
  labelDe: string
  labelEn: string
  descDe: string
  descEn: string
  icon: IconName
  action: () => void
  /** Overlay toggles: shown as a switch with this state; the hub stays open */
  switchOn?: boolean
}

interface PanelGroup {
  titleDe: string
  titleEn: string
  /** Tools that change the design: greyed in the assembly workspace (store/designLock.ts) */
  design?: true
  items: PanelItem[]
}

export function PanelHub() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'

  const showPanelHub          = useUIStore((s) => s.showPanelHub)
  const setShowPanelHub       = useUIStore((s) => s.setShowPanelHub)
  const dialogRef = useDialogFocus<HTMLDivElement>(showPanelHub)
  const showStaticOverlay     = useUIStore((s) => s.showStaticOverlay)
  const toggleStaticOverlay   = useUIStore((s) => s.toggleStaticOverlay)
  const showCollisionOverlay  = useUIStore((s) => s.showCollisionOverlay)
  const toggleCollisionOverlay = useUIStore((s) => s.toggleCollisionOverlay)
  const showAssemblyDims      = useUIStore((s) => s.showAssemblyDims)
  const toggleAssemblyDims    = useUIStore((s) => s.toggleAssemblyDims)

  const setShowKorpus         = useUIStore((s) => s.setShowKorpusPanel)
  const setShowDrawerCalc     = useUIStore((s) => s.setShowDrawerCalcPanel)
  const setShowHingeCalc      = useUIStore((s) => s.setShowHingeCalcPanel)
  const setShowTolerance      = useUIStore((s) => s.setShowTolerancePanel)
  const setShowParameters     = useUIStore((s) => s.setShowParametersPanel)
  const setShowStaticSummary  = useUIStore((s) => s.setShowStaticSummary)
  const setShowMeasurement    = useUIStore((s) => s.setShowMeasurementPanel)
  const setShowRoomPanel      = useUIStore((s) => s.setShowRoomPanel)
  const setShowCuttingList    = useUIStore((s) => s.setShowCuttingList)
  const setShowNesting        = useUIStore((s) => s.setShowNestingPanel)
  const setShowBoring         = useUIStore((s) => s.setShowBoringPanel)
  const setShowHardware       = useUIStore((s) => s.setShowHardwarePanel)
  const setShowMaterials      = useUIStore((s) => s.setShowMaterialsPanel)
  const setShowCost           = useUIStore((s) => s.setShowCostPanel)
  const setShowOrderList      = useUIStore((s) => s.setShowOrderListPanel)
  const setShowShopDrawings   = useUIStore((s) => s.setShowShopDrawingsPanel)
  const setShowRelease        = useUIStore((s) => s.setShowReleasePanel)
  const setShowKeyDimensions  = useUIStore((s) => s.setShowKeyDimensionsPanel)
  const setShowPlanSet        = useUIStore((s) => s.setShowPlanSetPanel)
  const setShowBinder         = useUIStore((s) => s.setShowBinderPanel)
  const setShowChatPanel      = useUIStore((s) => s.setShowChatPanel)
  const setShowFindings       = useUIStore((s) => s.setShowFindingsPanel)
  const setWorkspace          = useUIStore((s) => s.setWorkspace)
  const locked                = useDesignLocked()
  const { inDesign, readOnly } = useDesignHint()

  const open = (fn: (v: boolean) => void) => {
    fn(true)
    setShowPanelHub(false)
  }

  const groups: PanelGroup[] = [
    {
      titleDe: 'Entwurf',
      titleEn: 'Design Tools',
      design: true,
      items: [
        {
          icon: 'cabinet',
          labelDe: 'Korpus-Generator',
          labelEn: 'Cabinet Generator',
          descDe: 'Schrank aus Außenmaßen erzeugen',
          descEn: 'Generate cabinet from outer dimensions',
          action: () => open(setShowKorpus)
        },
        {
          icon: 'drawer',
          labelDe: 'Schubladen-Rechner',
          labelEn: 'Drawer Calculator',
          descDe: 'Zargenmaße für Schubladenführungen',
          descEn: 'Box dimensions for drawer slides',
          action: () => open(setShowDrawerCalc)
        },
        {
          icon: 'hinge',
          labelDe: 'Scharnier-Rechner',
          labelEn: 'Hinge Calculator',
          descDe: 'Bohrpositionen für Topfscharniere',
          descEn: 'Cup bore positions for hinges',
          action: () => open(setShowHingeCalc)
        },
        {
          icon: 'tolerance',
          labelDe: 'Toleranz-Referenz',
          labelEn: 'Tolerance Reference',
          descDe: 'Standardmaße und Luft-Werte',
          descEn: 'Standard clearances and nudge',
          action: () => open(setShowTolerance)
        },
        {
          icon: 'parameters',
          labelDe: 'Parameter',
          labelEn: 'Parameters',
          descDe: 'Maßparameter für Formeln verwalten',
          descEn: 'Manage dimensional parameters for formulas',
          action: () => open(setShowParameters)
        },
        {
          icon: 'materials',
          labelDe: 'Materialien',
          labelEn: 'Materials',
          descDe: 'Eigene Materialien erstellen',
          descEn: 'Create custom materials',
          action: () => open(setShowMaterials)
        },
        {
          // the modelling tools (decisions 0150–0158): bulk edit by a plane, split, notch, joints from contacts, checks, variants
          icon: 'parameters',
          labelDe: t('modelling.hub.title', { lng: 'de' }),
          labelEn: t('modelling.hub.title', { lng: 'en' }),
          descDe: t('modelling.hub.desc', { lng: 'de' }),
          descEn: t('modelling.hub.desc', { lng: 'en' }),
          action: () => open(() => useModellingStore.getState().open('hub'))
        }
      ]
    },
    {
      titleDe: 'Analyse',
      titleEn: 'Analysis',
      items: [
        {
          // every check in one list, docked beside the model (decision 0180)
          icon: 'table',
          labelDe: t('findings.title', { lng: 'de' }),
          labelEn: t('findings.title', { lng: 'en' }),
          descDe: t('findings.desc', { lng: 'de' }),
          descEn: t('findings.desc', { lng: 'en' }),
          action: () => open(setShowFindings)
        },
        {
          icon: 'table',
          labelDe: 'Statik-Übersicht',
          labelEn: 'Static Summary',
          descDe: 'Durchbiegung aller Bauteile',
          descEn: 'Deflection table for all boards',
          action: () => open(setShowStaticSummary)
        },
        {
          icon: 'statics',
          labelDe: 'Statik-Overlay',
          labelEn: 'Static Overlay',
          descDe: 'Farb-Overlay für Durchbiegung ein/aus',
          descEn: 'Toggle color overlay for deflection',
          switchOn: showStaticOverlay,
          action: toggleStaticOverlay
        },
        {
          icon: 'collision',
          labelDe: 'Kollisions-Overlay',
          labelEn: 'Collision Overlay',
          descDe: 'Überlappungen in 3D anzeigen',
          descEn: 'Show 3D collision overlaps',
          switchOn: showCollisionOverlay,
          action: toggleCollisionOverlay
        },
        {
          icon: 'measure',
          labelDe: t('layout.hud.assemblyDims', { lng: 'de' }),
          labelEn: t('layout.hud.assemblyDims', { lng: 'en' }),
          descDe: t('layout.hud.assemblyDimsDesc', { lng: 'de' }),
          descEn: t('layout.hud.assemblyDimsDesc', { lng: 'en' }),
          switchOn: showAssemblyDims,
          action: toggleAssemblyDims
        },
        {
          icon: 'measure',
          labelDe: 'Messungen',
          labelEn: 'Measurements',
          descDe: 'Alle Messungen verwalten',
          descEn: 'Manage all measurements',
          action: () => open(setShowMeasurement)
        },
        {
          // the room (spec 07): its list, and in the design workspace its editing and import
          icon: 'table',
          labelDe: t('room.panel.title', { lng: 'de' }),
          labelEn: t('room.panel.title', { lng: 'en' }),
          descDe: t('room.hubDesc', { lng: 'de' }),
          descEn: t('room.hubDesc', { lng: 'en' }),
          action: () => open(setShowRoomPanel)
        }
      ]
    },
    {
      titleDe: 'Produktion',
      titleEn: 'Production',
      items: [
        {
          icon: 'table',
          labelDe: t('cutting.title', { lng: 'de' }),
          labelEn: t('cutting.title', { lng: 'en' }),
          descDe: 'Alle Teile mit Nummer, Maßen, Faser und Kanten; Druck, CSV, DXF',
          descEn: 'Every part with number, sizes, grain and edges; print, CSV, DXF',
          action: () => open(setShowCuttingList)
        },
        {
          icon: 'nesting',
          labelDe: t('nesting.title', { lng: 'de' }),
          labelEn: t('nesting.title', { lng: 'en' }),
          descDe: 'Teile auf Platten verteilt, mit Verschnitt; SVG-Export',
          descEn: 'Parts laid out on sheets, with waste; SVG export',
          action: () => open(setShowNesting)
        },
        {
          icon: 'boring',
          labelDe: 'Bohrbild (32mm)',
          labelEn: 'Boring Pattern (32mm)',
          descDe: 'Bohrliste: Beschläge und 32-mm-Lochreihen je Teil',
          descEn: 'Boring list: hardware and 32 mm rows per part',
          action: () => open(setShowBoring)
        },
        {
          icon: 'hardware',
          labelDe: 'Beschläge-Katalog',
          labelEn: 'Hardware Catalog',
          descDe: 'Scharniere, Schubladen, Griffe',
          descEn: 'Hinges, slides, handles',
          action: () => open(setShowHardware)
        },
        {
          // the release gate of the workshop outputs (decision 0080); releasing itself is locked in the assembly workspace
          icon: 'table',
          labelDe: t('release.title', { lng: 'de' }),
          labelEn: t('release.title', { lng: 'en' }),
          descDe: t('release.hubDesc', { lng: 'de' }),
          descEn: t('release.hubDesc', { lng: 'en' }),
          action: () => open(setShowRelease)
        }
      ]
    },
    {
      titleDe: 'Export & Berichte',
      titleEn: 'Export & Reports',
      items: [
        {
          icon: 'cost',
          labelDe: 'Kostenkalkulation',
          labelEn: 'Cost Calculator',
          descDe: 'Material- und Beschlagskosten',
          descEn: 'Material and hardware costs',
          action: () => open(setShowCost)
        },
        {
          icon: 'table',
          labelDe: t('order.title', { lng: 'de' }),
          labelEn: t('order.title', { lng: 'en' }),
          descDe: 'Beschläge nach Artikelnummer mit Zubehör, Platten und Stäbe; Druck, CSV',
          descEn: 'Hardware by article number with accessories, sheets and bars; print, CSV',
          action: () => open(setShowOrderList)
        },
        {
          icon: 'drawings',
          labelDe: 'Werkstattzeichnungen',
          labelEn: 'Shop Drawings',
          descDe: 'Druckfertige Bauteil-Zeichnungen',
          descEn: 'Print-ready part drawings',
          action: () => open(setShowShopDrawings)
        },
        {
          icon: 'tolerance',
          labelDe: t('keyDims.title', { lng: 'de' }),
          labelEn: t('keyDims.title', { lng: 'en' }),
          descDe: t('keyDims.desc', { lng: 'de' }),
          descEn: t('keyDims.desc', { lng: 'en' }),
          action: () => open(setShowKeyDimensions)
        },
        {
          icon: 'drawings',
          labelDe: t('planSet.title', { lng: 'de' }),
          labelEn: t('planSet.title', { lng: 'en' }),
          descDe: t('planSet.desc', { lng: 'de' }),
          descEn: t('planSet.desc', { lng: 'en' }),
          action: () => open(setShowPlanSet)
        },
        {
          icon: 'drawings',
          labelDe: t('binder.title', { lng: 'de' }),
          labelEn: t('binder.title', { lng: 'en' }),
          descDe: t('binder.desc', { lng: 'de' }),
          descEn: t('binder.desc', { lng: 'en' }),
          action: () => open(setShowBinder)
        },
        {
          icon: 'assembly',
          labelDe: t('montage.modeTitle', { lng: 'de' }),
          labelEn: t('montage.modeTitle', { lng: 'en' }),
          descDe: t('montage.modeDesc', { lng: 'de' }),
          descEn: t('montage.modeDesc', { lng: 'en' }),
          action: () => open(() => setWorkspace('assembly'))
        }
      ]
    }
  ]

  if (!showPanelHub) return null

  return (
    <>
      {/* Backdrop (click-away) */}
      <div
        className="fixed inset-0 z-40 bg-black/30"
        onClick={() => setShowPanelHub(false)}
      />
      {/* Drawer */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="panel-hub-title"
        tabIndex={-1}
        className="fixed top-9 right-0 bottom-7 w-72 bg-chrome-bg text-chrome-text border-l border-chrome-border z-50 flex flex-col shadow-2xl overflow-y-auto outline-none"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-chrome-border">
          <span id="panel-hub-title" className="text-xs font-semibold text-chrome-text uppercase tracking-widest">
            {lang === 'de' ? 'Werkzeuge & Panels' : 'Tools & Panels'}
          </span>
          <button
            onClick={() => setShowPanelHub(false)}
            aria-label={t('ui.close')}
            title={t('ui.close')}
            className="w-6 h-6 flex items-center justify-center rounded text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="flex-1 py-2">
          {groups.map((group) => (
            <div key={group.titleEn} className="mb-4">
              <div className="px-4 py-1.5 text-[10px] font-semibold text-chrome-muted uppercase tracking-widest">
                {lang === 'de' ? group.titleDe : group.titleEn}
                {locked && group.design && <span className="ml-1.5 normal-case tracking-normal font-normal">· {inDesign}</span>}
              </div>
              {group.items.map((item) => {
                const isSwitch = item.switchOn !== undefined
                const off = locked && !!group.design
                return (
                  <button
                    key={item.labelEn}
                    onClick={item.action}
                    disabled={off}
                    title={off ? readOnly : undefined}
                    role={isSwitch ? 'switch' : undefined}
                    aria-checked={isSwitch ? item.switchOn : undefined}
                    className="group w-full flex items-center gap-3 px-4 py-1.5 hover:bg-chrome-surface transition-colors text-left disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    <span className={`w-7 h-7 flex items-center justify-center rounded-md shrink-0 transition-colors ${
                      item.switchOn ? 'bg-action/25 text-chrome-text' : 'bg-chrome-deep text-chrome-secondary group-hover:text-chrome-text'
                    }`}>
                      <Icon name={item.icon} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium text-chrome-text">
                        {lang === 'de' ? item.labelDe : item.labelEn}
                      </div>
                      <div className="text-[10px] text-chrome-muted truncate">
                        {lang === 'de' ? item.descDe : item.descEn}
                      </div>
                    </div>
                    {isSwitch && <SwitchTrack on={item.switchOn!} tone="action" />}
                  </button>
                )
              })}
            </div>
          ))}

          {/* AI section */}
          <div className="border-t border-chrome-border mt-2 pt-2">
            <button
              onClick={() => { setShowChatPanel(true); setShowPanelHub(false) }}
              disabled={locked || IS_WEB_PAGE}
              title={IS_WEB_PAGE ? t('webPage.assistant') : locked ? readOnly : undefined}
              className="group w-full flex items-center gap-3 px-4 py-1.5 hover:bg-chrome-surface transition-colors text-left disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <span className="w-7 h-7 flex items-center justify-center rounded-md shrink-0 bg-ai-dim text-ai-text">
                <Icon name="ai" />
              </span>
              <div>
                <div className="text-xs font-medium text-ai-text">
                  {lang === 'de' ? 'KI-Assistent' : 'AI Assistant'}
                </div>
                <div className="text-[10px] text-chrome-muted">
                  {lang === 'de' ? 'Bauteile per Sprache generieren' : 'Generate boards by description'}
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dockedOutput, useUIStore } from '../../store/useUIStore'
import { IS_WEB_PAGE } from '../../services/webPage'
import { modelShownIn, rightColumnBesideOutput } from '../manufacturing/outputLayout'
import { FindingsPanel } from '../findings/FindingsPanel'
import { ChatPanel } from '../ai/ChatPanel'
import { FloatingPropertiesCard, useCardShown } from '../overlays/FloatingPropertiesCard'
import { CARD_FLOAT_PX, RIGHT_COLUMN_PX, cardDocks, rightColumnMode, type RightPane } from './layoutRules'
import { useRightColumn } from './rightPanes'

/** The window's width, as it changes */
function useWindowWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? Infinity : window.innerWidth))
  useEffect(() => {
    const onResize = (): void => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return width
}

/** The assistant shows in the desktop app's design workspace only (decision 0279: none on the web page) */
const useChatShown = (): boolean => useUIStore((s) => s.showChatPanel && s.workspace === 'design') && !IS_WEB_PAGE

export interface CanvasLayout {
  /** The main area (App: the canvas' column, and beside it the output docked in the manufacturing workspace): measured
   *  to keep the canvas at its minimum */
  areaRef: React.RefObject<HTMLDivElement | null>
  /** The right column: docked beside the canvas, laid over its right edge, or closed */
  column: 'docked' | 'overlay' | 'closed'
  /** An output is docked in the main area (the manufacturing workspace, decision 0328) */
  outputDocked: boolean
  /** The model is shown: always, but beside a docked output, where the person can put it away */
  modelShown: boolean
  /** The properties card is a tab of the right column */
  cardDocked: boolean
  /** The properties card floats over the canvas' bottom-right corner */
  cardFloats: boolean
  /** What the bottom bar leaves free at the canvas' right edge (px): the floating card or the column laid over it */
  reserveRight: number
}

/**
 * The docking rules (components/layout/layoutRules, decision 0287), read from the window: the right column (findings,
 * the assistant, the docked card) docks beside the canvas while the canvas keeps MIN_CANVAS_PX, else it lies over the
 * canvas' right edge; the properties card joins it as a tab in a window narrower than CARD_DOCK_BELOW_PX, and floats
 * while the column is closed.
 *
 * With an output docked in the manufacturing workspace (decision 0328) the main area holds the output's pane and the
 * model. The column then docks while the pane and the model keep their own minimums beside it (360 px for the model,
 * components/manufacturing/outputLayout), else it lies over the model's right edge; with the model put away it docks
 * beside the pane.
 */
export function useCanvasLayout(): CanvasLayout {
  const findings = useUIStore((s) => s.showFindingsPanel)
  const chat = useChatShown()
  const cardShown = useCardShown()
  const windowWidth = useWindowWidth()
  const outputDocked = useUIStore((s) => dockedOutput(s) !== null)
  const modelChoice = useUIStore((s) => s.outputModelShown)
  const modelShown = !outputDocked || modelShownIn(windowWidth, modelChoice)
  const areaRef = useRef<HTMLDivElement | null>(null)
  const [areaWidth, setAreaWidth] = useState(0)
  // the canvas' width without the column: the area's width, and the column's when it was docked as the area was measured
  const dockedNow = useRef(false)
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    const observer = new ResizeObserver(([entry]) => setAreaWidth(entry.contentRect.width))
    observer.observe(area)
    return () => observer.disconnect()
  }, [])
  const open = findings || chat
  const space = areaWidth + (dockedNow.current ? RIGHT_COLUMN_PX : 0)
  const column = !open ? 'closed' : areaWidth === 0 ? 'docked' : outputDocked ? rightColumnBesideOutput(space, modelShown) : rightColumnMode(space)
  dockedNow.current = column === 'docked'
  const cardDocked = cardShown && cardDocks(windowWidth, column)
  const cardFloats = cardShown && !cardDocked
  return { areaRef, column, outputDocked, modelShown, cardDocked, cardFloats, reserveRight: cardFloats ? CARD_FLOAT_PX : column === 'overlay' ? RIGHT_COLUMN_PX : 0 }
}

/**
 * The right column (decision 0287): the list of findings, the assistant and, in a narrow window, the properties card,
 * one at a time with a tab each when more than one is open, so none covers another. Docked beside the canvas, or laid
 * over the canvas' right edge when the canvas would keep less than its minimum. A pane the person opens comes forward;
 * a part chosen on the model brings the card forward, one chosen in the list of findings leaves the findings in front.
 */
export function RightColumn({ overlay, cardDocked }: { overlay: boolean; cardDocked: boolean }) {
  const { t } = useTranslation()
  const findings = useUIStore((s) => s.showFindingsPanel)
  const chat = useChatShown()
  const selected = useUIStore((s) => s.selectedBoardIds)
  const open: RightPane[] = [...(cardDocked ? ['card' as const] : []), ...(findings ? ['findings' as const] : []), ...(chat ? ['chat' as const] : [])]
  const key = open.join()
  const front = useRightColumn((s) => s.front)
  const update = useRightColumn((s) => s.update)
  const show = useRightColumn((s) => s.show)
  const lastSelection = useRef(selected)
  useLayoutEffect(() => {
    const before = lastSelection.current
    lastSelection.current = selected
    const chosen = selected.length > 0 && selected.join() !== before.join()
    // a part chosen in the list of findings (its row has the focus) keeps the findings in front
    const inList = !!document.activeElement?.closest('[data-testid="findings-panel"]')
    update(open, chosen && !inList)
  }, [key, selected]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = front && open.includes(front) ? front : open[0]
  const label = (p: RightPane): string => p === 'card' ? t('layout.column.card', { count: selected.length }) : p === 'findings' ? t('findings.title') : t('ai.title')
  const pane = (p: RightPane): string => `flex-1 min-h-0 flex-col ${shown === p ? 'flex' : 'hidden'}`
  return (
    <div
      data-testid="right-column"
      data-mode={overlay ? 'overlay' : 'docked'}
      data-front={shown}
      className={`${overlay ? 'absolute top-0 right-0 bottom-0 z-drawer shadow-2xl' : 'shrink-0'} min-h-0 flex flex-col border-l border-chrome-border bg-chrome-bg`}
      style={{ width: RIGHT_COLUMN_PX }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {open.length > 1 && (
        <div role="tablist" aria-label={t('layout.column.label')} className="flex shrink-0 border-b border-chrome-border bg-chrome-deep">
          {open.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={shown === p}
              data-testid={`right-column-tab-${p}`}
              onClick={() => show(p)}
              className={`flex-1 min-w-0 truncate h-8 px-2 text-[11px] font-medium border-b-2 transition-colors ${shown === p
                ? 'border-action text-chrome-text' : 'border-transparent text-chrome-muted hover:text-chrome-text hover:bg-chrome-surface'}`}
            >
              {label(p)}
            </button>
          ))}
        </div>
      )}
      {cardDocked && <div className={pane('card')} role={open.length > 1 ? 'tabpanel' : undefined}><FloatingPropertiesCard docked /></div>}
      {findings && <div className={pane('findings')} role={open.length > 1 ? 'tabpanel' : undefined}><FindingsPanel /></div>}
      {chat && <div className={pane('chat')} role={open.length > 1 ? 'tabpanel' : undefined}><ChatPanel /></div>}
    </div>
  )
}

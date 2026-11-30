import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { dockedOutput, useUIStore } from '../../store/useUIStore'
import { SaveToast } from '../layout/StatusBar'
import { OUTPUT_DIVIDER_PX, maxOutputWidth, minOutputWidth, modelShownIn, outputShareAt, outputWidthStyle } from './outputLayout'

/*
 * Where an output docks in the manufacturing workspace (decision 0328): a pane between the workspace's column and the
 * model, with a divider one can drag. App lays this out; the open output's panel renders into the pane through its
 * frame (OutputFrame), wherever in the tree the panel itself is mounted. With no output open there is no pane and the
 * model fills the main area.
 */

/** The pane's element, for the frame's portal */
export const useOutputSlot = create<{ slot: HTMLElement | null; setSlot: (slot: HTMLElement | null) => void }>((set) => ({
  slot: null,
  setSlot: (slot) => set({ slot })
}))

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

/** An output is docked (the manufacturing workspace shows one) */
export const useOutputDocked = (): boolean => useUIStore((s) => dockedOutput(s) !== null)

/** The model is shown beside the docked output: the person's choice, else by the window's width (outputLayout modelShownIn) */
export function useOutputModelShown(): boolean {
  const choice = useUIStore((s) => s.outputModelShown)
  const windowWidth = useWindowWidth()
  return modelShownIn(windowWidth, choice)
}

/**
 * After the model's canvas changed its width because an output docked, left, or the divider moved, the model is framed
 * again (decision 0288 fits the model to the canvas it has). The canvas takes its new size a moment after the layout:
 * framing waits until every canvas is as wide as its place, then asks for the fit every view answers. A hidden model
 * has no canvas to frame; it is framed when it is shown again.
 */
function useRefit(key: string, canvasShown: boolean): void {
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!canvasShown) return
    let tries = 0
    let timer = 0
    const settled = (): boolean => {
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>('[data-canvas-area] canvas')]
      return canvases.length > 0 && canvases.every((c) => {
        const place = c.parentElement?.getBoundingClientRect().width ?? 0
        return place > 0 && Math.abs(c.getBoundingClientRect().width - place) <= 1
      })
    }
    const wait = (): void => {
      if (!settled() && ++tries < 40) { timer = window.setTimeout(wait, 50); return }
      // the views read their new size in their next render
      timer = window.setTimeout(() => { if (settled()) useUIStore.getState().triggerFitView() }, 80)
    }
    timer = window.setTimeout(wait, 30)
    return () => window.clearTimeout(timer)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * The pane of the docked output and its divider. Rendered by App between the manufacturing column and the model, inside
 * the area the two share; with the model hidden the pane takes the whole area. Its width is the remembered share of the
 * area within the bounds of outputLayout, written as CSS so the pane follows the window without a measurement.
 */
export function OutputDock({ modelShown }: { modelShown: boolean }) {
  const { t } = useTranslation()
  const docked = useOutputDocked()
  const share = useUIStore((s) => s.outputShare)
  const setSlot = useOutputSlot((s) => s.setSlot)
  const pane = useRef<HTMLDivElement | null>(null)
  // one function for the element's life: a new one each render would take the pane away and give it back
  const paneRef = useCallback((el: HTMLDivElement | null) => { pane.current = el; setSlot(el) }, [setSlot])
  const [dragging, setDragging] = useState(false)
  // the share the framing follows: the remembered one, not every step of a drag
  const settledShare = useRef(share)
  if (!dragging) settledShare.current = share
  const beside = docked && modelShown
  useRefit(`${docked}|${beside}|${beside ? settledShare.current : ''}`, !docked || modelShown)

  if (!docked) return null

  const area = (): number => pane.current?.parentElement?.getBoundingClientRect().width ?? 0
  const width = (): number => pane.current?.getBoundingClientRect().width ?? 0
  const setWidth = (px: number, remember: boolean): void => {
    const next = outputShareAt(px, area())
    if (next !== null) useUIStore.getState().setOutputShare(next, remember)
  }
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!dragging || !pane.current) return
    setWidth(e.clientX - pane.current.getBoundingClientRect().left, false)
  }
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (!dragging) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setDragging(false)
    // what the drag left is remembered
    useUIStore.getState().setOutputShare(useUIStore.getState().outputShare, true)
  }
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = e.shiftKey ? 64 : 16
    const to = e.key === 'ArrowLeft' ? width() - step : e.key === 'ArrowRight' ? width() + step
      : e.key === 'Home' ? minOutputWidth(area()) : e.key === 'End' ? maxOutputWidth(area()) : null
    if (to === null) return
    // the divider's own keys: they never nudge the model's selection
    e.preventDefault()
    e.stopPropagation()
    setWidth(to, true)
  }

  return (
    <>
      <div
        ref={paneRef}
        data-testid="output-dock"
        className={`relative flex min-h-0 flex-col ${modelShown ? 'shrink-0' : 'min-w-0 flex-1'}`}
        style={modelShown ? outputWidthStyle(share) : undefined}
        onPointerDown={(e) => e.stopPropagation()}
      />
      {/* with the model hidden its canvas is gone, and with it the place of the messages: they show over the pane,
          below its header */}
      {!modelShown && <div className="pointer-events-none absolute inset-x-0 top-10 h-0" data-testid="output-messages"><SaveToast /></div>}
      {modelShown && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('manufacturing.divider')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          tabIndex={0}
          title={t('manufacturing.divider')}
          data-testid="output-divider"
          data-dragging={dragging || undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
          style={{ width: OUTPUT_DIVIDER_PX }}
          className={`shrink-0 cursor-col-resize touch-none select-none border-x border-chrome-border outline-none transition-colors hover:bg-action/60 focus-visible:bg-action ${dragging ? 'bg-action' : 'bg-chrome-deep'}`}
        />
      )}
    </>
  )
}

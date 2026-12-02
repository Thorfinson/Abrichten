import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { useTexts } from '../../hooks/useTexts'
import { partRefs } from '../../utils/partRef'
import { isDragActive } from '../../utils/transformLock'
import { SEVERITY_STATE, findingValueText, findingsOf } from '../../utils/findings'
import { needsAttention } from '../../utils/findingStates'
import { STATE_CLASSES } from '../../utils/stateColors'
import { HTML_Z_RANGE } from '../canvasTheme'
import { useFindings } from './useFindings'

/** How long the pointer rests on a part before its findings are shown, ms */
export const HOVER_MS = 350
/** How many findings of a part are said beside it; the rest is counted */
export const HOVER_MAX = 3

/**
 * The findings of a part beside it in the 3D view, with the number each is about (decision 0216): while the list of
 * findings is open and the pointer rests on a part, what still asks for attention there — the utilisation, the depth
 * of an overlap, the pieces out of reach — worst first. It reads the one list (utils/findings) and adds nothing; it
 * takes no pointer event, shows nothing during a drag, and goes when the pointer moves on. The part under the pointer
 * is the one the view shows there: the meshes of the parts (named by their id), as far as they are visible.
 */
export function FindingHover3D() {
  const show = useUIStore((s) => s.showFindingsPanel)
  return show ? <Hover /> : null
}

function Hover() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language === 'en' ? 'en' : 'de'
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const project = useProjectStore((s) => s.project)
  const tx = useTexts()
  const list = useFindings()
  const [hit, setHit] = useState<{ id: string; at: [number, number, number] } | null>(null)
  const boards = useMemo(() => new Map(project.assemblies.flatMap((a) => a.boards).map((b) => [b.id, b])), [project.assemblies])

  useEffect(() => {
    const el = gl.domElement
    const raycaster = new THREE.Raycaster()
    let timer: ReturnType<typeof setTimeout> | undefined
    const clear = (): void => { clearTimeout(timer); setHit((h) => (h ? null : h)) }
    // drawn at all: the three.js object and everything above it (the scene's own flag, not an assembly's tick)
    const drawn = ({ visible }: THREE.Object3D): boolean => visible
    const seen = (o: THREE.Object3D | null): boolean => { for (let x = o; x; x = x.parent) if (!drawn(x)) return false; return true }
    const onMove = (e: PointerEvent): void => {
      clear()
      if (e.buttons !== 0 || isDragActive()) return
      const { clientX, clientY } = e
      timer = setTimeout(() => {
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), camera)
        const first = raycaster.intersectObjects(scene.children, true).find((i) => (i.object as THREE.Mesh).isMesh && boards.has(i.object.name) && seen(i.object))
        setHit(first ? { id: first.object.name, at: [first.point.x, first.point.y, first.point.z] } : null)
      }, HOVER_MS)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', clear)
    el.addEventListener('pointerdown', clear)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', clear)
      el.removeEventListener('pointerdown', clear)
    }
  }, [gl, camera, scene, boards])

  const board = hit ? boards.get(hit.id) : undefined
  if (!hit || !board || !list) return null
  const mine = findingsOf(list.findings, hit.id).filter(needsAttention)
  if (!mine.length) return null
  const words = { t: (k: string, v?: Record<string, unknown>) => t(k, v ?? {}), lang, unit: project.displayUnit } as const
  return (
    <Html position={hit.at} zIndexRange={HTML_Z_RANGE} style={{ pointerEvents: 'none' }}>
      <div data-testid="finding-hover" data-part={hit.id}
        className="ml-3 mt-3 w-64 rounded border border-chrome-border bg-chrome-bg/95 px-2 py-1.5 text-meta text-chrome-text shadow-lg">
        {/* the part as its chip names it, in the window's language: plain text, with its tag and "†" where it has them */}
        <div className="font-semibold truncate">{partRefs(project.assemblies, tx).get(board.id)?.title ?? board.id}</div>
        <ul className="mt-0.5 space-y-0.5">
          {mine.slice(0, HOVER_MAX).map((f) => {
            const c = STATE_CLASSES[SEVERITY_STATE[f.severity]]
            const value = findingValueText(f, words)
            return (
              <li key={f.key} className="flex items-start gap-1.5" data-kind={f.kind} data-severity={f.severity}>
                <span aria-hidden="true" className={`mt-1 w-1.5 h-1.5 shrink-0 rounded-full ${c.dot}`} />
                <span className="min-w-0">
                  <span className={`block ${c.soft}`}>
                    {t(`findings.severity.${f.severity}`)} · {t(`findings.kind.${f.kind}`)}
                    {value ? <span className="font-mono tabular-nums text-chrome-text" data-testid="finding-hover-value"> · {value}</span> : null}
                    {f.certainty === 'unsure' ? <span className="text-chrome-muted"> · {t('findings.certainty.unsure')}</span> : null}
                  </span>
                  <span className="block text-chrome-secondary break-words">{f.text}</span>
                </span>
              </li>
            )
          })}
        </ul>
        {mine.length > HOVER_MAX && <div className="mt-0.5 text-chrome-muted">{t('findings.hover.more', { count: mine.length - HOVER_MAX })}</div>}
      </div>
    </Html>
  )
}

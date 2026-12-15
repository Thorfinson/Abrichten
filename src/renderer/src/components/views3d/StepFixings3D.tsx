import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useUIStore } from '../../store/useUIStore'
import { buildOffset, motionProgress, startsMotion, type MotionPart, type StepMotion } from '../../utils/stepMotion'
import { BODY_SLIDE_MM, bodyProgress, driveProgress, fixingPlay, headAt, SCREW_TURNS, type Fixing, type FixingBody, type FixingPlay } from '../../utils/stepFixings'
import { CANVAS } from '../canvasTheme'

/** The shapes of a fixing, made once and scaled: a shank, a head, and the slot that shows a screw turning */
const ROD = new THREE.CylinderGeometry(1, 1, 1, 12)
const SLOT = new THREE.BoxGeometry(1, 1, 1)
/** Drawn over the model, so a fixing shows inside its part, how deep it goes and into which part (as the joint light
 *  of a step's count is drawn, views3d/StepPicture3D); in the workspace's hue, never a state's colour */
const look = (color: string, opacity: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity })
const BODY = look(CANVAS.wsAssembly, 0.95)
const BODY_DIM = look(CANVAS.wsAssembly, 0.22)
const MARK = look('#500724', 0.95)
const MARK_DIM = look('#500724', 0.22)
const NO_RAY = (): void => {}
const UP = new THREE.Vector3(0, 1, 0)
/** An angle or plate as the bracket bodies are drawn (components/views3d/FastenerBodies3D): one box made once, scaled */
const BOX = new THREE.BoxGeometry(1, 1, 1)
const METAL = new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.6, roughness: 0.35 })

/** One angle or plate in its place; the group moves it in */
function BracketBody({ b, outer }: { b: FixingBody; outer: (g: THREE.Group | null) => void }) {
  return (
    <group ref={outer} name="step-bracket" userData={{ jointId: b.jointId, fastenerId: b.fastenerId }}>
      {b.boxes.map((box, i) => <mesh key={i} geometry={BOX} material={METAL} position={box.centre} scale={box.size} raycast={NO_RAY} />)}
    </group>
  )
}

/** A running play: what is driven in place, and — of the whole step, not of one line — what was driven on the bench
 *  (null: nothing is) and how the parts it sits on move in */
interface Running { t0: number; play: FixingPlay; bench: FixingPlay | null; parts: ReadonlyMap<string, MotionPart> | null }

/** Where what was put on on the bench stands at `elapsed`: out by what its part is still out */
function rideAt(parts: ReadonlyMap<string, MotionPart> | null, id: string, elapsed: number): [number, number, number] {
  const p = parts?.get(id)
  const [bx, by, bz] = p?.build ? buildOffset(p.build, elapsed).out : [0, 0, 0]
  if (!p?.from) return [bx, by, bz]
  const out = 1 - motionProgress(p.delay, elapsed)
  return [p.from[0] * out + bx, p.from[1] * out + by, p.from[2] * out + bz]
}
/** Whether the part it sits on is there yet: a part of a bench piece comes at its turn (decision 0464) */
const partThere = (parts: ReadonlyMap<string, MotionPart> | null, id: string, elapsed: number): boolean => elapsed > (parts?.get(id)?.build?.delay ?? -1)

/** One fixing in its place: its head on the face it goes in through, its shank along `into`; the inner group turns */
function FixingBody({ f, dim, outer, inner }: { f: Fixing; dim: boolean; outer: (g: THREE.Group | null) => void; inner: (g: THREE.Group | null) => void }) {
  // local +y points out of the part, so the shank lies along −y from the head
  const turn = useMemo(() => new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(-f.into[0], -f.into[1], -f.into[2])), [f.into])
  const r = f.diameter / 2
  const nail = f.type === 'nail'
  const headR = nail ? f.diameter * 1.1 : f.diameter
  const headH = Math.max(0.8, f.diameter * 0.45)
  return (
    <group ref={outer} position={f.head} quaternion={turn} name="step-fixing" userData={{ jointId: f.jointId, fastenerId: f.fastenerId, type: f.type, line: f.line }}>
      <group ref={inner}>
        <mesh geometry={ROD} material={dim ? BODY_DIM : BODY} position={[0, -f.length / 2, 0]} scale={[r, f.length, r]} renderOrder={1001} raycast={NO_RAY} />
        <mesh geometry={ROD} material={dim ? BODY_DIM : BODY} position={[0, headH / 2, 0]} scale={[headR, headH, headR]} renderOrder={1001} raycast={NO_RAY} />
        {!nail && <mesh geometry={SLOT} material={dim ? MARK_DIM : MARK} position={[0, headH + 0.05, 0]} scale={[headR * 1.6, 0.1, Math.max(0.4, f.diameter * 0.22)]} renderOrder={1002} raycast={NO_RAY} />}
      </group>
    </group>
  )
}

/**
 * The fixings of the shown step where they go (decision 0454): each screw and nail at the place the drilling list gives
 * it, drawn over the model in the workspace's hue (utils/stepFixings). When the step's parts move in (decision 0351)
 * the fixings follow them: once the last part is in place, the step's angles and plates come onto their parts out of
 * their corners, then the screws turn in and the nails are driven, one after the other in the order of the step's
 * list, the whole within a few seconds. In a step built on the bench (decision 0457) the pieces stand out first while
 * their own angles come on and their own screws are driven, then they move in with them. The hand move of a line of fasteners (level 3)
 * shows that line: its fixings lit, the others faint, and its fixings go in once more where the motion is on.
 *
 * Visual only, as the motion of the parts: nothing is picked through it, no state is written per frame, a pointer press
 * or a key ends it with every fixing in its place, and no printed or drawn picture reads it. While it plays the canvas
 * says so (data-step-fixing="running").
 */
interface StepFixingsProps {
  index: number
  fixings: readonly Fixing[]
  /** the step's angles and plates (utils/stepFixings stepBodies) */
  bodies: readonly FixingBody[]
  /** what is done on the bench before the pieces go in (utils/stepFixings fixingPlay); null: nothing is */
  bench: FixingPlay | null
  /** how the step's parts move in: the fixings in place start when they are in */
  motion: StepMotion
  /** whether the ways of the model as it is are worked out: until then nothing plays */
  known: boolean
  focusLine: number | null
}

export function StepFixings3D({ index, fixings, bodies, bench, motion, known, focusLine }: StepFixingsProps) {
  const gl = useThree((s) => s.gl)
  const on = useUIStore((s) => s.showStepMotion)
  const replay = useUIStore((s) => s.stepReplay)
  const outers = useRef<(THREE.Group | null)[]>([])
  const inners = useRef<(THREE.Group | null)[]>([])
  const brackets = useRef<(THREE.Group | null)[]>([])
  const running = useRef<Running | null>(null)
  const live = useRef({ fixings, bodies, bench, motion, on })
  live.current = { fixings, bodies, bench, motion, on }
  const before = useRef<{ index: number; replay: number; asked: boolean } | null>(null)

  /** Every fixing in its place, as the model has it */
  const settle = useCallback((): void => {
    live.current.fixings.forEach((f, i) => {
      const o = outers.current[i], n = inners.current[i]
      if (o) { o.visible = true; o.position.set(f.head[0], f.head[1], f.head[2]) }
      if (n) n.rotation.y = 0
    })
    brackets.current.forEach((g) => { if (g) { g.visible = true; g.position.set(0, 0, 0) } })
  }, [])
  const finish = useCallback((): void => {
    if (!running.current) return
    running.current = null
    settle()
    delete gl.domElement.dataset.stepFixing
  }, [gl, settle])
  const start = useCallback((only: number | null): void => {
    const { fixings, bodies, bench, motion } = live.current
    const whole = only === null
    const play = fixingPlay(fixings, whole ? motion.total : 0, only, bodies.filter((b) => b.bench === null).length)
    // what comes in with its part follows it, also where nothing is driven in place
    const rides = whole && motion.total > 0 && (fixings.some((f) => f.bench !== null) || bodies.some((b) => b.bench !== null))
    if (play.total <= 0 && !rides) return
    const parts = rides ? new Map(motion.parts.map((p) => [p.id, p])) : null
    running.current = { t0: performance.now(), play: { ...play, total: Math.max(play.total, rides ? motion.total : 0) }, bench: whole ? bench : null, parts }
    gl.domElement.dataset.stepFixing = 'running'
  }, [gl])

  // what the fixings were made from changes, or the view goes: everything in place
  useLayoutEffect(() => finish, [fixings, bodies, finish])
  // the step's play: after its parts, as their motion plays (forward from a step shown before, or the replay button)
  useLayoutEffect(() => {
    const was = before.current
    finish()
    // asked for while the ways are not known: kept as long as this step is shown, and played once they are (decision 0465)
    const asked = was !== null && (replay !== was.replay || (live.current.on && startsMotion(was.index, index)) || (was.asked && was.index === index))
    before.current = { index, replay, asked: asked && !known }
    if (asked && known) start(null)
  }, [index, replay, known, finish, start])
  // the hand move of a line: that line goes in once more, where the motion is on (leaving it stops nothing: another
  // step shown at the same time plays its own)
  useLayoutEffect(() => {
    if (focusLine === null) return
    finish()
    if (live.current.on) start(focusLine)
  }, [focusLine, finish, start])
  // a pointer press or a key ends it at once, before anything else hears of the press
  useEffect(() => {
    const end = (): void => finish()
    window.addEventListener('pointerdown', end, true)
    window.addEventListener('keydown', end, true)
    return () => {
      window.removeEventListener('pointerdown', end, true)
      window.removeEventListener('keydown', end, true)
    }
  }, [finish])

  useFrame(() => {
    const r = running.current
    if (!r) return
    const elapsed = performance.now() - r.t0
    if (elapsed >= r.play.total) { finish(); return }
    live.current.fixings.forEach((f, i) => {
      const o = outers.current[i], n = inners.current[i]
      if (!o) return
      const riding = f.bench !== null && r.parts !== null
      const delay = riding ? r.bench?.delay[i] ?? null : r.play.delay[i] ?? null
      if (delay === null && !riding) return
      // waiting for its turn: not there yet; one driven before the step (a glued piece) comes in with its part, already in
      o.visible = delay === null ? partThere(r.parts, f.bench!, elapsed) : elapsed >= delay
      const k = delay === null ? 1 : driveProgress(f.type, delay, elapsed)
      const [x, y, z] = headAt(f, k)
      const [dx, dy, dz] = riding ? rideAt(r.parts, f.bench!, elapsed) : [0, 0, 0]
      o.position.set(x + dx, y + dy, z + dz)
      if (n && f.type !== 'nail') n.rotation.y = -k * SCREW_TURNS * Math.PI * 2
    })
    live.current.bodies.forEach((b, i) => {
      const g = brackets.current[i]
      if (!g) return
      const riding = b.bench !== null && r.parts !== null
      const start = riding ? r.bench?.bodies ?? null : b.bench === null ? r.play.bodies : null
      if (start === null && !riding) return
      const out = start === null ? 0 : BODY_SLIDE_MM * (1 - bodyProgress(start, elapsed))
      const [dx, dy, dz] = riding ? rideAt(r.parts, b.bench!, elapsed) : [0, 0, 0]
      g.visible = start === null ? partThere(r.parts, b.bench!, elapsed) : elapsed >= start
      g.position.set(dx - b.into[0] * out, dy - b.into[1] * out, dz - b.into[2] * out)
    })
  })

  return (
    <>
      {bodies.map((b, i) => <BracketBody key={`${b.jointId}|${b.fastenerId}|${i}`} b={b} outer={(g) => { brackets.current[i] = g }} />)}
      {fixings.map((f, i) => (
        <FixingBody key={`${f.jointId}|${f.fastenerId}|${i}`} f={f} dim={focusLine !== null && f.line !== focusLine}
          outer={(g) => { outers.current[i] = g }} inner={(g) => { inners.current[i] = g }} />
      ))}
    </>
  )
}

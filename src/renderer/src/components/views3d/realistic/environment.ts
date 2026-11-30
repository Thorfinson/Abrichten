import * as THREE from 'three'
import type { LightRig } from './lightRigs'

/**
 * The light from all round (spec 12, part 3), made in code: a sky that is brightest where the main light stands, a
 * paler horizon and the floor's bounce from below, as a small scene that three.js turns into the surrounding light of
 * every material. No picture of a sky is loaded, so the page still fetches nothing.
 */
export function buildEnvironment(gl: THREE.WebGLRenderer, rig: LightRig): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene()
  const zenith = new THREE.Color(rig.sky.zenith), horizon = new THREE.Color(rig.sky.horizon), ground = new THREE.Color(rig.sky.ground)
  const sun = new THREE.Color(rig.sun.color)
  const toSun = new THREE.Vector3(...rig.from).normalize()

  // a dome whose colour follows the height: floor, horizon, sky — and a wide, soft glow round the main light
  const dome = new THREE.SphereGeometry(50, 48, 24)
  const p = dome.getAttribute('position')
  const colours = new Float32Array(p.count * 3)
  const dir = new THREE.Vector3(), c = new THREE.Color()
  for (let i = 0; i < p.count; i++) {
    dir.fromBufferAttribute(p as THREE.BufferAttribute, i).normalize()
    if (dir.y >= 0) c.copy(horizon).lerp(zenith, Math.pow(dir.y, 0.6))
    else c.copy(horizon).lerp(ground, Math.min(1, -dir.y * 4))
    const glow = Math.pow(Math.max(0, dir.dot(toSun)), 6)
    c.r += sun.r * glow * 1.6; c.g += sun.g * glow * 1.6; c.b += sun.b * glow * 1.6
    colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  const skin = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })
  scene.add(new THREE.Mesh(dome, skin))

  const pmrem = new THREE.PMREMGenerator(gl)
  const target = pmrem.fromScene(scene, 0.03)
  pmrem.dispose()
  dome.dispose()
  skin.dispose()
  return target
}

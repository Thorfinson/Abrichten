import * as THREE from 'three'
import { patternKey, surfaceKey, type Surface } from '../../../utils/realisticLooks'
import { patternPicture } from './patterns'

/**
 * The three.js materials of the realistic look's surfaces (utils/realisticLooks Surface): one per surface that looks
 * different, shared by every part that shows it, with the pattern's picture (patterns.ts) as its colour. A pattern
 * coordinate is in millimetres (partGeometry.ts), so a picture repeats at its real size on every part.
 * Kept while the realistic look is shown, let go when it is left (disposeSurfaces).
 */
const pictures = new Map<string, THREE.DataTexture>()
const materials = new Map<string, THREE.Material>()
let sharpness = 1

/** How sharp a pattern stays at a flat angle: the renderer's most (set once the renderer is known) */
export function setSharpness(anisotropy: number): void { sharpness = Math.max(1, anisotropy) }

function pictureOf(s: Surface): THREE.DataTexture {
  const key = patternKey(s)
  let tex = pictures.get(key)
  if (!tex) {
    const pic = patternPicture(s)
    tex = new THREE.DataTexture(pic.data, pic.width, pic.height, THREE.RGBAFormat, THREE.UnsignedByteType)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = sharpness
    // the coordinate is in mm: one repeat covers the picture's real size
    tex.repeat.set(1 / pic.mmU, 1 / pic.mmV)
    tex.needsUpdate = true
    pictures.set(key, tex)
  }
  return tex
}

export function materialOf(s: Surface): THREE.Material {
  const key = surfaceKey(s)
  let m = materials.get(key)
  if (!m) {
    const common = {
      map: pictureOf(s),
      color: new THREE.Color().setRGB(s.tint[0], s.tint[1], s.tint[2]),
      roughness: s.roughness,
      metalness: s.metalness,
      // a see-through pane: drawn after the rest, and it hides nothing behind it
      ...(s.opacity < 1 ? { transparent: true, opacity: s.opacity, depthWrite: false, envMapIntensity: 1.5 } : {})
    }
    m = s.coat > 0
      ? new THREE.MeshPhysicalMaterial({ ...common, clearcoat: s.coat, clearcoatRoughness: 0.18 })
      : new THREE.MeshStandardMaterial(common)
    m.name = `look:${s.look ?? 'none'}:${s.pattern}`
    m.userData = { look: s.look, pattern: s.pattern, color: s.color }
    materials.set(key, m)
  }
  return m
}

/** A plain matt or satin surface in one colour, without a pattern: the room's walls and floor, a socket */
export function plainMaterial(color: string, roughness: number, metalness = 0): THREE.Material {
  const key = `plain|${color}|${roughness}|${metalness}`
  let m = materials.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness })
    m.name = `room:${color}`
    materials.set(key, m)
  }
  return m
}

export function disposeSurfaces(): void {
  for (const m of materials.values()) m.dispose()
  for (const t of pictures.values()) t.dispose()
  materials.clear()
  pictures.clear()
}

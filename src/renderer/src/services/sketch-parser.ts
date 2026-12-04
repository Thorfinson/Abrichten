import type { Material } from '../types/furniture'
import { getMaterialById, materials } from '../data/materials'
import { boardProblem, cleanName } from '../utils/validateProject'

/*
 * A board as a model sends it, read for a proposal (spec 11 part 2, decision 0359). Until then a model wrote boards as
 * a JSON block in its answer, which this file parsed and the conversation added to the project; now a new piece is a
 * proposal like any other change (assistant/propose.ts), and what is left here is the check of one board before the
 * store is asked: its numbers, its sizes, its material. The store takes a board as it is given, so a board a model
 * made up has to be held to what a part may be before it is tried — nothing the file could not hold again reaches it.
 *
 * What it does, and no more, so that a board given whole and right comes out as it went in (the same fields in the
 * same order: a proposal then writes what a script writes for the same action):
 *  - a size, a place or a turn given as text ("600", "60 cm", "0.6 m", "90°") becomes its number; anything else is
 *    refused with the field's name;
 *  - a place or a turn given flat, as the old JSON block had them (positionX …, rotationY …), becomes position and
 *    rotation; a place that is missing is refused, a turn that is missing is none;
 *  - the material: an id the app or the project knows is taken; a word that names one ("Multiplex Birke", "oak")
 *    becomes that id; a word that names none, or no material at all, is refused with the word (E32: before, such a
 *    board was given chipboard and a note — a proposal is refused instead, so the assistant asks or corrects);
 *  - a size outside what a model may propose (SIZE_RANGE) or what a file may hold is refused, never cut to the
 *    nearest allowed size;
 *  - a board without a colour gets its material's; a name that is none is left empty, and the store names the part by
 *    the word a file's loading fills in, in both languages where the project states the language of its texts.
 */

const SIZES = ['width', 'height', 'depth'] as const
const AXES = ['x', 'y', 'z'] as const
const FLAT = { position: ['positionX', 'positionY', 'positionZ'], rotation: ['rotationX', 'rotationY', 'rotationZ'] } as const

const MM_PER_UNIT: Record<string, number> = { mm: 1, cm: 10, m: 1000 }

/**
 * A model value as a finite number: 600, "600", "600mm", "60 cm", "0.6 m" (a turn: "90", "90°"). Anything else,
 * Infinity included, is null.
 */
function toNumber(v: unknown, turn: boolean): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const m = (turn ? /^\s*(-?\d+(?:\.\d+)?)\s*(°|deg)?\s*$/i : /^\s*(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?\s*$/i).exec(v)
  if (!m) return null
  return parseFloat(m[1]) * (turn ? 1 : MM_PER_UNIT[(m[2] ?? 'mm').toLowerCase()])
}

const said = (v: unknown): string => (typeof v === 'string' ? JSON.stringify(v) : String(v))
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Sizes a model may propose, in mm; a board outside is refused with the reason */
export const SIZE_RANGE = { width: [10, 10000], height: [10, 10000], depth: [3, 10000] } as const

/**
 * The board a model sent, as the store takes it; throws an Error whose message says what is wrong, with `path` in
 * front ('boards[2] "Seite": width "breit" is not a number'). `customMaterials`: the project's own materials, which a
 * word may name too (E32).
 */
export function boardOfModel(raw: unknown, path: string, customMaterials: readonly Material[] = []): Record<string, unknown> {
  if (!isObj(raw)) throw new Error(`${path} is not an object`)
  const label = typeof raw.name === 'string' && raw.name.trim() ? `${path} "${cleanName(raw.name, '?')}"` : path
  const fail = (why: string): never => { throw new Error(`${label}: ${why}`) }
  const out: Record<string, unknown> = { ...raw }

  for (const field of SIZES) {
    if (raw[field] === undefined || raw[field] === null) fail(`${field} is missing`)
    const n = toNumber(raw[field], false)
    if (n === null) fail(`${field} ${said(raw[field])} is not a number`)
    out[field] = n
  }
  // a place and a turn: as { x, y, z }, or flat as the old JSON block had them
  for (const key of ['position', 'rotation'] as const) {
    const turn = key === 'rotation'
    const given = raw[key]
    const flat = FLAT[key].some((f) => raw[f] !== undefined)
    if (given === undefined && !flat) {
      if (!turn) fail('position is missing')
      out.rotation = { x: 0, y: 0, z: 0 }
      continue
    }
    if (given !== undefined && !isObj(given)) fail(`${key} ${said(given)} is not { x, y, z }`)
    const vec: Record<string, number> = {}
    AXES.forEach((axis, i) => {
      const v = isObj(given) ? given[axis] : raw[FLAT[key][i]]
      const n = v === undefined || v === null ? 0 : toNumber(v, turn)
      if (n === null) fail(`${isObj(given) ? `${key}.${axis}` : FLAT[key][i]} ${said(v)} is not a number`)
      vec[axis] = n as number
    })
    for (const f of FLAT[key]) delete out[f]
    // a place given whole and in numbers stays the object it was, with whatever else it holds
    out[key] = isObj(given) && AXES.every((a) => given[a] === vec[a]) ? given : vec
  }

  // the material: an id that is known, or a word that names one; never a guess
  const word = [raw.materialId, raw.material].find((v): v is string => typeof v === 'string' && v.trim() !== '')?.trim()
  if (!word) fail('materialId is missing')
  const all = [...customMaterials]
  const id = getMaterialById(word!, all) ? word! : findMaterialId(word!, customMaterials)
  const material = id ? getMaterialById(id, all) : undefined
  if (!id || !material) fail(`material ${said(word)} names no material the app or the project knows`)
  delete out.material
  out.materialId = id
  if (typeof raw.color !== 'string' || !raw.color) out.color = material!.color
  // a name as one line; none: the store names the part by the word loading fills in, in both languages (E90)
  if (typeof raw.name !== 'string' || raw.name !== cleanName(raw.name, '')) out.name = cleanName(raw.name, '')

  // a size outside what a model may propose is a reason to refuse the board: it is not cut to the nearest allowed
  // size (a 12 m part became 10 m, a 2 mm part 3 mm, without a word)
  for (const [field, [min, max]] of Object.entries(SIZE_RANGE) as [keyof typeof SIZE_RANGE, readonly [number, number]][]) {
    const v = out[field] as number
    if (v < min || v > max) fail(`${field} ${v} mm is outside ${min}–${max} mm`)
  }
  // and what a file may hold of a part (utils/validateProject): its sizes and its place within the bounds
  const problem = boardProblem(out, path)
  if (problem) fail(problem.replace(`${path}.`, ''))
  return out
}

/**
 * The material a model's word names: a catalogue material or one of the project's own (E32). The longest matching
 * word wins, so "Multiplex Birke" and "birch plywood" are plywood, not solid birch, and "Eiche furniert" is the
 * veneered panel (before, the first word in the list won). Words are the synonyms below and every catalogue and
 * project material's id and names; a project material's own name wins over a catalogue word of the same length.
 * Nothing matching: null (the board is refused with the word, boardOfModel above).
 */
export function findMaterialId(input: string, customMaterials: readonly Material[] = []): string | null {
  const lower = input.toLowerCase()
  const words = new Map<string, string>(Object.entries(MATERIAL_WORDS))
  for (const m of materials) for (const w of [m.id, m.name, m.nameEn]) if (w) words.set(w.toLowerCase(), m.id)
  for (const m of customMaterials) for (const w of [m.id, m.name, m.nameEn]) if (w) words.set(w.toLowerCase(), m.id)
  let best: string | null = null, length = 0
  for (const [word, id] of words) {
    if (word.length > length && lower.includes(word)) { best = id; length = word.length }
  }
  return best
}

const MATERIAL_WORDS: Record<string, string> = {
  spanplatte: 'spanplatte',
  chipboard: 'spanplatte',
  mdf: 'mdf',
  buche: 'buche',
  beech: 'buche',
  eiche: 'eiche',
  oak: 'eiche',
  fichte: 'fichte',
  spruce: 'fichte',
  birke: 'birke',
  birch: 'birke',
  kiefer: 'kiefer',
  pine: 'kiefer',
  multiplex: 'multiplex-birke',
  plywood: 'multiplex-birke',
  schiefer: 'schiefer',
  slate: 'schiefer',
  granit: 'granit',
  granite: 'granit',
  osb: 'osb',
  hdf: 'hdf',
  hpl: 'hpl-kompakt',
  glas: 'floatglas',
  glass: 'floatglas',
  stahl: 'stahl',
  steel: 'stahl',
  aluminium: 'aluminium',
  aluminum: 'aluminium',
  marmor: 'marmor',
  marble: 'marmor',
  keramik: 'keramik',
  ceramic: 'keramik'
}

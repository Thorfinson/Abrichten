import type { Assembly, Board, Joint, Project, Translations } from '../types/furniture'

/**
 * An assembly copied as a design variant (decisions 0157, 0366): every part, cut-out and joint of it under an id of
 * its own, so the copy stands beside the original as an assembly that does not count. The copy is made as data for the
 * store's own actions (addAssemblyWithBoards, addJoints): nothing here changes a project.
 *
 * And the state a variant is compared in: the model as it would be if the variant stood in place of what it copies, its
 * parts under the ids of the originals, so the checks of both states name the same parts and are compared one by one.
 * That state is for a comparison only; choosing a variant is the store's setCountingAssemblies.
 */

/** What a request may name an id: letters, digits, "-" and "_", 1 to 64 of them (store/projectActions) */
const ID_OK = /^[A-Za-z0-9_-]{1,64}$/

export interface VariantCopy {
  /** the copy's id */
  id: string
  /** the parts as the store takes them: each with its new id, its cut-outs with theirs, without a part number and
   *  without what is written on the original's piece */
  boards: Omit<Board, 'partNo' | 'writtenMark'>[]
  /** the joints stored with the assembly, between the copies; an end outside the assembly stays where it is */
  joints: Joint[]
  /** the id each id of the original has in the copy: the assembly, its parts, cut-outs and joints */
  ids: Map<string, string>
}

/**
 * The copy of `original`. `mark` goes before every id ("v3k2-seite"); `fresh` gives an id where that would be no id a
 * request may name, and for the fasteners of a copied joint.
 */
export function variantCopy(original: Assembly, mark: string, fresh: () => string): VariantCopy {
  const ids = new Map<string, string>()
  const copyId = (id: string): string => { const next = ID_OK.test(`${mark}-${id}`) ? `${mark}-${id}` : fresh(); ids.set(id, next); return next }
  const id = copyId(original.id)
  for (const b of original.boards) {
    copyId(b.id)
    for (const c of b.cutouts ?? []) copyId(c.id)
  }
  const boards = original.boards.map((b) => {
    const { partNo: _partNo, writtenMark: _mark, ...rest } = b
    return {
      ...rest, id: ids.get(b.id)!,
      // a leg of a piece of several plates follows its main plate into the copy
      ...(b.pieceOf ? { pieceOf: ids.get(b.pieceOf) ?? b.pieceOf } : {}),
      ...(b.cutouts ? { cutouts: b.cutouts.map((c) => ({ ...c, id: ids.get(c.id)! })) } : {}),
      // its texts in the other language come along, a cut-out's under its new id (decision 0422)
      ...(b.translations ? { translations: withCopiedIds(b.translations, ids) } : {})
    }
  })
  const joints = original.joints.map((j): Joint => ({
    ...j, id: copyId(j.id), boardA: ids.get(j.boardA) ?? j.boardA, boardB: ids.get(j.boardB) ?? j.boardB,
    ...(j.fasteners ? { fasteners: j.fasteners.map((f) => ({ ...f, id: fresh() })) } : {})
  }))
  return { id, boards, joints, ids }
}

/** A part's translations with the paths of its cut-outs' texts under the ids they have in the copy ("cutouts[id:c1]…") */
function withCopiedIds(t: Translations, ids: ReadonlyMap<string, string>): Translations {
  const moved = (block: unknown): unknown => (typeof block === 'object' && block !== null && !Array.isArray(block)
    ? Object.fromEntries(Object.entries(block).map(([path, r]) => [path.replace(/^cutouts\[id:([^\]]+)\]/, (all, id: string) => (ids.has(id) ? `cutouts[id:${ids.get(id)}]` : all)), r]))
    : block)
  return { ...t, ...(t.de ? { de: moved(t.de) as Translations['de'] } : {}), ...(t.en ? { en: moved(t.en) as Translations['en'] } : {}) }
}

/**
 * The model as it would be if the assembly `variant` stood in place of `original`, for a comparison only. The
 * original holds the variant's parts and joints, each under the id of what it stands for (`ids`: an id of the
 * original with its id in the variant), with that part's number and with what is written on its piece: so every check names a part as before, a key
 * dimension and a step read it where they always did, and two states are compared part by part. A part of the variant
 * that stands for none keeps its own id (it is new); a part of the original that none stands for is gone. The variant
 * itself is left out. Nothing of this is a change to the model: choosing a variant is the person's.
 */
export function withVariantInPlace(project: Project, original: string, variant: string, ids: ReadonlyMap<string, string>): Project {
  const from = project.assemblies.find((a) => a.id === original)
  const to = project.assemblies.find((a) => a.id === variant)
  if (!from || !to) return project
  const back = new Map([...ids].map(([o, c]) => [c, o]))
  const id = (x: string): string => back.get(x) ?? x
  const own = new Map(from.boards.map((b) => [b.id, { partNo: b.partNo, writtenMark: b.writtenMark }]))
  const boards = to.boards.map((b): Board => ({
    ...b, id: id(b.id), ...own.get(id(b.id)),
    ...(b.pieceOf ? { pieceOf: id(b.pieceOf) } : {}),
    ...(b.cutouts ? { cutouts: b.cutouts.map((c) => ({ ...c, id: id(c.id) })) } : {})
  }))
  const joints = to.joints.map((j): Joint => ({ ...j, id: id(j.id), boardA: id(j.boardA), boardB: id(j.boardB) }))
  return { ...project, assemblies: project.assemblies.filter((a) => a.id !== variant).map((a) => (a.id === original ? { ...a, boards, joints } : a)) }
}

/**
 * The parts of two assemblies that stand for each other, by name: where a name is once in both (a variant made by
 * variantCopy keeps the names). The id of each such part of `from`, with the id of its partner in `to`.
 */
export function pairedByName(from: Pick<Assembly, 'boards'>, to: Pick<Assembly, 'boards'>): Map<string, string> {
  const once = (boards: readonly Board[]): Map<string, string> => {
    const seen = new Map<string, string | null>()
    // part-name-ok: pairs the parts of two assemblies by their names; nothing is shown. text-ok: a key, the fields as written
    for (const b of boards) seen.set(b.name, seen.has(b.name) ? null : b.id)
    return new Map([...seen].filter((e): e is [string, string] => e[1] !== null))
  }
  const a = once(from.boards), b = once(to.boards)
  return new Map([...a].flatMap(([name, id]) => (b.has(name) ? [[id, b.get(name)!] as [string, string]] : [])))
}

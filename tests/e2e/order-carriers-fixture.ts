// Invented model for the tests of "carriers before what rests on them" (utils/restingOn, utils/assemblySteps
// supportGraph; decision 0339), for the unit tests and the end-to-end spec alike:
// "Musterbock", a trestle of four posts with a rail at the back and one at the front, between the rails a doubled
// beam and a cross beam with a second batten beside it, and a board on all of it. Every name and size is made up.
//
// What it is built to show (each fault was seen on a real plan and is reproduced here without its data):
//  - battens under a board that lies on other parts too: the second batten of the doubled beam (glued and screwed to
//    the first, which alone is joined to a rail) and the batten beside the cross beam (screwed to it). The statics has
//    them hang on the board, which stands on its rails without them, so they used to be suggested after the board;
//  - two battens glued along their length are one piece, and used to come in separate steps;
//  - the batten beside the cross beam is only screwed to it: two parts, and it lies in the path of the two screws
//    that fix the cross beam to a block, so an order that reads the reach of the tool lets it wait for them.

const board = (id: string, name: string, [width, height, depth]: number[], [x, y, z]: number[], extra: object = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d8c8a0', role: 'substructure', ...extra
})
const screws = (quantity = 2, length = 60) => [{ id: 'f', type: 'wood_screw', diameter: 5, length, quantity, headType: 'countersunk', material: 'steel' }]
/** A screwed joint; `from`: the part its screws go in through ('a' or 'b') */
const joint = (a: string, b: string, from: 'a' | 'b', extra: object = {}) => ({
  id: `${a}~${b}`, type: 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners: screws(), fastenFrom: from, ...extra
})

/** The battens under the board that are joined to no rail: each is held by the batten beside it */
export const SECOND_BATTENS = ['traegerB', 'querB']
/** The pieces built as one: the doubled beam, glued (the batten beside the cross beam is only screwed to it) */
export const PIECES = [['traegerA', 'traegerB']]

/**
 * The project. `grade`: the strength class of the timber ('C24'), 'unknown' (not graded: the statics does not rate
 * it), or undefined (the catalogue's values). Nothing else differs between the graded and the ungraded model.
 */
export function musterbock({ grade }: { grade?: string } = {}) {
  return {
    id: 'musterbock', name: 'Musterbock', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    ...(grade ? { materialGrades: { fichte: { strengthClass: grade } } } : {}),
    assemblies: [{
      id: 'bock', name: 'Musterbock', visible: true,
      boards: [
        board('pfostenHL', 'Pfosten hinten links', [40, 700, 40], [0, 0, 0]), board('pfostenHR', 'Pfosten hinten rechts', [40, 700, 40], [1160, 0, 0]),
        board('pfostenVL', 'Pfosten vorn links', [40, 700, 40], [0, 0, 560]), board('pfostenVR', 'Pfosten vorn rechts', [40, 700, 40], [1160, 0, 560]),
        board('riegelH', 'Riegel hinten', [1200, 40, 40], [0, 700, 0]), board('riegelV', 'Riegel vorn', [1200, 40, 40], [0, 700, 560]),
        // the doubled beam: two battens side by side, glued and screwed along their length; only the first is joined to a rail
        board('traegerA', 'Träger 1', [40, 40, 520], [380, 700, 40]), board('traegerB', 'Träger 2', [40, 40, 520], [420, 700, 40]),
        // the cross beam between the rails, screwed sideways to a short block on the back rail, and a second batten
        // screwed beside it, in the path of the screws into the block
        board('klotz', 'Musterklotz', [40, 40, 100], [740, 700, 40]),
        board('querA', 'Querträger', [40, 40, 520], [780, 700, 40]), board('querB', 'Beilatte', [40, 40, 520], [820, 700, 40]),
        // the board on the rails and on all four battens, screwed down onto them
        board('platte', 'Musterplatte', [1200, 18, 600], [0, 740, 0], { role: 'worktop', materialId: 'multiplex-birke' })
      ],
      joints: [
        joint('riegelH', 'pfostenHL', 'a'), joint('riegelH', 'pfostenHR', 'a'), joint('riegelV', 'pfostenVL', 'a'), joint('riegelV', 'pfostenVR', 'a'),
        joint('traegerA', 'riegelH', 'b'),
        joint('traegerB', 'traegerA', 'a', { type: 'glued', fasteners: screws(4) }),
        joint('klotz', 'riegelH', 'b'),
        joint('querA', 'riegelH', 'b'), joint('querA', 'riegelV', 'b'), joint('querA', 'klotz', 'a'),
        joint('querB', 'querA', 'a', { fasteners: screws(4) }),
        ...['traegerA', 'traegerB', 'querA', 'querB', 'riegelH', 'riegelV'].map((id) => joint('platte', id, 'a'))
      ]
    }]
  }
}

/** A plan by hand as the order used to be suggested: the frame, the board, and only then the two second battens */
export function boardFirstSteps(): { id: string; title: string; boardIds: string[] }[] {
  const ids = (musterbock().assemblies[0].boards as { id: string }[]).map((b) => b.id)
  return [
    { id: 'hand1', title: 'Rahmen', boardIds: ids.filter((id) => id !== 'platte' && !SECOND_BATTENS.includes(id)) },
    { id: 'hand2', title: 'Platte', boardIds: ['platte'] },
    { id: 'hand3', title: 'Latten darunter', boardIds: [...SECOND_BATTENS] }
  ]
}

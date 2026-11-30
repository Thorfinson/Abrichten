// Invented model for the tests of the suggested assembly order (utils/assemblySteps suggestSteps, measurePlan), for the
// unit tests and the end-to-end specs alike:
// "Musterregal", a timber frame of three bays on levelling pads, with a back panel, a bottom per bay, a drawer on a
// runner pair in the first bay, a door on the second, and a top. Every name and size is made up for these tests.
//
// What it is built to show (each fault was seen on a real plan and is reproduced here without its data):
//  - parts of an early kind of work whose carrier comes late: the plinth covers hang on the front posts, and a stop
//    batten of the frame's timber lies on the first bottom;
//  - rails screwed through the posts into their ends, so that the rail of the next bay lies in the path of the tool,
//    and a plinth cover that hides the screws of a sill: an order that reads the reach of the tool;
//  - members the statics reads by their stiffness once the timber has a strength class, and by their contacts alone
//    while it has none: the sills, each on a levelling pad near one end and screwed between its two posts, and a
//    doubled beam (two battens screwed along their length).

/** The frame lines along x: the left faces of the posts (40 × 40) */
export const LINES = [0, 640, 1280, 1920]
const POST = 40

const board = (id: string, name: string, [width, height, depth]: number[], [x, y, z]: number[], extra: object = {}) => ({
  id, name, width, height, depth, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'fichte', color: '#d8c8a0', ...extra
})
const screw = (quantity = 2, length = 70) => [{ id: 'f', type: 'wood_screw', diameter: 5, length, quantity, headType: 'countersunk', material: 'steel' }]
const dowel = (quantity = 2) => [{ id: 'f', type: 'dowel_pin', diameter: 8, length: 40, quantity, headType: 'none', material: 'beech' }]
/** A joint; `from`: the part its screws go in through ('a' or 'b'), where the parts do not say it by how they meet */
const joint = (a: string, b: string, fasteners: { type: string }[] = screw(), from?: 'a' | 'b') => ({
  id: `${a}~${b}`, type: fasteners[0].type === 'dowel_pin' ? 'dowel' : 'screw', boardA: a, boardB: b, position: { x: 0, y: 0, z: 0 }, fasteners, ...(from ? { fastenFrom: from } : {})
})

/** An invented runner pair of the project: bridges 12.5 to 13 mm beside the box, carries 30 kg */
export const RUNNER = { id: 'musterauszug', name: 'Musterauszug 450', nameEn: 'Sample runner 450', category: 'slides', unitPrice: 20, bridgesMm: [12.5, 13], nominalLengthMm: 450, loadCapacityKg: 30 }

const SHEET = { materialId: 'multiplex-birke' }

/**
 * The project. `grade`: the strength class of the frame's timber ('C24'), 'unknown' (not graded: the statics does not
 * rate it), or undefined (the catalogue's values). Nothing else differs between the graded and the ungraded model.
 */
export function musterregal({ grade }: { grade?: string } = {}) {
  const frame: unknown[] = [], frameJoints: unknown[] = []
  for (const [k, x] of LINES.entries()) {
    // levelling pads on the floor: one under each post, and one under each sill near its back end
    for (const [s, z] of [['h', 0], ['v', 520]] as const) frame.push(board(`fuss${k}${s}`, 'Stellfuß', [60, 10, 60], [x - 10, 0, z - 10], { role: 'plinth', ...SHEET }))
    frame.push(board(`fuss${k}m`, 'Stellfuß', [60, 10, 60], [x + 20, 0, 60], { role: 'plinth', ...SHEET }))
    // posts: the back ones reach the top, the front ones carry the doubled beam
    frame.push(board(`pfosten${k}h`, `Pfosten hinten ${k + 1}`, [POST, 820, POST], [x, 10, 0], { role: 'substructure' }))
    frame.push(board(`pfosten${k}v`, `Pfosten vorn ${k + 1}`, [POST, 760, POST], [x, 10, 520], { role: 'substructure' }))
    // a sill from the back post to the front post, on its pad, screwed through the posts into its ends
    frame.push(board(`schwelle${k}`, `Schwelle ${k + 1}`, [POST, 40, 480], [x, 10, 40], { role: 'substructure' }))
    frameJoints.push(joint(`schwelle${k}`, `pfosten${k}h`, screw(1, 90), 'b'), joint(`schwelle${k}`, `pfosten${k}v`, screw(1, 90), 'b'))
  }
  for (let k = 0; k < 3; k++) {
    const x = LINES[k] + POST
    // bottom rails, front and back, dowelled between the posts
    for (const [s, z, word] of [['h', 0, 'hinten'], ['v', 520, 'vorn']] as const) {
      const id = `riegelU${k}${s}`
      frame.push(board(id, `Riegel unten ${word} ${k + 1}`, [600, 40, 40], [x, 110, z], { role: 'substructure' }))
      frameJoints.push(joint(id, `pfosten${k}${s}`, dowel()), joint(id, `pfosten${k + 1}${s}`, dowel()))
    }
    // top rail at the back, screwed through the posts into its ends: the next bay's rail lies in the path of the tool
    frame.push(board(`riegelO${k}`, `Riegel oben ${k + 1}`, [600, 40, 40], [x, 790, 0], { role: 'substructure' }))
    frameJoints.push(joint(`riegelO${k}`, `pfosten${k}h`, screw(1, 90), 'b'), joint(`riegelO${k}`, `pfosten${k + 1}h`, screw(1, 90), 'b'))
  }
  // the doubled beam on the front posts: the outer batten lies on the posts, the inner one is screwed along it
  frame.push(board('traegerA', 'Träger außen', [1960, 60, 40], [0, 770, 520], { role: 'substructure' }))
  frame.push(board('traegerI', 'Träger innen', [1960, 60, 40], [0, 770, 480], { role: 'substructure' }))
  for (let k = 0; k < 4; k++) frameJoints.push(joint('traegerA', `pfosten${k}v`, screw(1, 100), 'a'))
  frameJoints.push(joint('traegerI', 'traegerA', screw(8, 60), 'a'))
  // the plinth covers hang on the front posts, clear of the floor: the left one on the first two, the right one on the others
  frame.push(board('blendeL', 'Sockelblende links', [980, 80, 16], [0, 25, 560], { role: 'plinth', ...SHEET }))
  frame.push(board('blendeR', 'Sockelblende rechts', [980, 80, 16], [980, 25, 560], { role: 'plinth', ...SHEET }))
  frameJoints.push(joint('blendeL', 'pfosten0v', screw(2, 40), 'a'), joint('blendeL', 'pfosten1v', screw(2, 40), 'a'))
  frameJoints.push(joint('blendeR', 'pfosten2v', screw(2, 40), 'a'), joint('blendeR', 'pfosten3v', screw(2, 40), 'a'))
  // the back panel on the back posts
  frame.push(board('rueckwand', 'Rückwand', [1960, 680, 8], [0, 150, -8], { role: 'back', materialId: 'hdf' }))
  for (let k = 0; k < 4; k++) frameJoints.push(joint('rueckwand', `pfosten${k}h`, screw(3, 30), 'a'))
  // the top on the back posts, the back rails and the beam
  frame.push(board('platte', 'Musterplatte', [2000, 30, 600], [-20, 830, -20], { role: 'worktop', ...SHEET }))

  // a bottom per bay on its two bottom rails, screwed down into them
  const bays = [0, 1, 2].map((k) => {
    const x = LINES[k] + POST
    const boards = [board(`boden${k}`, `Musterboden ${k + 1}`, [600, 18, 520], [x, 150, 20], { role: 'carcass', ...SHEET })]
    const joints = [joint(`boden${k}`, `riegelU${k}h`, screw(3, 45), 'a'), joint(`boden${k}`, `riegelU${k}v`, screw(3, 45), 'a')]
    return { id: `fach${k}`, name: `Fach ${k + 1}`, parentId: 'regal', visible: true, boards, joints }
  })
  // first bay: two sides on the bottom, a stop batten of the frame's timber on the bottom, and the drawer between the sides
  const [b0] = bays
  const x0 = LINES[0] + POST
  b0.boards.push(
    board('seiteL', 'Musterseite links', [18, 400, 440], [x0 + 20, 168, 70], { role: 'carcass', ...SHEET }),
    board('seiteR', 'Musterseite rechts', [18, 400, 440], [x0 + 562, 168, 70], { role: 'carcass', ...SHEET }),
    board('anschlag', 'Anschlagleiste', [480, 20, 20], [x0 + 60, 168, 80], { role: 'substructure' })
  )
  b0.joints.push(joint('seiteL', 'boden0', screw(3, 45)), joint('seiteR', 'boden0', screw(3, 45)), joint('anschlag', 'boden0', screw(3, 30), 'a'))
  // the drawer box, 12.7 mm from each side, on its runner pair; its front screwed to the box from inside
  const d0 = x0 + 38 + 12.7, d1 = x0 + 562 - 12.7, s = 16, y = 300, h = 150, z0 = 110, z1 = 500
  const DR = { role: 'drawer', ...SHEET }
  const drawer = {
    id: 'kasten', name: 'Schubkasten', parentId: 'fach0', visible: true,
    boards: [
      board('kastenL', 'Kastenseite links', [s, h, z1 - z0], [d0, y, z0], DR),
      board('kastenR', 'Kastenseite rechts', [s, h, z1 - z0], [d1 - s, y, z0], DR),
      board('kastenV', 'Kastenvorderstück', [d1 - d0 - 2 * s, h, s], [d0 + s, y, z1 - s], DR),
      board('kastenH', 'Kastenhinterstück', [d1 - d0 - 2 * s, h, s], [d0 + s, y, z0], DR),
      board('kastenB', 'Kastenboden', [d1 - d0 - 2 * s, 16, z1 - z0 - 2 * s], [d0 + s, y, z0 + s], { ...DR, hardware: [{ hardwareId: RUNNER.id, quantity: 1 }] }),
      board('front', 'Musterfront', [520, 180, 18], [x0 + 40, 285, z1], { role: 'visible', ...SHEET })
    ],
    joints: [
      ...['kastenB', 'kastenV', 'kastenH'].flatMap((id) => [joint(id, 'kastenL', screw(2, 40)), joint(id, 'kastenR', screw(2, 40))]),
      joint('front', 'kastenV', screw(4, 30), 'b')
    ]
  }
  // second bay: a door in front of the posts, screwed to the post it hangs on
  bays[1].boards.push(board('tuer', 'Mustertür', [640, 600, 18], [LINES[1] + 20, 160, 560], { role: 'visible', ...SHEET }))
  bays[1].joints.push(joint('tuer', 'pfosten1v', screw(4, 30), 'a'))

  return {
    id: 'musterregal', name: 'Musterregal', displayUnit: 'mm', language: 'de', createdAt: '', updatedAt: '',
    customHardware: [RUNNER],
    ...(grade ? { materialGrades: { fichte: { strengthClass: grade } } } : {}),
    assemblies: [
      { id: 'regal', name: 'Musterregal', visible: true, boards: [], joints: [] },
      { id: 'rahmen', name: 'Musterrahmen', parentId: 'regal', visible: true, boards: frame, joints: frameJoints },
      ...bays.slice(0, 1), drawer, ...bays.slice(1)
    ]
  }
}

/** The kinds of work in the order of the part roles, as the suggestion names them (utils/assemblySteps) */
export const KINDS = ['plinth', 'substructure', 'back', 'carcass', 'endPanels', 'worktop', 'appliance', 'drawer', 'fronts', 'other']

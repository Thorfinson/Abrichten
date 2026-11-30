// A tool's input is checked against the tool's schema before the tool runs (spec 11, parts 1 and 2):
// assistant/validateInput.ts. A provider that streams an input as it is written does not check it, so the app does.
//  - an input the schema allows has no problem; one it does not allow says what is wrong, where;
//  - the words of JSON Schema a tool's input needs are read; a schema that uses another word that decides is not
//    guessed at: the input is refused with that word.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { inputProblems } = await import('../../src/renderer/src/assistant/validateInput.ts')

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['assembly'],
  properties: {
    assembly: { type: 'string', minLength: 1, description: 'The assembly\'s id' },
    axis: { enum: ['x', 'y', 'z'] },
    at: { type: 'number', minimum: 0, maximum: 5000 },
    count: { type: 'integer', exclusiveMinimum: 0 },
    ids: { type: 'array', items: { type: 'string', pattern: '^[a-z0-9-]+$' }, minItems: 1, maxItems: 3, uniqueItems: true },
    region: { type: 'object', additionalProperties: { type: 'number' } },
    note: { type: ['string', 'null'], maxLength: 10 },
    where: { anyOf: [{ type: 'string' }, { type: 'object', required: ['x'], properties: { x: { type: 'number' } }, additionalProperties: false }] }
  }
}

test('an input the schema allows has no problem', () => {
  assert.deepEqual(inputProblems(SCHEMA, { assembly: 'regal' }), [])
  assert.deepEqual(inputProblems(SCHEMA, { assembly: 'regal', axis: 'y', at: 12.5, count: 2, ids: ['sl', 'fb'], region: { x0: 0, x1: 600 }, note: null, where: { x: 3 } }), [])
  assert.deepEqual(inputProblems(SCHEMA, { assembly: 'regal', at: 7, where: 'links' }), [], 'a whole number is a number')
  assert.deepEqual(inputProblems({ type: 'object', additionalProperties: false, properties: {} }, {}), [])
})

test('an input the schema does not allow says what is wrong, and where', () => {
  const cases = [
    [{}, ['input.assembly: is missing']],
    ['regal', ['input: is string, must be object']],
    [null, ['input: is null, must be object']],
    [{ assembly: 7 }, ['input.assembly: is integer, must be string']],
    [{ assembly: '' }, ['input.assembly: must have at least 1 characters']],
    [{ assembly: 'regal', extra: 1 }, ['input.extra: is not a field of this tool']],
    [{ assembly: 'regal', axis: 'w' }, ['input.axis: must be one of "x", "y", "z"']],
    [{ assembly: 'regal', at: -1 }, ['input.at: must be at least 0']],
    [{ assembly: 'regal', at: 5001 }, ['input.at: must be at most 5000']],
    [{ assembly: 'regal', count: 1.5 }, ['input.count: is number, must be integer']],
    [{ assembly: 'regal', count: 0 }, ['input.count: must be more than 0']],
    [{ assembly: 'regal', ids: [] }, ['input.ids: must have at least 1 items']],
    [{ assembly: 'regal', ids: ['a', 'b', 'c', 'd'] }, ['input.ids: must have at most 3 items']],
    [{ assembly: 'regal', ids: ['a', 'a'] }, ['input.ids: must not name an item twice']],
    [{ assembly: 'regal', ids: ['ok', 'Not OK'] }, ['input.ids[1]: must match ^[a-z0-9-]+$']],
    [{ assembly: 'regal', region: { x0: 'links' } }, ['input.region.x0: is string, must be number']],
    [{ assembly: 'regal', note: 'viel zu lang für das Feld' }, ['input.note: must have at most 10 characters']],
    [{ assembly: 'regal', where: 7 }, ['input.where: fits none of the 2 forms the tool allows']],
    [{ assembly: 'regal', where: { y: 1 } }, ['input.where: fits none of the 2 forms the tool allows']]
  ]
  for (const [input, problems] of cases) assert.deepEqual(inputProblems(SCHEMA, input), problems, JSON.stringify(input))
  // several at once, each on its own line
  assert.deepEqual(inputProblems(SCHEMA, { axis: 'w', at: 'x' }), ['input.assembly: is missing', 'input.axis: must be one of "x", "y", "z"', 'input.at: is string, must be number'])
  // an input cut short by a broken stream reads as an object with a field missing or a text that ends early
  assert.deepEqual(inputProblems({ type: 'object', required: ['path', 'contents'], properties: { path: { type: 'string' }, contents: { type: 'string' } }, additionalProperties: false }, { path: 'a' }), ['input.contents: is missing'])
})

test('const, oneOf, allOf, multipleOf and nullable are read', () => {
  assert.deepEqual(inputProblems({ const: 'front' }, 'front'), [])
  assert.deepEqual(inputProblems({ const: 'front' }, 'side'), ['input: must be "front"'])
  assert.deepEqual(inputProblems({ oneOf: [{ type: 'number' }, { type: 'integer' }] }, 2), ['input: fits 2 of the forms the tool allows, must fit one'])
  assert.deepEqual(inputProblems({ oneOf: [{ type: 'string' }, { type: 'integer' }] }, 2), [])
  assert.deepEqual(inputProblems({ allOf: [{ type: 'number' }, { minimum: 5 }] }, 3), ['input: must be at least 5'])
  assert.deepEqual(inputProblems({ type: 'number', multipleOf: 0.5 }, 2.5), [])
  assert.deepEqual(inputProblems({ type: 'number', multipleOf: 0.5 }, 2.3), ['input: must be a multiple of 0.5'])
  assert.deepEqual(inputProblems({ type: 'string', nullable: true }, null), [])
  assert.deepEqual(inputProblems({ type: 'number', exclusiveMaximum: 3 }, 3), ['input: must be less than 3'])
})

test('a schema that uses a word the app cannot check refuses the input, with that word', () => {
  assert.deepEqual(inputProblems({ type: 'object', properties: { a: { $ref: '#/definitions/a' } } }, { a: 1 }), ['input.a: the tool\'s schema uses "$ref", which the app cannot check'])
  assert.deepEqual(inputProblems({ not: { type: 'string' } }, 1), ['input: the tool\'s schema uses "not", which the app cannot check'])
  assert.deepEqual(inputProblems({ if: {}, then: {} }, 1), ['input: the tool\'s schema uses "if", which the app cannot check'])
  // words that only describe are passed over
  assert.deepEqual(inputProblems({ type: 'string', description: 'x', title: 'y', default: 'z', examples: ['a'], format: 'date', $schema: 's' }, 'a'), [])
  assert.deepEqual(inputProblems({ type: 'string', pattern: '(' }, 'a'), ['input: the tool\'s schema has a pattern that cannot be read'])
  assert.deepEqual(inputProblems(false, 1), ['input: not allowed'])
  assert.deepEqual(inputProblems(true, 1), [])
})

/*
 * A tool's input against the tool's schema, before the tool runs (spec 11, parts 1 and 2). A provider that streams a
 * tool's input as it is written does not check it, and a parser that is lenient with a broken stream can hand over an
 * input cut short: so the app checks, and a tool never runs on an input its schema does not allow.
 *
 * It reads the part of JSON Schema a tool's input needs: type, enum, const, properties, required,
 * additionalProperties, items, the limits of numbers, strings and lists, pattern, anyOf, oneOf and allOf. A schema
 * that uses anything else that decides (a reference, a condition) is not guessed at: the input is refused, with the
 * word that could not be checked, so the tool's author sees it at the first call.
 */

/** Words that say nothing about whether an input is allowed */
const NOTES = new Set(['description', 'title', 'default', 'examples', '$schema', '$id', '$comment', 'format', 'deprecated', 'readOnly', 'writeOnly'])
const READ = new Set(['type', 'enum', 'const', 'properties', 'required', 'additionalProperties', 'items', 'minItems', 'maxItems', 'uniqueItems',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'pattern', 'anyOf', 'oneOf', 'allOf', 'nullable'])

type Schema = Record<string, unknown>

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

function check(schema: unknown, value: unknown, at: string, out: string[]): void {
  if (schema === true || schema === undefined) return
  if (schema === false) { out.push(`${at}: not allowed`); return }
  if (!isObject(schema)) { out.push(`${at}: the tool's schema is not a schema here`); return }
  for (const word of Object.keys(schema)) {
    if (!READ.has(word) && !NOTES.has(word)) { out.push(`${at}: the tool's schema uses "${word}", which the app cannot check`); return }
  }
  const s = schema as Schema
  if (s.nullable === true && value === null) return

  if (s.type !== undefined) {
    const allowed = Array.isArray(s.type) ? s.type : [s.type]
    const is = typeOf(value)
    if (!allowed.includes(is) && !(is === 'integer' && allowed.includes('number'))) {
      out.push(`${at}: is ${is}, must be ${allowed.join(' or ')}`)
      return
    }
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => same(e, value))) out.push(`${at}: must be one of ${s.enum.map((e) => JSON.stringify(e)).join(', ')}`)
  if ('const' in s && !same(s.const, value)) out.push(`${at}: must be ${JSON.stringify(s.const)}`)

  if (typeof value === 'number') {
    if (typeof s.minimum === 'number' && value < s.minimum) out.push(`${at}: must be at least ${s.minimum}`)
    if (typeof s.maximum === 'number' && value > s.maximum) out.push(`${at}: must be at most ${s.maximum}`)
    if (typeof s.exclusiveMinimum === 'number' && value <= s.exclusiveMinimum) out.push(`${at}: must be more than ${s.exclusiveMinimum}`)
    if (typeof s.exclusiveMaximum === 'number' && value >= s.exclusiveMaximum) out.push(`${at}: must be less than ${s.exclusiveMaximum}`)
    if (typeof s.multipleOf === 'number' && s.multipleOf > 0 && Math.abs(value / s.multipleOf - Math.round(value / s.multipleOf)) > 1e-9) out.push(`${at}: must be a multiple of ${s.multipleOf}`)
  }
  if (typeof value === 'string') {
    if (typeof s.minLength === 'number' && value.length < s.minLength) out.push(`${at}: must have at least ${s.minLength} characters`)
    if (typeof s.maxLength === 'number' && value.length > s.maxLength) out.push(`${at}: must have at most ${s.maxLength} characters`)
    if (typeof s.pattern === 'string') {
      let pattern: RegExp | null = null
      try { pattern = new RegExp(s.pattern, 'u') } catch { out.push(`${at}: the tool's schema has a pattern that cannot be read`) }
      if (pattern && !pattern.test(value)) out.push(`${at}: must match ${s.pattern}`)
    }
  }
  if (Array.isArray(value)) {
    if (typeof s.minItems === 'number' && value.length < s.minItems) out.push(`${at}: must have at least ${s.minItems} items`)
    if (typeof s.maxItems === 'number' && value.length > s.maxItems) out.push(`${at}: must have at most ${s.maxItems} items`)
    if (s.uniqueItems === true && value.some((v, i) => value.findIndex((w) => same(v, w)) !== i)) out.push(`${at}: must not name an item twice`)
    if (s.items !== undefined) value.forEach((item, i) => check(s.items, item, `${at}[${i}]`, out))
  }
  if (isObject(value)) {
    const properties = isObject(s.properties) ? s.properties : {}
    for (const name of Array.isArray(s.required) ? s.required : []) {
      if (typeof name === 'string' && !(name in value)) out.push(`${at}.${name}: is missing`)
    }
    for (const [name, v] of Object.entries(value)) {
      if (name in properties) check(properties[name], v, `${at}.${name}`, out)
      else if (s.additionalProperties === false) out.push(`${at}.${name}: is not a field of this tool`)
      else if (isObject(s.additionalProperties)) check(s.additionalProperties, v, `${at}.${name}`, out)
    }
  }
  if (Array.isArray(s.allOf)) for (const part of s.allOf) check(part, value, at, out)
  for (const word of ['anyOf', 'oneOf'] as const) {
    const options = s[word]
    if (!Array.isArray(options)) continue
    const fitting = options.filter((option) => { const e: string[] = []; check(option, value, at, e); return e.length === 0 }).length
    if (fitting === 0) out.push(`${at}: fits none of the ${options.length} forms the tool allows`)
    else if (word === 'oneOf' && fitting > 1) out.push(`${at}: fits ${fitting} of the forms the tool allows, must fit one`)
  }
}

/** What is wrong with a tool's input, one line each; empty: the schema allows it */
export function inputProblems(schema: Record<string, unknown>, input: unknown): string[] {
  const out: string[] = []
  check(schema, input, 'input', out)
  return out
}

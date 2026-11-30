import type { Unit } from '../types/furniture'

const FACTORS: Record<Unit, number> = {
  mm: 1,
  cm: 10,
  m: 1000
}

/** Convert from mm to display unit */
export function fromMm(valueMm: number, unit: Unit): number {
  return valueMm / FACTORS[unit]
}

/** Convert from display unit to mm */
export function toMm(value: number, unit: Unit): number {
  return value * FACTORS[unit]
}

/** Format a mm value for display in the given unit, with appropriate precision */
export function formatValue(valueMm: number, unit: Unit, lang?: string): string {
  const converted = fromMm(valueMm, unit)
  const locale = lang === 'de' ? 'de-DE' : 'en-US'
  switch (unit) {
    case 'mm':
      // tenths, as the cut list shows them: 6.5 mm must not read "7 mm", 0.4 mm of air not "0 mm"
      return `${(Math.round(converted * 10) / 10 || 0).toLocaleString(locale, { maximumFractionDigits: 1 })} mm`   // || 0: no "-0 mm"
    case 'cm':
      return `${converted.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} cm`
    case 'm':
      return `${converted.toLocaleString(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} m`
  }
}

/**
 * A mm value as a plain number in the given unit, for tables whose header names the unit:
 * mm to 0.1, cm to 0.01, m to 0.0001, no thousands separator (a cut list reads 2660, not 2.660).
 */
export function formatNumber(valueMm: number, unit: Unit, lang?: string): string {
  const digits = unit === 'mm' ? 1 : unit === 'cm' ? 2 : 4
  return fromMm(valueMm, unit).toLocaleString(lang === 'de' ? 'de-DE' : 'en-US', { maximumFractionDigits: digits, useGrouping: false })
}

/** Format a currency value with locale-aware decimal/thousands separators */
export function formatCurrency(value: number, lang?: string): string {
  const locale = lang === 'de' ? 'de-DE' : 'en-US'
  return value.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/*
 * The one way a number is shown (decision 0299): in the UI language's own numbers — a decimal comma in German, a
 * point in English —, a space before its unit, money in the locale's currency format. A component never formats a
 * number by hand (toFixed, its own toLocaleString): tests/unit/number-format.test.mjs.
 */

/** The locale of the UI language: German or English numbers */
export const localeOf = (lang?: string): string => (lang === 'de' ? 'de-DE' : 'en-US')

export interface NumberShape {
  /** At most this many decimals (default 1) */
  digits?: number
  /** At least this many decimals (default none) */
  minDigits?: number
  /** Thousands separators (default true) */
  grouping?: boolean
}

/** A number without a unit, in the UI language's numbers: 1.234,5 in German, 1,234.5 in English; never "-0" */
export function formatPlain(value: number, lang?: string, { digits = 1, minDigits = 0, grouping = true }: NumberShape = {}): string {
  const shown = Number(value.toFixed(Math.max(digits, minDigits))) || 0
  return shown.toLocaleString(localeOf(lang), { maximumFractionDigits: digits, minimumFractionDigits: Math.min(minDigits, digits), useGrouping: grouping })
}

/** A number with its unit, a space between them ("2,5 kg", "12 mm²", "45 %"); a degree sign stands right after the number */
export function formatQuantity(value: number, unit: string, lang?: string, shape?: NumberShape): string {
  const n = formatPlain(value, lang, shape)
  return unit === '°' ? `${n}°` : `${n} ${unit}`
}

/** Money in the locale's currency format: "12,50 €" in German, "€12.50" in English (the app's prices are in euros) */
export function formatMoney(value: number, lang?: string): string {
  return (Number(value.toFixed(2)) || 0).toLocaleString(localeOf(lang), { style: 'currency', currency: 'EUR' })
}

/**
 * What a request to an AI provider cost, in US dollars as the providers price it: "$0.42" in English, "0,42 $" in
 * German. Below a cent it keeps what it is — four decimals, "$0.0032" — and never reads as nothing.
 */
export function formatUsd(value: number, lang?: string): string {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 4 : 2
  return (Number(value.toFixed(digits)) || 0).toLocaleString(localeOf(lang), { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** An area in mm² as the measuring tool says it: mm² below 1 cm², cm² below 1 m², else m² */
export function formatAreaMm2(areaMm2: number, lang?: string): string {
  if (areaMm2 < 100) return formatQuantity(areaMm2, 'mm²', lang)
  if (areaMm2 < 1_000_000) return formatQuantity(areaMm2 / 100, 'cm²', lang)
  return formatQuantity(areaMm2 / 1_000_000, 'm²', lang, { digits: 3, minDigits: 3 })
}

/**
 * The one rule for reading a number a person typed. Every input field uses it (guard: tests/unit/input-numbers).
 * The number stays what was meant, nothing is rounded or cut off:
 * - comma or dot as decimal separator: "472,3" and "1243.5";
 * - a single dot or comma followed by exactly three digits is ambiguous ("1.200": 1200 in German,
 *   1.2 in English; the app itself shows decimals with a dot) and is refused, never guessed;
 *   a leading "0" makes it a decimal ("0.125", "0,125"); several groups are thousands ("1.234.567");
 * - both separators: the last one is the decimal ("1,234.5", "1.234,5");
 * - spaces as thousands separator, a Unicode minus, and a trailing "mm" are accepted;
 * - anything else ("12abc", "1,2,3", "1e3") is no number: null, so the field can say so.
 */
export function parseNumber(input: string): number | null {
  let s = input.replace(/[\s  ]+/g, '').replace(/−/g, '-').replace(/mm$/i, '')
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null
  const neg = s.startsWith('-')
  if (neg) s = s.slice(1)
  const dot = s.lastIndexOf('.'), comma = s.lastIndexOf(',')
  if (dot >= 0 && comma >= 0) {
    const dec = dot > comma ? '.' : ','
    const thou = dec === '.' ? ',' : '.'
    const [int, frac, ...rest] = s.split(dec)
    if (rest.length || !new RegExp(`^\\d{1,3}(\\${thou}\\d{3})+$`).test(int) || !/^\d+$/.test(frac)) return null   // thousands groups, then the decimal
    s = int.split(thou).join('') + '.' + frac
  } else if (comma >= 0) {
    if (s.indexOf(',') !== comma) return null           // "1,2,3" or "1,234,567": refused
    if (/^[1-9]\d{0,2},\d{3}$/.test(s)) return null      // "1,000": 1000 or 1.0? refused
    s = s.replace(',', '.')
  } else if (dot >= 0) {
    if (/^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) s = s.split('.').join('')   // several groups: 1.234.567
    else if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return null  // "1.200": 1200 or 1.2? refused
    else if (s.indexOf('.') !== dot) return null        // "1.2.3"
  }
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s) || s === '.') return null
  const n = Number(s)
  return Number.isFinite(n) ? (neg ? -n : n) : null
}

/**
 * A list of numbers a person typed, such as a material's standard thicknesses: ";" separates, and so does a
 * comma followed by a space ("18, 22, 25", as the app shows such a list); a comma between digits is a
 * decimal comma ("6,5" is 6.5, not 6 and 5). Each entry is read by parseNumber, so "1.200" is refused here
 * too. A space between digits is refused: in "18 22" it could separate two entries, in "1 200" group the
 * thousands of one, and parseNumber alone would read both as one number. `accept` adds what an
 * entry must be beyond a number (a thickness: utils/validateProject isDimension). `bad` is the first entry
 * that is no number or not accepted, as typed, so the field can name it instead of dropping it; `values`
 * are the entries before it. Empty entries are skipped. The one reader of such lists (E36, S25).
 */
export function parseNumberList(input: string, accept: (n: number) => boolean = () => true): { values: number[]; bad: string | null } {
  const values: number[] = []
  for (const entry of input.split(/;|,(?=\s)|,\s*$/).map((s) => s.trim()).filter(Boolean)) {
    const n = /\d\s+\d/.test(entry) ? null : parseNumber(entry)
    if (n === null || !accept(n)) return { values, bad: entry }
    values.push(n)
  }
  return { values, bad: null }
}

/**
 * The value of a browser number field (<input type="number">): the browser has already read the
 * person's input in their locale and hands over a plain "1.2". Empty or invalid gives null, not 0.
 * Text fields use parseNumber instead.
 */
export function numberFieldValue(raw: string): number | null {
  if (raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

/** Parse a user input string back to mm, with the one rule of parseNumber */
export function parseInput(input: string, unit: Unit): number | null {
  const num = parseNumber(input)
  return num === null ? null : toMm(num, unit)
}

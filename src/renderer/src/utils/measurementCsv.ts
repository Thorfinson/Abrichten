import type { Unit } from '../types/furniture'
import type { Measurement } from '../types/measurement'
import { formatValue } from './units'
import { csvCell } from './textSafety'

/** A measurement's value in words: a distance in the display unit, an angle in degrees, an area in mm², cm² or m². */
export function measurementValue(m: Measurement, unit: Unit, lang: string): string {
  const locale = lang === 'de' ? 'de-DE' : 'en-US'
  const num = (v: number, digits: number): string => v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  if (m.type === 'distance') return formatValue(m.distance, unit, lang)
  if (m.type === 'angle') return `${num(m.angle, 1)}°`
  const a = m.area
  return a < 100 ? `${num(a, 1)} mm²` : a < 1e6 ? `${num(a / 100, 1)} cm²` : `${num(a / 1e6, 3)} m²`
}

/** Headers and type names of the CSV, in the app's language */
export interface MeasurementCsvWords {
  index: string
  type: string
  value: string
  kinds: Record<Measurement['type'], string>
}

/**
 * The measurements as CSV, like the other exports: the separator from the settings
 * (components/layout/SettingsDialog getCsvDelimiter), headers and types in the app's language,
 * every text cell quoted (utils/textSafety csvCell), so a decimal comma never splits a cell.
 */
export function measurementCsv(list: Measurement[], sep: string, words: MeasurementCsvWords, unit: Unit, lang: string): string {
  const rows = list.map((m, i) => [i + 1, words.kinds[m.type], measurementValue(m, unit, lang)])
  return [[words.index, words.type, words.value], ...rows].map((r) => r.map(csvCell).join(sep)).join('\n')
}

import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useUIStore } from '../../store/useUIStore'
import { Dialog, Button } from '../ui/Dialog'
import { exportFile } from '../../services/exportFile'
import { getCsvDelimiter } from '../layout/SettingsDialog'
import { measurementCsv, measurementValue } from '../../utils/measurementCsv'
import type { Measurement } from '../../types/measurement'
import type { Unit } from '../../types/furniture'

function measurementLabel(m: Measurement, displayUnit: Unit, lang: 'de' | 'en', kind: string): string {
  return `${kind}: ${measurementValue(m, displayUnit, lang)}`
}

function typeIcon(m: Measurement): string {
  if (m.type === 'distance') return '↔'
  if (m.type === 'angle')    return '∠'
  if (m.type === 'area')     return '⬛'
  return '•'
}

export function MeasurementPanel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'de' | 'en'
  const displayUnit = useProjectStore((s) => s.project.displayUnit)
  const measurements = useUIStore((s) => s.measurements)
  const removeMeasurement = useUIStore((s) => s.removeMeasurement)
  const clearMeasurements = useUIStore((s) => s.clearMeasurements)
  const showMeasurementPanel = useUIStore((s) => s.showMeasurementPanel)
  const setShowMeasurementPanel = useUIStore((s) => s.setShowMeasurementPanel)

  if (!showMeasurementPanel) return null

  const kinds = { distance: t('measurements.distance'), angle: t('measurements.angle'), area: t('measurements.area') }
  // the separator from the settings, headers in the app's language, like the cut list, cost and boring exports
  const handleExportCsv = () => {
    const csv = measurementCsv(measurements, getCsvDelimiter(),
      { index: t('measurements.csvIndex'), type: t('measurements.csvType'), value: t('measurements.csvValue'), kinds }, displayUnit, lang)
    void exportFile(csv, t('measurements.csvFile'), 'text/csv')
  }

  return (
    <Dialog
      title={lang === 'de' ? 'Messungen' : 'Measurements'}
      titleId="measurements-title"
      onClose={() => setShowMeasurementPanel(false)}
      className="w-[480px]"
      headerExtra={measurements.length > 0 && (
        <Button variant="danger" size="sm" onClick={clearMeasurements}>
          {lang === 'de' ? 'Alle löschen' : 'Clear all'}
        </Button>
      )}
      footer={<>
        <span className="mr-auto text-xs text-chrome-muted">
          {measurements.length} {lang === 'de' ? 'Messungen' : 'measurements'}
        </span>
        <Button variant="primary" onClick={handleExportCsv} disabled={measurements.length === 0}>
          {lang === 'de' ? 'CSV Export' : 'Export CSV'}
        </Button>
        <Button onClick={() => setShowMeasurementPanel(false)}>{t('ui.close')}</Button>
      </>}
    >
      {measurements.length === 0 ? (
        <div className="py-8 text-center">
          <p className="mb-2 text-sm italic text-chrome-muted">
            {lang === 'de' ? 'Noch keine Messungen.' : 'No measurements yet.'}
          </p>
          <p className="text-xs text-chrome-hint">
            {t('dlg.measureHint')}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-1">
          {measurements.map((m, i) => (
            <li key={i} className="flex items-center gap-2 rounded border border-chrome-border px-2 py-1.5 hover:bg-chrome-surface/40">
              <span className="w-6 shrink-0 text-center text-base text-accent" aria-hidden="true">
                {typeIcon(m)}
              </span>
              <span className="flex-1 text-xs text-chrome-text">
                <span className="mr-1 font-mono text-chrome-hint">#{i + 1}</span>
                {measurementLabel(m, displayUnit, lang, kinds[m.type])}
              </span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => removeMeasurement(i)}
                title={t('measurements.delete')}
                aria-label={t('measurements.delete')}
              >×</Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

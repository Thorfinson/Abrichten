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

/**
 * The measurements of this session. They live in the window (store/useUIStore), not in the project: the panel says
 * so, and "Export CSV" is the way to keep them. With none there is nothing to export, so there is no button for it;
 * the empty list offers to start measuring instead.
 */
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
  const close = (): void => setShowMeasurementPanel(false)
  // the distance tool (key 2), as the tool strip and the shortcut choose it
  const startMeasuring = (): void => {
    useUIStore.getState().setActiveTool('measure')
    close()
  }

  return (
    <Dialog
      title={t('measurements.title')}
      titleId="measurements-title"
      onClose={close}
      className="w-[480px]"
      headerExtra={measurements.length > 0 && (
        <Button variant="danger" size="sm" onClick={clearMeasurements}>{t('measurements.clearAll')}</Button>
      )}
      footer={<>
        {measurements.length > 0 && <>
          <span className="mr-auto text-xs text-chrome-muted">{t('measurements.count', { count: measurements.length })}</span>
          <Button variant="primary" onClick={handleExportCsv} data-testid="measurements-csv">{t('measurements.csv')}</Button>
        </>}
        <Button onClick={close}>{t('ui.close')}</Button>
      </>}
    >
      {measurements.length === 0 ? (
        <div className="py-6 text-center">
          <p className="mb-2 text-sm italic text-chrome-muted">{t('measurements.empty')}</p>
          <p className="mb-3 text-xs text-chrome-hint">{t('dlg.measureHint')}</p>
          <Button variant="ghost" size="sm" onClick={startMeasuring} data-testid="measurements-start">{t('measurements.start')}</Button>
        </div>
      ) : (
        <>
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
          {/* they are the window's, not the project's (review notes, panel 29) */}
          <p className="mt-3 text-[11px] leading-snug text-chrome-muted" data-testid="measurements-not-saved">{t('measurements.notSaved')}</p>
        </>
      )}
    </Dialog>
  )
}

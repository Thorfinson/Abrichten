import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUIStore } from '../../../store/useUIStore'
import { DEFAULT_PICTURE_SIZE, LIGHT_SETTINGS, PICTURE_SIZES, type LightSetting } from '../../../utils/viewLook'
import { Button, Select } from '../../ui/Dialog'
import { loweredOf } from './quality'
import { savePicture } from './picture'
import { useRealisticStatus } from './status'

/**
 * What the realistic look offers and says, in a strip over the canvas beside the tool strip (spec 12, parts 3 to 5):
 * the light as a person says it, "Save picture" in a chosen size, and what the look tells about itself — that it is
 * a view only, that it is drawn more simply on this machine, which materials have no look and are grey, how much of
 * the room it leaves out. Loaded with the look, never before (components/views3d/RealisticLook.tsx).
 */
export default function RealisticControls() {
  const { t, i18n } = useTranslation()
  const light = useUIStore((s) => s.realisticLight)
  const setLight = useUIStore((s) => s.setRealisticLight)
  const status = useRealisticStatus()
  const [sizeId, setSizeId] = useState(DEFAULT_PICTURE_SIZE.id)
  const [saving, setSaving] = useState(false)
  const size = PICTURE_SIZES.find((s) => s.id === sizeId) ?? DEFAULT_PICTURE_SIZE

  const save = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    // let the button say "Saving …" before the one long frame of the picture
    await new Promise((done) => setTimeout(done, 30))
    try {
      const { saved, fileName } = await savePicture(size)
      if (saved) useUIStore.getState().setExportStatus(t('look.picture.saved', { file: fileName }))
    } catch (err) {
      useUIStore.getState().setExportStatus(t('look.picture.failed', { reason: err instanceof Error ? err.message : String(err) }))
    } finally {
      setSaving(false)
    }
  }

  const lowered = loweredOf(status.tier).map((what) =>
    what === 'softShadows' ? t('look.quality.softShadows') : what === 'noContact' ? t('look.quality.noContact')
      : what === 'lowResolution' ? t('look.quality.lowResolution') : t('look.quality.noShadows'))
  const lightName = (l: LightSetting): string =>
    (l === 'dayLeft' ? t('look.light.dayLeft') : l === 'dayRight' ? t('look.light.dayRight') : l === 'dayFront' ? t('look.light.dayFront') : t('look.light.evening'))
  const noLook = status.noLook.map((m) => (m.name === undefined ? t('look.noMaterial', { id: m.id }) : (i18n.language === 'en' ? m.nameEn : m.name) ?? m.name))

  return (
    <div
      role="region"
      aria-label={t('look.controls')}
      data-testid="realistic-controls"
      data-ready={status.ready ? 'true' : 'false'}
      data-tier={status.tier}
      className="absolute top-2 left-16 z-10 flex max-w-[min(34rem,calc(100%-5rem))] flex-col gap-1 rounded-md border border-chrome-border bg-chrome-bg/90 px-2 py-1.5 text-meta text-chrome-secondary shadow-lg select-none"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label className="flex items-center gap-1.5">
          <span className="text-chrome-muted">{t('look.light.label')}</span>
          <Select dense data-testid="realistic-light" value={light} onChange={(e) => setLight(e.target.value as LightSetting)}>
            {LIGHT_SETTINGS.map((l) => <option key={l} value={l}>{lightName(l)}</option>)}
          </Select>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-chrome-muted">{t('look.picture.size')}</span>
          <Select dense data-testid="picture-size" value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
            {PICTURE_SIZES.map((s) => <option key={s.id} value={s.id}>{t('look.picture.sizeOption', { width: s.width, height: s.height })}</option>)}
          </Select>
        </label>
        <Button size="xs" data-testid="save-picture" disabled={saving || !status.ready} onClick={() => void save()}>
          {saving ? t('look.picture.saving') : t('look.picture.save')}
        </Button>
      </div>
      <p data-testid="realistic-view-only" className="text-chrome-muted">{t('look.picture.viewOnly')}</p>
      {lowered.length > 0 && <p data-testid="realistic-note-quality">{t('look.quality.lowered', { what: lowered.join(', ') })}</p>}
      {noLook.length > 0 && <p data-testid="realistic-note-no-look">{t('look.noLook', { names: noLook.join(', ') })}</p>}
      {status.roomNotDrawn > 0 && <p data-testid="realistic-note-room">{t('look.roomNotDrawn', { count: status.roomNotDrawn })}</p>}
    </div>
  )
}

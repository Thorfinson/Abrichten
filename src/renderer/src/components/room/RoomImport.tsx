import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStore } from '../../store/useProjectStore'
import { useDesignHint, useDesignLocked } from '../../hooks/useDesignLocked'
import { Button, FIELD_CLASS, segmentClass } from '../ui/Dialog'
import { useWindowLang } from '../../hooks/useTexts'
import { withTextSource } from '../../store/textSource'
import { isLang } from '../../utils/texts'
import type { Lang } from '../../types/furniture'
import { importedRoom, MAX_ROOM_DESCRIPTION_CHARS, readRoomDescription, takenElements, type RoomImportRead } from '../../utils/roomImport'

/**
 * A room from a JSON description in the window (spec 07 item 8): pasted, or read from a file chosen in the
 * system's file dialog. It is read as a file is read; an element that reading would change is refused and said
 * with what would change (utils/roomImport, the same rule as the headless path), the others are taken. Then the
 * room is replaced by them, or they are added to it (an element with an id the room has replaces it, its values
 * keep what they replace in their history). One undo step, through the store's setRoom and its design lock.
 */
export function RoomImport({ onDone }: { onDone: (message: string | null) => void }) {
  const { t, i18n } = useTranslation()
  const room = useProjectStore((s) => s.project.room)
  const setRoom = useProjectStore((s) => s.setRoom)
  const locked = useDesignLocked()
  const { readOnly } = useDesignHint()
  const [text, setText] = useState('')
  const [read, setRead] = useState<RoomImportRead | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>(room?.elements.length ? 'merge' : 'replace')
  // the language the description's texts are in: the window's until chosen
  const stated = useProjectStore((s) => s.project.textLanguage)
  const textLanguage = isLang(stated) ? stated : undefined
  const windowLang = useWindowLang()
  const [writtenIn, setWrittenIn] = useState<Lang>(windowLang)
  const file = useRef<HTMLInputElement>(null)
  const tr = (key: string, params?: Record<string, unknown>): string => t(key, params ?? {})

  const check = (content: string): void => setRead(readRoomDescription(content, room, tr, i18n.language))
  const pick = async (f: File | undefined): Promise<void> => {
    if (!f) return
    if (f.size > MAX_ROOM_DESCRIPTION_CHARS) { setRead({ ok: false, error: t('room.import.tooLarge') }); return }
    const content = await f.text()
    setText(content)
    check(content)
  }

  const taken = read?.ok ? takenElements(read.entries).length : 0
  const refused = read?.ok ? read.entries.filter((e) => e.refused.length).length : 0
  const apply = (): void => {
    if (!read?.ok || locked) return
    const before = useProjectStore.getState().project
    // a person's change, its new elements written in the language the description is in (store/textSource)
    withTextSource({ writer: 'person', writtenIn }, () => setRoom(importedRoom(room, read, mode)))
    const changed = useProjectStore.getState().project !== before
    onDone(changed ? t('room.import.done', { taken, refused }) : t('room.import.nothing'))
  }

  return (
    <div data-testid="room-import" className="text-xs">
      <h3 className="mb-1 text-sm font-semibold">{t('room.import.title')}</h3>
      <p className="mb-2 text-chrome-muted">{t('room.import.hint')}</p>
      <textarea
        data-testid="room-import-text"
        aria-label={t('room.import.textLabel')}
        value={text}
        rows={6}
        spellCheck={false}
        placeholder='{ "elements": [ … ] }'
        onChange={(e) => { setText(e.target.value); setRead(null) }}
        className={`${FIELD_CLASS} w-full font-mono`}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {/* the system's own file dialog (Electron shows it for a file input); the content is read here, nothing is opened as a project */}
        <input ref={file} type="file" accept=".json,application/json" className="hidden" data-testid="room-import-file"
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        <Button onClick={() => file.current?.click()} data-testid="room-import-choose">{t('room.import.choose')}</Button>
        <Button onClick={() => check(text)} disabled={!text.trim()} data-testid="room-import-check">{t('room.import.check')}</Button>
      </div>

      {read && !read.ok && <div role="alert" data-testid="room-import-error" className="mt-2 text-danger-text">{read.error}</div>}
      {read?.ok && (
        <div className="mt-3">
          <div className="mb-1 text-chrome-secondary" data-testid="room-import-summary">{t('room.import.summary', { taken, refused })}</div>
          {read.entries.map((e) => (
            <div key={e.n} data-testid="room-import-entry" data-state={e.refused.length ? 'refused' : e.replaces ? 'replaces' : 'added'}
              className={`mb-1 rounded border px-2 py-1 ${e.refused.length ? 'border-danger/50' : 'border-chrome-border'}`}>
              <div className="flex gap-2">
                <span className="font-semibold">{e.name}</span>
                <span className={e.refused.length ? 'text-danger-text' : 'text-chrome-muted'}>
                  {e.refused.length ? t('room.import.refused') : e.replaces ? t('room.import.replaces') : t('room.import.added')}
                </span>
              </div>
              {e.refused.map((line, i) => <div key={`r${i}`} className="text-danger-text" data-testid="room-import-refusal">{line}</div>)}
              {e.notes.map((line, i) => <div key={`n${i}`} className="text-chrome-muted">{line}</div>)}
            </div>
          ))}
          {/* the language the description's texts are written in, where the project states one for its texts: a new
              element says it is written in the other (spec 13, store/textActions madeIn) */}
          {textLanguage && (
            <div role="radiogroup" aria-label={t('texts.room.importLanguage')} className="mt-2 flex flex-wrap items-center gap-1" data-testid="room-import-language">
              <span className="text-chrome-muted">{t('texts.room.importLanguage')}</span>
              {(['de', 'en'] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={writtenIn === l} className={segmentClass(writtenIn === l)} onClick={() => setWrittenIn(l)}
                  data-testid={`room-import-language-${l}`}>{t(`texts.print.${l}`)}</button>
              ))}
            </div>
          )}
          <div role="radiogroup" aria-label={t('room.import.mode')} className="mt-2 flex flex-wrap gap-3">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" name="room-import-mode" data-testid="room-import-mode-merge" checked={mode === 'merge'} onChange={() => setMode('merge')} />
              {t('room.import.merge')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="radio" name="room-import-mode" data-testid="room-import-mode-replace" checked={mode === 'replace'} onChange={() => setMode('replace')} />
              {t('room.import.replace')}
            </label>
          </div>
        </div>
      )}

      <div className="mt-3 flex justify-end gap-2">
        <Button onClick={() => onDone(null)} data-testid="room-import-cancel">{t('room.edit.cancel')}</Button>
        <Button variant="primary" onClick={apply} disabled={locked || !read?.ok || taken === 0} title={locked ? readOnly : undefined} data-testid="room-import-apply">
          {t('room.import.apply', { count: taken })}
        </Button>
      </div>
    </div>
  )
}

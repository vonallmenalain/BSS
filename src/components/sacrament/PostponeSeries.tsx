import { useMemo, useState } from 'react'
import { useToast } from '@/contexts/ToastContext'
import { ChoiceButton } from '@/components/ui/ChoiceButton'
import { Modal } from '@/components/ui/Modal'
import { formatDateLong, formatDateShort, toDateInput } from '@/lib/dates'
import { moveTargets, nextOccurrence, shiftDays, type SeriesOccurrence } from '@/lib/series'
import type { AnnouncementSeries } from '@/lib/types'
import { moveOccurrence, postponeSeries, restoreSchedule } from '@/services/announcementSeries'

/** «So., 13.12.2026» aus «2026-12-13» */
function dayLabel(key: string): string {
  return formatDateShort(new Date(`${key}T12:00:00`))
}

/** «Sonntag, 13. Dezember 2026» aus «2026-12-13» */
function longLabel(key: string): string {
  return formatDateLong(new Date(`${key}T12:00:00`))
}

/** Was unter einem Ziel steht: wann sie wieder kommt und was bis dahin ausfällt. */
function targetHint(target: SeriesOccurrence): string {
  const again = `Wieder am ${dayLabel(target.date)}`
  return target.missed <= 1
    ? `${again} – nur dieser Sonntag fällt aus.`
    : `${again} – bis dahin fällt sie ${target.missed}-mal aus.`
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Eine wiederkehrende Bekanntmachung verschieben oder einmalig verlegen.
 *
 * Zwei Fragen, und beide kommen vor:
 *
 * - **Später wieder** – «heute nicht». Dann ruht die Serie bis zum nächsten
 *   Termin, dem übernächsten oder bis zu einem Tag nach Wahl und kommt am
 *   ersten Termin danach wieder (`pauses`). Dieselben Ziele wie beim
 *   Verschieben eines Punktes der Tagesordnung (siehe `DeferMenu`).
 * - **Nur diesmal an einem anderen Sonntag** – «diesmal früher» oder
 *   «diesmal eine Woche später». Nur dieser eine Termin wandert, auch an
 *   einen Sonntag ausserhalb des Rhythmus; alle anderen bleiben, wo sie
 *   sind (`moves`). Findet der Potluck diesen Monat am 3. statt am 4.
 *   Sonntag statt, rücken beide Ankündigungen eine Woche nach vorn.
 *
 * Die Serie selbst bleibt, wie sie ist: Wortlaut, Rhythmus und Ende ändern
 * sich nicht. Zurück geht es gleich danach über «Rückgängig» in der Meldung,
 * später im Fenster der Serie unter «Bekanntmachungen».
 *
 * Erst gezeichnet, wenn jemand hinsieht – wie `DeferMenu`.
 */
export function PostponeSeriesDialog({
  series,
  dateKey,
  label,
  onClose,
}: {
  series: AnnouncementSeries
  /** Der Sonntag, dessen Termin verschoben oder verlegt wird */
  dateKey: string
  /** Der Wortlaut, wie er an diesem Sonntag lautet */
  label: string
  onClose: () => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [custom, setCustom] = useState('')
  const [moveTo, setMoveTo] = useState('')

  const next = nextOccurrence(series, dateKey)
  const afterNext = next ? nextOccurrence(series, dateKey, shiftDays(next.date, 1)) : null

  // Frühestens am Tag danach: Auf diesen Sonntag zu verschieben hiesse, gar
  // nicht zu verschieben.
  const earliest = shiftDays(dateKey, 1)
  const customValid = DAY_KEY.test(custom) && custom >= earliest
  const customTarget = customValid ? nextOccurrence(series, dateKey, custom) : null

  // Verlegt wird nicht in die Vergangenheit – was gesagt wurde, bleibt gesagt.
  const targets = useMemo(
    () => moveTargets(series, dateKey, toDateInput(new Date())),
    [series, dateKey],
  )
  const earlier = targets.filter((key) => key < dateKey)
  const later = targets.filter((key) => key > dateKey)

  const ends = series.endDate ? ` – die Serie endet am ${dayLabel(series.endDate)}` : ''

  /** Schreiben, melden – und «Rückgängig» auf den Stand von vorher anbieten. */
  const run = async (write: () => Promise<unknown>, message: string) => {
    setBusy(true)
    try {
      await write()
      // `series` ist der Stand von vorher – genau der, zu dem «Rückgängig»
      // zurückkehrt.
      toast.undo(message, () =>
        restoreSchedule(series).then(
          () => undefined,
          (error: unknown) => {
            console.error(error)
            toast.error('Zurückholen fehlgeschlagen.')
          },
        ),
      )
      onClose()
    } catch (error) {
      console.error(error)
      toast.error('Speichern fehlgeschlagen.')
      setBusy(false)
    }
  }

  const postpone = (target: SeriesOccurrence) =>
    void run(
      () => postponeSeries(series, dateKey, target.date),
      `Verschoben – wieder am ${dayLabel(target.date)}.`,
    )

  const move = () => {
    if (!moveTo) return
    void run(
      () => moveOccurrence(series, dateKey, moveTo),
      `Verlegt – diesmal am ${dayLabel(moveTo)}.`,
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Verschieben"
      description="Wortlaut und Rhythmus der Serie bleiben, wie sie sind."
      size="sm"
      footer={
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
          Abbrechen
        </button>
      }
    >
      <p className="mb-4 line-clamp-3 text-sm whitespace-pre-line text-slate-600 dark:text-slate-300">
        «{label}»
      </p>

      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        Später wieder
      </h3>
      {next ? (
        <div className="space-y-2">
          <ChoiceButton
            label="Nächster Termin"
            hint={targetHint(next)}
            disabled={busy}
            onClick={() => postpone(next)}
            autoFocus
          />
          {afterNext && (
            <ChoiceButton
              label="Übernächster Termin"
              hint={targetHint(afterNext)}
              disabled={busy}
              onClick={() => postpone(afterNext)}
            />
          )}

          <div className="rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-700">
            <label className="text-sm font-medium" htmlFor={`postpone-date-${series.id}`}>
              Erst wieder ab einem Datum
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id={`postpone-date-${series.id}`}
                type="date"
                className="input min-w-0 flex-1"
                min={earliest}
                max={series.endDate ?? undefined}
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
              />
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={busy || !customTarget}
                onClick={() => customTarget && postpone(customTarget)}
              >
                Verschieben
              </button>
            </div>
            <p className="hint mt-2">
              {customTarget
                ? targetHint(customTarget)
                : customValid
                  ? `Ab diesem Tag ist kein Termin mehr geplant${ends}.`
                  : 'Sie kommt am ersten Termin an oder nach diesem Tag wieder.'}
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          Nach diesem Sonntag ist kein Termin mehr geplant{ends}. Soll sie heute wegfallen, geht das
          unter «Bekanntmachungen» über den Papierkorb.
        </p>
      )}

      {/* Bei einer Serie, die jeden Sonntag gilt, gibt es keinen Sonntag, an
          den sich ein einzelner Termin verlegen liesse – dann fehlt der Teil. */}
      {targets.length > 0 && (
        <>
          <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Nur diesmal an einem anderen Sonntag
          </h3>
          <div className="rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-700">
            <label className="text-sm font-medium" htmlFor={`move-date-${series.id}`}>
              Einmalig verlegen – früher oder später
            </label>
            <div className="mt-2 flex gap-2">
              <select
                id={`move-date-${series.id}`}
                className="input min-w-0 flex-1"
                value={moveTo}
                onChange={(event) => setMoveTo(event.target.value)}
              >
                <option value="">Sonntag wählen …</option>
                {earlier.length > 0 && (
                  <optgroup label="Früher">
                    {earlier.map((key) => (
                      <option key={key} value={key}>
                        {longLabel(key)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {later.length > 0 && (
                  <optgroup label="Später">
                    {later.map((key) => (
                      <option key={key} value={key}>
                        {longLabel(key)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={busy || !moveTo}
                onClick={move}
              >
                Verlegen
              </button>
            </div>
            <p className="hint mt-2">
              {moveTo
                ? `Diesmal am ${dayLabel(moveTo)} statt am ${dayLabel(dateKey)} – danach wieder im gewohnten Rhythmus.`
                : 'Nur dieser Termin wandert; alle anderen bleiben, wo sie sind.'}
            </p>
          </div>
        </>
      )}
    </Modal>
  )
}

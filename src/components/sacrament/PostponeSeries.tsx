import { useState } from 'react'
import { useToast } from '@/contexts/ToastContext'
import { ChoiceButton } from '@/components/ui/ChoiceButton'
import { Modal } from '@/components/ui/Modal'
import { formatDateShort } from '@/lib/dates'
import { nextOccurrence, shiftDays, type SeriesOccurrence } from '@/lib/series'
import type { AnnouncementSeries } from '@/lib/types'
import { postponeSeries, restorePauses } from '@/services/announcementSeries'

/** «So, 13.12.2026» aus «2026-12-13» */
function dayLabel(key: string): string {
  return formatDateShort(new Date(`${key}T12:00:00`))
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
 * Eine wiederkehrende Bekanntmachung auf später verschieben.
 *
 * «Heute nicht» heisst meistens: am nächsten Termin. Manchmal aber auch
 * «erst nach den Feiertagen» – dann über mehrere Termine hinweg. Darum
 * dieselben Ziele wie beim Verschieben eines Punktes der Tagesordnung (siehe
 * `DeferMenu`): der nächste Termin, der übernächste und ein Tag nach Wahl.
 * Bei jedem Ziel steht, an welchem Sonntag sie wieder kommt – beim Tag nach
 * Wahl ist das der erste Termin an oder nach diesem Tag, denn ausserhalb
 * ihres Rhythmus erscheint eine Serie nie.
 *
 * Die Serie selbst bleibt, wie sie ist: Wortlaut, Rhythmus und Ende ändern
 * sich nicht, sie ruht bloss eine Weile (`pauses`). Aufheben lässt sich das
 * gleich danach über «Rückgängig» in der Meldung, später im Fenster der
 * Serie unter «Bekanntmachungen».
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
  /** Der Sonntag, an dem verschoben wird – er fällt bereits aus */
  dateKey: string
  /** Der Wortlaut, wie er an diesem Sonntag lautet */
  label: string
  onClose: () => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [custom, setCustom] = useState('')

  const next = nextOccurrence(series, dateKey)
  const afterNext = next ? nextOccurrence(series, dateKey, shiftDays(next.date, 1)) : null

  // Frühestens am Tag danach: Auf diesen Sonntag zu verschieben hiesse, gar
  // nicht zu verschieben.
  const earliest = shiftDays(dateKey, 1)
  const customValid = DAY_KEY.test(custom) && custom >= earliest
  const customTarget = customValid ? nextOccurrence(series, dateKey, custom) : null

  const ends = series.endDate ? ` – die Serie endet am ${dayLabel(series.endDate)}` : ''

  const run = async (target: SeriesOccurrence) => {
    setBusy(true)
    try {
      await postponeSeries(series, dateKey, target.date)
      // `series` ist der Stand von vorher – genau der, zu dem «Rückgängig»
      // zurückkehrt.
      toast.undo(`Verschoben – wieder am ${dayLabel(target.date)}.`, () =>
        restorePauses(series).then(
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
      toast.error('Verschieben fehlgeschlagen.')
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Verschieben"
      description="An diesem Sonntag fällt sie aus. Am gewählten Termin kommt sie wieder, danach im gewohnten Rhythmus."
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

      {next ? (
        <div className="space-y-2">
          <ChoiceButton
            label="Nächster Termin"
            hint={targetHint(next)}
            disabled={busy}
            onClick={() => void run(next)}
            autoFocus
          />
          {afterNext && (
            <ChoiceButton
              label="Übernächster Termin"
              hint={targetHint(afterNext)}
              disabled={busy}
              onClick={() => void run(afterNext)}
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
                onClick={() => customTarget && void run(customTarget)}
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
    </Modal>
  )
}

import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Eine Wahl in einem Fenster – was sie ist und, darunter, wohin sie führt.
 *
 * Ein Griff darauf führt sie sofort aus; es gibt kein «Weiter» und kein
 * «Speichern» danach. Deshalb steht in der zweiten Zeile, was geschehen
 * wird, und nicht bloss, was die Wahl heisst: «Zwei Wochen später» ist bei
 * einer Sitzung alle vierzehn Tage dieselbe Sitzung wie «eine Woche», und
 * ohne diese Zeile wäre das erst nach dem Griff zu sehen.
 *
 * Gebraucht beim Verschieben – eines Punktes der Tagesordnung wie einer
 * wiederkehrenden Bekanntmachung.
 */
export function ChoiceButton({
  label,
  hint,
  disabled,
  onClick,
  autoFocus = false,
}: {
  label: string
  hint: string
  disabled: boolean
  onClick: () => void
  /** Das Fenster beginnt hier und nicht in einem Datumsfeld (siehe `Modal`). */
  autoFocus?: boolean
}) {
  return (
    <button
      type="button"
      className={cn(
        'flex w-full items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-left transition',
        'hover:border-brand-400 hover:bg-brand-50 disabled:opacity-60',
        'dark:border-slate-700 dark:hover:bg-brand-950',
      )}
      disabled={disabled}
      onClick={onClick}
      data-autofocus={autoFocus ? true : undefined}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden />
    </button>
  )
}

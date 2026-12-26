import { useState } from 'react'
import { Check } from 'lucide-react'
import type { KiCard, KiCardStatus } from '@/lib/kiCards'
import { cn } from '@/lib/utils'
import { confirmCard, dropCard, undoCard } from '@/services/kiSession'
import type { KiWorld } from '@/services/kiWorld'

const STATUS: Record<KiCardStatus, { text: string; color: string }> = {
  open: { text: 'Vorschlag', color: 'text-brand-700 dark:text-brand-300' },
  done: { text: 'Erledigt', color: 'text-emerald-700 dark:text-emerald-400' },
  dropped: { text: 'Verworfen', color: 'text-slate-500 dark:text-slate-400' },
  failed: { text: 'Nicht erledigt', color: 'text-red-600 dark:text-red-400' },
  undone: { text: 'Rückgängig gemacht', color: 'text-slate-500 dark:text-slate-400' },
}

/**
 * Die Karten einer Antwort: was der Assistent getan hat oder tun möchte.
 *
 * Sind mehrere offen, genügt ein Knopf für alle. Bestätigt wird der Reihe
 * nach – zwei Ansprachen am selben Sonntag bekommen so nicht denselben Platz.
 */
export function KiCards({
  cards,
  world,
  locked,
}: {
  cards: KiCard[]
  world: KiWorld
  /** Solange der Assistent arbeitet, bleibt alles stehen. */
  locked: boolean
}) {
  const [busy, setBusy] = useState<number | null>(null)
  if (cards.length === 0) return null

  const open = cards.filter((card) => card.status === 'open')
  const act = async (list: KiCard[], what: (nr: number) => Promise<void>) => {
    for (const { nr } of list) {
      setBusy(nr)
      await what(nr)
    }
    setBusy(null)
  }
  const confirm = (nr: number) => confirmCard(nr, world)

  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {cards.map((card) => (
          <Card
            key={card.nr}
            card={card}
            busy={busy === card.nr}
            locked={locked || busy !== null}
            onConfirm={() => void act([card], confirm)}
            onUndo={() => void act([card], undoCard)}
          />
        ))}
      </ul>
      {open.length > 1 && (
        <button
          type="button"
          className="btn-primary w-full"
          disabled={locked || busy !== null}
          onClick={() => void act(open, confirm)}
        >
          Alle {open.length} bestätigen
        </button>
      )}
    </div>
  )
}

function Card({
  card,
  busy,
  locked,
  onConfirm,
  onUndo,
}: {
  card: KiCard
  busy: boolean
  locked: boolean
  onConfirm: () => void
  onUndo: () => void
}) {
  const { status } = card
  const over = status === 'dropped' || status === 'undone'
  return (
    <li
      aria-label={card.title}
      className={cn(
        'rounded-xl border p-3',
        status === 'open'
          ? 'border-brand-300 bg-brand-50 dark:border-brand-700 dark:bg-brand-950'
          : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60',
      )}
    >
      <p className={cn('flex items-center gap-1.5 text-xs font-semibold', STATUS[status].color)}>
        {status === 'done' && <Check className="size-4" aria-hidden />}
        {STATUS[status].text}
        {/* Die Nummer braucht es, weil der Assistent sie nennt: «V3 musst du noch bestätigen.» */}
        <span className="ml-auto font-normal text-slate-400">V{card.nr}</span>
      </p>

      <div className={cn(over && 'opacity-60')}>
        <p className={cn('mt-0.5 text-sm font-semibold', over && 'line-through')}>{card.title}</p>
        {card.lines.length > 0 && (
          <dl className="mt-1.5 space-y-0.5 text-sm">
            {card.lines.map(({ name, value }) => (
              <div key={name} className="flex gap-2">
                <dt className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{name}</dt>
                <dd className="max-h-48 min-w-0 flex-1 overflow-y-auto whitespace-pre-line text-slate-700 [overflow-wrap:anywhere] dark:text-slate-300">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {card.note && !over && <p className="hint mt-2">{card.note}</p>}
      {card.error && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {card.error}
        </p>
      )}

      {status === 'open' && (
        <div className="mt-3 flex gap-2">
          <button type="button" className="btn-primary" disabled={locked} onClick={onConfirm}>
            {busy ? 'Einen Moment …' : 'Bestätigen'}
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={locked}
            onClick={() => dropCard(card.nr)}
          >
            Verwerfen
          </button>
        </div>
      )}
      {status === 'done' && (
        <button
          type="button"
          className="btn-ghost btn-sm mt-1.5 -ml-2"
          disabled={locked}
          onClick={onUndo}
        >
          {busy ? 'Einen Moment …' : 'Rückgängig'}
        </button>
      )}
    </li>
  )
}

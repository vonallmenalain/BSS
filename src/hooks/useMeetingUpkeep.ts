import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useMeetings, useOpenItems } from '@/hooks/useFirestore'
import { useOnlineStatus } from '@/hooks/useLocalStorage'
import { useNow } from '@/hooks/useNow'
import { meetingsToClose, planPoolMoves } from '@/lib/meetingUpkeep'
import { movePoolItems } from '@/services/agenda'
import { closeMeeting } from '@/services/meetings'

/**
 * Wie oft nachgesehen wird, ob eine Sitzung reif zum Abschliessen ist.
 *
 * Minütlich – wie die übrigen Zeitangaben im Rahmen der App. «Spätestens 24
 * Stunden» soll auch gelten, wenn die App über Nacht offen liegt.
 */
const CHECK_EVERY_MS = 60_000

/**
 * Schliesst liegengebliebene Sitzungen ab und legt wartende Pendenzen in die
 * nächste Sitzung – im Hintergrund, sobald jemand die App öffnet.
 *
 * Was wann geschieht, rechnet `lib/meetingUpkeep`:
 *
 *  1. Eine Sitzung, die 24 Stunden nach ihrem Beginn noch nicht
 *     abgeschlossen ist, wird abgeschlossen (`closeMeeting`). Was in ihr
 *     offen war, rutscht als Pendenz in die nächste geplante Sitzung – oder,
 *     ist keine geplant, in den Sammelkorb.
 *  2. Was im Sammelkorb liegt, wandert in die nächste geplante Sitzung, in
 *     die es gehört (`movePoolItems`).
 *
 * Erst das eine, dann das andere: Das Abschliessen füllt den Sammelkorb
 * womöglich erst, und das Übernehmen soll mit dem Stand danach rechnen.
 *
 * **Der Client tut das, wie bei den Monatspendenzen** (siehe
 * `hooks/useMonthlyDuties`): Wer als Erster hinsieht, erledigt es. Nur mit
 * Vollzugriff und nur mit Verbindung – ohne Netz rechnete ein Gerät mit
 * einem Stand, den ein anderes längst überholt haben kann.
 *
 * Jeder Schritt wird je Sitzung und Eintrag höchstens einmal versucht. Geht
 * er schief (keine Verbindung, keine Berechtigung), wird er beim nächsten
 * Start nachgeholt – statt hier in einer Schleife immer wieder anzulaufen.
 */
export function useMeetingUpkeep(): void {
  const { isApproved, profile } = useAuth()
  const online = useOnlineStatus()
  const now = useNow(CHECK_EVERY_MS)

  // Alle Sitzungen: Auch eine längst vergangene, die nie jemand abgeschlossen
  // hat, soll ihr Offenes weitergeben.
  const { data: meetings, loading: meetingsLoading } = useMeetings(Number.POSITIVE_INFINITY)
  const { data: items, loading: itemsLoading } = useOpenItems()

  const ready = isApproved && online && !meetingsLoading && !itemsLoading

  const toClose = useMemo(
    () => (ready ? meetingsToClose(meetings, now) : []),
    [ready, meetings, now],
  )
  const moves = useMemo(
    () => (ready ? planPoolMoves(items, meetings, now) : []),
    [ready, items, meetings, now],
  )

  /* Ein Durchgang nach dem anderen – geschrieben wird in denselben Bestand,
     aus dem gelesen wird (siehe `useEnsureMonthlyDuties`). */
  const running = useRef(false)
  /* Was schon versucht wurde: «close:<Sitzung>» und «move:<Eintrag>><Sitzung>». */
  const tried = useRef(new Set<string>())
  /* Stösst nach einem Durchgang den nächsten an – das Abschliessen ändert,
     was danach zu übernehmen ist. */
  const [round, setRound] = useState(0)

  useEffect(() => {
    if (running.current || !profile) return

    const close = toClose.filter((id) => !tried.current.has(`close:${id}`))
    const move =
      close.length > 0
        ? []
        : moves.filter((entry) => !tried.current.has(`move:${entry.item.id}>${entry.meetingId}`))
    if (close.length === 0 && move.length === 0) return

    close.forEach((id) => tried.current.add(`close:${id}`))
    move.forEach((entry) => tried.current.add(`move:${entry.item.id}>${entry.meetingId}`))
    running.current = true

    const actor = { id: profile.id, name: profile.displayName }
    void (async () => {
      // Die älteste zuerst: Ihr Offenes rutscht so durch bis in die nächste
      // Sitzung, die noch bevorsteht. Scheitert eine, kommen die übrigen
      // trotzdem dran.
      for (const id of close) {
        await closeMeeting(id).catch((error: unknown) => console.error('[sitzungen]', error))
      }
      if (move.length > 0) await movePoolItems(move, actor)
    })()
      .catch((error: unknown) => {
        // Kein Toast: Das läuft im Hintergrund, ohne dass jemand danach
        // gefragt hat. Beim nächsten Start wird es nachgeholt.
        console.error('[sitzungen]', error)
      })
      .finally(() => {
        running.current = false
        setRound((current) => current + 1)
      })
  }, [toClose, moves, profile, round])
}

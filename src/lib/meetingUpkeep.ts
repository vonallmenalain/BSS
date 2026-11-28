// Mit Dateiendung, damit sich das Modul auch ohne Bundler ausführen lässt
// (`node --test`). Vite und TypeScript lösen das genauso auf.
import { toDate } from './dates.ts'
import { itemWaits } from './defer.ts'
import { isUpcomingMeeting } from './meetingScope.ts'
import { isDutyItem } from './monthlyDuties.ts'
import { dayKey, normalizeStanding } from './standing.ts'
import { OPEN_STATUSES, type AgendaItem, type Meeting } from './types.ts'

/**
 * Was zwischen den Sitzungen von selbst geschieht.
 *
 * Zwei Dinge hingen bisher an einem Handgriff, den man leicht vergisst:
 *
 *  1. **Abschliessen.** Eine Sitzung, die niemand abschloss, blieb «Geplant»
 *     oder «Läuft» stehen – und mit ihr alles, was in ihr offen war. Die
 *     Pendenzen kamen nie in der nächsten Sitzung an. Jetzt schliesst sich
 *     eine Sitzung spätestens 24 Stunden nach ihrem Beginn selbst ab, genau
 *     so, als hätte jemand «Abschliessen» gedrückt (siehe `closeMeeting`).
 *  2. **Übernehmen.** Was ohne Sitzung im Sammelkorb lag, wartete darauf,
 *     dass jemand die nächste Sitzung öffnete und «Pendenzen übernehmen»
 *     wählte. Wer bloss eine Sitzung plante, fand sie leer vor und oben in
 *     der Liste die gelbe Meldung. Jetzt findet jede wartende Pendenz von
 *     selbst in die nächste Sitzung, sobald eine geplant ist.
 *
 * Steht keine Sitzung an, bleibt alles wie bisher: Die Pendenzen warten im
 * Sammelkorb, stehen unter «Pendenzen», und die gelbe Meldung sagt, dass sie
 * auf eine Sitzung warten.
 *
 * Hier wird nur gerechnet – ohne Firestore und ohne React; geprüft in
 * `tests/meeting-upkeep.test.ts`. Geschrieben wird in
 * `hooks/useMeetingUpkeep`.
 */

/** Wie lange nach ihrem Beginn eine Sitzung offen bleiben darf. */
export const AUTO_CLOSE_AFTER_MS = 24 * 60 * 60 * 1000

type MeetingLike = Pick<Meeting, 'id' | 'status' | 'date'>

/**
 * Ist diese Sitzung reif zum Abschliessen?
 *
 * Ja, sobald seit ihrem Beginn 24 Stunden vergangen sind und sie noch nicht
 * abgeschlossen ist – ob gestartet oder nicht. Auch eine Sitzung, die nie
 * jemand gestartet hat, hat in aller Regel stattgefunden; was in ihr nicht
 * abgehakt wurde, gehört in die nächste.
 */
export function isOverdueMeeting(meeting: Pick<Meeting, 'status' | 'date'>, now: number): boolean {
  if (meeting.status === 'closed') return false
  const date = toDate(meeting.date)
  return date !== null && date.getTime() + AUTO_CLOSE_AFTER_MS <= now
}

/**
 * Die Sitzungen, die jetzt abzuschliessen sind – die älteste zuerst.
 *
 * Die Reihenfolge zählt: Blieben zwei Sitzungen liegen, wandert das Offene
 * der ersten in die zweite und mit ihr weiter in die nächste, die noch
 * bevorsteht. Umgekehrt landete es in einer Sitzung, die schon vorbei ist.
 */
export function meetingsToClose(meetings: MeetingLike[], now: number): string[] {
  return meetings
    .filter((meeting) => isOverdueMeeting(meeting, now))
    .map((meeting) => ({ id: meeting.id, time: toDate(meeting.date)?.getTime() ?? 0 }))
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
    .map((meeting) => meeting.id)
}

/**
 * Liegt dieser Eintrag im Sammelkorb?
 *
 * Offen und ohne Sitzung – aber keine Monatspendenz: Die hat ebenfalls keine
 * Sitzung, wartet aber auf keine (siehe `lib/monthlyDuties`).
 */
export function isPoolItem(item: Pick<AgendaItem, 'meetingId' | 'status' | 'dutyId'>): boolean {
  return !item.meetingId && !isDutyItem(item) && OPEN_STATUSES.includes(item.status)
}

/** Eine Sitzung, wie die Rechnung sie braucht. */
interface Slot {
  id: string
  /** Beginn in Millisekunden */
  time: number
  /** «2026-12-03» */
  day: string
  /** Kann sie jetzt noch etwas aufnehmen? */
  open: boolean
}

/**
 * Alle Sitzungen mit Datum, nach Beginn sortiert.
 *
 * Aufnehmen kann eine Sitzung, die noch ansteht oder gerade läuft
 * (`isUpcomingMeeting`) und nicht schon reif zum Abschliessen ist. Eine
 * Sitzung von gestern, die niemand abgeschlossen hat, ist kein Ziel mehr –
 * was hineinkäme, rutschte beim Abschliessen gleich weiter.
 */
function slotsOf(meetings: MeetingLike[], now: number): Slot[] {
  return meetings
    .map((meeting) => {
      const date = toDate(meeting.date)
      if (!date) return null
      return {
        id: meeting.id,
        time: date.getTime(),
        day: dayKey(date),
        open: isUpcomingMeeting(meeting, now) && !isOverdueMeeting(meeting, now),
      }
    })
    .filter((slot): slot is Slot => slot !== null)
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
}

/**
 * Die Sitzung, in die ein Eintrag aus dem Sammelkorb gehört – oder `null`.
 *
 * Die erste offene Sitzung, an deren Tag er dran ist: Eine ständige Pendenz,
 * die auf den Oktober gesetzt ist, und ein Punkt, der auf den 1. Januar
 * verschoben wurde, warten auf eine Sitzung, die spät genug liegt
 * (`itemWaits`) – dieselbe Frage, die «Pendenzen übernehmen» stellt.
 *
 * **Nie zurück in eine Sitzung, die er eben verlassen hat.** Wer einen Punkt
 * auf «Nächste Sitzung» verschiebt, solange noch keine nächste geplant ist,
 * legt ihn in den Sammelkorb; ebenso das Abhaken einer ständigen Pendenz
 * «jede Sitzung». Die Sitzung von heute Abend ist dann aber noch offen – und
 * holte ihn sich sofort zurück. Deshalb kommt nur eine Sitzung in Frage, die
 * **nach** jeder liegt, aus der er verschoben (`deferredFrom`) oder in der er
 * abgehakt wurde (`standing.doneIn`).
 */
function targetFor(item: AgendaItem, slots: Slot[]): string | null {
  const left = new Set([
    ...Object.keys(item.deferredFrom ?? {}),
    ...(normalizeStanding(item.standing)?.doneIn ?? []),
  ])
  let after = Number.NEGATIVE_INFINITY
  for (const slot of slots) if (left.has(slot.id)) after = Math.max(after, slot.time)

  const target = slots.find(
    (slot) => slot.open && !left.has(slot.id) && slot.time > after && !itemWaits(item, slot.day),
  )
  return target?.id ?? null
}

/** Ein Eintrag, der aus dem Sammelkorb in eine Sitzung wandert. */
export interface PoolMove {
  item: AgendaItem
  meetingId: string
  /** Sein Platz dort – hinter allem, was schon dasteht */
  order: number
}

/**
 * Was aus dem Sammelkorb jetzt in eine Sitzung wandert.
 *
 * Die Einträge behalten untereinander ihre Reihenfolge und stellen sich in
 * der Sitzung hinten an: Was dort schon traktandiert ist, bleibt, wo es
 * steht.
 */
export function planPoolMoves(
  items: AgendaItem[],
  meetings: MeetingLike[],
  now: number,
): PoolMove[] {
  const slots = slotsOf(meetings, now)
  if (!slots.some((slot) => slot.open)) return []

  const pool = items.filter(isPoolItem)
  if (pool.length === 0) return []

  const lastOrder = new Map<string, number>()
  for (const item of items) {
    if (!item.meetingId) continue
    lastOrder.set(item.meetingId, Math.max(lastOrder.get(item.meetingId) ?? 0, item.order ?? 0))
  }

  const moves: PoolMove[] = []
  for (const item of [...pool].sort(byPlace)) {
    const meetingId = targetFor(item, slots)
    if (!meetingId) continue
    const order = (lastOrder.get(meetingId) ?? 0) + 100
    lastOrder.set(meetingId, order)
    moves.push({ item, meetingId, order })
  }
  return moves
}

/**
 * Wie viele Einträge heute auf eine Sitzung warten, die es noch nicht gibt.
 *
 * Das ist die Zahl der gelben Meldung unter «Sitzungen». Nicht gezählt wird,
 * was ohnehin gleich in eine Sitzung wandert, und was heute noch gar nicht
 * dran ist (eine ständige Pendenz vor ihrer Runde, ein Punkt, der auf einen
 * späteren Tag verschoben wurde).
 */
export function countWaitingForMeeting(
  items: AgendaItem[],
  meetings: MeetingLike[],
  now: number,
): number {
  const today = dayKey(new Date(now))
  const slots = slotsOf(meetings, now)
  return items.filter(
    (item) => isPoolItem(item) && !itemWaits(item, today) && targetFor(item, slots) === null,
  ).length
}

/** Bisherige Reihenfolge – nach Platz, bei Gleichstand nach Erfassung. */
function byPlace(a: AgendaItem, b: AgendaItem): number {
  return (
    (a.order ?? 0) - (b.order ?? 0) ||
    (toDate(a.createdAt)?.getTime() ?? 0) - (toDate(b.createdAt)?.getTime() ?? 0) ||
    a.id.localeCompare(b.id)
  )
}

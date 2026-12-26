import { COLLECTIONS } from '@/lib/firebase'
import { collectionSnapshot, subscribeToCollection } from '@/lib/collectionStore'
import { formatDate, toDate, WEEKDAYS } from '@/lib/dates'
import { fromDayKey } from '@/lib/defer'
import {
  FULL_ACCESS_ROLES,
  isWithdrawnTalk,
  toItemKind,
  toItemStatus,
  toMemberStatus,
  toTalkStatus,
  type AgendaItem,
  type AppSettings,
  type AppUser,
  type Meeting,
  type Member,
  type SacramentMeeting,
  type Talk,
} from '@/lib/types'

/**
 * Was die Werkzeuge des KI Assistenten von der App brauchen.
 *
 * Sie lesen dieselben Sammlungen, die auch die Seiten abonnieren
 * (`lib/collectionStore`) – nichts wird eigens geholt, und mehr als das Konto
 * sehen darf, sehen auch sie nicht.
 */

/** Wer fragt, und was sich während einer Antwort nicht ändert. */
export interface KiWorld {
  profile: AppUser
  settings: AppSettings
  users: AppUser[]
}

/** Ein Fehler, den das Modell lesen soll – etwas fehlt oder passt nicht. */
export class KiToolError extends Error {}

const PATIENCE_MS = 15_000

/** Eine ganze Sammlung, sobald sie da ist. */
export function load<T>(name: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {}
    let timer = 0
    const look = (): boolean => {
      const { data, loading, error } = collectionSnapshot<T>(name)
      if (loading && !error) return false
      window.clearTimeout(timer)
      unsubscribe()
      if (error) reject(new KiToolError('Diese Daten lassen sich gerade nicht lesen.'))
      else resolve(data)
      return true
    }
    unsubscribe = subscribeToCollection(name, look)
    if (look()) return
    timer = window.setTimeout(() => {
      unsubscribe()
      reject(new KiToolError('Diese Daten sind noch nicht geladen. Besteht eine Verbindung?'))
    }, PATIENCE_MS)
  })
}

/* Dieselbe Bereinigung alter Werte wie in `hooks/useFirestore` und `DataContext`. */

export async function loadMembers(): Promise<Member[]> {
  const members = await load<Member>(COLLECTIONS.members)
  return members.map((member) => ({ ...member, status: toMemberStatus(member.status) }))
}

export async function loadItems(): Promise<AgendaItem[]> {
  const items = await load<AgendaItem>(COLLECTIONS.agendaItems)
  return items.map((item) => ({
    ...item,
    status: toItemStatus(item.status),
    kind: toItemKind(item),
  }))
}

export async function loadTalks(): Promise<Talk[]> {
  const talks = await load<Talk>(COLLECTIONS.talks)
  return talks
    .filter((talk) => !isWithdrawnTalk(talk.status))
    .map((talk) => ({ ...talk, status: toTalkStatus(talk.status) }))
}

/** Findet einen Datensatz oder sagt dem Modell, dass es ihn nicht gibt. */
export function pick<T extends { id: string }>(list: T[], id: string, what: string): T {
  const found = list.find((entry) => entry.id === id)
  if (!found) throw new KiToolError(`${what} mit dieser id gibt es nicht. Suche zuerst danach.`)
  return found
}

export const fullName = (member: Pick<Member, 'firstName' | 'lastName'>): string =>
  `${member.firstName} ${member.lastName}`.trim()

/** Nur Konten mit Vollzugriff können zuständig sein – wie in `AssigneePicker`. */
export function selectableUsers(world: KiWorld): AppUser[] {
  return world.users.filter((user) => user.active && FULL_ACCESS_ROLES.includes(user.role))
}

export function userName(world: KiWorld, id: string | null | undefined): string | undefined {
  return id ? world.users.find((user) => user.id === id)?.displayName : undefined
}

/** Der Sonntag zu einem Tagesschlüssel – oder ein Fehler, wenn es keiner ist. */
export function sundayOf(world: KiWorld, key: string): Date {
  const date = fromDayKey(key)
  if (date.getDay() !== world.settings.sacramentWeekday) {
    throw new KiToolError(
      `Der ${formatDate(date)} ist ein ${WEEKDAYS[date.getDay()]}. Die Abendmahlsversammlung ist am ${WEEKDAYS[world.settings.sacramentWeekday]}.`,
    )
  }
  return date
}

export async function loadSunday(key: string): Promise<SacramentMeeting | null> {
  const sundays = await load<SacramentMeeting>(COLLECTIONS.sacramentMeetings)
  return sundays.find((sunday) => sunday.id === key) ?? null
}

export async function loadMeetings(): Promise<Meeting[]> {
  const meetings = await load<Meeting>(COLLECTIONS.meetings)
  return [...meetings].sort(
    (a, b) => (toDate(a.date)?.getTime() ?? 0) - (toDate(b.date)?.getTime() ?? 0),
  )
}

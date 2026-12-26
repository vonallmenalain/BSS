import { COLLECTIONS } from '@/lib/firebase'
import { prayerAvailability, talkAvailability } from '@/lib/availability'
import { callingChangesToText } from '@/lib/callingChanges'
import { cleaningTextResolver } from '@/lib/cleaningPlan'
import { addMonths, getAge, toDate, toDateInput, toTimeInput } from '@/lib/dates'
import { fromDayKey } from '@/lib/defer'
import { layoutToText } from '@/lib/layout'
import { isOnMission } from '@/lib/mission'
import { isDutyItem } from '@/lib/monthlyDuties'
import { musicPersonOf } from '@/lib/musicRoles'
import { matchesOrganizations } from '@/lib/organizations'
import { announcementsFor } from '@/lib/series'
import { addDays, itemsOfMeeting } from '@/lib/standing'
import {
  AP_ACTIVITY_KIND_LABELS,
  BUSINESS_TYPE_LABELS,
  CALLING_STATUS_LABELS,
  HYMN_SLOTS,
  isTalkPlaceholder,
  ITEM_KIND_LABELS,
  ITEM_STATUS_LABELS,
  MEETING_STATUS_LABELS,
  MEMBER_STATUS_LABELS,
  OPEN_STATUSES,
  ORGANIZATION_LABELS,
  TALK_KIND_LABELS,
  TALK_STATUS_LABELS,
  type AgendaItem,
  type AnnouncementSeries,
  type ApActivity,
  type Calling,
  type CleaningWeek,
  type Hymn,
  type Member,
  type MemberOrganization,
  type MemberStatus,
  type Note,
  type Prayer,
  type SacramentMeeting,
  type Talk,
} from '@/lib/types'
import { normalize, truncate } from '@/lib/utils'
import { activeCallings, callingPeriod, callingsForMember } from '@/services/callings'
import { codeOf, formatHymn, searchHymns } from '@/services/hymns'
import {
  fullName,
  KiToolError,
  load,
  loadItems,
  loadMeetings,
  loadMembers,
  loadTalks,
  pick,
  userName,
  type KiWorld,
} from '@/services/kiWorld'
import { lastPrayerByMember, rankPrayerCandidates } from '@/services/prayers'
import {
  businessLabel,
  fixedHymnsOf,
  intermediateHymnsInOrder,
  openTalkSlots,
  sundayProgram,
  talksForDate,
} from '@/services/sacrament'
import { rankTalkCandidates } from '@/services/talks'

/**
 * Die Werkzeuge des KI Assistenten, die nur nachsehen.
 *
 * Jedes gibt so wenig heraus, wie die Frage braucht: Listen nennen Namen und
 * das Nötigste, Kontaktangaben und Notizen zu einer Person kommen erst, wenn
 * ausdrücklich nach ihr gefragt ist. Was hier herauskommt, geht an den
 * Anbieter.
 */

/** Mehr hilft dem Modell nicht, sondern kostet nur. */
const MAX_RESULT = 60_000
const MAX_SUNDAYS = 12

type Reader = (input: never, world: KiWorld) => Promise<unknown>

const day = (value: Parameters<typeof toDateInput>[0]) => toDateInput(value) || undefined
const today = () => toDateInput(new Date())
/** Leeres fällt aus der Antwort heraus, statt Platz zu brauchen. */
const some = <T>(list: T[]): T[] | undefined => (list.length > 0 ? list : undefined)
const filled = (value: string | null | undefined): string | undefined => value?.trim() || undefined

/** Kommen alle Wörter vor? Ohne Suchwort trifft alles zu. */
function matches(search: string | undefined, ...parts: (string | null | undefined)[]): boolean {
  if (!search?.trim()) return true
  const text = normalize(parts.filter(Boolean).join(' '))
  return normalize(search)
    .split(/\s+/)
    .every((word) => text.includes(word))
}

function within(key: string, from?: string, to?: string): boolean {
  return (!from || key >= from) && (!to || key <= to)
}

/* ------------------------------------------------------------------ */
/* Mitglieder                                                          */
/* ------------------------------------------------------------------ */

async function searchMembers(
  input: { suche?: string; organisation?: MemberOrganization; status?: MemberStatus },
  world: KiWorld,
) {
  const [members, prayers] = await Promise.all([loadMembers(), load<Prayer>(COLLECTIONS.prayers)])
  const prayed = lastPrayerByMember(prayers)
  const jaeImportedAt = toDate(world.settings.singlesImportedAt?.jae)
  const found = members.filter(
    (member) =>
      (!input.status || member.status === input.status) &&
      matches(input.suche, member.firstName, member.lastName, member.city) &&
      (!input.organisation ||
        matchesOrganizations(member, [input.organisation], new Date(), jaeImportedAt)),
  )
  return {
    anzahl: found.length,
    mitglieder: found
      .sort((a, b) => a.lastName.localeCompare(b.lastName, 'de'))
      .map((member) => ({
        id: member.id,
        name: fullName(member),
        alter: getAge(member.birthDate) ?? undefined,
        inaktiv: member.status === 'inactive' || undefined,
        auf_mission: isOnMission(member) || undefined,
        letzte_ansprache: day(member.lastTalkDate),
        letztes_gebet: day(prayed.get(member.id)),
      })),
  }
}

async function readMember({ id }: { id: string }) {
  const [members, callings, talks, prayers] = await Promise.all([
    loadMembers(),
    load<Calling>(COLLECTIONS.callings),
    loadTalks(),
    load<Prayer>(COLLECTIONS.prayers),
  ])
  const member = pick(members, id, 'Ein Mitglied')
  const names = (list: string[] | undefined) =>
    some(
      (list ?? []).flatMap((other) => {
        const found = members.find((entry) => entry.id === other)
        return found ? [fullName(found)] : []
      }),
    )
  const talkable = talkAvailability(member)
  const prayable = prayerAvailability(member)
  return {
    id: member.id,
    name: fullName(member),
    geschlecht: member.gender === 'unknown' ? undefined : member.gender,
    geburtsdatum: day(member.birthDate),
    alter: getAge(member.birthDate) ?? undefined,
    status: MEMBER_STATUS_LABELS[member.status],
    email: filled(member.email),
    telefon: filled(member.phone),
    mobile: filled(member.mobile),
    adresse: filled(
      [member.street, [member.zip, member.city].filter(Boolean).join(' ')]
        .filter(Boolean)
        .join(', '),
    ),
    mission_von: day(member.missionFrom),
    mission_bis: day(member.missionUntil),
    nicht_fuer_ansprachen: talkable.available ? undefined : { bis: day(talkable.until) ?? 'offen' },
    nicht_fuer_gebete: prayable.available ? undefined : { bis: day(prayable.until) ?? 'offen' },
    betreuungspartner: names(member.ministeringPartnerIds),
    betreut: names(member.ministeringAssignedIds),
    notizen: filled(member.notes),
    berufungen: some(callingsForMember(callings, id).map(describeCalling)),
    ansprachen: some(
      talks
        .filter((talk) => talk.memberId === id)
        .sort(newestFirst)
        .slice(0, 20)
        .map(describeTalk),
    ),
    gebete: some(
      prayers
        .filter((prayer) => prayer.memberId === id)
        .map((prayer) => toDateInput(prayer.date))
        .sort()
        .reverse()
        .slice(0, 20),
    ),
  }
}

async function suggest(
  input: { wofuer: 'ansprache' | 'gebet'; geschlecht?: 'm' | 'f'; anzahl?: number },
  world: KiWorld,
) {
  const members = (await loadMembers()).filter(
    (member) => !input.geschlecht || member.gender === input.geschlecht,
  )
  const count = input.anzahl ?? 10
  const entry = (member: Member, last: Date | null) => ({
    id: member.id,
    name: fullName(member),
    alter: getAge(member.birthDate) ?? undefined,
    zuletzt: day(last) ?? 'noch nie',
  })
  if (input.wofuer === 'gebet') {
    const prayers = await load<Prayer>(COLLECTIONS.prayers)
    return rankPrayerCandidates(members, prayers, { gapMonths: world.settings.prayerGapMonths })
      .filter((candidate) => !candidate.alreadyPlanned)
      .slice(0, count)
      .map(({ member, lastDate }) => entry(member, lastDate))
  }
  return rankTalkCandidates(members, await loadTalks(), {
    gapMonths: world.settings.talkGapMonths,
    minAge: world.settings.talkMinAge,
  })
    .filter((candidate) => !candidate.alreadyPlanned && !candidate.onHold)
    .slice(0, count)
    .map(({ member }) => entry(member, toDate(member.lastTalkDate)))
}

function describeCalling(calling: Calling) {
  return {
    berufung: calling.position,
    organisation: calling.outOfUnit
      ? 'ausserhalb der Gemeinde'
      : ORGANIZATION_LABELS[calling.organization],
    stand: CALLING_STATUS_LABELS[calling.status],
    zeitraum: filled(callingPeriod(calling)),
    notiz: filled(calling.notes),
  }
}

async function readCallings({ suche, auch_fruehere }: { suche?: string; auch_fruehere?: boolean }) {
  const all = await load<Calling>(COLLECTIONS.callings)
  const found = (auch_fruehere ? all : activeCallings(all)).filter((calling) =>
    matches(suche, calling.position, ORGANIZATION_LABELS[calling.organization], calling.memberName),
  )
  return {
    anzahl: found.length,
    berufungen: found.map((calling) => ({
      person: calling.memberName,
      mitglied_id: filled(calling.memberId),
      ...describeCalling(calling),
    })),
  }
}

/* ------------------------------------------------------------------ */
/* Sitzungen, Traktanden, Notizen                                      */
/* ------------------------------------------------------------------ */

async function readMeetings({ von, bis }: { von?: string; bis?: string }) {
  const [meetings, items] = await Promise.all([loadMeetings(), loadItems()])
  const from = von ?? (bis ? undefined : addDays(today(), -30))
  return meetings
    .filter((meeting) => within(toDateInput(meeting.date), from, bis))
    .slice(-60)
    .map((meeting) => {
      const own = itemsOfMeeting(items, meeting.id)
      return {
        id: meeting.id,
        datum: toDateInput(meeting.date),
        zeit: toTimeInput(meeting.date),
        titel: meeting.title,
        ort: filled(meeting.location),
        stand: MEETING_STATUS_LABELS[meeting.status],
        eintraege: own.length,
        davon_offen: own.filter((item) => OPEN_STATUSES.includes(item.status)).length,
      }
    })
}

async function readItems(
  input: {
    suche?: string
    art?: 'traktandum' | 'pendenz'
    sitzung_id?: string
    zustaendig?: string
    auch_erledigte?: boolean
  },
  world: KiWorld,
) {
  const [items, members, meetings] = await Promise.all([loadItems(), loadMembers(), loadMeetings()])
  const memberNames = new Map(members.map((member) => [member.id, fullName(member)]))
  const nameOf = (id: string) => userName(world, id) ?? memberNames.get(id)
  const meetingDays = new Map(meetings.map((meeting) => [meeting.id, toDateInput(meeting.date)]))

  // Eine Aufstellung oder eine Tabelle mit Berufungen steht neben dem Text und gehört dazu.
  const textOf = (item: AgendaItem) =>
    [
      item.description,
      item.layout ? layoutToText(item.layout, nameOf) : '',
      callingChangesToText(item.callingChanges, nameOf),
    ]
      .filter((part) => part?.trim())
      .join('\n')

  const pool = input.sitzung_id
    ? itemsOfMeeting(items, pick(meetings, input.sitzung_id, 'Eine Sitzung').id)
    : items.filter((item) => input.auch_erledigte || OPEN_STATUSES.includes(item.status))
  const found = pool
    .filter(
      (item) =>
        (!input.art || item.kind === input.art) &&
        (!input.zustaendig || item.assignees.includes(input.zustaendig)) &&
        matches(input.suche, item.title, textOf(item)),
    )
    .sort((a, b) => (toDate(b.updatedAt)?.getTime() ?? 0) - (toDate(a.updatedAt)?.getTime() ?? 0))
  // Wer genau hinschaut, bekommt den ganzen Text, eine lange Liste nur den Anfang.
  const length = found.length <= 10 ? 5000 : 300
  return {
    anzahl: found.length,
    eintraege: found.slice(0, 100).map((item) => ({
      id: item.id,
      art: ITEM_KIND_LABELS[item.kind],
      titel: item.title,
      text: filled(truncate(textOf(item), length)),
      stand: ITEM_STATUS_LABELS[item.status],
      zustaendig: some(item.assignees.map((id) => userName(world, id) ?? 'Unbekannt')),
      mitglieder: some((item.memberRefs ?? []).flatMap((id) => memberNames.get(id) ?? [])),
      sitzung: item.meetingId ? meetingDays.get(item.meetingId) : undefined,
      wieder_ab: filled(item.deferredUntil),
      staendig: Boolean(item.standing) || undefined,
      monatspendenz: isDutyItem(item) || undefined,
      erledigt_am: day(item.completedAt),
    })),
  }
}

async function readNotes({ id, suche }: { id?: string; suche?: string }) {
  const notes = await load<Note>(COLLECTIONS.notes)
  const found = id
    ? [pick(notes, id, 'Eine Notiz')]
    : notes.filter((note) => matches(suche, note.title, note.body))
  const whole = Boolean(id || suche?.trim())
  return found.slice(0, 60).map((note) => ({
    id: note.id,
    titel: note.title,
    text: filled(truncate(note.body ?? '', whole ? 20_000 : 160)),
    geaendert: day(note.updatedAt),
  }))
}

/* ------------------------------------------------------------------ */
/* Sonntage                                                            */
/* ------------------------------------------------------------------ */

const newestFirst = (a: Talk, b: Talk) =>
  (toDate(b.date)?.getTime() ?? 0) - (toDate(a.date)?.getTime() ?? 0)

function describeTalk(talk: Talk) {
  return {
    id: talk.id,
    datum: toDateInput(talk.date),
    art: TALK_KIND_LABELS[talk.kind ?? 'talk'],
    person: isTalkPlaceholder(talk) ? 'noch offen' : talk.memberName,
    thema: filled(talk.topic),
    minuten: talk.durationMinutes,
    stand: TALK_STATUS_LABELS[talk.status],
    notiz: filled(talk.notes),
  }
}

async function readTalks(input: {
  mitglied_id?: string
  suche?: string
  von?: string
  bis?: string
}) {
  const found = (await loadTalks())
    .filter(
      (talk) =>
        (!input.mitglied_id || talk.memberId === input.mitglied_id) &&
        within(toDateInput(talk.date), input.von, input.bis) &&
        matches(input.suche, talk.topic, talk.memberName),
    )
    .sort(newestFirst)
  return { anzahl: found.length, ansprachen: found.slice(0, 120).map(describeTalk) }
}

async function readSundays({ von, bis }: { von: string; bis: string }, world: KiWorld) {
  const [sundays, talks, prayers, series, weeks, members] = await Promise.all([
    load<SacramentMeeting>(COLLECTIONS.sacramentMeetings),
    loadTalks(),
    load<Prayer>(COLLECTIONS.prayers),
    load<AnnouncementSeries>(COLLECTIONS.announcementSeries),
    load<CleaningWeek>(COLLECTIONS.cleaningWeeks),
    loadMembers(),
  ])
  const memberName = (id: string) => {
    const found = members.find((member) => member.id === id)
    return found ? fullName(found) : undefined
  }

  const keys: string[] = []
  for (let key = von; key <= bis; key = addDays(key, 1)) {
    if (fromDayKey(key).getDay() === world.settings.sacramentWeekday) keys.push(key)
    if (keys.length > MAX_SUNDAYS) {
      throw new KiToolError(
        `Höchstens ${MAX_SUNDAYS} Sonntage auf einmal. Bitte genauer eingrenzen.`,
      )
    }
  }

  return keys.map((key) => {
    const date = fromDayKey(key)
    const meeting = sundays.find((sunday) => sunday.id === key) ?? null
    const program = sundayProgram(date, meeting)
    if (!program.meets) return { datum: key, art: program.label, findet_statt: false }

    const own = talksForDate(talks, date)
    const hymns = fixedHymnsOf(meeting?.hymns)
    const leader = (id?: string | null, name?: string | null) =>
      userName(world, id) ?? filled(name) ?? 'offen'
    const prayerOf = (slot: Prayer['slot']) =>
      filled(prayers.find((p) => p.slot === slot && toDateInput(p.date) === key)?.memberName) ??
      'offen'
    return {
      datum: key,
      art: program.label,
      zustaendig: userName(world, meeting?.responsibleId),
      vorsitz: leader(meeting?.presidingId, meeting?.presidingName),
      leitung: leader(meeting?.conductingId, meeting?.conductingName),
      gaeste: filled(meeting?.visitors),
      lieder: Object.fromEntries(
        HYMN_SLOTS.map((slot) => {
          const hymn = hymns[slot]
          return [HYMN_LABELS[slot], hymn ? formatHymn(hymn) : 'offen']
        }),
      ),
      zwischenlieder: some(intermediateHymnsInOrder(meeting).map(formatHymn)),
      orgel: musicPersonOf(meeting, 'organist', memberName)?.name ?? 'offen',
      gesangsleitung: musicPersonOf(meeting, 'chorister', memberName)?.name ?? 'offen',
      gebete: { anfang: prayerOf('opening'), schluss: prayerOf('closing') },
      ansprachen: some(own.map(describeTalk)),
      offene_ansprachen:
        openTalkSlots(date, meeting, own, world.settings.talksPerSunday) || undefined,
      musikvortraege: some(
        (meeting?.musicalNumbers ?? []).map((entry) => ({
          titel: entry.title,
          von: filled(
            [...entry.memberIds.flatMap((id) => memberName(id) ?? []), entry.performers]
              .filter(Boolean)
              .join(', '),
          ),
        })),
      ),
      bekanntmachungen: some(
        announcementsFor(
          key,
          meeting?.announcements ?? [],
          series,
          cleaningTextResolver(weeks),
          meeting?.announcementOrder ?? [],
        ).map((entry) => [entry.text, entry.details].filter(Boolean).join('\n')),
      ),
      angelegenheiten: some(
        (meeting?.business ?? []).map(
          (entry) => `${BUSINESS_TYPE_LABELS[entry.type] ?? ''}: ${businessLabel(entry)}`,
        ),
      ),
      notizen: filled(meeting?.notes),
    }
  })
}

const HYMN_LABELS = { opening: 'anfang', sacrament: 'abendmahl', closing: 'schluss' } as const

/* ------------------------------------------------------------------ */
/* Pläne und Lieder                                                    */
/* ------------------------------------------------------------------ */

/** Ohne Angabe: ab heute drei Monate. */
function range(von?: string, bis?: string): [string, string] {
  const from = von ?? (bis && bis < today() ? bis : today())
  return [from, bis ?? toDateInput(addMonths(fromDayKey(from), 3))]
}

async function readActivities(input: { von?: string; bis?: string; suche?: string }) {
  const [from, to] = range(input.von, input.bis)
  const activities = await load<ApActivity>(COLLECTIONS.apActivities)
  return activities
    .filter(
      (entry) =>
        entry.date <= to &&
        (entry.endDate || entry.date) >= from &&
        matches(
          input.suche,
          entry.title,
          entry.location,
          entry.leader,
          entry.bishopric,
          entry.advisor,
        ),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
    .map((entry) => ({
      id: entry.id,
      datum: entry.date,
      bis_datum: filled(entry.endDate),
      zeit: filled([entry.time, entry.endTime].filter(Boolean).join('–')),
      art: AP_ACTIVITY_KIND_LABELS[entry.kind],
      titel: entry.title,
      ort: filled(entry.location),
      zustaendig: filled(entry.leader),
      bischofschaft: filled(entry.bishopric),
      berater: filled(entry.advisor),
      notiz: filled(entry.note),
    }))
}

async function readCleaning(input: { von?: string; bis?: string }) {
  const [from, to] = range(input.von, input.bis)
  const weeks = await load<CleaningWeek>(COLLECTIONS.cleaningWeeks)
  return weeks
    .filter((week) => week.startDate <= to && week.endDate >= from)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((week) => ({
      von: week.startDate,
      bis: week.endDate,
      gruppe: week.group,
      team: filled(week.team),
      notiz: filled(week.note),
    }))
}

async function findHymns({ suche }: { suche: string }) {
  const hymns = await load<Hymn>(COLLECTIONS.hymns)
  return searchHymns(hymns, suche, 25).map((hymn) => ({ lied: codeOf(hymn), titel: hymn.title }))
}

/* ------------------------------------------------------------------ */

const READERS: Record<string, Reader> = {
  mitglieder_suchen: searchMembers,
  mitglied_lesen: readMember,
  vorschlaege_lesen: suggest,
  berufungen_lesen: readCallings,
  sitzungen_lesen: readMeetings,
  traktanden_lesen: readItems,
  sonntage_lesen: readSundays,
  ansprachen_lesen: readTalks,
  notizen_lesen: readNotes,
  aktivitaeten_lesen: readActivities,
  putzplan_lesen: readCleaning,
  lieder_suchen: findHymns,
}

/** Sieht nach und gibt das Ergebnis als Text, den das Modell liest. */
export async function readForKi(name: string, input: unknown, world: KiWorld): Promise<string> {
  const reader = READERS[name]
  if (!reader) throw new KiToolError('Dieses Werkzeug gibt es nicht.')
  const result = JSON.stringify(await reader(input as never, world))
  if (result.length > MAX_RESULT) {
    throw new KiToolError('Das ergibt zu viele Daten. Bitte genauer eingrenzen.')
  }
  return result
}

import { COLLECTIONS } from '@/lib/firebase'
import { formatDate, toDateInput } from '@/lib/dates'
import { fromDayKey } from '@/lib/defer'
import { codeOf, hymnKey } from '@/lib/hymnCode'
import type { KiCardLine } from '@/lib/kiCards'
import { isDutyItem } from '@/lib/monthlyDuties'
import { fixedHymnsOf, nextOpenPosition } from '@/lib/program'
import { docFromPlain, docOfValue, toRichValue } from '@/lib/richtext'
import { isStanding } from '@/lib/standing'
import { plannedTalksFor, sundayProgram } from '@/lib/sunday'
import {
  AP_ACTIVITY_KIND_LABELS,
  HYMN_SLOT_LABELS,
  isTalkPlaceholder,
  ITEM_KIND_LABELS,
  PRAYER_SLOT_LABELS,
  TALK_KIND_LABELS,
  TALK_STATUS_LABELS,
  type AgendaItem,
  type ApActivity,
  type ApActivityKind,
  type Hymn,
  type HymnSlot,
  type ItemKind,
  type Member,
  type Note,
  type Prayer,
  type PrayerSlot,
  type Talk,
  type TalkKind,
  type TalkStatus,
} from '@/lib/types'
import {
  assignToMeeting,
  createAgendaItem,
  deleteAgendaItem,
  setItemStatus,
  updateAgendaItem,
  type Actor,
} from '@/services/agenda'
import {
  createApActivity,
  deleteApActivity,
  EMPTY_AP_ACTIVITY,
  saveApActivity,
  type ApActivityInput,
} from '@/services/apActivities'
import { formatHymn } from '@/services/hymns'
import {
  fullName,
  KiToolError,
  load,
  loadItems,
  loadMeetings,
  loadMembers,
  loadSunday,
  loadTalks,
  pick,
  selectableUsers,
  sundayOf,
  type KiWorld,
} from '@/services/kiWorld'
import { createNote, deleteNote, updateNote } from '@/services/notes'
import { setPrayer } from '@/services/prayers'
import {
  appendAnnouncement,
  insertTalk,
  newAnnouncement,
  removeTalkEntry,
  saveSacramentMeeting,
  talksForDate,
} from '@/services/sacrament'
import {
  setTalkSpeaker,
  setTalkStatus,
  speakerFields,
  updateTalk,
  type TalkSpeaker,
} from '@/services/talks'

/**
 * Die Werkzeuge des KI Assistenten, die etwas ändern.
 *
 * Jedes wird zuerst **vorbereitet**: geprüft und in Worte gefasst, ohne etwas
 * zu schreiben. Daraus wird die Karte unter der Antwort. Erst `run` schreibt –
 * über dieselben Dienste wie die Seiten der App, also mit denselben
 * Zugriffsregeln, demselben Verlauf am Eintrag und demselben
 * Änderungsprotokoll, unter dem Namen dessen, der gefragt hat.
 *
 * Zurückgenommen wird nur, was noch so dasteht, wie es der Assistent
 * hinterlassen hat. Hat inzwischen jemand daran gearbeitet, bleibt es stehen.
 */

export interface KiPlan {
  title: string
  lines: KiCardLine[]
  /** Etwas, das die Person wissen sollte, bevor sie bestätigt. */
  note?: string
  run: () => Promise<KiDone>
}

export interface KiDone {
  /** Die Kennung des neuen Eintrags – für den nächsten Auftrag. */
  id?: string
  undo: () => Promise<void>
}

type Planner = (input: never, world: KiWorld) => Promise<KiPlan>

const CHANGED =
  'Der Eintrag wurde inzwischen geändert und bleibt deshalb, wie er ist. Bitte in der App anpassen.'

/** Steht noch alles so da, wie es hinterlassen wurde? */
function ensure(unchanged: boolean): void {
  if (!unchanged) throw new KiToolError(CHANGED)
}

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((entry, index) => entry === b[index])

const unique = (list: string[]): string[] => [...new Set(list)]

/** Nur Zeilen, in denen etwas steht. */
function linesOf(entries: [string, string | null | undefined][]): KiCardLine[] {
  return entries.flatMap(([name, value]) => (value?.trim() ? [{ name, value: value.trim() }] : []))
}

function actorOf(world: KiWorld): Actor {
  return { id: world.profile.id, name: world.profile.displayName }
}

/* ------------------------------------------------------------------ */
/* Traktanden und Pendenzen                                            */
/* ------------------------------------------------------------------ */

function namesOfUsers(world: KiWorld, ids: string[]): string {
  const known = selectableUsers(world)
  return ids
    .map((id) => {
      const user = known.find((entry) => entry.id === id)
      if (!user) {
        throw new KiToolError('Zuständig sein können nur die Konten aus dem <stand>.')
      }
      return user.displayName
    })
    .join(', ')
}

function namesOfMembers(members: Member[], ids: string[]): string {
  return ids.map((id) => fullName(pick(members, id, 'Ein Mitglied'))).join(', ')
}

/** Eine Sitzung, in die sich noch etwas legen lässt. */
async function openMeeting(id: string): Promise<{ id: string; label: string }> {
  const meeting = pick(await loadMeetings(), id, 'Eine Sitzung')
  if (meeting.status === 'closed') {
    throw new KiToolError(
      `Die Sitzung vom ${formatDate(meeting.date)} ist abgeschlossen und nimmt nichts mehr auf.`,
    )
  }
  return { id: meeting.id, label: `${meeting.title}, ${formatDate(meeting.date)}` }
}

async function planNewItem(
  input: {
    art: ItemKind
    titel: string
    beschreibung?: string
    sitzung_id?: string
    zustaendige?: string[]
    mitglieder?: string[]
  },
  world: KiWorld,
): Promise<KiPlan> {
  const title = input.titel.trim()
  if (!title) throw new KiToolError('«titel» fehlt.')
  const description = input.beschreibung?.trim() ?? ''
  const assignees = unique(input.zustaendige ?? [])
  const memberRefs = unique(input.mitglieder ?? [])
  const meeting = input.sitzung_id ? await openMeeting(input.sitzung_id) : null
  const members = memberRefs.length > 0 ? await loadMembers() : []

  return {
    title: `Neue${input.art === 'pendenz' ? '' : 's'} ${ITEM_KIND_LABELS[input.art]}`,
    lines: linesOf([
      ['Titel', title],
      ['Beschreibung', description],
      ['Sitzung', meeting?.label ?? 'Sammelkorb'],
      ['Zuständig', namesOfUsers(world, assignees)],
      ['Mitglieder', namesOfMembers(members, memberRefs)],
    ]),
    run: async () => {
      const id = await createAgendaItem(
        {
          kind: input.art,
          title,
          description,
          meetingId: meeting?.id ?? null,
          assignees,
          memberRefs,
        },
        actorOf(world),
      )
      return {
        id,
        undo: async () => {
          const item = (await loadItems()).find((entry) => entry.id === id)
          if (!item) return
          ensure(
            item.title === title &&
              (item.description ?? '') === description &&
              item.status === (input.art === 'pendenz' ? 'pending' : 'new') &&
              !item.standing &&
              !item.layout &&
              !item.callingChanges,
          )
          await deleteAgendaItem(item)
        },
      }
    },
  }
}

async function planItemChange(
  input: {
    id: string
    titel?: string
    beschreibung?: string
    erledigt?: boolean
    sitzung_id?: string
    zustaendige?: string[]
    mitglieder?: string[]
  },
  world: KiWorld,
): Promise<KiPlan> {
  const before = pick(await loadItems(), input.id, 'Einen Eintrag')
  if (isDutyItem(before)) {
    throw new KiToolError(
      'Das ist eine Monatspendenz. Sie lässt sich nur in der App unter «Pendenzen» bearbeiten.',
    )
  }
  if (isStanding(before) && (input.erledigt !== undefined || input.sitzung_id !== undefined)) {
    throw new KiToolError(
      'Das ist eine ständige Pendenz. Abhaken und verschieben lässt sie sich nur in der App.',
    )
  }
  if (input.beschreibung !== undefined && (before.layout || before.callingChanges)) {
    throw new KiToolError(
      'Dieser Eintrag enthält eine Tabelle. Seinen Inhalt kann man nur in der App bearbeiten.',
    )
  }

  const patch: Partial<Omit<AgendaItem, 'id'>> = {}
  const lines: [string, string][] = []

  const title = input.titel?.trim()
  if (title && title !== before.title) {
    patch.title = title
    patch.titleRich = null
    lines.push(['Neuer Titel', title])
  }
  const description = input.beschreibung?.trim()
  if (description !== undefined && description !== (before.description ?? '').trim()) {
    patch.description = description
    patch.descriptionRich = null
    lines.push(['Beschreibung', description || 'wird geleert'])
  }
  const assignees = input.zustaendige && unique(input.zustaendige)
  if (assignees && !same(assignees, before.assignees)) {
    patch.assignees = assignees
    lines.push(['Zuständig', namesOfUsers(world, assignees) || 'niemand'])
  }
  const memberRefs = input.mitglieder && unique(input.mitglieder)
  if (memberRefs && !same(memberRefs, before.memberRefs ?? [])) {
    patch.memberRefs = memberRefs
    lines.push(['Mitglieder', namesOfMembers(await loadMembers(), memberRefs) || 'niemand'])
  }

  const meetingId = input.sitzung_id === undefined ? undefined : input.sitzung_id || null
  const moves = meetingId !== undefined && meetingId !== (before.meetingId ?? null)
  if (moves) {
    lines.push(['Sitzung', meetingId ? (await openMeeting(meetingId)).label : 'Sammelkorb'])
  }

  const isDone = before.status === 'done'
  const checks = input.erledigt !== undefined && input.erledigt !== isDone
  const status = input.erledigt ? 'done' : 'pending'
  if (checks) lines.push(['Stand', input.erledigt ? 'erledigt' : 'wieder offen'])

  if (lines.length === 0) throw new KiToolError('Das steht schon so da, es ändert sich nichts.')

  const patched = Object.keys(patch) as (keyof typeof patch)[]
  const actor = actorOf(world)
  return {
    title:
      checks && lines.length === 1
        ? `«${before.title}» ${input.erledigt ? 'abhaken' : 'wieder öffnen'}`
        : `«${before.title}» ändern`,
    lines: linesOf(lines),
    note:
      patch.descriptionRich === null && before.descriptionRich
        ? 'Die Formatierung der bisherigen Beschreibung geht dabei verloren.'
        : undefined,
    run: async () => {
      if (patched.length > 0) await updateAgendaItem(before.id, patch)
      if (moves) await assignToMeeting(before.id, meetingId, actor)
      if (checks) await setItemStatus(before.id, status, actor)
      return {
        undo: async () => {
          const now = pick(await loadItems(), before.id, 'Einen Eintrag')
          ensure(
            patched.every((key) => JSON.stringify(now[key]) === JSON.stringify(patch[key])) &&
              (!moves || (now.meetingId ?? null) === meetingId) &&
              (!checks || now.status === status),
          )
          if (patched.length > 0) {
            await updateAgendaItem(before.id, {
              ...('title' in patch
                ? { title: before.title, titleRich: before.titleRich ?? null }
                : {}),
              ...('description' in patch
                ? {
                    description: before.description ?? '',
                    descriptionRich: before.descriptionRich ?? null,
                  }
                : {}),
              ...('assignees' in patch ? { assignees: before.assignees } : {}),
              ...('memberRefs' in patch ? { memberRefs: before.memberRefs ?? [] } : {}),
            })
          }
          if (moves) await assignToMeeting(before.id, before.meetingId ?? null, actor)
          if (checks) await setItemStatus(before.id, before.status, actor)
        },
      }
    },
  }
}

/* ------------------------------------------------------------------ */
/* Notizen                                                             */
/* ------------------------------------------------------------------ */

async function planNote(
  input: { id?: string; titel?: string; text?: string },
  world: KiWorld,
): Promise<KiPlan> {
  const text = input.text?.trim() ?? ''
  const authorId = world.profile.id

  if (!input.id) {
    const title = input.titel?.trim() ?? ''
    if (!title) throw new KiToolError('Für eine neue Notiz braucht es «titel».')
    return {
      title: 'Neue Notiz',
      lines: linesOf([
        ['Titel', title],
        ['Text', text],
      ]),
      run: async () => {
        const { id } = await createNote({ title, body: text }, authorId)
        return {
          id,
          undo: async () => {
            const note = (await load<Note>(COLLECTIONS.notes)).find((entry) => entry.id === id)
            if (!note) return
            ensure(note.title === title && note.body === text)
            await deleteNote(id)
          },
        }
      },
    }
  }

  const before = pick(await load<Note>(COLLECTIONS.notes), input.id, 'Eine Notiz')
  const title = input.titel?.trim() || before.title
  const renamed = title !== before.title
  if (!text && !renamed) throw new KiToolError('Es fehlt, was in die Notiz soll.')

  // Angehängt wird am Modell und nicht am Text: So bleibt stehen, was formatiert ist.
  const old = { text: before.body ?? '', rich: before.bodyRich ?? null }
  const body = !text
    ? old
    : !old.text.trim()
      ? toRichValue(docFromPlain(text))
      : toRichValue({
          blocks: [...docOfValue(old).blocks, { runs: [] }, ...docFromPlain(text).blocks],
        })
  return {
    title: `Notiz «${before.title}» ${text ? 'ergänzen' : 'umbenennen'}`,
    lines: linesOf([
      ['Neuer Titel', renamed ? title : ''],
      ['Kommt dazu', text],
    ]),
    run: async () => {
      await updateNote(
        before.id,
        {
          title,
          body: body.text,
          titleRich: renamed ? null : (before.titleRich ?? null),
          bodyRich: body.rich,
        },
        authorId,
      )
      return {
        undo: async () => {
          const now = pick(await load<Note>(COLLECTIONS.notes), before.id, 'Eine Notiz')
          ensure(now.title === title && now.body === body.text)
          await updateNote(
            before.id,
            {
              title: before.title,
              body: old.text,
              titleRich: before.titleRich ?? null,
              bodyRich: old.rich,
            },
            authorId,
          )
        },
      }
    },
  }
}

/* ------------------------------------------------------------------ */
/* Sonntage                                                            */
/* ------------------------------------------------------------------ */

/** Ein Sonntag, an dem die Versammlung stattfindet. */
async function openSunday(world: KiWorld, key: string) {
  const date = sundayOf(world, key)
  const meeting = await loadSunday(key)
  const program = sundayProgram(date, meeting)
  if (!program.meets) {
    throw new KiToolError(
      `Am ${formatDate(date)} findet keine Abendmahlsversammlung statt (${program.label}).`,
    )
  }
  return { date, meeting, program }
}

interface TalkFields {
  id?: string
  datum?: string
  art?: TalkKind
  mitglied_id?: string
  name?: string
  thema?: string
  minuten?: number
  stand?: TalkStatus
}

async function speakerOf(input: TalkFields): Promise<TalkSpeaker | null> {
  if (input.mitglied_id && input.name?.trim()) {
    throw new KiToolError('Entweder «mitglied_id» oder «name», nicht beides.')
  }
  if (input.mitglied_id) {
    return { member: pick(await loadMembers(), input.mitglied_id, 'Ein Mitglied') }
  }
  return input.name?.trim() ? { name: input.name.trim() } : null
}

async function planTalk(input: TalkFields, world: KiWorld): Promise<KiPlan> {
  if (input.id) return planTalkChange({ ...input, id: input.id })
  if (!input.datum) throw new KiToolError('Für einen neuen Eintrag braucht es «datum».')

  const { date, meeting, program } = await openSunday(world, input.datum)
  const speaker = await speakerOf(input)
  if (!speaker && input.stand && input.stand !== 'planned') {
    throw new KiToolError('Angefragt oder zugesagt geht nur mit einer Person.')
  }
  const kind = input.art ?? 'talk'
  const status = speaker ? (input.stand ?? 'planned') : 'planned'
  const topic = input.thema?.trim() ?? ''
  const hints = [
    program.plansTalks
      ? ''
      : `An diesem Sonntag sind keine Ansprachen vorgesehen (${program.label}).`,
    speaker && talksForDate(await loadTalks(), date).some(isTalkPlaceholder)
      ? 'Der Sonntag hat noch einen Eintrag, bei dem nur der Name fehlt.'
      : '',
  ]
  return {
    title: `${TALK_KIND_LABELS[kind]} eintragen`,
    lines: linesOf([
      ['Sonntag', formatDate(date)],
      ['Person', speakerFields(speaker).memberName || 'noch offen'],
      ['Thema', topic],
      ['Dauer', input.minuten ? `${input.minuten} Minuten` : ''],
      ['Stand', TALK_STATUS_LABELS[status]],
    ]),
    note: hints.filter(Boolean).join(' ') || undefined,
    run: async () => {
      // Erst hier: Wurden eben mehrere eingetragen, ist der freie Platz ein anderer.
      const talks = talksForDate(await loadTalks(), date)
      const planned = plannedTalksFor(date, meeting, world.settings.talksPerSunday)
      const position = nextOpenPosition(talks, planned)
      const { id } = await insertTalk(
        {
          ...speakerFields(speaker),
          date,
          kind,
          topic,
          durationMinutes: input.minuten,
          status,
          askedById: speaker ? world.profile.id : null,
        },
        position,
        talks,
        planned,
      )
      return {
        id,
        undo: async () => {
          const now = talksForDate(await loadTalks(), date)
          const talk = now.find((entry) => entry.id === id)
          if (!talk) return
          ensure(
            talk.memberName === speakerFields(speaker).memberName &&
              (talk.topic ?? '') === topic &&
              talk.status === status &&
              !talk.notes,
          )
          const sunday = await loadSunday(toDateInput(date))
          await removeTalkEntry(
            date,
            id,
            now,
            plannedTalksFor(date, sunday, world.settings.talksPerSunday),
            world.settings.talksPerSunday,
            { keepPlace: position <= planned },
          )
        },
      }
    },
  }
}

async function planTalkChange(input: TalkFields & { id: string }): Promise<KiPlan> {
  const before = pick(await loadTalks(), input.id, 'Eine Ansprache')
  if (input.datum && input.datum !== toDateInput(before.date)) {
    throw new KiToolError(
      'Auf einen anderen Sonntag verschieben lässt sich ein Eintrag nur in der App.',
    )
  }
  const wanted = await speakerOf(input)
  const fields = wanted && speakerFields(wanted)
  const speaker =
    fields &&
    (fields.memberId !== (before.memberId ?? '') || fields.memberName !== before.memberName)
      ? wanted
      : null
  const nobody = !speaker && isTalkPlaceholder(before)
  if (nobody && input.stand && input.stand !== 'planned') {
    throw new KiToolError('Angefragt oder zugesagt geht nur mit einer Person.')
  }

  const patch: Partial<Pick<Talk, 'kind' | 'topic' | 'durationMinutes'>> = {}
  const lines: [string, string][] = []
  if (speaker) lines.push(['Person', speakerFields(speaker).memberName])
  if (input.art && input.art !== (before.kind ?? 'talk')) {
    patch.kind = input.art
    lines.push(['Art', TALK_KIND_LABELS[input.art]])
  }
  const topic = input.thema?.trim()
  if (topic !== undefined && topic !== (before.topic ?? '')) {
    patch.topic = topic
    lines.push(['Thema', topic || 'wird geleert'])
  }
  if (input.minuten !== undefined && input.minuten !== before.durationMinutes) {
    patch.durationMinutes = input.minuten
    lines.push(['Dauer', `${input.minuten} Minuten`])
  }
  // Eine Zusage gehört der Person, die sie gegeben hat, und nicht dem Platz.
  const status = input.stand ?? (speaker ? 'planned' : before.status)
  const restated = status !== before.status
  if (restated) lines.push(['Stand', TALK_STATUS_LABELS[status]])
  if (lines.length === 0) throw new KiToolError('Das steht schon so da, es ändert sich nichts.')

  const patched = Object.keys(patch) as (keyof typeof patch)[]
  const who = isTalkPlaceholder(before) ? 'noch offen' : before.memberName
  return {
    title: `${TALK_KIND_LABELS[before.kind ?? 'talk']} vom ${formatDate(before.date)} ändern`,
    lines: linesOf([['Bisher', who], ...lines]),
    run: async () => {
      if (patched.length > 0) await updateTalk(before.id, patch)
      if (speaker) await setTalkSpeaker(before.id, speaker)
      if (restated) await setTalkStatus(before.id, status)
      return {
        undo: async () => {
          const now = pick(await loadTalks(), before.id, 'Eine Ansprache')
          ensure(
            patched.every((key) => now[key] === patch[key]) &&
              (!speaker || now.memberName === speakerFields(speaker).memberName) &&
              now.status === status,
          )
          if (patched.length > 0) {
            await updateTalk(before.id, {
              ...('kind' in patch ? { kind: before.kind ?? 'talk' } : {}),
              ...('topic' in patch ? { topic: before.topic ?? '' } : {}),
              // Ohne Angabe steht `null` da – ein weggelassenes Feld bliebe stehen.
              ...('durationMinutes' in patch
                ? { durationMinutes: (before.durationMinutes ?? null) as number }
                : {}),
            })
          }
          if (speaker) {
            const member = before.memberId
              ? (await loadMembers()).find((entry) => entry.id === before.memberId)
              : undefined
            await setTalkSpeaker(
              before.id,
              member ? { member } : before.memberName ? { name: before.memberName } : null,
            )
          }
          if (restated) await setTalkStatus(before.id, before.status)
        },
      }
    },
  }
}

async function planPrayer(
  input: { datum: string; platz: PrayerSlot; mitglied_id: string },
  world: KiWorld,
): Promise<KiPlan> {
  const { date } = await openSunday(world, input.datum)
  const members = await loadMembers()
  const member = pick(members, input.mitglied_id, 'Ein Mitglied')
  const prayersOf = async () =>
    (await load<Prayer>(COLLECTIONS.prayers)).filter(
      (prayer) => toDateInput(prayer.date) === input.datum,
    )
  const own = await prayersOf()
  const before = own.find((prayer) => prayer.slot === input.platz)
  if (before?.memberId === member.id) {
    throw new KiToolError('Das steht schon so da, es ändert sich nichts.')
  }
  const other = own.find((prayer) => prayer.slot !== input.platz)
  return {
    title: `${PRAYER_SLOT_LABELS[input.platz]} zuteilen`,
    lines: linesOf([
      ['Sonntag', formatDate(date)],
      ['Person', fullName(member)],
      ['Bisher', before?.memberName],
    ]),
    note:
      other?.memberId === member.id
        ? `${fullName(member)} ist an diesem Sonntag schon für das andere Gebet eingeteilt.`
        : undefined,
    run: async () => {
      await setPrayer(date, input.platz, member)
      return {
        undo: async () => {
          const now = (await prayersOf()).find((prayer) => prayer.slot === input.platz)
          ensure(now?.memberId === member.id)
          // Wer nicht mehr im Verzeichnis steht, behält seinen Namen am Gebet.
          const previous =
            before &&
            (members.find((entry) => entry.id === before.memberId) ??
              ({ id: before.memberId, firstName: before.memberName, lastName: '' } as Member))
          await setPrayer(date, input.platz, previous ?? null, before?.notes ?? '')
        },
      }
    },
  }
}

async function planHymn(
  input: { datum: string; platz: HymnSlot; lied: string },
  world: KiWorld,
): Promise<KiPlan> {
  const { date, meeting } = await openSunday(world, input.datum)
  const hymn = (await load<Hymn>(COLLECTIONS.hymns)).find(
    (entry) => hymnKey(codeOf(entry)) === hymnKey(input.lied),
  )
  if (!hymn) throw new KiToolError('Dieses Lied gibt es nicht. Suche zuerst mit lieder_suchen.')
  const choice = { number: hymn.number, code: codeOf(hymn), title: hymn.title }
  const before = fixedHymnsOf(meeting?.hymns)[input.platz]
  return {
    title: `${HYMN_SLOT_LABELS[input.platz]} setzen`,
    lines: linesOf([
      ['Sonntag', formatDate(date)],
      ['Lied', formatHymn(choice)],
      ['Bisher', before && formatHymn(before)],
    ]),
    run: async () => {
      const others = async () => fixedHymnsOf((await loadSunday(input.datum))?.hymns)
      await saveSacramentMeeting(date, { hymns: { ...(await others()), [input.platz]: choice } })
      return {
        undo: async () => {
          const now = await others()
          const current = now[input.platz]
          ensure(current?.title === choice.title && current.number === choice.number)
          await saveSacramentMeeting(date, { hymns: { ...now, [input.platz]: before } })
        },
      }
    },
  }
}

async function planAnnouncement(
  input: { datum: string; text: string; details?: string },
  world: KiWorld,
): Promise<KiPlan> {
  const { date } = await openSunday(world, input.datum)
  const text = input.text.trim()
  const details = input.details?.trim() ?? ''
  if (!text) throw new KiToolError('«text» fehlt.')
  return {
    title: 'Bekanntmachung hinzufügen',
    lines: linesOf([
      ['Sonntag', formatDate(date)],
      ['Text', text],
      ['Details', details],
    ]),
    run: async () => {
      const entry = { ...newAnnouncement(text), ...(details ? { details } : {}) }
      await appendAnnouncement(date, entry)
      return {
        undo: async () => {
          const list = (await loadSunday(input.datum))?.announcements ?? []
          const now = list.find(({ id }) => id === entry.id)
          if (!now) return
          ensure(now.text === text && (now.details ?? '') === details)
          await saveSacramentMeeting(date, {
            announcements: list.filter(({ id }) => id !== entry.id),
          })
        },
      }
    },
  }
}

/* ------------------------------------------------------------------ */
/* Aktivitäten AP’s                                                    */
/* ------------------------------------------------------------------ */

function activityInput(entry: ApActivity): ApActivityInput {
  return {
    date: entry.date,
    endDate: entry.endDate ?? null,
    time: entry.time ?? '',
    endTime: entry.endTime ?? '',
    kind: entry.kind,
    title: entry.title,
    location: entry.location ?? '',
    leader: entry.leader ?? '',
    bishopric: entry.bishopric ?? '',
    advisor: entry.advisor ?? '',
    note: entry.note ?? '',
  }
}

async function planActivity(
  input: {
    id?: string
    datum?: string
    bis_datum?: string
    art?: ApActivityKind
    titel?: string
    zeit?: string
    zeit_bis?: string
    ort?: string
    zustaendig?: string
    notiz?: string
  },
  world: KiWorld,
): Promise<KiPlan> {
  const readAll = () => load<ApActivity>(COLLECTIONS.apActivities)
  const found = input.id ? pick(await readAll(), input.id, 'Einen Termin') : null
  const before = found ? activityInput(found) : EMPTY_AP_ACTIVITY
  const next: ApActivityInput = {
    ...before,
    date: input.datum ?? before.date,
    endDate: input.bis_datum ?? before.endDate,
    kind: input.art ?? before.kind,
    title: input.titel?.trim() || before.title,
    time: input.zeit?.trim() ?? before.time,
    endTime: input.zeit_bis?.trim() ?? before.endTime,
    location: input.ort?.trim() ?? before.location,
    leader: input.zustaendig?.trim() ?? before.leader,
    note: input.notiz?.trim() ?? before.note,
  }
  if (!next.date || !next.title) {
    throw new KiToolError('Für einen neuen Termin braucht es «datum» und «titel».')
  }
  if (next.endDate === next.date) next.endDate = null
  if (next.endDate && next.endDate < next.date) {
    throw new KiToolError('«bis_datum» liegt vor dem Beginn.')
  }
  for (const time of [next.time, next.endTime]) {
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new KiToolError('Zeiten bitte als HH:MM, zum Beispiel 19:30.')
    }
  }

  const changes = (Object.keys(next) as (keyof ApActivityInput)[]).filter(
    (key) => (next[key] ?? '') !== (before[key] ?? ''),
  )
  if (found && changes.length === 0) {
    throw new KiToolError('Das steht schon so da, es ändert sich nichts.')
  }
  const show = (key: keyof ApActivityInput, value: string | null): string => {
    if (!found) return value ?? ''
    return changes.includes(key) ? value || 'wird geleert' : ''
  }
  const dayOf = (key: string | null) => (key ? formatDate(fromDayKey(key)) : null)

  return {
    title: found ? `«${before.title}» vom ${dayOf(before.date)} ändern` : 'Termin im AP-Plan',
    lines: linesOf([
      ['Titel', show('title', next.title)],
      ['Datum', show('date', dayOf(next.date))],
      ['Bis', show('endDate', dayOf(next.endDate))],
      ['Art', show('kind', AP_ACTIVITY_KIND_LABELS[next.kind])],
      ['Beginn', show('time', next.time)],
      ['Ende', show('endTime', next.endTime)],
      ['Ort', show('location', next.location)],
      ['Zuständig', show('leader', next.leader)],
      ['Notiz', show('note', next.note)],
    ]),
    note: 'Der Plan ist öffentlich lesbar.',
    run: async () => {
      const authorId = world.profile.id
      const unchanged = (entry: ApActivity) =>
        ensure(JSON.stringify(activityInput(entry)) === JSON.stringify(next))
      if (found) {
        await saveApActivity(found.id, next, authorId)
        return {
          undo: async () => {
            unchanged(pick(await readAll(), found.id, 'Einen Termin'))
            await saveApActivity(found.id, before, authorId)
          },
        }
      }
      const { id } = await createApActivity(next, authorId)
      return {
        id,
        undo: async () => {
          const entry = (await readAll()).find((activity) => activity.id === id)
          if (!entry) return
          unchanged(entry)
          await deleteApActivity(id)
        },
      }
    },
  }
}

/* ------------------------------------------------------------------ */

const PLANNERS: Record<string, Planner> = {
  eintrag_anlegen: planNewItem,
  eintrag_aendern: planItemChange,
  notiz_speichern: planNote,
  ansprache_speichern: planTalk,
  gebet_setzen: planPrayer,
  lied_setzen: planHymn,
  bekanntmachung_hinzufuegen: planAnnouncement,
  aktivitaet_speichern: planActivity,
}

/** Prüft einen Auftrag und fasst ihn in Worte. Geschrieben wird noch nichts. */
export async function planForKi(name: string, input: unknown, world: KiWorld): Promise<KiPlan> {
  const planner = PLANNERS[name]
  if (!planner) throw new KiToolError('Dieses Werkzeug gibt es nicht.')
  return planner(input as never, world)
}

import { arrayUnion, deleteField, doc, serverTimestamp, setDoc, Timestamp } from '@/lib/db'
import { db, COLLECTIONS } from '@/lib/firebase'
import { toDate, toDateInput, weekdaysInMonth } from '@/lib/dates'
import { stripUndefined, uid } from '@/lib/utils'
import { commit, type SaveOutcome } from '@/lib/sync'
import {
  planProgramOrder,
  planRemoveOpenPosition,
  planTalkInsert,
  planTalkMove,
  planTalkRemoval,
  plannedAfterAdding,
} from '@/lib/program'
import { musicRoleFields, type MusicRole } from '@/lib/musicRoles'
import { createTalk, deleteTalk, updateTalkSlots, type TalkInput } from '@/services/talks'
import {
  HYMN_SLOTS,
  type AnnouncementEntry,
  type BusinessEntry,
  type IntermediateHymn,
  type MusicalNumber,
  type SacramentKind,
  type SacramentMeeting,
  type Talk,
} from '@/lib/types'

/*
 * Das Ordnen des Programmteils liegt firestore-frei in `lib/program`, die
 * Frage «was findet an diesem Sonntag statt?» in `lib/sunday` – von hier
 * mitverteilt, damit die Oberfläche nur einen Ort kennen muss.
 */
export {
  buildProgram,
  countOpenPositions,
  fixedHymnsOf,
  intermediateHymnsInOrder,
  intermediateHymnsOf,
  isBlankHymn,
  nextOpenPosition,
  nextTalkStatus,
  nextTalkSlot,
  openSlotKey,
  planProgramOrder,
  programKey,
  talkPositions,
  type ProgramEntry,
  type ProgramEntryKind,
  type TalkPosition,
} from '@/lib/program'

export {
  automaticSacramentKind,
  openTalkSlots,
  plannedTalksFor,
  sundayProgram,
  talksWithoutConfirmation,
  wasHeld,
  type SundayProgram,
} from '@/lib/sunday'

/* ------------------------------------------------------------------ */
/* Dokumente pro Sonntag                                               */
/* ------------------------------------------------------------------ */

/**
 * Die Dokument-ID ist das Datum («2026-08-09»).
 *
 * Damit gibt es pro Sonntag garantiert genau ein Programm – egal, aus
 * welchem Bereich heraus gespeichert wird. Ohne diesen festen Schlüssel
 * würden Musik und Gebet leicht zwei konkurrierende Dokumente anlegen.
 */
export function sacramentDocId(date: Date | string): string {
  return typeof date === 'string' ? date : toDateInput(date)
}

/** Der leere Zustand – so sieht ein Sonntag aus, für den noch nichts erfasst ist. */
export function emptySacramentMeeting(date: Date): SacramentMeeting {
  return {
    id: sacramentDocId(date),
    date: Timestamp.fromDate(date),
    // `null` heisst «automatisch»: Was an diesem Sonntag stattfindet,
    // ergibt sich aus dem Kalender, solange es niemand festgelegt hat.
    kind: null,
    meets: null,
    plansTalks: null,
    presidingId: null,
    conductingId: null,
    presidingName: null,
    conductingName: null,
    visitors: '',
    talkSlots: null,
    hymns: {},
    musicalNumbers: [],
    announcements: [],
    business: [],
    programOrder: [],
    announcementOrder: [],
    notes: '',
  }
}

/**
 * Schreibt Teile des Programms.
 *
 * `setDoc(..., { merge: true })` statt `updateDoc`, weil das Dokument beim
 * ersten Eintrag eines Sonntags noch gar nicht existiert. Das Datum wird
 * immer mitgeschrieben – es ist zwar in der ID enthalten, wird aber für
 * Sortierung und Abfragen als Zeitstempel gebraucht.
 */
export async function saveSacramentMeeting(
  date: Date,
  patch: Partial<Omit<SacramentMeeting, 'id' | 'date'>>,
): Promise<SaveOutcome> {
  const data = stripUndefined(patch as Record<string, unknown>)

  /*
   * `merge: true` führt auch verschachtelte Objekte zusammen. Ein entferntes
   * Lied bliebe deshalb stehen: Es fehlt zwar im neuen Objekt, wird aber
   * nicht überschrieben. Jeder Liedplatz wird darum ausdrücklich gesetzt
   * oder gelöscht.
   */
  const hymns: Record<string, unknown> = {}
  if (patch.hymns) {
    for (const slot of HYMN_SLOTS) hymns[slot] = patch.hymns[slot] ?? deleteField()
  }

  /*
   * Das eine Zwischenlied früherer Fassungen (`hymns.intermediate`) steht
   * nach dem Lesen vorne in der Liste (siehe `intermediateHymnsOf`). Wird die
   * Liste geschrieben, ist es darin aufgehoben – und fällt am alten Ort weg.
   * Bliebe es dort, käme ein entferntes Zwischenlied beim nächsten Lesen
   * wieder zum Vorschein.
   */
  if (patch.intermediateHymns) hymns.intermediate = deleteField()

  if (Object.keys(hymns).length > 0) data.hymns = hymns

  return commit(
    setDoc(
      doc(db, COLLECTIONS.sacramentMeetings, sacramentDocId(date)),
      {
        ...data,
        date: Timestamp.fromDate(date),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ),
  )
}

/**
 * Einen einzelnen Eintrag anhängen, ohne den übrigen Sonntag zu kennen.
 *
 * Für den Weg aus der Sitzung heraus: Dort ist der Sonntag nicht geöffnet,
 * und was sonst noch auf dem Programm steht, liegt gar nicht vor. Würde die
 * Liste als Ganzes geschrieben, ginge alles verloren, was inzwischen
 * dazugekommen ist. `arrayUnion` hängt deshalb an, was schon dasteht – zwei
 * Personen können nebeneinander erfassen, ohne sich zu überschreiben.
 */
export async function appendAnnouncement(
  date: Date,
  entry: AnnouncementEntry,
): Promise<SaveOutcome> {
  return appendToSunday(date, 'announcements', entry)
}

export async function appendBusinessEntry(date: Date, entry: BusinessEntry): Promise<SaveOutcome> {
  return appendToSunday(date, 'business', entry)
}

function appendToSunday(
  date: Date,
  field: 'announcements' | 'business',
  entry: AnnouncementEntry | BusinessEntry,
): Promise<SaveOutcome> {
  return commit(
    setDoc(
      doc(db, COLLECTIONS.sacramentMeetings, sacramentDocId(date)),
      {
        [field]: arrayUnion(stripUndefined(entry as unknown as Record<string, unknown>)),
        date: Timestamp.fromDate(date),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ),
  )
}

/* ------------------------------------------------------------------ */
/* Listen (Bekanntmachungen, Angelegenheiten, Musikeinlagen)           */
/* ------------------------------------------------------------------ */

export function newAnnouncement(text = ''): AnnouncementEntry {
  return { id: uid(), text }
}

export function newBusinessEntry(partial: Partial<BusinessEntry> = {}): BusinessEntry {
  return {
    id: uid(),
    type: partial.type ?? 'sustaining',
    memberId: partial.memberId ?? null,
    memberName: partial.memberName ?? '',
    position: partial.position ?? '',
  }
}

/**
 * Was am Pult vorgelesen wird: «Peter Meier – Lehrer in der Sonntagsschule».
 *
 * Einträge aus früheren Fassungen tragen statt Person und Aufgabe einen
 * Freitext. Er gewinnt, wo nichts anderes dasteht – ein Programm von vor
 * zwei Jahren soll lesbar bleiben, auch wenn es die Spalten noch nicht gab.
 */
export function businessLabel(entry: BusinessEntry): string {
  const name = entry.memberName?.trim() ?? ''
  const position = entry.position?.trim() ?? ''
  if (!name && !position) return entry.text?.trim() ?? ''
  return [name, position].filter(Boolean).join(' – ')
}

/** Ein Eintrag, an dem nichts steht – er wird beim Speichern weggelassen. */
export function isBusinessEmpty(entry: BusinessEntry): boolean {
  return businessLabel(entry) === '' && !entry.memberId
}

export function newMusicalNumber(partial: Partial<MusicalNumber> = {}): MusicalNumber {
  return {
    id: uid(),
    title: partial.title ?? '',
    memberIds: partial.memberIds ?? [],
    performers: partial.performers ?? '',
    notes: partial.notes ?? '',
  }
}

/** Ein Zwischenlied, zu dem noch nichts erfasst ist – es steht als offener Punkt im Ablauf. */
export function newIntermediateHymn(): IntermediateHymn {
  return { id: uid(), number: null, code: '', title: '' }
}

/** Ein Element in einer Liste ersetzen – ohne die übrigen anzufassen. */
export function replaceInList<T extends { id: string }>(list: T[], next: T): T[] {
  return list.map((entry) => (entry.id === next.id ? next : entry))
}

/** Ein Element um eine Position nach oben oder unten schieben. */
export function moveInList<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta
  if (index < 0 || target < 0 || target >= list.length) return list
  const next = [...list]
  const [entry] = next.splice(index, 1)
  next.splice(target, 0, entry)
  return next
}

/* ------------------------------------------------------------------ */
/* Programmteil «Botschaften und Musik»                                */
/* ------------------------------------------------------------------ */

/** Ansprachen und Zeugnisse eines Sonntags, ohne abgesagte, nach Position sortiert. */
export function talksForDate(talks: Talk[], date: Date): Talk[] {
  const key = toDateInput(date)
  return talks
    .filter((talk) => toDateInput(toDate(talk.date)) === key)
    .sort((a, b) => a.slot - b.slot)
}

/**
 * Hält eine neue Reihenfolge fest – an beiden Orten zugleich.
 *
 * Die Reihenfolge steht zweimal: im Ablauf als `programOrder` und bei den
 * Ansprachen als Position (`slot`). Beide werden hier zusammen nachgeführt,
 * sonst zeigte «Ansprachen» eine andere Folge als «Leitung». Offene
 * Programmplätze zählen als Position mit und bleiben – auf ihre neue Nummer
 * umgeschrieben – im Schlüsselband stehen; sonst wäre nicht festgehalten, ob
 * ein Zwischenlied vor oder nach einem noch offenen Platz steht.
 */
export async function saveProgramOrder(
  date: Date,
  keys: string[],
  talks: Talk[],
): Promise<SaveOutcome> {
  const { order, slots } = planProgramOrder(keys, talks)
  // Ein Batch, ganz oder gar nicht – ein halb geschriebener Tausch liesse
  // zwei Ansprachen auf demselben Platz stehen.
  await updateTalkSlots(slots.map((entry) => ({ id: entry.id, slot: entry.slot })))
  return saveSacramentMeeting(date, { programOrder: order })
}

/**
 * Legt fest, wo Zwischenlieder und Musikeinlagen zwischen den Ansprachen
 * stehen – und rührt die Ansprachen dabei nicht an.
 *
 * Der Weg für «Musik»: Dort wird nur geschoben, was zur Musik gehört. Die
 * Folge der Ansprachen bleibt, wie sie ist; `planProgramOrder` liefert sie
 * deshalb unverändert zurück, und ihre Positionen werden gar nicht erst
 * geschrieben. Das ist mehr als Vorsicht: Wer nur die Musik bearbeiten darf,
 * darf an den Ansprachen nichts ändern (siehe `firestore.rules`).
 */
export async function saveProgramPlacement(
  date: Date,
  keys: string[],
  talks: Talk[],
): Promise<SaveOutcome> {
  const { order } = planProgramOrder(keys, talks)
  return saveSacramentMeeting(date, { programOrder: order })
}

/**
 * Das Programm eines Sonntags festlegen – oder wieder der Regel überlassen.
 *
 * Beide Seiten schreiben hierher, «Leitung» wie «Ansprachen»: Es ist
 * dasselbe Dokument, und ein an einem Ort festgelegter Sonntag ist am
 * anderen sofort derselbe. `kind: null` heisst «automatisch», die beiden
 * Haken stehen auf `null`, solange sie der Art folgen.
 */
export async function saveSundayProgram(
  date: Date,
  program: {
    kind: SacramentKind | string | null
    /** Bezeichnung eines selbst erfassten Grundes – bei den eingebauten `null` */
    kindLabel?: string | null
    meets: boolean | null
    plansTalks: boolean | null
  },
): Promise<SaveOutcome> {
  return saveSacramentMeeting(date, {
    kind: program.kind,
    kindLabel: program.kindLabel ?? null,
    meets: program.meets,
    plansTalks: program.plansTalks,
  })
}

/**
 * Festlegen, wer aus der Bischofschaft für einen Sonntag zuständig ist.
 *
 * Aufgeteilt wird üblicherweise monatsweise – einer kümmert sich um den
 * August, der nächste um den September. Deshalb schreibt `wholeMonth` die
 * Angabe gleich auf alle Sonntage des Monats, statt sie viermal von Hand
 * zu setzen. Ein einzelner Sonntag lässt sich danach jederzeit abweichend
 * festlegen; die Angabe steht an ihm und nicht am Monat.
 */
export async function saveResponsible(
  date: Date,
  responsibleId: string | null,
  options: { wholeMonth?: boolean; weekday?: number } = {},
): Promise<SaveOutcome> {
  const dates =
    options.wholeMonth && typeof options.weekday === 'number'
      ? weekdaysInMonth(options.weekday, date)
      : [date]

  const outcomes = await Promise.all(
    dates.map((sunday) => saveSacramentMeeting(sunday, { responsibleId })),
  )
  // Ein einziges «zwischengespeichert» genügt, um die Warteschlange zu melden.
  return outcomes.includes('queued') ? 'queued' : 'synced'
}

/**
 * Festlegen, wer an einem Sonntag spielt oder dirigiert.
 *
 * Je eine Person und je Rolle – sie gilt für die ganze Versammlung.
 * Geschrieben werden immer beide Angaben: die Kennung des Mitglieds (oder
 * `null`) und der ausgeschriebene Name. Ein Name ohne Kennung ist der
 * Besuch, der einspringt; eine Kennung ohne Namen gäbe es nur als halb
 * geschriebenen Stand, deshalb gehen die beiden Felder nie getrennt zur
 * Datenbank (siehe `musicRoleFields`).
 */
export async function saveMusicPerson(
  date: Date,
  role: MusicRole,
  person: { memberId?: string | null; name?: string } | null,
): Promise<SaveOutcome> {
  return saveSacramentMeeting(date, musicRoleFields(role, person))
}

/**
 * Eine Ansprache an einer bestimmten Position eintragen.
 *
 * Ist die Position belegt, rücken die Folgenden nach hinten – im selben
 * Batch wie der neue Eintrag (siehe `planTalkInsert`). «Ansprachen» und
 * «Leitung» tragen beide hierüber ein.
 */
export async function insertTalk(
  input: Omit<TalkInput, 'slot'>,
  position: number,
  sundayTalks: Talk[],
  planned: number,
): Promise<{ id: string; outcome: SaveOutcome }> {
  const plan = planTalkInsert(sundayTalks, planned, position)
  return createTalk({ ...input, slot: plan.slot }, plan.slots)
}

/**
 * Einen Platz eine Position weiter vor oder zurück – offen oder vergeben.
 *
 * Die ganze Folge wird dabei durchnummeriert: Damit gibt es danach keine
 * doppelt belegte Nummer mehr, falls es vorher eine gab.
 */
export async function moveTalkPosition(
  sundayTalks: Talk[],
  planned: number,
  position: number,
  delta: number,
): Promise<SaveOutcome | null> {
  return updateTalkSlots(planTalkMove(sundayTalks, planned, position, delta))
}

/**
 * Einen weiteren Programmplatz für Ansprachen vorsehen.
 *
 * Gezählt wird ab dem letzten belegten Platz: Sonst käme bei drei bereits
 * vergebenen Ansprachen und zwei vorgesehenen Plätzen kein freier Platz dazu.
 */
export async function addTalkSlot(
  date: Date,
  talks: Talk[],
  planned: number,
  defaultCount?: number,
): Promise<SaveOutcome> {
  const next = plannedAfterAdding(talks, planned)
  return saveSacramentMeeting(date, { talkSlots: next === defaultCount ? null : next })
}

/** Einen offenen Programmplatz streichen – die dahinterliegenden rücken auf. */
export async function removeTalkSlot(
  date: Date,
  position: number,
  talks: Talk[],
  planned: number,
  defaultCount: number,
): Promise<SaveOutcome | null> {
  const plan = planRemoveOpenPosition(talks, planned, position)
  // Belegt oder gar nicht vorhanden – dann gibt es nichts zu streichen.
  if (!plan) return null
  await updateTalkSlots(plan.slots)
  return saveSacramentMeeting(date, {
    talkSlots: plan.planned === defaultCount ? null : plan.planned,
  })
}

/**
 * Einen Eintrag entfernen – sein Platz bleibt als offener Platz stehen,
 * ausser `keepPlace` ist ausgeschaltet (siehe `planTalkRemoval`).
 *
 * Ändert sich dabei die Anzahl der Plätze, wird sie zuerst geschrieben. In
 * dieser Reihenfolge: Ginge danach das Löschen schief, stünde schlimmstenfalls
 * ein Platz zu viel da – nie einer zu wenig.
 */
export async function removeTalkEntry(
  date: Date,
  id: string,
  sundayTalks: Talk[],
  planned: number,
  defaultCount: number,
  { keepPlace = true }: { keepPlace?: boolean } = {},
): Promise<SaveOutcome> {
  const plan = planTalkRemoval(sundayTalks, planned, id, keepPlace)
  // Ein Sonntag ohne Ansprachen (Zeugnisversammlung …) hat keine Plätze, die
  // offen bleiben könnten – dort wird nichts mitgezogen.
  if (plan && planned > 0 && plan.planned !== planned) {
    await saveSacramentMeeting(date, {
      talkSlots: plan.planned === defaultCount ? null : plan.planned,
    })
  }
  return deleteTalk(id, plan?.slots ?? [])
}

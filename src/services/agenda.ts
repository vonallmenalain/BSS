import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  arrayUnion,
} from '@/lib/db'
import { auth, db, COLLECTIONS } from '@/lib/firebase'
import { forgetDoc } from '@/lib/collectionStore'
import { dutyItemReturns, isDutyItem, monthKey } from '@/lib/monthlyDuties'
import {
  advanceStanding,
  dayKey,
  deferMarkOf,
  formatDayKey,
  nextStandingRound,
  normalizeStanding,
  revertStanding,
  sectionOf,
  serializeStanding,
  standingLabel,
  type StandingMeeting,
  type StandingRound,
} from '@/lib/standing'
import { itemWaits } from '@/lib/defer'
import type { PoolMove } from '@/lib/meetingUpkeep'
import { stripUndefined, uid } from '@/lib/utils'
import { commit, type SaveOutcome } from '@/lib/sync'
import { deleteMonthlyDuty } from '@/services/monthlyDuties'
import type {
  AgendaItem,
  CallingChanges,
  DeferMark,
  HistoryEntry,
  ItemKind,
  ItemLayout,
  ItemStatus,
  MeetingSection,
  StandingRule,
} from '@/lib/types'
import {
  ITEM_KIND_LABELS,
  ITEM_STATUS_LABELS,
  MEETING_SECTION_ORDER,
  OPEN_STATUS_QUERY,
  toItemKind,
} from '@/lib/types'

const itemsRef = collection(db, COLLECTIONS.agendaItems)

export interface Actor {
  id: string
  name: string
}

export interface AgendaItemInput {
  title: string
  description?: string
  /** Formatierung zur Beschreibung – siehe `lib/richtext`; `null` heisst keine */
  descriptionRich?: string | null
  meetingId?: string | null
  status?: ItemStatus
  assignees?: string[]
  memberRefs?: string[]
  order?: number
  /**
   * Traktandum oder Pendenz.
   *
   * Normalerweise entsteht ein Eintrag als **Traktandum** und wird erst zur
   * Pendenz, wenn er eine Sitzung übersteht. Wer unter «Pendenzen» etwas
   * erfasst, meint dagegen von Anfang an eine Pendenz: eine Aufgabe, die
   * jemand mitnimmt, und kein Thema, über das gesprochen wird. Beides landet
   * in derselben Sitzung, aber unter der richtigen Überschrift.
   */
  kind?: ItemKind
  /** Selbst gebautes Raster statt der Beschreibung – siehe `lib/layout` */
  layout?: ItemLayout | null
  /** Die beiden Berufungstabellen statt der Beschreibung – siehe `lib/callingChanges` */
  callingChanges?: CallingChanges | null
  /**
   * Der Takt einer ständigen Pendenz – siehe `lib/standing`.
   *
   * Gesetzt heisst: Der Eintrag wird nie abgeschlossen, sondern beim Abhaken
   * auf seine nächste Runde gesetzt. `null` (oder weggelassen) ist die
   * gewöhnliche Pendenz.
   */
  standing?: StandingRule | null
}

function historyEntry(action: string, actor: Actor): HistoryEntry {
  return {
    id: uid(),
    action,
    authorId: actor.id,
    authorName: actor.name,
    createdAt: new Date().toISOString(),
  }
}

export async function createAgendaItem(input: AgendaItemInput, actor: Actor): Promise<string> {
  // Die ID entsteht im Client, damit sie auch ohne Netz sofort feststeht.
  const docRef = doc(itemsRef)
  // Was neu erfasst wird, ist normalerweise ein Traktandum. Zur Pendenz wird
  // es erst, wenn es eine Sitzung überlebt (siehe `closeMeeting`) – es sei
  // denn, es wurde ausdrücklich als solche erfasst.
  const kind: ItemKind = input.kind ?? 'traktandum'
  await commit(
    setDoc(docRef, {
      title: input.title.trim(),
      /*
       * Mit Formatfeld wird der Text unangetastet übernommen: Beide stammen
       * aus demselben Editor, und ein `trim()` nur am Text liesse die beiden
       * auseinanderlaufen – die Formatierung fiele beim Anzeigen weg.
       */
      description:
        input.descriptionRich != null
          ? (input.description ?? '')
          : (input.description?.trim() ?? ''),
      descriptionRich: input.descriptionRich ?? null,
      titleRich: null,
      meetingId: input.meetingId ?? null,
      firstMeetingId: input.meetingId ?? null,
      order: input.order ?? Date.now(),
      kind,
      // Eine Pendenz ist nie «neu»: Sie steht von Anfang an auf der Liste
      // dessen, was noch zu tun ist.
      status: input.status ?? (kind === 'pendenz' ? 'pending' : 'new'),
      assignees: input.assignees ?? [],
      memberRefs: input.memberRefs ?? [],
      layout: input.layout ?? null,
      callingChanges: input.callingChanges ?? null,
      // Ohne Datum: Eine eben erfasste ständige Pendenz ist sofort dran und
      // nicht erst in der übernächsten Runde.
      standing: input.standing ? serializeStanding({ ...input.standing, dueFrom: null }) : null,
      deferCount: 0,
      history: [historyEntry(`${ITEM_KIND_LABELS[kind]} erstellt`, actor)],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      editedAt: serverTimestamp(),
      createdBy: actor.id,
      editedBy: actor.id,
      completedAt: null,
      completedBy: null,
    }),
  )
  return docRef.id
}

export async function updateAgendaItem(
  id: string,
  patch: Partial<Omit<AgendaItem, 'id'>>,
): Promise<SaveOutcome> {
  return commit(
    updateDoc(doc(db, COLLECTIONS.agendaItems, id), {
      ...stripUndefined(patch as Record<string, unknown>),
      ...touch(),
    }),
  )
}

/**
 * Die beiden Zeitstempel, die jede inhaltliche Änderung setzt.
 *
 * `updatedAt` ist der **Stand des Datensatzes** – daran erkennt der Abgleich
 * beim Start, was seit dem letzten Mal neu ist (siehe `lib/collectionStore`).
 * Es muss deshalb jede Änderung mitbekommen, auch das blosse Umsortieren.
 *
 * `editedAt` ist, was jemanden interessiert: wann zuletzt am Eintrag
 * **gearbeitet** wurde. Ein Punkt, der beim Vorbereiten einer Sitzung
 * dreimal an eine andere Stelle gezogen wurde, ist deswegen nicht bearbeitet
 * worden – stünde nur `updatedAt` da, sprängen beim Sortieren nach
 * «Bearbeitungsdatum» lauter unveränderte Punkte nach oben.
 *
 * Dazu, wer es war. Das Konto kommt hier aus der Anmeldung und nicht als
 * Übergabe von aussen: Jede Änderung soll den Namen tragen, und ein
 * Aufrufer, der ihn zu übergeben vergisst, hinterliesse eine Lücke im
 * einzigen Feld, das die Frage «wer war das?» beantwortet. Ohne Anmeldung
 * wird gar nicht geschrieben – dann bleibt das Feld, wie es war.
 */
function touch(): Record<string, unknown> {
  const uid = auth.currentUser?.uid
  return {
    updatedAt: serverTimestamp(),
    editedAt: serverTimestamp(),
    ...(uid ? { editedBy: uid } : {}),
  }
}

/** Status ändern und den Wechsel im Verlauf festhalten. */
export async function setItemStatus(
  id: string,
  status: ItemStatus,
  actor: Actor,
): Promise<SaveOutcome> {
  const isDone = status === 'done'
  return commit(
    updateDoc(doc(db, COLLECTIONS.agendaItems, id), {
      status,
      completedAt: isDone ? serverTimestamp() : null,
      completedBy: isDone ? actor.id : null,
      history: arrayUnion(historyEntry(`Status: ${ITEM_STATUS_LABELS[status]}`, actor)),
      ...touch(),
    }),
  )
}

/* ------------------------------------------------------------------ */
/* Ständige Pendenzen                                                  */
/* ------------------------------------------------------------------ */

/**
 * Aus einer Pendenz eine ständige machen – oder aus einer ständigen wieder
 * eine gewöhnliche.
 *
 * Beide Richtungen, und beide sind ein Griff: Was sich als einmalige Aufgabe
 * herausstellt, soll sich abschliessen lassen, und was sich als Dauerbrenner
 * herausstellt, soll aufhören, jedes Mal neu erfasst zu werden.
 *
 * Mit dem Takt wird der Eintrag zur **Pendenz**, auch wenn er als Traktandum
 * begonnen hat: «Ständige Pendenz» ist das Wort dafür, und in der Sitzung
 * steht er von da an im ersten Abschnitt. Der Weg zurück lässt `kind` in
 * Ruhe – eine Pendenz bleibt eine Pendenz, ein Traktandum wird sie nicht
 * wieder (siehe `ItemKind`).
 *
 * Das Datum der nächsten Runde wird beim Einschalten geräumt: Wer eine
 * Pendenz jetzt zur ständigen macht, meint sie jetzt und nicht erst in einem
 * Monat.
 */
export async function setStanding(
  id: string,
  rule: StandingRule | null,
  actor: Actor,
): Promise<SaveOutcome> {
  const patch: Record<string, unknown> = {
    standing: rule ? serializeStanding({ ...rule, dueFrom: null }) : null,
    history: arrayUnion(
      historyEntry(
        rule ? `Ständige Pendenz: ${standingLabel(rule)}` : 'Ständige Pendenz aufgehoben',
        actor,
      ),
    ),
    ...touch(),
  }
  if (rule) patch.kind = 'pendenz' satisfies ItemKind
  return commit(updateDoc(doc(db, COLLECTIONS.agendaItems, id), patch))
}

/**
 * «Erledigt» an einer ständigen Pendenz – die Runde ist zu Ende, die Pendenz
 * nicht.
 *
 * Sie wird nicht abgeschlossen, sondern weitergesetzt: auf die nächste
 * Sitzung oder auf den nächsten Zeitraum (siehe `lib/standing`). Der Eintrag
 * bleibt derselbe – mit seinem Titel, seiner Beschreibung und seinem Verlauf,
 * in dem nun eine Zeile mehr steht. Erledigt gemeldet wird nichts: `status`
 * bleibt `pending`, und damit taucht die Pendenz nie im Archiv auf. Wer sie
 * wirklich abschliessen will, hebt zuerst den Takt auf (`setStanding(null)`).
 *
 * `deferCount` bleibt unangetastet. Es zählt, wie oft ein Punkt **vertagt**
 * wurde – die Wiederkehr einer ständigen Pendenz ist das Gegenteil davon, und
 * ein Zähler, der jede Woche um eins stiege, machte aus dem Kennzeichen für
 * Liegengebliebenes eine Anzeige der Zeit.
 *
 * Zurück kommt die Runde, damit der Aufrufer sagen kann, wann es weitergeht.
 */
export async function completeStandingRound(
  item: Pick<AgendaItem, 'id' | 'standing' | 'meetingId'>,
  meetings: StandingMeeting[],
  actor: Actor,
  now = new Date(),
): Promise<{ outcome: SaveOutcome; round: StandingRound }> {
  const rule = normalizeStanding(item.standing)
  if (!rule) throw new Error('Kein Takt – das ist keine ständige Pendenz.')

  const round = nextStandingRound(rule, {
    fromMeetingId: item.meetingId ?? null,
    meetings,
    today: dayKey(now),
  })

  const outcome = await commit(
    updateDoc(doc(db, COLLECTIONS.agendaItems, item.id), {
      // Die Sitzung, in der abgehakt wurde, merkt sich der Takt: Dort steht
      // die Pendenz weiter mit dem grünen Haken (siehe `itemsOfMeeting`).
      standing: serializeStanding(advanceStanding(rule, round, now, item.meetingId ?? null)),
      meetingId: round.meetingId,
      // Sie war schon eine Pendenz; ausgeschrieben steht es hier trotzdem,
      // weil ein Altbestand ohne `kind` sonst weiter aus der Vorgeschichte
      // abgeleitet würde.
      kind: 'pendenz' satisfies ItemKind,
      status: 'pending' satisfies ItemStatus,
      completedAt: null,
      completedBy: null,
      history: arrayUnion(
        historyEntry(
          round.dueFrom
            ? `Erledigt – wieder fällig ab ${formatDayKey(round.dueFrom)}`
            : 'Erledigt – wieder in der nächsten Sitzung',
          actor,
        ),
      ),
      ...touch(),
    }),
  )

  return { outcome, round }
}

/**
 * Den letzten Haken an einer ständigen Pendenz zurücknehmen.
 *
 * Für den Griff daneben – in der Sitzung abgehakt, was noch gar nicht
 * besprochen war. Die Pendenz kehrt in die Sitzung zurück, in der sie
 * abgehakt wurde, und ist dort wieder offen; Datum, Zähler und die Liste der
 * Sitzungen stehen wieder wie zuvor (siehe `revertStanding`). Geht nur mit
 * der letzten Runde und nur in ihrer Sitzung.
 */
export async function undoStandingRound(
  item: Pick<AgendaItem, 'id' | 'standing'>,
  meetingId: string,
  actor: Actor,
): Promise<SaveOutcome> {
  const rule = normalizeStanding(item.standing)
  const reverted = rule ? revertStanding(rule, meetingId) : null
  if (!reverted) throw new Error('Dieser Haken lässt sich nicht mehr zurücknehmen.')

  return commit(
    updateDoc(doc(db, COLLECTIONS.agendaItems, item.id), {
      standing: serializeStanding(reverted),
      meetingId,
      history: arrayUnion(historyEntry('Wieder offen – Haken zurückgenommen', actor)),
      ...touch(),
    }),
  )
}

/**
 * Verschiebt einen Punkt – auf die nächste Sitzung oder auf einen Tag.
 *
 * **Ohne `until`** ist es das gewohnte «Nächste Sitzung»: `meetingId` ist
 * die nächste geplante Sitzung, oder `null`, wenn keine geplant ist – dann
 * landet der Punkt im Sammelkorb und steht so lange unter «Pendenzen», bis
 * eine Sitzung ihn aufnimmt.
 *
 * **Mit `until`** («2027-01-01») wurde um ein paar Wochen oder auf ein Datum
 * verschoben. `meetingId` ist dann die erste Sitzung an oder nach diesem Tag
 * (siehe `meetingFrom` in `lib/defer`) – oder `null`, wenn noch keine so spät
 * geplant ist. Dann wartet der Punkt im Sammelkorb und kommt erst mit einer
 * Sitzung mit, die spät genug liegt (`itemWaits`). Der Tag wird in beiden
 * Fällen festgehalten: Wird die Sitzung später gelöscht, weiss der Punkt
 * noch, worauf er wartet.
 *
 * `deferCount` macht sichtbar, welche Themen immer wieder vertagt werden.
 */
export async function deferItem(
  item: Pick<AgendaItem, 'id' | 'meetingId' | 'kind' | 'firstMeetingId' | 'order' | 'status'>,
  meetingId: string | null,
  actor: Actor,
  mark: DeferMark = deferMarkOf(item),
  until: string | null = null,
): Promise<SaveOutcome> {
  const patch: Record<string, unknown> = {
    // Wer verschoben wird, ist nicht erledigt – und damit von jetzt an eine
    // Pendenz, auch wenn er in dieser Sitzung neu aufgetaucht ist.
    kind: 'pendenz' satisfies ItemKind,
    status: 'pending' satisfies ItemStatus,
    meetingId,
    // «Nächste Sitzung» räumt einen früheren Tag weg: Wer jetzt die
    // nächste Sitzung wählt, meint sie, gleich worauf vorher gewartet wurde.
    deferredUntil: until,
    deferCount: increment(1),
    history: arrayUnion(
      historyEntry(
        until
          ? `Verschoben – wieder ab ${formatDayKey(until)}`
          : meetingId
            ? 'Auf die nächste Sitzung verschoben'
            : 'Aus der Sitzung genommen',
        actor,
      ),
    ),
    ...touch(),
  }

  /*
   * Die Sitzung, aus der er kommt, behält ihn im Blick – grau und mit einem
   * Pfeil, an seinem bisherigen Platz (siehe `itemsOfMeeting`). Festgehalten
   * wird dafür, wie er dort stand; im selben Schreibvorgang, damit er auf
   * dem Bildschirm keinen Augenblick fehlt.
   */
  const from = item.meetingId
  if (from && from !== meetingId) patch[`deferredFrom.${from}`] = mark

  return commit(updateDoc(doc(db, COLLECTIONS.agendaItems, item.id), patch))
}

/**
 * «Zurückholen» – das Verschieben zurücknehmen.
 *
 * Für den Griff daneben, oder wenn am Ende doch noch Zeit bleibt: Der Eintrag
 * kehrt in die Sitzung zurück, aus der er verschoben wurde, und steht dort
 * wieder so wie vorher – unter derselben Überschrift, am selben Platz, mit
 * demselben Status. Auch der Zähler der Verschiebungen geht um eins zurück;
 * es ist ja nichts vertagt worden.
 */
export async function undoDefer(
  id: string,
  meetingId: string,
  /** Wie er dort stand – `deferMarkIn()` am Eintrag oder der Stand beim Verschieben */
  mark: DeferMark,
  actor: Actor,
): Promise<SaveOutcome> {
  return commit(
    updateDoc(doc(db, COLLECTIONS.agendaItems, id), {
      meetingId,
      kind: mark.kind,
      status: mark.status,
      order: mark.order,
      deferCount: increment(-1),
      // Er steht wieder in seiner Sitzung und wartet auf keinen Tag mehr.
      deferredUntil: null,
      [`deferredFrom.${meetingId}`]: deleteField(),
      history: arrayUnion(historyEntry('Verschieben zurückgenommen', actor)),
      ...touch(),
    }),
  )
}

/** Traktandum einer Sitzung zuordnen (oder mit `null` in den Pool zurücklegen). */
export async function assignToMeeting(
  id: string,
  meetingId: string | null,
  actor: Actor,
  order?: number,
): Promise<SaveOutcome> {
  const patch: Record<string, unknown> = {
    meetingId,
    ...touch(),
    history: arrayUnion(
      historyEntry(meetingId ? 'Einer Sitzung zugeordnet' : 'Aus der Sitzung entfernt', actor),
    ),
  }
  if (order !== undefined) patch.order = order

  const snapshot = await getDoc(doc(db, COLLECTIONS.agendaItems, id))
  if (meetingId && snapshot.exists()) {
    const data = snapshot.data() as AgendaItem
    // Steht die Art noch nicht am Datensatz, wird sie hier festgehalten –
    // danach entscheidet nicht mehr die Vorgeschichte, sondern das Feld.
    patch.kind = toItemKind(data)
    // Die erste Sitzung, in der ein Eintrag stand, macht ihn später zur
    // Pendenz. Wer aus dem Sammelkorb kommt, hat sie noch nicht.
    if (!data.firstMeetingId) patch.firstMeetingId = meetingId
  }
  return commit(updateDoc(doc(db, COLLECTIONS.agendaItems, id), patch))
}

/** Neue Reihenfolge einer Traktandenliste in einem Rutsch speichern. */
export async function reorderItems(orderedIds: string[]): Promise<SaveOutcome> {
  const batch = writeBatch(db)
  orderedIds.forEach((id, index) => {
    // Nur `updatedAt`: Umsortieren ist kein Bearbeiten (siehe `touch()`).
    batch.update(doc(db, COLLECTIONS.agendaItems, id), {
      order: (index + 1) * 100,
      updatedAt: serverTimestamp(),
    })
  })
  return commit(batch.commit())
}

/**
 * Wie viele Änderungen höchstens in einen Firestore-Stapel gehen.
 *
 * Die Grenze liegt bei 500; etwas Luft darunter schadet nicht. Für eine
 * Sitzung spielt das keine Rolle – die Pendenzenliste sammelt dagegen über
 * alle Sitzungen hinweg und zählt nach einem Import der alten Protokolle
 * durchaus mehrere Hundert Punkte.
 */
const BATCH_LIMIT = 400

/**
 * Hält die von Hand gelegte Reihenfolge der **Pendenzenliste** fest – die
 * Liste in der Reihenfolge, in der sie stehen soll.
 *
 * Geschrieben wird `pendenzOrder` und nicht `order`: Das eine ist der Platz in
 * der Pendenzenliste, das andere der Platz in einer einzelnen Sitzung. Beides
 * in dasselbe Feld zu schreiben hiesse, mit jedem Zug hier die Traktandenliste
 * einer Sitzung umzustellen.
 *
 * Eine Position bekommt **jeder** Eintrag der Liste, nicht nur der verschobene:
 * Vor dem ersten Umsortieren trägt keiner eine. Erst wenn alle eine haben,
 * bleibt die Reihenfolge auch dann stehen, wenn jemand einen Punkt bearbeitet.
 * Geschrieben wird trotzdem nur, was sich tatsächlich ändert.
 *
 * Nur `updatedAt`, kein `editedAt`: Umsortieren ist kein Bearbeiten (siehe
 * `touch()`). Sonst sprängen nach jedem Zug lauter unveränderte Punkte an den
 * Anfang der nach «Bearbeitungsdatum» sortierten Liste.
 */
export async function savePendenzenOrder(items: AgendaItem[]): Promise<SaveOutcome | null> {
  const changed = items
    .map((item, index) => ({ item, index }))
    .filter(({ item, index }) => item.pendenzOrder !== index)

  if (changed.length === 0) return null

  const batches = []
  for (let start = 0; start < changed.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db)
    changed.slice(start, start + BATCH_LIMIT).forEach(({ item, index }) => {
      batch.update(doc(db, COLLECTIONS.agendaItems, item.id), {
        pendenzOrder: index,
        updatedAt: serverTimestamp(),
      })
    })
    batches.push(batch)
  }

  return commit(Promise.all(batches.map((batch) => batch.commit())))
}

/**
 * Übernimmt alle offenen Einträge ohne Sitzung in die angegebene Sitzung.
 * Das ist der Schritt «Pendenzen aus der letzten Sitzung mitnehmen».
 *
 * Die Art wird dabei nicht angetastet: Wer als Pendenz im Sammelkorb lag,
 * erscheint in der neuen Sitzung als Pendenz, und was noch nie traktandiert
 * war, bleibt ein Traktandum.
 *
 * `meetingDay` ist der Tag der Sitzung («2026-08-04»). Er entscheidet über
 * die ständigen Pendenzen, die gerade auf ihre nächste Runde warten: Eine
 * monatliche Pendenz, die eben abgehakt wurde, gehört in die Sitzung vom
 * Oktober und nicht in die von übermorgen. Ohne Angabe zählt der heutige Tag.
 */
export async function carryOverOpenItems(
  meetingId: string,
  actor: Actor,
  meetingDay: string = dayKey(new Date()),
): Promise<number> {
  const snapshot = await getDocs(
    query(itemsRef, where('meetingId', '==', null), where('status', 'in', OPEN_STATUS_QUERY)),
  )
  if (snapshot.empty) return 0

  const batch = writeBatch(db)
  let taken = 0
  snapshot.docs.forEach((item) => {
    const data = item.data() as AgendaItem
    /*
     * Monatspendenzen bleiben liegen.
     *
     * Sie haben ebenfalls keine Sitzung, warten aber auf keine: Sie gehören
     * dem Monat und der Person, die ihn führt. In die Traktandenliste
     * übernommen stünden sie an genau dem Ort, an dem sie nie stehen sollten
     * (siehe `lib/monthlyDuties`).
     */
    if (isDutyItem(data)) return
    /*
     * Und ebenso die ständigen Pendenzen, die noch warten.
     *
     * Sie liegen im Sammelkorb, weil ihre nächste Runde noch nicht begonnen
     * hat – nicht, weil ihnen eine Sitzung fehlt. In diese hineinzuziehen
     * hiesse, den Takt zu übergehen, den jemand eben eingestellt hat
     * (siehe `lib/standing`). Dasselbe gilt für einen Punkt, der auf einen
     * späteren Tag verschoben wurde: Er gehört erst in eine Sitzung an oder
     * nach diesem Tag (siehe `lib/defer`).
     */
    if (itemWaits(data, meetingDay)) return
    const index = taken++
    batch.update(item.ref, {
      meetingId,
      kind: toItemKind(data),
      firstMeetingId: data.firstMeetingId ?? meetingId,
      order: (index + 1) * 100,
      history: arrayUnion(historyEntry('In die Sitzung übernommen', actor)),
      ...touch(),
    })
  })
  if (taken === 0) return 0
  await commit(batch.commit())
  return taken
}

/**
 * Legt Einträge aus dem Sammelkorb in ihre Sitzung – von selbst, ohne dass
 * jemand «Pendenzen übernehmen» wählt.
 *
 * Welcher Eintrag wohin gehört, rechnet `planPoolMoves` in
 * `lib/meetingUpkeep`; angestossen wird es von `hooks/useMeetingUpkeep`,
 * sobald eine Sitzung geplant ist. Geschrieben wird dasselbe wie beim
 * Übernehmen von Hand (`carryOverOpenItems`): Die Art bleibt, wie sie war,
 * und die erste Sitzung wird festgehalten, falls es noch keine gab.
 */
export async function movePoolItems(moves: PoolMove[], actor: Actor): Promise<number> {
  if (moves.length === 0) return 0

  const batches = []
  for (let start = 0; start < moves.length; start += BATCH_LIMIT) {
    const batch = writeBatch(db)
    moves.slice(start, start + BATCH_LIMIT).forEach(({ item, meetingId, order }) => {
      batch.update(doc(db, COLLECTIONS.agendaItems, item.id), {
        meetingId,
        kind: toItemKind(item),
        firstMeetingId: item.firstMeetingId ?? meetingId,
        order,
        history: arrayUnion(historyEntry('Von selbst in die nächste Sitzung übernommen', actor)),
        ...touch(),
      })
    })
    batches.push(batch)
  }

  await commit(Promise.all(batches.map((batch) => batch.commit())))
  return moves.length
}

/**
 * Einen Eintrag löschen – und bei einer Monatspendenz das, woraus sie jeden
 * Monat neu entsteht, gleich mit.
 *
 * Denn eine Monatspendenz des laufenden Monats liess sich bisher nicht
 * löschen: Sie stand im selben Augenblick wieder da. Die Vorlage blieb
 * bestehen, der Abgleich sah eine Aufgabe ohne Pendenz und legte sie erneut
 * an (siehe `hooks/useMonthlyDuties`). Wer sie löscht, meint aber die
 * Aufgabe – bloss für diesen Monat vom Tisch ist sie mit «Erledigt», und dann
 * kehrt sie im nächsten Monat bei der neuen Monatsleitung wieder.
 *
 * **Die Reihenfolge ist kein Zierrat.** Zwischen den beiden Schreibvorgängen
 * rechnet die App nach, was für diesen Monat fehlt. Wäre die Pendenz zuerst
 * weg, fiele dieser Blick auf eine bestehende Vorlage ohne Pendenz – und
 * legte sie auf der Stelle wieder an. Erst die Vorlage, dann die Pendenz.
 *
 * Eine Monatspendenz aus einem früheren Monat wird gelöscht wie jeder andere
 * Eintrag: Ihr kommt nichts nach, und die Aufgabe fällt weiterhin jeden Monat
 * an (siehe `dutyItemReturns`).
 */
export async function deleteAgendaItem(
  item: Pick<AgendaItem, 'id' | 'dutyId'>,
): Promise<SaveOutcome> {
  if (item.dutyId && dutyItemReturns(item, monthKey(new Date()))) {
    await deleteMonthlyDuty(item.dutyId)
  }
  const outcome = await commit(deleteDoc(doc(db, COLLECTIONS.agendaItems, item.id)))
  forgetDoc(COLLECTIONS.agendaItems, item.id)
  return outcome
}

/**
 * Sortierung für die Sitzungsansicht: zuerst die ständigen Pendenzen, danach
 * die neuen Traktanden, zuletzt die übrigen Pendenzen – innerhalb der drei
 * Abschnitte nach `order`.
 *
 * Die Reihenfolge ist der Ablauf einer Sitzung. Zuoberst steht, was jedes Mal
 * drankommt: die ständigen Pendenzen. Sie sind der feste Teil, sie sind kurz,
 * und sie werden abgearbeitet, bevor das Gespräch beginnt – stünden sie zwischen
 * den übrigen Pendenzen, käme man an manchen Abenden gar nicht zu ihnen. Danach
 * folgt das Neue, und zuletzt das, was aus früheren Sitzungen liegengeblieben
 * ist; umgekehrt wäre der erste Teil jeder Sitzung eine Wiederholung der letzten.
 *
 * Mit `manualPendenzen` folgen die beiden Pendenzenabschnitte stattdessen der
 * von Hand gelegten Reihenfolge der Pendenzenliste (`pendenzOrder`). Es ist
 * dieselbe Liste, bloss auf eine Sitzung eingeschränkt: Wer sie unter
 * «Pendenzen» geordnet hat, will sie am Sitzungstisch nicht anders vorfinden.
 *
 * Erledigtes bleibt bewusst stehen, wo es steht. Früher rutschte es ans Ende;
 * seit sich die Reihenfolge von Hand festlegen lässt, wäre das ein Ärgernis:
 * Ein Haken verschöbe die halbe Liste, und der eben mühsam einsortierte Punkt
 * wäre woanders.
 */
export function sortForMeeting(items: AgendaItem[], manualPendenzen = false): AgendaItem[] {
  const rank = (item: AgendaItem) => MEETING_SECTION_ORDER.indexOf(sectionOf(item))
  return [...items].sort((a, b) => {
    const group = rank(a) - rank(b)
    if (group !== 0) return group
    // Die Pendenzen einer Sitzung sind ein Ausschnitt der Pendenzenliste.
    // Ist die dort von Hand gelegt, gilt sie auch hier – für die ständigen
    // wie für die übrigen, denn beide stehen dort in derselben Liste.
    if (manualPendenzen && toItemKind(a) === 'pendenz') {
      const place = pendenzPlace(a) - pendenzPlace(b)
      if (place !== 0) return place
    }
    return (a.order ?? 0) - (b.order ?? 0)
  })
}

/**
 * Platz in der Pendenzenliste – noch nie einsortiert heisst «zuoberst».
 *
 * Dieselbe Auskunft wie unter «Pendenzen»: Ein Punkt ohne Position ist neu
 * und stünde dort ebenfalls zuoberst, statt am Ende zu verschwinden.
 */
function pendenzPlace(item: AgendaItem): number {
  return typeof item.pendenzOrder === 'number' ? item.pendenzOrder : -1
}

/**
 * Die Pendenzenliste in der von Hand gelegten Reihenfolge.
 *
 * Bei gleichem Stand entscheidet die Position in der Sitzung – zwei Punkte
 * ohne eigenen Platz stünden sonst beliebig zueinander.
 */
export function sortByPendenzOrder(items: AgendaItem[]): AgendaItem[] {
  return [...items].sort(
    (a, b) => pendenzPlace(a) - pendenzPlace(b) || (a.order ?? 0) - (b.order ?? 0),
  )
}

/**
 * Einen Ausschnitt der Pendenzenliste neu ordnen, ohne den Rest umzustellen.
 *
 * Eine Sitzung zeigt nur ihre eigenen Pendenzen. Schriebe man deren neue
 * Folge als Plätze 0…n, stünde alles Übrige plötzlich dahinter – die halbe
 * Liste wäre verschoben, weil in einer Sitzung zwei Punkte getauscht wurden.
 * Deshalb behalten die Punkte des Ausschnitts die Plätze, die sie in der
 * ganzen Liste belegen; neu ist nur, wer an welchem steht.
 *
 * `all` steht dabei in seiner jetzigen Reihenfolge (siehe
 * `sortByPendenzOrder`); was in der Sitzung steht, aber nicht mehr offen ist,
 * bleibt aussen vor.
 */
export function reorderWithinPendenzen(all: AgendaItem[], ordered: AgendaItem[]): AgendaItem[] {
  const known = new Set(all.map((item) => item.id))
  const queue = ordered.filter((item) => known.has(item.id))
  const moving = new Set(queue.map((item) => item.id))
  return all.map((item) => (moving.has(item.id) ? (queue.shift() ?? item) : item))
}

/**
 * Dieselbe Liste, aufgeteilt in die drei Abschnitte der Sitzung.
 *
 * Ein leerer Abschnitt bleibt eine leere Liste und verschwindet nicht: Wer
 * zeichnet, entscheidet, ob er eine Überschrift ohne Inhalt hinstellt – und
 * beim Suchen ist «hier ist nichts» durchaus eine Auskunft.
 */
export function groupBySection(
  items: AgendaItem[],
  manualPendenzen = false,
): Record<MeetingSection, AgendaItem[]> {
  const sorted = sortForMeeting(items, manualPendenzen)
  return {
    standing: sorted.filter((item) => sectionOf(item) === 'standing'),
    traktandum: sorted.filter((item) => sectionOf(item) === 'traktandum'),
    pendenz: sorted.filter((item) => sectionOf(item) === 'pendenz'),
  }
}

/**
 * Sortierung für die Pendenzenliste: das am längsten Liegengebliebene zuerst.
 *
 * Ohne Fälligkeitsdatum und ohne Priorität bleibt die ehrlichste Auskunft,
 * die der Datensatz hergibt – wie oft ein Punkt schon verschoben wurde und,
 * bei gleichem Stand, seine Reihenfolge in der Sitzung.
 */
export function sortForPendenzen(items: AgendaItem[]): AgendaItem[] {
  return [...items].sort(
    (a, b) => (b.deferCount ?? 0) - (a.deferCount ?? 0) || (a.order ?? 0) - (b.order ?? 0),
  )
}

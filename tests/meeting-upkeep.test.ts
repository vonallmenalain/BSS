import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  AUTO_CLOSE_AFTER_MS,
  countWaitingForMeeting,
  isOverdueMeeting,
  isPoolItem,
  meetingsToClose,
  planPoolMoves,
} from '../src/lib/meetingUpkeep.ts'
import type { AgendaItem, Meeting } from '../src/lib/types.ts'

/*
 * Läuft ohne Bundler direkt in Node: `npm run test:import`.
 *
 * Was zwischen den Sitzungen von selbst geschieht – geprüft am Fall, der
 * auffiel: Am Samstag, 28. November 2026, wird die Sitzung vom Donnerstag,
 * 3. Dezember, um 20:00 geplant. Im Sammelkorb liegen die Pendenzen der
 * letzten Sitzung; sie kamen nicht an, oben stand bloss die gelbe Meldung.
 */

type MeetingLike = Pick<Meeting, 'id' | 'status' | 'date'>

function meeting(id: string, date: Date, status: Meeting['status'] = 'planned'): MeetingLike {
  return { id, status, date: date as unknown as Meeting['date'] }
}

function item(id: string, patch: Partial<AgendaItem> = {}): AgendaItem {
  return {
    id,
    title: id,
    status: 'pending',
    kind: 'pendenz',
    meetingId: null,
    assignees: [],
    history: [],
    deferCount: 0,
    ...patch,
  } as AgendaItem
}

/** Samstag, 28. November 2026, 14:00 – «heute». */
const HEUTE = new Date(2026, 10, 28, 14, 0).getTime()

const LETZTE = meeting('nov-19', new Date(2026, 10, 19, 20, 0), 'closed')
const DEZ_03 = meeting('dez-03', new Date(2026, 11, 3, 20, 0))
const DEZ_17 = meeting('dez-17', new Date(2026, 11, 17, 20, 0))

/* ------------------------------------------------------------------ */
/* Abschliessen                                                        */
/* ------------------------------------------------------------------ */

test('eine Sitzung schliesst sich 24 Stunden nach Beginn selbst ab', () => {
  const sitzung = meeting('a', new Date(2026, 11, 3, 20, 0))
  const beginn = new Date(2026, 11, 3, 20, 0).getTime()

  assert.equal(isOverdueMeeting(sitzung, beginn), false)
  // Eine Minute vor Ablauf noch nicht …
  assert.equal(isOverdueMeeting(sitzung, beginn + AUTO_CLOSE_AFTER_MS - 60_000), false)
  // … mit Ablauf schon.
  assert.equal(isOverdueMeeting(sitzung, beginn + AUTO_CLOSE_AFTER_MS), true)
  // Gestartet oder nicht – gleich.
  assert.equal(
    isOverdueMeeting(
      meeting('b', new Date(2026, 11, 3, 20, 0), 'running'),
      beginn + AUTO_CLOSE_AFTER_MS,
    ),
    true,
  )
})

test('eine abgeschlossene Sitzung wird nicht nochmals abgeschlossen', () => {
  assert.equal(isOverdueMeeting(LETZTE, HEUTE), false)
  assert.deepEqual(meetingsToClose([LETZTE, DEZ_03], HEUTE), [])
})

test('liegengebliebene Sitzungen werden der Reihe nach abgeschlossen – die älteste zuerst', () => {
  const nov05 = meeting('nov-05', new Date(2026, 10, 5, 20, 0), 'running')
  const nov12 = meeting('nov-12', new Date(2026, 10, 12, 20, 0))
  // Gestern Abend: noch keine 24 Stunden her.
  const gestern = meeting('nov-27', new Date(2026, 10, 27, 20, 0))

  assert.deepEqual(meetingsToClose([DEZ_03, nov12, gestern, nov05, LETZTE], HEUTE), [
    'nov-05',
    'nov-12',
  ])
})

/* ------------------------------------------------------------------ */
/* Übernehmen                                                          */
/* ------------------------------------------------------------------ */

test('der Fall vom 28. November: der Sammelkorb wandert in die geplante Sitzung', () => {
  const items = [
    item('a', { order: 200 }),
    item('b', { order: 100 }),
    item('c', { order: 300, kind: 'traktandum', status: 'new' }),
  ]

  const moves = planPoolMoves(items, [LETZTE, DEZ_03], HEUTE)
  assert.deepEqual(
    moves.map((move) => [move.item.id, move.meetingId, move.order]),
    // In der bisherigen Reihenfolge, hinten angestellt.
    [
      ['b', 'dez-03', 100],
      ['a', 'dez-03', 200],
      ['c', 'dez-03', 300],
    ],
  )
  // Und die gelbe Meldung hat nichts mehr zu melden.
  assert.equal(countWaitingForMeeting(items, [LETZTE, DEZ_03], HEUTE), 0)
})

test('ohne geplante Sitzung bleibt alles im Sammelkorb – und die Meldung zählt es', () => {
  const items = [item('a'), item('b')]
  assert.deepEqual(planPoolMoves(items, [LETZTE], HEUTE), [])
  assert.equal(countWaitingForMeeting(items, [LETZTE], HEUTE), 2)
})

test('wer schon in der Sitzung steht, behält seinen Platz – Neues stellt sich hinten an', () => {
  const items = [item('schon-da', { meetingId: 'dez-03', order: 700 }), item('neu')]
  const [move] = planPoolMoves(items, [DEZ_03], HEUTE)
  assert.equal(move?.meetingId, 'dez-03')
  assert.equal(move?.order, 800)
})

test('nur die erste Sitzung bekommt den Sammelkorb', () => {
  const moves = planPoolMoves([item('a')], [DEZ_17, DEZ_03], HEUTE)
  assert.deepEqual(
    moves.map((move) => move.meetingId),
    ['dez-03'],
  )
})

test('Monatspendenzen, Erledigtes und Zugeordnetes bleiben, wo sie sind', () => {
  const items = [
    item('monat', { dutyId: 'duty-1' }),
    item('erledigt', { status: 'done' }),
    item('zugeordnet', { meetingId: 'dez-17' }),
  ]
  assert.equal(isPoolItem(items[0]!), false)
  assert.equal(isPoolItem(items[1]!), false)
  assert.equal(isPoolItem(items[2]!), false)
  assert.deepEqual(planPoolMoves(items, [DEZ_03, DEZ_17], HEUTE), [])
})

test('was auf einen späteren Tag verschoben ist, wartet auf eine Sitzung, die spät genug liegt', () => {
  const items = [item('januar', { deferredUntil: '2026-12-10' })]
  // Die Sitzung vom 3. Dezember ist zu früh – die vom 17. passt.
  assert.deepEqual(
    planPoolMoves(items, [DEZ_03, DEZ_17], HEUTE).map((move) => move.meetingId),
    ['dez-17'],
  )
  // Steht nur die vom 3. an, wartet er – und zählt heute nicht als wartend.
  assert.deepEqual(planPoolMoves(items, [DEZ_03], HEUTE), [])
  assert.equal(countWaitingForMeeting(items, [DEZ_03], HEUTE), 0)
})

test('eine ständige Pendenz vor ihrer nächsten Runde kommt erst in eine Sitzung ab diesem Tag', () => {
  const items = [
    item('monatlich', { standing: { every: 1, unit: 'month', dueFrom: '2026-12-15' } }),
  ]
  assert.deepEqual(
    planPoolMoves(items, [DEZ_03, DEZ_17], HEUTE).map((move) => move.meetingId),
    ['dez-17'],
  )
})

test('nie zurück in die Sitzung, aus der ein Punkt eben verschoben wurde', () => {
  // Heute Abend Sitzung, noch nicht abgeschlossen; ein Punkt wird auf «Nächste
  // Sitzung» verschoben, aber es ist noch keine geplant.
  const abend = meeting('heute', new Date(2026, 10, 28, 20, 0), 'running')
  const nachher = new Date(2026, 10, 28, 21, 30).getTime()
  const items = [
    item('verschoben', {
      deferredFrom: { heute: { kind: 'traktandum', status: 'new', order: 100 } },
    }),
  ]

  assert.deepEqual(planPoolMoves(items, [abend], nachher), [])
  // Er wartet auf die nächste Sitzung – die Meldung zählt ihn.
  assert.equal(countWaitingForMeeting(items, [abend], nachher), 1)
  // Wird die nächste geplant, kommt er dorthin.
  assert.deepEqual(
    planPoolMoves(items, [abend, DEZ_03], nachher).map((move) => move.meetingId),
    ['dez-03'],
  )
})

test('eine abgehakte ständige Pendenz «jede Sitzung» springt nicht zurück in ihre Sitzung', () => {
  const abend = meeting('heute', new Date(2026, 10, 28, 20, 0), 'running')
  const nachher = new Date(2026, 10, 28, 21, 30).getTime()
  const items = [
    item('jede-sitzung', { standing: { every: 1, unit: 'meeting', doneIn: ['heute'] } }),
  ]

  assert.deepEqual(planPoolMoves(items, [abend], nachher), [])
  assert.deepEqual(
    planPoolMoves(items, [abend, DEZ_03], nachher).map((move) => move.meetingId),
    ['dez-03'],
  )
})

test('eine liegengebliebene Sitzung von gestern nimmt nichts mehr auf', () => {
  // Am Donnerstag nicht abgeschlossen, heute ist Samstag: Sie wird
  // abgeschlossen und ist kein Ziel mehr.
  const donnerstag = meeting('nov-26', new Date(2026, 10, 26, 20, 0))
  assert.deepEqual(planPoolMoves([item('a')], [donnerstag], HEUTE), [])
  assert.deepEqual(
    planPoolMoves([item('a')], [donnerstag, DEZ_03], HEUTE).map((move) => move.meetingId),
    ['dez-03'],
  )
})

test('die Sitzung von heute nimmt bis zum Ende ihres Tages auf', () => {
  const heuteAbend = meeting('heute', new Date(2026, 10, 28, 20, 0))
  assert.deepEqual(
    planPoolMoves([item('a')], [heuteAbend, DEZ_03], HEUTE).map((move) => move.meetingId),
    ['heute'],
  )
})

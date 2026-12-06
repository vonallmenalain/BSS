import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  announcementKey,
  announcementsFor,
  endedBefore,
  isLastWeekOfMonth,
  moved,
  movedFrom,
  movedTo,
  moveTargets,
  movesFrom,
  nextOccurrence,
  pauseAt,
  pausesFrom,
  postponed,
  previousDay,
  resumedFrom,
  seriesAppliesTo,
  shiftDays,
  weekOfMonth,
  withoutSunday,
} from '../src/lib/series.ts'
import type { AnnouncementSeries } from '../src/lib/types.ts'

/*
 * Läuft ohne Bundler direkt in Node (Typen werden beim Laden entfernt,
 * Node >= 22.18): `npm run test:import`.
 *
 * Wiederkehrende Bekanntmachungen werden nicht gespeichert, sondern
 * gerechnet. Damit hängt alles an einer Frage: Gilt diese Serie an diesem
 * Sonntag? Sie wird hier geprüft – samt der beiden Wege, auf denen eine
 * Serie wieder verschwindet.
 */

function series(partial: Partial<AnnouncementSeries> = {}): AnnouncementSeries {
  return {
    id: 's1',
    text: 'Tempeltag der Gemeinde',
    details: '',
    rhythm: 'monthly',
    weeks: [3],
    startDate: '2026-01-01',
    endDate: null,
    skipDates: [],
    source: 'manual',
    ...partial,
  }
}

/* ------------------------------------------------------------------ */
/* Der wievielte Sonntag                                               */
/* ------------------------------------------------------------------ */

test('zählt die Sonntage im Kalender, nicht ab dem ersten Sonntag', () => {
  // August 2026 beginnt an einem Samstag; der 1. Sonntag ist der 2. August.
  assert.equal(weekOfMonth('2026-08-02'), 1)
  assert.equal(weekOfMonth('2026-08-09'), 2)
  assert.equal(weekOfMonth('2026-08-16'), 3)
  assert.equal(weekOfMonth('2026-08-23'), 4)
  assert.equal(weekOfMonth('2026-08-30'), 5)

  // November 2026 beginnt an einem Sonntag – dann ist der 1. der 1. Sonntag.
  assert.equal(weekOfMonth('2026-11-01'), 1)
  assert.equal(weekOfMonth('2026-11-15'), 3)
})

test('erkennt den letzten Sonntag des Monats', () => {
  assert.equal(isLastWeekOfMonth('2026-08-30'), true)
  assert.equal(isLastWeekOfMonth('2026-08-23'), false)
  // Februar 2027 hat 28 Tage – der 28. ist ein Sonntag und der letzte.
  assert.equal(isLastWeekOfMonth('2027-02-28'), true)
  assert.equal(isLastWeekOfMonth('2027-02-21'), false)
})

/* ------------------------------------------------------------------ */
/* Fälligkeit                                                          */
/* ------------------------------------------------------------------ */

test('gilt am 3. Sonntag im Monat und sonst nicht', () => {
  const entry = series({ weeks: [3] })
  assert.equal(seriesAppliesTo(entry, '2026-08-16'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-09'), false)
  assert.equal(seriesAppliesTo(entry, '2026-09-20'), true)
})

test('gilt an mehreren gewählten Sonntagen', () => {
  const entry = series({ weeks: [1, 3] })
  assert.equal(seriesAppliesTo(entry, '2026-08-02'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-16'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-23'), false)
})

test('«letzter Sonntag» folgt der Monatslänge', () => {
  const entry = series({ weeks: [-1] })
  assert.equal(seriesAppliesTo(entry, '2026-08-30'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-23'), false)
})

test('gilt wöchentlich an jedem Sonntag', () => {
  const entry = series({ rhythm: 'weekly', weeks: [] })
  assert.equal(seriesAppliesTo(entry, '2026-08-02'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-09'), true)
})

test('gilt nicht vor ihrem Beginn und nicht nach ihrem Ende', () => {
  const entry = series({ rhythm: 'weekly', startDate: '2026-08-09', endDate: '2026-08-23' })
  assert.equal(seriesAppliesTo(entry, '2026-08-02'), false)
  assert.equal(seriesAppliesTo(entry, '2026-08-09'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-23'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-30'), false)
})

test('lässt einen einzeln gestrichenen Sonntag aus', () => {
  const entry = series({ rhythm: 'weekly', skipDates: ['2026-08-09'] })
  assert.equal(seriesAppliesTo(entry, '2026-08-02'), true)
  assert.equal(seriesAppliesTo(entry, '2026-08-09'), false)
  assert.equal(seriesAppliesTo(entry, '2026-08-16'), true)
})

test('gilt nie, wenn kein Sonntag im Monat gewählt ist', () => {
  assert.equal(seriesAppliesTo(series({ weeks: [] }), '2026-08-16'), false)
})

/* ------------------------------------------------------------------ */
/* Zusammenrechnen                                                     */
/* ------------------------------------------------------------------ */

const plain = (entry: AnnouncementSeries) => ({ text: entry.text, details: entry.details ?? '' })

test('hängt fällige Serien hinten an die erfassten Einträge', () => {
  const stored = [{ id: 'a1', text: 'Gemeindeausflug' }]
  const result = announcementsFor('2026-08-16', stored, [series()], plain)

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Gemeindeausflug', 'Tempeltag der Gemeinde'],
  )
  assert.equal(result[1].seriesId, 's1')
  assert.ok(result[1].id.startsWith('serie:'))
})

test('lässt eine Serie weg, die an diesem Sonntag nicht fällig ist', () => {
  const result = announcementsFor('2026-08-09', [], [series()], plain)
  assert.deepEqual(result, [])
})

test('lässt eine Serie weg, deren Text sich nicht füllen liess', () => {
  const result = announcementsFor('2026-08-16', [], [series()], () => null)
  assert.deepEqual(result, [])
})

test('zeigt eine für diesen Sonntag angepasste Serie nur einmal', () => {
  // Der angepasste Eintrag trägt die Serien-ID und tritt an ihre Stelle.
  const stored = [{ id: 'a1', text: 'Tempeltag – ausnahmsweise am Freitag', seriesId: 's1' }]
  const result = announcementsFor('2026-08-16', stored, [series()], plain)

  assert.equal(result.length, 1)
  assert.equal(result[0].text, 'Tempeltag – ausnahmsweise am Freitag')
})

test('gibt jedem Sonntag eine eigene ID für denselben Serieneintrag', () => {
  const [first] = announcementsFor('2026-08-16', [], [series()], plain)
  const [second] = announcementsFor('2026-09-20', [], [series()], plain)
  assert.notEqual(first.id, second.id)
})

/* ------------------------------------------------------------------ */
/* Reihenfolge                                                         */
/* ------------------------------------------------------------------ */

/*
 * Die Reihenfolge steht am Sonntag (`announcementOrder`) und nicht an den
 * Einträgen: Nur so lassen sich erfasste Bekanntmachungen und Serien
 * miteinander ordnen – eine Serie wird ja gar nicht in den Sonntag
 * geschrieben.
 */

test('nimmt für eine Serie ihre ID als Schlüssel, nicht die des Eintrags', () => {
  const [entry] = announcementsFor('2026-08-16', [], [series()], plain)
  assert.equal(announcementKey(entry), 'serie:s1')

  // Derselbe Schlüssel an einem anderen Sonntag – die ID des Eintrags nicht.
  const [other] = announcementsFor('2026-09-20', [], [series()], plain)
  assert.equal(announcementKey(other), 'serie:s1')
  assert.notEqual(entry.id, other.id)
})

test('nimmt für einen erfassten Eintrag seine eigene ID', () => {
  assert.equal(announcementKey({ id: 'a1', text: 'Gemeindeausflug' }), 'a1')
})

test('lässt die gewohnte Folge stehen, solange nichts gelegt wurde', () => {
  const stored = [{ id: 'a1', text: 'Gemeindeausflug' }]
  const result = announcementsFor('2026-08-16', stored, [series()], plain, [])

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Gemeindeausflug', 'Tempeltag der Gemeinde'],
  )
})

test('holt eine Serie vor die erfassten Einträge', () => {
  const stored = [{ id: 'a1', text: 'Gemeindeausflug' }]
  const result = announcementsFor('2026-08-16', stored, [series()], plain, ['serie:s1', 'a1'])

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Tempeltag der Gemeinde', 'Gemeindeausflug'],
  )
})

test('stellt hinten an, was in der Reihenfolge fehlt – in natürlicher Folge', () => {
  const stored = [
    { id: 'a1', text: 'Erste' },
    { id: 'a2', text: 'Zweite' },
    { id: 'a3', text: 'Dritte' },
  ]
  // Nur die dritte ist gelegt: Sie steht vorn, der Rest folgt wie erfasst.
  const result = announcementsFor('2026-08-09', stored, [], plain, ['a3'])

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Dritte', 'Erste', 'Zweite'],
  )
})

test('stört sich nicht an Schlüsseln, zu denen es nichts mehr gibt', () => {
  const stored = [{ id: 'a2', text: 'Zweite' }]
  const result = announcementsFor('2026-08-09', stored, [], plain, ['a1', 'a2'])

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Zweite'],
  )
})

test('behält den Platz der Serie, wenn sie für diesen Sonntag übernommen wird', () => {
  const order = ['serie:s1', 'a1']
  const stored = [
    { id: 'a1', text: 'Gemeindeausflug' },
    // Der übernommene Eintrag trägt eine neue ID, aber die Serien-ID – und
    // damit denselben Schlüssel wie die Serie zuvor.
    { id: 'a2', text: 'Tempeltag – ausnahmsweise am Freitag', seriesId: 's1' },
  ]
  const result = announcementsFor('2026-08-16', stored, [series()], plain, order)

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Tempeltag – ausnahmsweise am Freitag', 'Gemeindeausflug'],
  )
})

test('ordnet mehrere Serien untereinander', () => {
  const weekly = series({ id: 's2', text: 'Dank ans Putzteam', rhythm: 'weekly', weeks: [] })
  const stored = [{ id: 'a1', text: 'Gemeindeausflug' }]
  const result = announcementsFor('2026-08-16', stored, [series(), weekly], plain, [
    'serie:s2',
    'a1',
    'serie:s1',
  ])

  assert.deepEqual(
    result.map((entry) => entry.text),
    ['Dank ans Putzteam', 'Gemeindeausflug', 'Tempeltag der Gemeinde'],
  )
})

/* ------------------------------------------------------------------ */
/* Löschen: nur dieser Sonntag oder alle künftigen                     */
/* ------------------------------------------------------------------ */

test('streicht einen einzelnen Sonntag, ohne ihn doppelt zu vermerken', () => {
  const entry = series({ skipDates: ['2026-08-16'] })
  assert.deepEqual(withoutSunday(entry, '2026-09-20').skipDates, ['2026-08-16', '2026-09-20'])
  assert.deepEqual(withoutSunday(entry, '2026-08-16').skipDates, ['2026-08-16'])
})

test('beendet die Serie am Vortag – der Sonntag selbst fällt schon weg', () => {
  const entry = series({ rhythm: 'weekly', startDate: '2026-01-01' })
  const result = endedBefore(entry, '2026-08-16')
  assert.deepEqual(result, { endDate: '2026-08-15' })

  const ended = series({ ...entry, ...(result as { endDate: string }) })
  assert.equal(seriesAppliesTo(ended, '2026-08-09'), true)
  assert.equal(seriesAppliesTo(ended, '2026-08-16'), false)
})

test('löscht die Serie, wenn sie ab ihrem eigenen Beginn entfällt', () => {
  assert.equal(endedBefore(series({ startDate: '2026-08-16' }), '2026-08-16'), 'delete')
  assert.equal(endedBefore(series({ startDate: '2026-08-16' }), '2026-08-09'), 'delete')
})

test('rechnet den Vortag über Monats- und Jahresgrenzen', () => {
  assert.equal(previousDay('2026-08-01'), '2026-07-31')
  assert.equal(previousDay('2027-01-01'), '2026-12-31')
  assert.equal(previousDay('2028-03-01'), '2028-02-29')
})

/* ------------------------------------------------------------------ */
/* Verschieben: heute nicht – erst wieder am …                         */
/* ------------------------------------------------------------------ */

test('rechnet Tage über Monats- und Jahresgrenzen weiter', () => {
  assert.equal(shiftDays('2026-12-27', 7), '2027-01-03')
  assert.equal(shiftDays('2028-02-27', 2), '2028-02-29')
  assert.equal(shiftDays('2026-08-16', 0), '2026-08-16')
})

test('eine verschobene Serie ruht bis vor dem Termin und kommt dort wieder', () => {
  const entry = series({
    rhythm: 'weekly',
    weeks: [],
    pauses: [{ from: '2026-12-06', until: '2026-12-27' }],
  })
  assert.equal(seriesAppliesTo(entry, '2026-11-29'), true)
  assert.equal(seriesAppliesTo(entry, '2026-12-06'), false)
  assert.equal(seriesAppliesTo(entry, '2026-12-13'), false)
  assert.equal(seriesAppliesTo(entry, '2026-12-20'), false)
  assert.equal(seriesAppliesTo(entry, '2026-12-27'), true)
  assert.deepEqual(pauseAt(entry, '2026-12-13'), { from: '2026-12-06', until: '2026-12-27' })
  assert.equal(pauseAt(entry, '2026-12-27'), undefined)
})

test('Altbestand ohne Verschiebungen gilt wie bisher', () => {
  const entry = series({ rhythm: 'weekly', weeks: [] })
  delete entry.pauses
  assert.equal(seriesAppliesTo(entry, '2026-12-06'), true)
  assert.equal(pauseAt(entry, '2026-12-06'), undefined)
})

test('findet den nächsten Termin im Rhythmus der Serie', () => {
  // Jeden 3. Sonntag: nach dem 16. August kommt der 20. September.
  assert.deepEqual(nextOccurrence(series(), '2026-08-16'), { date: '2026-09-20', missed: 1 })

  // Jeden Sonntag: der Sonntag darauf.
  const weekly = series({ rhythm: 'weekly', weeks: [] })
  assert.deepEqual(nextOccurrence(weekly, '2026-12-27'), { date: '2027-01-03', missed: 1 })
})

test('zählt mit, wie oft sie bis zum gewählten Tag ausfällt', () => {
  // Der übernächste Termin: dieser Sonntag und der nächste fallen aus.
  assert.deepEqual(nextOccurrence(series(), '2026-08-16', '2026-09-21'), {
    date: '2026-10-18',
    missed: 2,
  })

  // Ein Tag mitten in der Woche: Sie kommt am ersten Termin danach.
  const weekly = series({ rhythm: 'weekly', weeks: [] })
  assert.deepEqual(nextOccurrence(weekly, '2026-12-06', '2026-12-31'), {
    date: '2027-01-03',
    missed: 4,
  })

  // Der gewählte Tag ist selbst ein Termin – dann genau dieser.
  assert.deepEqual(nextOccurrence(weekly, '2026-12-06', '2026-12-20'), {
    date: '2026-12-20',
    missed: 2,
  })
})

test('überspringt gestrichene Sonntage und bestehende Verschiebungen', () => {
  const entry = series({
    rhythm: 'weekly',
    weeks: [],
    skipDates: ['2026-12-13'],
    pauses: [{ from: '2026-12-20', until: '2027-01-03' }],
  })
  // Der 13. ist gestrichen, der 20. und 27. ruhen schon – sie zählen nicht
  // als Ausfall dieser Verschiebung.
  assert.deepEqual(nextOccurrence(entry, '2026-12-06'), { date: '2027-01-03', missed: 1 })
})

test('findet keinen Termin mehr, wenn die Serie vorher endet', () => {
  const entry = series({ endDate: '2026-09-30' })
  assert.deepEqual(nextOccurrence(entry, '2026-08-16'), { date: '2026-09-20', missed: 1 })
  assert.equal(nextOccurrence(entry, '2026-09-20'), null)
  assert.equal(nextOccurrence(entry, '2026-08-16', '2026-09-21'), null)
})

test('verschiebt ab diesem Sonntag und ersetzt eine Verschiebung vom selben Sonntag', () => {
  const entry = series({ pauses: [{ from: '2026-03-15', until: '2026-05-17' }] })
  const first = postponed(entry, '2026-08-16', '2026-09-20')
  assert.deepEqual(first.pauses, [
    { from: '2026-03-15', until: '2026-05-17' },
    { from: '2026-08-16', until: '2026-09-20' },
  ])

  const again = postponed({ ...entry, ...first }, '2026-08-16', '2026-10-18')
  assert.deepEqual(again.pauses, [
    { from: '2026-03-15', until: '2026-05-17' },
    { from: '2026-08-16', until: '2026-10-18' },
  ])

  const result = series({ ...entry, ...again })
  assert.equal(seriesAppliesTo(result, '2026-08-16'), false)
  assert.equal(seriesAppliesTo(result, '2026-09-20'), false)
  assert.equal(seriesAppliesTo(result, '2026-10-18'), true)
  assert.equal(seriesAppliesTo(result, '2026-11-15'), true)
})

test('listet nur Verschiebungen, die noch etwas bewirken', () => {
  const pauses = [
    { from: '2026-03-15', until: '2026-05-17' },
    { from: '2026-12-06', until: '2027-01-03' },
  ]
  assert.deepEqual(pausesFrom(pauses, '2026-12-13'), [pauses[1]])
  assert.deepEqual(pausesFrom(pauses, '2027-01-03'), [])
})

test('hebt eine Verschiebung auf, ohne vergangene Sonntage anzutasten', () => {
  const pause = { from: '2026-12-06', until: '2027-01-17' }
  const other = { from: '2026-03-15', until: '2026-05-17' }

  // Noch nicht begonnen: Sie fällt ganz weg.
  assert.deepEqual(resumedFrom([other, pause], pause, '2026-11-29'), [other])
  assert.deepEqual(resumedFrom([other, pause], pause, '2026-12-06'), [other])

  // Schon im Gang: Sie endet vor diesem Sonntag.
  const lifted = resumedFrom([other, pause], pause, '2026-12-20')
  assert.deepEqual(lifted, [other, { from: '2026-12-06', until: '2026-12-20' }])

  const entry = series({ rhythm: 'weekly', weeks: [], pauses: lifted })
  assert.equal(seriesAppliesTo(entry, '2026-12-13'), false)
  assert.equal(seriesAppliesTo(entry, '2026-12-20'), true)
})

/* ------------------------------------------------------------------ */
/* Einmalig verlegen: diesmal an einem anderen Sonntag                 */
/* ------------------------------------------------------------------ */

/*
 * Der Fall, für den es das gibt: Im Dezember 2026 findet der Potluck am 3.
 * statt am 4. Sonntag statt. Die Ankündigung («am kommenden Sonntag», sonst
 * am 3. Sonntag) rückt vom 20. auf den 13. Dezember vor, die Erinnerung
 * («heute», sonst am 4. Sonntag) vom 27. auf den 20. Dezember.
 */
const potluckNotice = series({ id: 'p3', text: 'Potluck am kommenden Sonntag', weeks: [3] })
const potluckToday = series({ id: 'p4', text: 'Potluck heute', weeks: [4] })

test('verlegt einen Termin nach vorn – nur diesen', () => {
  const entry = series({ ...potluckNotice, ...moved(potluckNotice, '2026-12-20', '2026-12-13') })
  assert.equal(seriesAppliesTo(entry, '2026-12-13'), true)
  assert.equal(seriesAppliesTo(entry, '2026-12-20'), false)
  // Im Monat davor und danach wie gewohnt am 3. Sonntag.
  assert.equal(seriesAppliesTo(entry, '2026-11-15'), true)
  assert.equal(seriesAppliesTo(entry, '2027-01-17'), true)
  assert.equal(seriesAppliesTo(entry, '2027-01-10'), false)

  assert.deepEqual(movedTo(entry, '2026-12-13'), { from: '2026-12-20', to: '2026-12-13' })
  assert.deepEqual(movedFrom(entry, '2026-12-20'), { from: '2026-12-20', to: '2026-12-13' })
  assert.equal(movedTo(entry, '2026-12-20'), undefined)
})

test('verlegt die Erinnerung eine Woche vor – auf einen Sonntag ausserhalb des Rhythmus', () => {
  const entry = series({ ...potluckToday, ...moved(potluckToday, '2026-12-27', '2026-12-20') })
  assert.equal(seriesAppliesTo(entry, '2026-12-20'), true)
  assert.equal(seriesAppliesTo(entry, '2026-12-27'), false)
  assert.equal(seriesAppliesTo(entry, '2027-01-24'), true)
})

test('ein hierher verlegter Termin zählt als nächster Termin', () => {
  const entry = series({ ...potluckNotice, ...moved(potluckNotice, '2026-12-20', '2026-12-13') })
  assert.deepEqual(nextOccurrence(entry, '2026-11-15'), { date: '2026-12-13', missed: 1 })
  assert.deepEqual(nextOccurrence(entry, '2026-12-13'), { date: '2027-01-17', missed: 1 })
})

test('Beginn, Ende und gestrichene Sonntage gelten auch für einen verlegten Termin', () => {
  const base = series({ ...potluckNotice, ...moved(potluckNotice, '2026-12-20', '2026-12-13') })
  assert.equal(seriesAppliesTo({ ...base, endDate: '2026-12-12' }, '2026-12-13'), false)
  assert.equal(seriesAppliesTo({ ...base, startDate: '2026-12-14' }, '2026-12-13'), false)
  assert.equal(seriesAppliesTo({ ...base, skipDates: ['2026-12-13'] }, '2026-12-13'), false)
})

test('ersetzt eine Verlegung vom selben Sonntag, statt eine zweite anzulegen', () => {
  const first = series({ ...potluckNotice, ...moved(potluckNotice, '2026-12-20', '2026-12-13') })
  const again = moved(first, '2026-12-20', '2026-12-06')
  assert.deepEqual(again.moves, [{ from: '2026-12-20', to: '2026-12-06' }])
})

test('bietet Sonntage davor und danach an – nicht vergangene und nicht die fälligen', () => {
  const targets = moveTargets(potluckNotice, '2026-12-20', '2026-12-06')
  // Der 6. ist heute und noch wählbar; der 15. November liegt zurück.
  assert.equal(targets[0], '2026-12-06')
  assert.ok(targets.includes('2026-12-13'))
  assert.ok(targets.includes('2026-12-27'))
  assert.ok(!targets.includes('2026-11-29'))
  // Der 17. Januar ist ohnehin ein Termin.
  assert.ok(!targets.includes('2027-01-17'))
  assert.ok(!targets.includes('2026-12-20'))
  // Alle im Wochenschritt des Versammlungstages.
  assert.ok(targets.every((key) => new Date(`${key}T12:00:00Z`).getUTCDay() === 0))
})

test('eine Serie für jeden Sonntag hat kein Ziel zum Verlegen', () => {
  const weekly = series({ rhythm: 'weekly', weeks: [] })
  assert.deepEqual(moveTargets(weekly, '2026-12-20', '2026-12-06'), [])
})

test('listet nur Verlegungen, die noch ganz bevorstehen', () => {
  const moves = [
    { from: '2026-12-20', to: '2026-12-13' },
    { from: '2026-11-15', to: '2026-11-22' },
  ]
  assert.deepEqual(movesFrom(moves, '2026-12-06'), [moves[0]])
  assert.deepEqual(movesFrom(moves, '2026-12-13'), [moves[0]])
  // Am 20. ist der vorgezogene Termin schon vorbei – die Verlegung bleibt.
  assert.deepEqual(movesFrom(moves, '2026-12-20'), [])
})

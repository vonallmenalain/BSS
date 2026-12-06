// Mit Dateiendung, damit sich das Modul auch ohne Bundler ausführen lässt
// (`node --test`). Vite und TypeScript lösen das genauso auf.
import type { AnnouncementEntry, AnnouncementSeries, SeriesMove, SeriesPause } from './types.ts'

/**
 * Wann eine wiederkehrende Bekanntmachung fällig ist.
 *
 * Der ganze Umgang mit Serien hängt an einer einzigen Frage: Gilt diese
 * Serie an diesem Sonntag? Sie wird hier beantwortet – ohne Firestore, ohne
 * React und ohne `Date`-Arithmetik, die über Zeitzonen stolpern könnte:
 * Gerechnet wird auf dem Datumstext «yyyy-MM-dd», wie ihn die App überall
 * als Schlüssel eines Sonntags verwendet.
 *
 * «Jeden 3. Sonntag im Monat» heisst dabei: der dritte Sonntag dieses
 * Monats – nicht «21 Tage nach dem ersten». Wer im Kalender nachzählt,
 * zählt genauso, und ein Monat, der mit einem Sonntag beginnt, verschiebt
 * darum nichts.
 */

/** Der wievielte Sonntag seines Monats ist dieser Tag? (1–5) */
export function weekOfMonth(dateKey: string): number {
  const day = Number(dateKey.slice(8, 10))
  return Math.floor((day - 1) / 7) + 1
}

/**
 * Ist es der letzte Sonntag des Monats?
 *
 * Sieben Tage weiter wäre schon der nächste Monat – mehr braucht es nicht,
 * und die Monatslängen bleiben aussen vor.
 */
export function isLastWeekOfMonth(dateKey: string): boolean {
  const [year, month, day] = dateKey.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day + 7 > daysInMonth
}

/**
 * Gilt die Serie an diesem Sonntag?
 *
 * Gestrichen, verschoben oder von hier wegverlegt heisst: nein. Ein Termin,
 * der hierher verlegt wurde, gilt dagegen auch ausserhalb des Rhythmus –
 * Beginn, Ende und die Ausnahmen davor zählen trotzdem.
 */
export function seriesAppliesTo(series: AnnouncementSeries, dateKey: string): boolean {
  if (dateKey < series.startDate) return false
  if (series.endDate && dateKey > series.endDate) return false
  if (series.skipDates?.includes(dateKey)) return false
  if (pauseAt(series, dateKey)) return false
  if (movedFrom(series, dateKey)) return false
  if (movedTo(series, dateKey)) return true
  if (series.rhythm === 'weekly') return true

  const weeks = series.weeks ?? []
  if (weeks.length === 0) return false
  return weeks.some((week) =>
    week === -1 ? isLastWeekOfMonth(dateKey) : week === weekOfMonth(dateKey),
  )
}

/**
 * Die ID, unter der ein errechneter Eintrag im Programm erscheint.
 *
 * Sie hängt am Sonntag, nicht nur an der Serie: Sonst trüge derselbe
 * Eintrag an zwei Sonntagen dieselbe ID, und React zeigte beim Blättern
 * kurz den falschen Text.
 */
export function seriesEntryId(seriesId: string, dateKey: string): string {
  return `serie:${seriesId}:${dateKey}`
}

/** Gehört dieser Eintrag zu einer Serie und wurde nur errechnet? */
export function isSeriesEntry(entry: AnnouncementEntry): boolean {
  return entry.id.startsWith('serie:')
}

/**
 * Der Schlüssel, unter dem eine Bekanntmachung in der Reihenfolge steht.
 *
 * Für eine Serie ist es ihre eigene ID und nicht die des errechneten
 * Eintrags: Die trägt den Sonntag in sich (`seriesEntryId`) und wäre an
 * jedem Sonntag eine andere – die gelegte Reihenfolge hielte keine Woche.
 *
 * Aus demselben Grund zählt der Schlüssel einer Serie auch für einen
 * Eintrag, der «nur für diesen Sonntag» aus ihr übernommen wurde: Er tritt
 * an ihre Stelle und behält damit ihren Platz, obwohl er eine neue ID
 * bekommen hat.
 */
export function announcementKey(entry: AnnouncementEntry): string {
  return entry.seriesId ? `serie:${entry.seriesId}` : entry.id
}

/**
 * Wie eine Serie an einem bestimmten Sonntag klingt.
 *
 * `null` bedeutet: Die Serie ist zwar fällig, ihr Text liess sich aber
 * nicht füllen – beim Putzplan etwa, wenn für diese Woche niemand
 * eingetragen ist. Dann steht am Sonntag lieber nichts als ein Satz mit
 * einer Lücke darin.
 */
export type SeriesTextResolver = (
  series: AnnouncementSeries,
  dateKey: string,
) => { text: string; details: string } | null

/**
 * Die Bekanntmachungen eines Sonntags – erfasste und wiederkehrende in einer
 * Liste, in der Folge, in der sie am Pult vorgelesen werden.
 *
 * Ohne `order` gilt die gewohnte Folge: erfasste zuerst, Serien danach. Das
 * ist der Normalfall – was diesen Sonntag besonders macht, gehört nach vorn.
 *
 * `order` ist die von Hand gelegte Reihenfolge (`announcementOrder` am
 * Sonntag) und zählt für **beide** Arten: Eine Serie lässt sich damit nach
 * vorn holen, ohne sie anzutasten. Was in `order` fehlt, steht hinten – ein
 * neu erfasster Eintrag und eine neu fällige Serie kommen unten dazu.
 *
 * Eine Serie, die an diesem Sonntag bereits von Hand angepasst wurde,
 * erscheint **nicht** zusätzlich: Der angepasste Eintrag trägt ihre ID und
 * tritt an ihre Stelle – auch in der Reihenfolge (siehe `announcementKey`).
 */
export function announcementsFor(
  dateKey: string,
  stored: AnnouncementEntry[],
  series: AnnouncementSeries[],
  resolve: SeriesTextResolver,
  order: string[] = [],
): AnnouncementEntry[] {
  const detached = new Set(stored.flatMap((entry) => (entry.seriesId ? [entry.seriesId] : [])))

  const generated = series.flatMap((entry): AnnouncementEntry[] => {
    if (detached.has(entry.id)) return []
    if (!seriesAppliesTo(entry, dateKey)) return []
    const filled = resolve(entry, dateKey)
    if (!filled || !filled.text.trim()) return []
    return [
      {
        id: seriesEntryId(entry.id, dateKey),
        text: filled.text,
        details: filled.details,
        seriesId: entry.id,
      },
    ]
  })

  return sortByOrder([...stored, ...generated], order)
}

/**
 * Die gelegte Reihenfolge auf die Liste anwenden.
 *
 * Sortiert wird stabil und über den Rang im Schlüsselband; was dort fehlt,
 * bekommt den grösstmöglichen Rang und behält untereinander seine
 * natürliche Folge. Damit ändert eine leere Reihenfolge nichts – und ein
 * neuer Eintrag steht unten, statt irgendwo zwischen den anderen
 * aufzutauchen.
 */
function sortByOrder(entries: AnnouncementEntry[], order: string[]): AnnouncementEntry[] {
  if (order.length === 0) return entries

  const rank = new Map<string, number>()
  order.forEach((key, index) => {
    if (!rank.has(key)) rank.set(key, index)
  })

  return entries
    .map((entry, natural) => ({
      entry,
      natural,
      rank: rank.get(announcementKey(entry)) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.rank - b.rank || a.natural - b.natural)
    .map((item) => item.entry)
}

/**
 * Was von einer Serie beim Löschen bleibt.
 *
 * Zwei Wege, und die Wahl gehört der Bischofschaft: Ein einzelner Sonntag
 * fällt aus – dann bleibt die Serie – oder die Serie endet. Vergangene
 * Sonntage werden in keinem Fall angetastet; was einmal von der Kanzel
 * gesagt wurde, lässt sich nicht nachträglich streichen.
 */
export function withoutSunday(
  series: AnnouncementSeries,
  dateKey: string,
): Pick<AnnouncementSeries, 'skipDates'> {
  return { skipDates: [...new Set([...(series.skipDates ?? []), dateKey])] }
}

/**
 * Beendet eine Serie ab einem Sonntag – dieser eingeschlossen.
 *
 * Firestore kennt kein «gilt bis ausschliesslich», deshalb wird der
 * Vortag als Ende festgehalten. Liegt der Sonntag vor dem Beginn, hat die
 * Serie nie gegolten; sie kann dann gelöscht werden statt beendet – das
 * meldet der Rückgabewert.
 */
export function endedBefore(
  series: AnnouncementSeries,
  dateKey: string,
): { endDate: string } | 'delete' {
  if (dateKey <= series.startDate) return 'delete'
  return { endDate: previousDay(dateKey) }
}

/** Der Vortag als «yyyy-MM-dd». */
export function previousDay(dateKey: string): string {
  return shiftDays(dateKey, -1)
}

/** «yyyy-MM-dd» plus (oder minus) Tage – über Monats- und Jahresgrenzen. */
export function shiftDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

/* ------------------------------------------------------------------ */
/* Verschieben                                                         */
/* ------------------------------------------------------------------ */

/*
 * Verschieben heisst hier: «heute nicht – erst wieder am …». Die Serie
 * ruht von diesem Sonntag an und kommt am gewählten Termin wieder; ihr
 * Rhythmus bleibt, wie er war. Wer im Advent den Tempeltag nicht ansagen
 * will, schiebt ihn auf den ersten Termin im Januar, und danach ist er
 * wieder jeden dritten Sonntag da.
 *
 * Ein Ziel ausserhalb des Rhythmus gibt es nicht: Gewählt wird ein Tag, und
 * die Serie erscheint am ersten ihrer Termine an oder nach diesem Tag –
 * genau wie ein verschobener Punkt der Tagesordnung in der ersten Sitzung
 * an oder nach seinem Tag (siehe `lib/defer`).
 */

/** Wie weit nach dem nächsten Termin gesucht wird: zehn Jahre. */
const HORIZON_WEEKS = 520

/** Die Verschiebung, in die dieser Sonntag fällt – falls er in eine fällt. */
export function pauseAt(series: AnnouncementSeries, dateKey: string): SeriesPause | undefined {
  return series.pauses?.find((pause) => dateKey >= pause.from && dateKey < pause.until)
}

/** Ein künftiger Termin einer Serie – und was bis dahin ausfällt. */
export interface SeriesOccurrence {
  /** Der Sonntag, «yyyy-MM-dd» */
  date: string
  /** Wie viele Termine vorher ausfallen, wenn die Serie bis dahin ruht – dieser Sonntag eingeschlossen */
  missed: number
}

/**
 * Der nächste Termin einer Serie nach diesem Sonntag.
 *
 * Gesucht wird in Wochenschritten von `dateKey` aus – die Versammlung findet
 * jede Woche am selben Wochentag statt, welcher es auch ist. Mit `earliest`
 * zählt erst ein Termin an oder nach diesem Tag; die davor fielen beim
 * Verschieben aus und werden mitgezählt. `null` heisst: Es kommt keiner mehr
 * – die Serie endet vorher.
 */
export function nextOccurrence(
  series: AnnouncementSeries,
  dateKey: string,
  earliest = shiftDays(dateKey, 1),
): SeriesOccurrence | null {
  let missed = seriesAppliesTo(series, dateKey) ? 1 : 0
  let key = dateKey
  for (let week = 0; week < HORIZON_WEEKS; week++) {
    key = shiftDays(key, 7)
    if (series.endDate && key > series.endDate) return null
    if (!seriesAppliesTo(series, key)) continue
    if (key >= earliest) return { date: key, missed }
    missed++
  }
  return null
}

/**
 * Die Serie ab diesem Sonntag bis vor `until` ruhen lassen.
 *
 * Eine Verschiebung, die am selben Sonntag beginnt, wird ersetzt statt
 * ergänzt – wer sich gleich darauf für einen anderen Termin entscheidet,
 * soll nicht zwei übereinanderliegende Pausen hinterlassen.
 */
export function postponed(
  series: AnnouncementSeries,
  dateKey: string,
  until: string,
): Pick<AnnouncementSeries, 'pauses'> {
  const others = (series.pauses ?? []).filter((pause) => pause.from !== dateKey)
  return {
    pauses: [...others, { from: dateKey, until }].sort((a, b) => a.from.localeCompare(b.from)),
  }
}

/**
 * Die Verschiebungen, die an diesem Sonntag oder danach noch etwas
 * bewirken – nur sie lassen sich noch aufheben.
 */
export function pausesFrom(pauses: SeriesPause[], dateKey: string): SeriesPause[] {
  return pauses.filter((pause) => pause.until > dateKey)
}

/**
 * Eine Verschiebung ab diesem Sonntag aufheben.
 *
 * Hat sie noch nicht begonnen, fällt sie ganz weg. Läuft sie schon, endet
 * sie vor diesem Sonntag: Die Serie ist ab hier wieder da, und vergangene
 * Sonntage bleiben, wie sie waren – wie beim Löschen gilt, dass sich im
 * Rückblick nichts ändert.
 */
export function resumedFrom(
  pauses: SeriesPause[],
  lifted: SeriesPause,
  dateKey: string,
): SeriesPause[] {
  return pauses.flatMap((pause) => {
    if (pause.from !== lifted.from || pause.until !== lifted.until) return [pause]
    return pause.from < dateKey ? [{ from: pause.from, until: dateKey }] : []
  })
}

/* ------------------------------------------------------------------ */
/* Einmalig verlegen                                                   */
/* ------------------------------------------------------------------ */

/*
 * Verlegen ist das Gegenstück zum Verschieben: Nicht «heute nicht, erst
 * wieder am …», sondern «diesmal an einem anderen Sonntag». Nur dieser eine
 * Termin wandert, früher oder später, und alle anderen bleiben, wo sie sind.
 */

/** Wie viele Wochen vor und nach dem Termin ein Ziel angeboten wird. */
const MOVE_WEEKS_BEFORE = 6
const MOVE_WEEKS_AFTER = 10

/** Die Verlegung, die den Termin dieses Sonntags anderswohin gebracht hat. */
export function movedFrom(series: AnnouncementSeries, dateKey: string): SeriesMove | undefined {
  return series.moves?.find((move) => move.from === dateKey)
}

/** Die Verlegung, die einen Termin auf diesen Sonntag gebracht hat. */
export function movedTo(series: AnnouncementSeries, dateKey: string): SeriesMove | undefined {
  return series.moves?.find((move) => move.to === dateKey)
}

/**
 * Wohin sich der Termin dieses Sonntags verlegen lässt.
 *
 * Angeboten werden die Versammlungstage ein paar Wochen davor und danach –
 * in Wochenschritten, damit es der richtige Wochentag ist. Nicht dabei sind
 * Tage vor `earliest` (in der Regel heute: Was gesagt wurde, bleibt gesagt),
 * Tage ausserhalb von Beginn und Ende der Serie und Sonntage, an denen sie
 * ohnehin fällig ist – dorthin zu verlegen hiesse bloss, diesen Termin zu
 * streichen.
 */
export function moveTargets(
  series: AnnouncementSeries,
  dateKey: string,
  earliest: string,
): string[] {
  const targets: string[] = []
  for (let week = -MOVE_WEEKS_BEFORE; week <= MOVE_WEEKS_AFTER; week++) {
    if (week === 0) continue
    const key = shiftDays(dateKey, week * 7)
    if (key < earliest || key < series.startDate) continue
    if (series.endDate && key > series.endDate) continue
    if (seriesAppliesTo(series, key)) continue
    targets.push(key)
  }
  return targets
}

/**
 * Den Termin dieses Sonntags einmalig auf `to` verlegen.
 *
 * Eine Verlegung vom selben Sonntag wird ersetzt statt ergänzt – wer sich
 * gleich darauf für einen anderen Sonntag entscheidet, soll nicht zwei
 * hinterlassen.
 */
export function moved(
  series: AnnouncementSeries,
  dateKey: string,
  to: string,
): Pick<AnnouncementSeries, 'moves'> {
  const others = (series.moves ?? []).filter((move) => move.from !== dateKey)
  return {
    moves: [...others, { from: dateKey, to }].sort((a, b) => a.from.localeCompare(b.from)),
  }
}

/**
 * Die Verlegungen, die sich von diesem Sonntag aus noch aufheben lassen:
 * jene, deren beide Sonntage hier oder später liegen. Eine, die schon zur
 * Hälfte vorbei ist, bleibt stehen – sonst änderte sich im Rückblick, was
 * an einem vergangenen Sonntag gesagt wurde.
 */
export function movesFrom(moves: SeriesMove[], dateKey: string): SeriesMove[] {
  return moves.filter((move) => move.from >= dateKey && move.to >= dateKey)
}

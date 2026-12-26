/**
 * Die Karten unter einer Antwort: was der KI Assistent getan hat oder tun
 * möchte. Ohne React und ohne Firebase, damit sich beides einzeln prüfen lässt.
 */

/**
 * - `open` – vorgeschlagen, wartet auf den Knopf.
 * - `done` – ausgeführt.
 * - `dropped` – verworfen oder zurückgezogen, bevor etwas geschah.
 * - `failed` – es ging nicht; der Grund steht dabei.
 * - `undone` – ausgeführt und wieder zurückgenommen.
 */
export type KiCardStatus = 'open' | 'done' | 'dropped' | 'failed' | 'undone'

export interface KiCardLine {
  name: string
  value: string
}

export interface KiCard {
  /** Zählt durchs Gespräch: Karte 3 heisst «V3». */
  nr: number
  title: string
  lines: KiCardLine[]
  note?: string
  status: KiCardStatus
  /** Was beim letzten Griff schiefging. */
  error?: string
}

const STATUS_FOR_MODEL: Record<KiCardStatus, string> = {
  open: 'vorgeschlagen, noch nicht bestätigt',
  done: 'ausgeführt',
  dropped: 'verworfen',
  failed: 'gescheitert',
  undone: 'rückgängig gemacht',
}

/** «V3», «v3», «3» – oder `null`, wenn keine Nummer dasteht. */
export function parseCardNumber(text: string): number | null {
  const match = /^\s*v?\s*(\d{1,4})\s*$/i.exec(text)
  return match ? Number(match[1]) : null
}

/**
 * Was seit der letzten Frage mit den Karten geschah.
 *
 * Bestätigt und verworfen wird auf der Karte, davon bekommt das Modell nichts
 * mit. Es erfährt es mit der nächsten Frage – nur, was sich geändert hat, und
 * offene Vorschläge jedes Mal, damit es sie nicht für erledigt hält.
 */
export function describeCards(
  cards: KiCard[],
  known: ReadonlyMap<number, KiCardStatus>,
): string | null {
  const lines = cards
    .filter((card) => card.status === 'open' || known.get(card.nr) !== card.status)
    .map(
      (card) =>
        `V${card.nr} «${card.title}»: ${STATUS_FOR_MODEL[card.status]}${card.error ? ` (${card.error})` : ''}`,
    )
  return lines.length > 0 ? lines.join('\n') : null
}

import type {
  BetaContentBlock,
  BetaContentBlockParam,
  BetaMessageParam,
} from '@anthropic-ai/sdk/resources/beta/messages'

/**
 * Was die App und die Function des KI Assistenten miteinander vereinbaren.
 *
 * ## Wo das Gespräch lebt
 *
 * Nirgends ausser im Arbeitsspeicher des offenen Fensters. In den Fragen
 * stehen Namen von Mitgliedern; deshalb gibt es weder eine Sammlung in
 * Firestore noch einen Eintrag im Gerätespeicher noch eine Zeile im Protokoll
 * der Function. Neu laden, schliessen oder abmelden – und es ist weg.
 *
 * Daraus folgt die Aufteilung: Die Schleife «Modell fragen, Werkzeug
 * ausführen, Ergebnis zurückgeben» läuft im Browser (`lib/kiLoop`), und jede
 * Runde schickt das ganze Gespräch mit. Die Function
 * (`netlify/functions/ki.mts`) hält den Schlüssel, reicht eine einzelne Runde
 * an den Anbieter weiter und vergisst sie. Aufbewahrt wird dort nur eine Zahl:
 * was der laufende Monat gekostet hat.
 *
 * Aus dem SDK kommen hier nur Typen. Sie fallen beim Bauen weg – im
 * Browser-Bundle landet davon nichts.
 */

export type KiBlock = BetaContentBlockParam
export type KiMessage = BetaMessageParam

/** Eine Runde: das Gespräch bis hierher. */
export interface KiRequest {
  messages: KiMessage[]
  /** Nur noch antworten, keine Werkzeuge mehr – die letzte Runde einer Frage. */
  last?: boolean
  /** Weniger nachdenken – der zweite Anlauf, wenn der erste zu lange dauerte. */
  brief?: boolean
}

/**
 * Warum der Assistent nicht antwortet.
 *
 * - `setup` – der Schlüssel (oder das Dienstkonto) ist nicht hinterlegt.
 * - `access` – das Konto darf nicht, oder die Anmeldung ist abgelaufen.
 * - `limit` – das Monatslimit ist erreicht, in der App oder beim Anbieter.
 * - `provider` – der Anbieter lehnt ab: Schlüssel ungültig, kein Guthaben.
 * - `long` – das Gespräch ist zu lang geworden.
 * - `file` – eine angehängte Datei lässt sich nicht lesen.
 * - `refused` – das Modell will darauf nicht antworten.
 * - `aborted` – die Person hat angehalten.
 * - `later` – vorübergehend; nochmals versuchen hilft.
 */
export type KiErrorReason =
  'setup' | 'access' | 'limit' | 'provider' | 'long' | 'file' | 'refused' | 'aborted' | 'later'

/**
 * Warum eine Runde zu Ende ist – das Wort des Anbieters, bis auf `cut`.
 *
 * `cut` heisst: mitten drin abgeschnitten, weil die Zeit oder die Länge nicht
 * reichte. Mitgeschickt wird dann nur der Text, der schon dastand; der Browser
 * bittet darum, dort weiterzumachen.
 */
export type KiStop = 'tool_use' | 'end_turn' | 'cut' | 'refusal'

/**
 * Eine Zeile der Antwort. Leere Zeilen dazwischen halten nur die Leitung offen.
 *
 * `detail` ist die Meldung des Anbieters im Wortlaut. Sie geht an den Browser
 * und nicht ins Protokoll der Function, weil darin ein Stück der Anfrage stehen
 * kann – dort hat sie ohnehin nur, wer sie gestellt hat.
 */
export type KiLine =
  | { type: 'text'; text: string }
  | { type: 'done'; stop: KiStop; content: BetaContentBlock[]; percent: number }
  | { type: 'error'; reason: KiErrorReason; message: string; percent?: number; detail?: string }

/** Was die Seite beim Öffnen wissen will. */
export interface KiStatus {
  ready: boolean
  /** Anteil am Monatslimit, mit einer Nachkommastelle */
  percent: number
}

/** Ein Fehler, dessen Text so in der App steht. */
export class KiError extends Error {
  readonly reason: KiErrorReason

  constructor(message: string, reason: KiErrorReason) {
    super(message)
    this.name = 'KiError'
    this.reason = reason
  }
}

/* ------------------------------------------------------------------ */
/* Grenzen                                                             */
/* ------------------------------------------------------------------ */

/** Zeichen in einer Frage. */
export const KI_MAX_QUESTION = 6000

/** Dateien an einer Frage. */
export const KI_MAX_FILES = 5

/**
 * Was alle Anhänge eines Gesprächs zusammen belegen dürfen, base64-codiert.
 *
 * Eine Netlify-Function nimmt höchstens 6 MB entgegen, und weil die Function
 * nichts behält, geht das ganze Gespräch mit jeder Runde mit – samt Anhängen.
 */
export const KI_MAX_ATTACHED = 4_200_000

/** Der ganze Auftrag an die Function, in Bytes – mit Luft bis zur Grenze von Netlify. */
export const KI_MAX_BODY = 5_600_000

/**
 * Diktieren in ein Textfeld, mit der Spracherkennung des Browsers.
 *
 * Es gibt sie in Chrome, Edge und Safari, nicht in Firefox. Die Umwandlung in
 * Text macht der Hersteller des Browsers; zur App kommt nur der Text.
 *
 * Die Browser verhalten sich verschieden: Android beendet nach jedem Satz und
 * liefert schon Gesagtes teils nochmals, Safari auf dem iPhone bleibt manchmal
 * ohne Meldung stehen.
 */

/** Nur, was hier gebraucht wird – TypeScript kennt diese Schnittstelle nicht. */
export interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  onstart: (() => void) | null
  onspeechstart: (() => void) | null
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  abort: () => void
}
type RecognitionClass = new () => Recognition

const scope = globalThis as {
  SpeechRecognition?: RecognitionClass
  webkitSpeechRecognition?: RecognitionClass
}
const BrowserRecognition = scope.SpeechRecognition ?? scope.webkitSpeechRecognition

export const canDictate = BrowserRecognition !== undefined

/** So lange ohne Lebenszeichen, dann ist Schluss. */
const SILENCE_MS = 12_000

const KEYBOARD = 'Tipp: Auch die Tastatur des Handys hat eine Mikrofon-Taste zum Diktieren.'
const NOT_HERE = `Die Spracherkennung ist auf diesem Gerät nicht verfügbar. ${KEYBOARD}`
const MESSAGES: Record<string, string> = {
  'not-allowed': `Das Mikrofon ist für die App nicht freigegeben. Du kannst es in den Einstellungen des Browsers erlauben. ${KEYBOARD}`,
  'service-not-allowed': NOT_HERE,
  'audio-capture': 'Es wurde kein Mikrofon gefunden.',
  network: 'Die Spracherkennung braucht eine Internetverbindung.',
}
const NOTHING = `Es kam kein Text an. ${KEYBOARD}`

/** Setzt die Stücke zusammen. Enthält eines den ganzen bisherigen Text nochmals, ersetzt es ihn. */
export function joinSpeech(pieces: readonly string[]): string {
  const comparable = (text: string): string =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  return pieces
    .map((piece) => piece.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .reduce((text, piece) => {
      const before = comparable(text)
      const next = comparable(piece)
      return !text || next === before || next.startsWith(`${before} `) ? piece : `${text} ${piece}`
    }, '')
}

export interface Dictation {
  /** Hört auf. Danach kommt kein Text mehr an. */
  stop: () => void
}

export function dictate(
  {
    onText,
    onEnd,
  }: {
    /** Bekommt jedes Mal alles, was seit dem Start gesprochen wurde. */
    onText: (text: string) => void
    /** Schluss. Eine leere Meldung heisst: wie gewünscht. */
    onEnd: (message: string) => void
  },
  {
    Recognizer = BrowserRecognition,
    bySentence = /android/i.test(navigator.userAgent),
    silenceMs = SILENCE_MS,
  }: { Recognizer?: RecognitionClass; bySentence?: boolean; silenceMs?: number } = {},
): Dictation {
  let finished = ''
  let now = ''
  let language = 'de-CH'
  let recognition: Recognition | null = null
  let watch: ReturnType<typeof setTimeout> | undefined
  let over = false

  const end = (message: string): void => {
    if (over) return
    over = true
    clearTimeout(watch)
    try {
      recognition?.abort()
    } catch {
      // Schon beendet.
    }
    onEnd(message)
  }
  const alive = (): void => {
    clearTimeout(watch)
    watch = setTimeout(() => end(finished || now ? '' : NOTHING), silenceMs)
  }

  const start = (): void => {
    if (!Recognizer) return end(NOT_HERE)
    let problem = ''
    now = ''
    const own = new Recognizer()
    recognition = own
    own.lang = language
    own.interimResults = true
    own.continuous = !bySentence
    const stillOn = (): boolean => !over && recognition === own

    own.onstart = own.onspeechstart = () => {
      if (stillOn()) alive()
    }
    own.onresult = (event) => {
      if (!stillOn()) return
      alive()
      now = joinSpeech(Array.from(event.results, (result) => result[0]?.transcript ?? ''))
      onText([finished, now].filter(Boolean).join(' '))
    }
    own.onerror = (event) => {
      if (stillOn()) problem = event.error
    }
    own.onend = () => {
      if (!stillOn()) return
      if (problem === 'language-not-supported' && language === 'de-CH') {
        language = 'de-DE'
        return start()
      }
      if (problem && problem !== 'no-speech') {
        return end(
          MESSAGES[problem] ?? 'Die Spracherkennung ist fehlgeschlagen. Bitte nochmals versuchen.',
        )
      }
      const something = now !== ''
      finished = [finished, now].filter(Boolean).join(' ')
      // Satzweise: weiter zuhören, bis eine Pause ohne Text kommt.
      if (bySentence && something) return start()
      end(finished ? '' : NOTHING)
    }

    alive()
    try {
      own.start()
    } catch {
      end(finished ? '' : NOT_HERE)
    }
  }

  start()
  return { stop: () => end('') }
}

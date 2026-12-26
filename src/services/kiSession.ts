import { describeCards, parseCardNumber, type KiCard, type KiCardStatus } from '@/lib/kiCards'
import { formatDateLong, toDateInput, WEEKDAYS } from '@/lib/dates'
import { runKiLoop, type KiToolOutcome } from '@/lib/kiLoop'
import { getKiState, onKiReset, setKiState, type KiExchange } from '@/lib/kiState'
import { checkKiInput, findKiTool } from '@/lib/kiTools'
import { KiError, type KiBlock, type KiMessage } from '@/lib/kiTypes'
import { ROLE_LABELS } from '@/lib/types'
import { uid } from '@/lib/utils'
import { askKi } from '@/services/ki'
import { sizeOf } from '@/services/kiFiles'
import { readForKi } from '@/services/kiRead'
import { KiToolError, selectableUsers, type KiWorld } from '@/services/kiWorld'
import { planForKi, type KiDone } from '@/services/kiWrite'

/**
 * Ein Gespräch führen: Frage stellen, Werkzeuge ausführen, Karten bedienen.
 *
 * Was hier in Variablen steht, ist das ganze Gedächtnis des Assistenten
 * (siehe `lib/kiState`). `resetKi()` leert es.
 */

/** Zu jeder Karte der Auftrag – und wie er sich zurücknehmen lässt. */
interface Deed {
  tool: string
  input: unknown
  undo?: KiDone['undo']
}

let messages: KiMessage[] = []
let deeds = new Map<number, Deed>()
/** Mit welchem Stand das Modell jede Karte kennt. */
let known = new Map<number, KiCardStatus>()
let running: AbortController | null = null

onKiReset(() => {
  running?.abort()
  running = null
  messages = []
  deeds = new Map()
  known = new Map()
})

export const NO_QUESTION = 'Schau dir die angehängten Dateien an.'

/* ------------------------------------------------------------------ */
/* Fragen                                                              */
/* ------------------------------------------------------------------ */

export async function askQuestion(world: KiWorld, direct: boolean): Promise<void> {
  const { draft, files, exchanges, cards } = getKiState()
  const question = draft.trim() || (files.length > 0 ? NO_QUESTION : '')
  if (!question || running) return

  const control = new AbortController()
  running = control
  /** Wurde inzwischen ein neues Gespräch begonnen, geht dieses niemanden mehr an. */
  const current = () => running === control

  const exchange: KiExchange = {
    id: uid(),
    question,
    files: files.map((file) => file.name),
    answer: '',
    cards: [],
  }
  setKiState({ exchanges: [...exchanges, exchange], draft: '', files: [], step: 'Denkt nach' })
  const update = (patch: Partial<KiExchange>) => {
    if (!current()) return
    setKiState({
      exchanges: getKiState().exchanges.map((entry) =>
        entry.id === exchange.id ? { ...entry, ...patch } : entry,
      ),
    })
  }
  const step = (text: string) => {
    if (current()) setKiState({ step: text })
  }

  const before = messages
  const start: KiMessage[] = [
    ...before,
    {
      role: 'user',
      content: [
        ...files.flatMap(({ name, blocks }): KiBlock[] => [
          { type: 'text', text: `Datei «${name}»:` },
          ...blocks,
        ]),
        {
          type: 'text',
          text: `${stand(world, direct, before.length === 0, cards)}\n\n${question}`,
        },
      ],
    },
  ]
  messages = start
  known = new Map(cards.map((card) => [card.nr, card.status]))

  try {
    await runKiLoop(
      start,
      {
        ask: (request, onText) =>
          askKi(request, {
            signal: control.signal,
            onText: (text) => {
              step('Schreibt')
              onText(text)
            },
            onPercent: (percent) => {
              if (current()) setKiState({ percent })
            },
          }),
        call: async (name, input) => {
          step(STEPS[name] ?? 'Arbeitet')
          const outcome = await callTool(name, input, world, direct, current, (nr) =>
            update({ cards: [...cardsOf(exchange.id), nr] }),
          )
          step('Denkt nach')
          return outcome
        },
        onAnswer: (answer) => update({ answer }),
        onMessages: (next) => {
          if (current()) messages = next
        },
      },
      control.signal,
    )
  } catch (error) {
    if (!current()) return
    if (!(error instanceof KiError)) console.error('[ki]', error)
    const problem =
      error instanceof KiError
        ? error
        : new KiError('Das hat nicht geklappt. Bitte nochmals versuchen.', 'later')
    /*
     * Eine unlesbare Datei oder eine abgelehnte Frage bliebe sonst im Gespräch
     * und liesse jede weitere Frage auf dieselbe Weise scheitern. Was dabei
     * schon ausgeführt wurde, erfährt das Modell mit dem nächsten <stand>.
     */
    if (problem.reason === 'file' || problem.reason === 'refused') {
      messages = before
      known = new Map(cards.map((card) => [card.nr, card.status]))
    }
    update({ error: problem.message })
  } finally {
    if (current()) {
      running = null
      setKiState({ step: null })
    }
  }
}

/** Anhalten. Was schon dasteht, bleibt stehen – was schon ausgeführt ist, auch. */
export function stopKi(): void {
  running?.abort()
}

/** Was die Dateien dieses Gesprächs belegen – die gestellten und die wartenden. */
export function attachedSize(): number {
  const asked = messages.flatMap(({ content }) => (typeof content === 'string' ? [] : content))
  const waiting = getKiState().files
  return (
    asked.reduce((sum, block) => sum + sizeOf(block), 0) +
    waiting.reduce((sum, file) => sum + file.size, 0)
  )
}

function cardsOf(exchangeId: string): number[] {
  return getKiState().exchanges.find(({ id }) => id === exchangeId)?.cards ?? []
}

const STEPS: Record<string, string> = {
  mitglieder_suchen: 'Sieht bei den Mitgliedern nach',
  mitglied_lesen: 'Sieht bei den Mitgliedern nach',
  vorschlaege_lesen: 'Sucht passende Personen',
  berufungen_lesen: 'Sieht bei den Berufungen nach',
  sitzungen_lesen: 'Sieht bei den Sitzungen nach',
  traktanden_lesen: 'Sieht bei Traktanden und Pendenzen nach',
  sonntage_lesen: 'Sieht bei den Sonntagen nach',
  ansprachen_lesen: 'Sieht bei den Ansprachen nach',
  notizen_lesen: 'Sieht bei den Notizen nach',
  aktivitaeten_lesen: 'Sieht beim AP-Plan nach',
  putzplan_lesen: 'Sieht beim Putzplan nach',
  lieder_suchen: 'Sucht ein Lied',
}

/* ------------------------------------------------------------------ */
/* Der Stand vor jeder Frage                                           */
/* ------------------------------------------------------------------ */

/**
 * Was sich von Frage zu Frage ändert. Es steht in der Nachricht und nicht im
 * festen Auftrag, damit der aus dem Zwischenspeicher des Anbieters kommt.
 */
function stand(world: KiWorld, direct: boolean, first: boolean, cards: KiCard[]): string {
  const now = new Date()
  const { settings, profile } = world
  const lines = [
    `Heute: ${formatDateLong(now)} (${toDateInput(now)})`,
    `Direkt ausführen: ${direct ? 'ein' : 'aus'}`,
  ]
  if (first) {
    lines.push(
      `Es fragt: ${profile.displayName} (id ${profile.id})`,
      'Konten, die für etwas zuständig sein können:',
      ...selectableUsers(world).map(
        (user) => `- ${user.displayName}, ${ROLE_LABELS[user.role]} (id ${user.id})`,
      ),
      `Gemeinde: ${settings.wardName}`,
      `Sitzung der Bischofschaft: ${WEEKDAYS[settings.meetingWeekday]}, ${settings.meetingTime}`,
      `Abendmahlsversammlung: ${WEEKDAYS[settings.sacramentWeekday]}, üblich sind ${settings.talksPerSunday} Ansprachen`,
    )
  }
  const actions = describeCards(cards, known)
  if (actions) lines.push('Stand der Aktionen:', actions)
  return `<stand>\n${lines.join('\n')}\n</stand>`
}

/* ------------------------------------------------------------------ */
/* Werkzeuge                                                           */
/* ------------------------------------------------------------------ */

const failed = (content: string): KiToolOutcome => ({ content, isError: true })
const answer = (value: unknown): KiToolOutcome => ({ content: JSON.stringify(value) })

function messageOf(error: unknown): string {
  if (error instanceof KiToolError) return error.message
  console.error('[ki]', error)
  return 'Das hat nicht geklappt.'
}

async function callTool(
  name: string,
  input: unknown,
  world: KiWorld,
  direct: boolean,
  current: () => boolean,
  onCard: (nr: number) => void,
): Promise<KiToolOutcome> {
  const tool = findKiTool(name)
  if (!tool) return failed('Dieses Werkzeug gibt es nicht.')
  // Die Eingabe schreibt das Modell. Geprüft wird sie hier, nicht beim Anbieter.
  const problem = checkKiInput(tool.input, input)
  if (problem) return failed(problem)

  try {
    if (tool.mode === 'read') return { content: await readForKi(name, input, world) }
    if (name === 'rueckgaengig') return await takeBack((input as { nr: string }).nr)

    const plan = await planForKi(name, input, world)
    if (!current()) return failed('Die Person hat abgebrochen, nichts getan.')
    const nr = getKiState().cards.length + 1
    const card: KiCard = {
      nr,
      title: plan.title,
      lines: plan.lines,
      note: plan.note,
      status: 'open',
    }
    const deed: Deed = { tool: name, input }

    let id: string | undefined
    if (direct) {
      const done = await plan.run()
      deed.undo = done.undo
      id = done.id
      card.status = 'done'
    }
    // Begann inzwischen ein neues Gespräch, gehört die Karte zu keinem mehr.
    if (current()) {
      deeds.set(nr, deed)
      known.set(nr, card.status)
      setKiState({ cards: [...getKiState().cards, card] })
      onCard(nr)
    }
    return answer({
      aktion: `V${nr}`,
      status: direct ? 'ausgeführt' : 'nur vorgeschlagen, wartet auf die Bestätigung der Person',
      hinweis: plan.note,
      id,
    })
  } catch (error) {
    return failed(messageOf(error))
  }
}

async function takeBack(text: string): Promise<KiToolOutcome> {
  const nr = parseCardNumber(text)
  const card = getKiState().cards.find((entry) => entry.nr === nr)
  if (!card) return failed('Diese Aktion gibt es in diesem Gespräch nicht.')
  if (card.status === 'open') dropCard(card.nr)
  else if (card.status === 'done') await undoCard(card.nr)
  else return failed('Diese Aktion ist nicht offen und nicht ausgeführt.')

  const now = getKiState().cards.find((entry) => entry.nr === nr)
  if (!now) return failed('Diese Aktion gibt es in diesem Gespräch nicht.')
  known.set(now.nr, now.status)
  if (now.status === 'done') return failed(now.error ?? 'Das hat nicht geklappt.')
  return answer({
    aktion: `V${now.nr}`,
    status: now.status === 'dropped' ? 'Vorschlag zurückgezogen' : 'rückgängig gemacht',
  })
}

/* ------------------------------------------------------------------ */
/* Karten bedienen                                                     */
/* ------------------------------------------------------------------ */

function setCard(nr: number, patch: Partial<KiCard>): void {
  setKiState({
    cards: getKiState().cards.map((card) => (card.nr === nr ? { ...card, ...patch } : card)),
  })
}

/**
 * Bestätigen: noch einmal prüfen und dann ausführen.
 *
 * Zwischen Vorschlag und Knopfdruck kann jemand anderes am selben Eintrag
 * gearbeitet haben. Steht deshalb etwas anderes auf der Karte als vorhin, wird
 * sie nur aufgefrischt – bestätigt ist, was die Person gelesen hat.
 */
export async function confirmCard(nr: number, world: KiWorld): Promise<void> {
  const deed = deeds.get(nr)
  const card = getKiState().cards.find((entry) => entry.nr === nr)
  if (!deed || card?.status !== 'open') return
  const mine = deeds
  try {
    const plan = await planForKi(deed.tool, deed.input, world)
    if (mine !== deeds) return
    const shown = JSON.stringify([card.title, card.lines, card.note ?? null])
    if (shown !== JSON.stringify([plan.title, plan.lines, plan.note ?? null])) {
      setCard(nr, {
        title: plan.title,
        lines: plan.lines,
        note: plan.note,
        error: 'Inzwischen hat sich etwas geändert. Bitte nochmals prüfen.',
      })
      return
    }
    deed.undo = (await plan.run()).undo
    if (mine === deeds) setCard(nr, { status: 'done', error: undefined })
  } catch (error) {
    if (mine !== deeds) return
    // Was am Auftrag selbst liegt, wird durch Wiederholen nicht besser.
    const message = messageOf(error)
    setCard(
      nr,
      error instanceof KiToolError ? { status: 'failed', error: message } : { error: message },
    )
  }
}

export function dropCard(nr: number): void {
  setCard(nr, { status: 'dropped', error: undefined })
}

export async function undoCard(nr: number): Promise<void> {
  const deed = deeds.get(nr)
  if (!deed?.undo) return
  const mine = deeds
  try {
    await deed.undo()
    if (mine === deeds) setCard(nr, { status: 'undone', error: undefined })
  } catch (error) {
    if (mine === deeds) setCard(nr, { error: messageOf(error) })
  }
}

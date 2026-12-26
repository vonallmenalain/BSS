import type { BetaToolUseBlock } from '@anthropic-ai/sdk/resources/beta/messages'
import { KiError, type KiBlock, type KiLine, type KiMessage, type KiRequest } from './kiTypes.ts'

/**
 * Eine Frage beantworten: Das Modell schreibt, ruft Werkzeuge auf, bekommt
 * deren Ergebnisse und schreibt weiter, bis es fertig ist.
 *
 * Die Schleife läuft im Browser, damit das Gespräch nirgends sonst liegen muss
 * (siehe `lib/kiTypes`). Netz und Werkzeuge kommen von aussen herein – so lässt
 * sich der Ablauf ohne beides prüfen (`tests/ki-loop.test.ts`).
 */

export type KiReply = Extract<KiLine, { type: 'done' }>

export interface KiToolOutcome {
  content: string
  isError?: boolean
}

export interface KiLoopHost {
  /** Eine Runde beim Modell. Wirft `KiError`. */
  ask: (request: KiRequest, onText: (text: string) => void) => Promise<KiReply>
  /** Führt ein Werkzeug aus. Wirft nicht: Ein Fehler ist auch ein Ergebnis. */
  call: (name: string, input: unknown) => Promise<KiToolOutcome>
  /** Der Text der Antwort, wie er gerade dasteht. */
  onAnswer: (text: string) => void
  /**
   * Das Gespräch ist um eine abgeschlossene Stelle länger. Was hier ankommt,
   * ist jederzeit gültig: Kein Aufruf steht ohne sein Ergebnis da.
   */
  onMessages: (messages: KiMessage[]) => void
}

/** So oft darf das Modell je Frage nachsehen oder etwas tun, danach muss es antworten. */
const MAX_ROUNDS = 16

/** So oft wird eine abgeschnittene Antwort fortgesetzt. */
const MAX_CONTINUED = 3

const CONTINUE = 'Mach genau dort weiter, wo du aufgehört hast, ohne etwas zu wiederholen.'

function textOf(content: KiReply['content']): string {
  return content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('')
}

export async function runKiLoop(
  start: KiMessage[],
  host: KiLoopHost,
  signal: AbortSignal,
): Promise<void> {
  let messages = start
  /** Was von einer abgeschnittenen Antwort schon dasteht. */
  let before = ''
  let continued = 0
  let brief = false

  const add = (...more: KiMessage[]) => {
    messages = [...messages, ...more]
    host.onMessages(messages)
  }

  for (let round = 0; ; round++) {
    let unfinished = ''
    let reply: KiReply
    try {
      reply = await askTwice(
        host,
        { messages, brief, last: round >= MAX_ROUNDS },
        (text) => {
          unfinished = text
          host.onAnswer(before + text)
        },
        signal,
      )
    } catch (error) {
      // Was auf dem Bildschirm steht, soll auch das Modell noch wissen.
      if (unfinished.trim()) add({ role: 'assistant', content: [textBlock(unfinished.trim())] })
      throw error
    }
    const text = textOf(reply.content)

    if (reply.stop === 'refusal') {
      throw new KiError('Darauf kann ich nicht antworten. Bitte anders fragen.', 'refused')
    }

    if (reply.stop === 'cut') {
      if (!text) {
        // Die ganze Zeit ging fürs Nachdenken drauf: noch einmal, mit weniger.
        if (brief) {
          throw new KiError(
            'Das hat zu lange gedauert. Bitte die Frage einfacher stellen oder aufteilen.',
            'later',
          )
        }
        brief = true
        continue
      }
      before += text
      const answered: KiMessage = { role: 'assistant', content: [textBlock(text)] }
      if (continued >= MAX_CONTINUED) {
        add(answered)
        throw new KiError('Die Antwort ist unvollständig.', 'later')
      }
      continued++
      add(answered, { role: 'user', content: [textBlock(CONTINUE)] })
      continue
    }

    const calls = reply.content.filter((block) => block.type === 'tool_use')
    if (reply.stop !== 'tool_use' || calls.length === 0) {
      if (text.trim()) add({ role: 'assistant', content: reply.content as KiBlock[] })
      host.onAnswer(before + text)
      return
    }

    // Beides zusammen: Ein Aufruf ohne sein Ergebnis machte das Gespräch ungültig.
    add(
      { role: 'assistant', content: reply.content as KiBlock[] },
      { role: 'user', content: await runCalls(calls, host, signal) },
    )
    before = ''
    continued = 0
    if (signal.aborted) throw aborted()
  }
}

async function runCalls(
  calls: BetaToolUseBlock[],
  host: KiLoopHost,
  signal: AbortSignal,
): Promise<KiBlock[]> {
  const results: KiBlock[] = []
  // Der Reihe nach: Ein Auftrag kann auf dem davor bauen.
  for (const call of calls) {
    const { content, isError } = signal.aborted
      ? { content: 'Die Person hat abgebrochen, nichts getan.', isError: true }
      : await host.call(call.name, call.input)
    results.push({
      type: 'tool_result',
      tool_use_id: call.id,
      content,
      ...(isError ? { is_error: true } : {}),
    })
  }
  return results
}

/** Eine Runde, und bei einem vorübergehenden Fehler gleich noch eine. */
async function askTwice(
  host: KiLoopHost,
  request: KiRequest,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<KiReply> {
  for (let attempt = 1; ; attempt++) {
    let text = ''
    try {
      return await host.ask(request, (delta) => {
        text += delta
        onText(text)
      })
    } catch (error) {
      if (signal.aborted) throw aborted()
      if (!(error instanceof KiError) || error.reason !== 'later' || attempt > 1) throw error
      onText('')
    }
  }
}

const aborted = () => new KiError('Angehalten.', 'aborted')

const textBlock = (text: string): KiBlock => ({ type: 'text', text })

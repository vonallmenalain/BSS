import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { runKiLoop, type KiLoopHost, type KiReply } from '../src/lib/kiLoop.ts'
import { KiError, type KiMessage, type KiRequest } from '../src/lib/kiTypes.ts'

const question: KiMessage[] = [{ role: 'user', content: [{ type: 'text', text: 'Frage' }] }]

type Step = KiReply | Error | { say: string; then: Error }

const reply = (stop: KiReply['stop'], ...content: unknown[]): KiReply => ({
  type: 'done',
  stop,
  content: content as KiReply['content'],
  percent: 1,
})
const text = (value: string) => ({ type: 'text', text: value, citations: null })
const call = (id: string, name = 'lieder_suchen') => ({ type: 'tool_use', id, name, input: {} })

/** Spielt den Anbieter: gibt der Reihe nach heraus, was in `steps` steht. */
function stage(steps: Step[], call: KiLoopHost['call'] = async () => ({ content: '{}' })) {
  const requests: KiRequest[] = []
  const shown: string[] = []
  let messages: KiMessage[] = question
  const control = new AbortController()
  const host: KiLoopHost = {
    ask: async (request, onText) => {
      requests.push(request)
      const next = steps.shift()
      if (!next) throw new Error('Keine Antwort mehr vorgesehen')
      if (next instanceof Error) throw next
      if ('say' in next) {
        onText(next.say)
        throw next.then
      }
      for (const block of next.content) if (block.type === 'text') onText(block.text)
      return next
    },
    call,
    onAnswer: (value) => shown.push(value),
    onMessages: (value) => (messages = value),
  }
  return {
    requests,
    shown,
    control,
    messages: () => messages,
    run: () => runKiLoop(question, host, control.signal),
  }
}

/** Jeder Aufruf hat gleich danach sein Ergebnis – sonst nimmt der Anbieter das Gespräch nicht an. */
function assertValid(messages: KiMessage[]) {
  messages.forEach((message, index) => {
    if (typeof message.content === 'string') return
    const calls = message.content.flatMap((block) => (block.type === 'tool_use' ? [block.id] : []))
    if (calls.length === 0) return
    const next = messages[index + 1]
    assert.ok(next && next.role === 'user' && typeof next.content !== 'string')
    assert.deepEqual(
      next.content.flatMap((block) => (block.type === 'tool_result' ? [block.tool_use_id] : [])),
      calls,
    )
  })
}

describe('Eine Frage beantworten', () => {
  it('gibt eine einfache Antwort weiter und merkt sie sich', async () => {
    const it = stage([reply('end_turn', text('Hallo'))])
    await it.run()
    assert.equal(it.shown.at(-1), 'Hallo')
    assert.equal(it.messages().length, 2)
  })

  it('führt Werkzeuge der Reihe nach aus und schickt die Ergebnisse zurück', async () => {
    const order: string[] = []
    const thinking = { type: 'thinking', thinking: '', signature: 'x' }
    const it = stage(
      [
        reply('tool_use', thinking, text('Ich schaue nach.'), call('a'), call('b')),
        reply('end_turn', text('Gefunden.')),
      ],
      async (name) => {
        order.push(name)
        return order.length === 1 ? { content: '[1]' } : { content: 'ging nicht', isError: true }
      },
    )
    await it.run()
    assert.equal(order.length, 2)
    assertValid(it.messages())
    const [, assistant, results] = it.messages()
    // Das Nachdenken geht unverändert zurück, sonst lehnt der Anbieter ab.
    assert.deepEqual((assistant?.content as unknown[])[0], thinking)
    assert.deepEqual(results?.content, [
      { type: 'tool_result', tool_use_id: 'a', content: '[1]' },
      { type: 'tool_result', tool_use_id: 'b', content: 'ging nicht', is_error: true },
    ])
    assert.equal(it.shown.at(-1), 'Gefunden.')
  })

  it('setzt eine abgeschnittene Antwort nahtlos fort', async () => {
    const it = stage([reply('cut', text('Eins, ')), reply('end_turn', text('zwei.'))])
    await it.run()
    assert.equal(it.shown.at(-1), 'Eins, zwei.')
    assert.equal(it.requests[1]?.messages.length, 3)
  })

  it('versucht es mit weniger Nachdenken, wenn gar kein Text kam', async () => {
    const it = stage([reply('cut'), reply('end_turn', text('Kurz.'))])
    await it.run()
    assert.equal(it.requests[0]?.brief, false)
    assert.equal(it.requests[1]?.brief, true)
    await assert.rejects(stage([reply('cut'), reply('cut')]).run(), KiError)
  })

  it('wiederholt nach einer kurzen Störung genau einmal', async () => {
    const later = new KiError('Überlastet', 'later')
    const it = stage([{ say: 'Hal', then: later }, reply('end_turn', text('Hallo'))])
    await it.run()
    assert.deepEqual(it.shown, ['Hal', '', 'Hallo', 'Hallo'])
    await assert.rejects(stage([later, later]).run(), /Überlastet/)
    await assert.rejects(stage([new KiError('Limit', 'limit')]).run(), /Limit/)
  })

  it('meldet eine Ablehnung, statt nichts zu zeigen', async () => {
    await assert.rejects(stage([reply('refusal')]).run(), (error: KiError) => {
      return error.reason === 'refused'
    })
  })

  it('verlangt nach vielen Runden eine Antwort', async () => {
    const steps = Array.from({ length: 16 }, (_, index) => reply('tool_use', call(`c${index}`)))
    const it = stage([...steps, reply('end_turn', text('So weit.'))])
    await it.run()
    assert.equal(it.requests[15]?.last, false)
    assert.equal(it.requests[16]?.last, true)
  })

  it('bleibt beim Anhalten gültig und behält, was schon dasteht', async () => {
    const first = stage([reply('tool_use', call('a'), call('b'))], async () => {
      first.control.abort()
      return { content: '{}' }
    })
    await assert.rejects(first.run(), (error: KiError) => error.reason === 'aborted')
    assertValid(first.messages())

    const stopped = new KiError('Angehalten.', 'aborted')
    const second = stage([{ say: 'Bis hier', then: stopped }])
    await assert.rejects(second.run(), (error: KiError) => error.reason === 'aborted')
    assert.deepEqual(second.messages().at(-1), {
      role: 'assistant',
      content: [{ type: 'text', text: 'Bis hier' }],
    })
  })
})

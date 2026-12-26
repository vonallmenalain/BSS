import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { describeCards, parseCardNumber, type KiCard } from '../src/lib/kiCards.ts'
import { cutImage, fitImage } from '../src/lib/kiImages.ts'
import { readKiRequest } from '../src/lib/kiRequest.ts'
import { dictate, joinSpeech, type Recognition } from '../src/lib/kiSpeech.ts'
import { checkKiInput, findKiTool, isRealDay, KI_TOOLS } from '../src/lib/kiTools.ts'

describe('Diktat', () => {
  it('ersetzt, was Android nochmals ganz liefert', () => {
    assert.equal(joinSpeech(['trage', 'trage Anna', 'Trage Anna ein']), 'Trage Anna ein')
    assert.equal(joinSpeech(['Trage Anna ein', 'am Sonntag']), 'Trage Anna ein am Sonntag')
  })

  it('hört satzweise weiter zu und endet bei einer Pause', () => {
    const made: Recognition[] = []
    class Fake implements Recognition {
      lang = ''
      interimResults = false
      continuous = false
      onstart: Recognition['onstart'] = null
      onspeechstart: Recognition['onspeechstart'] = null
      onresult: Recognition['onresult'] = null
      onerror: Recognition['onerror'] = null
      onend: Recognition['onend'] = null
      start = () => void made.push(this)
      abort = () => {}
    }
    const texts: string[] = []
    const ends: string[] = []
    dictate(
      { onText: (text) => texts.push(text), onEnd: (message) => ends.push(message) },
      { Recognizer: Fake, bySentence: true },
    )
    made[0]?.onresult?.({ results: [[{ transcript: 'Erster Satz' }]] })
    made[0]?.onend?.()
    made[1]?.onresult?.({ results: [[{ transcript: 'zweiter' }]] })
    made[1]?.onend?.()
    made[2]?.onend?.()
    assert.deepEqual(texts, ['Erster Satz', 'Erster Satz zweiter'])
    assert.deepEqual(ends, [''])
  })
})

describe('Bilder für die KI', () => {
  const tiles = (width: number, height: number) => Math.ceil(width / 28) * Math.ceil(height / 28)

  it('lässt kleine Bilder, wie sie sind', () => {
    assert.deepEqual(fitImage({ width: 1080, height: 1920 }), { width: 1080, height: 1920 })
  })

  it('verkleinert ein Handyfoto im selben Seitenverhältnis', () => {
    const { width, height } = fitImage({ width: 3024, height: 4032 })
    assert.ok(tiles(width, height) <= 4784 && height <= 2576)
    assert.ok(Math.abs(width / height - 0.75) < 0.01)
    // Und nicht kleiner als nötig.
    assert.ok(tiles(width, height) > 4500)
  })

  it('zerschneidet einen langen Screenshot lückenlos und überlappend', () => {
    const height = 9000
    const pieces = cutImage({ width: 1080, height })
    assert.ok(pieces && pieces.length > 1)
    assert.equal(pieces[0]?.top, 0)
    const last = pieces.at(-1)
    assert.equal((last?.top ?? 0) + (last?.height ?? 0), height)
    pieces.slice(1).forEach((piece, index) => {
      const before = pieces[index]
      assert.ok(before && piece.top < before.top + before.height)
    })
  })

  it('gibt bei übermässig langen auf', () => {
    assert.equal(cutImage({ width: 1080, height: 40_000 }), null)
  })
})

describe('Karten', () => {
  const card = (nr: number, status: KiCard['status'], error?: string): KiCard => ({
    nr,
    title: `Karte ${nr}`,
    lines: [],
    status,
    error,
  })

  it('liest die Nummer in jeder Schreibweise', () => {
    assert.equal(parseCardNumber('V3'), 3)
    assert.equal(parseCardNumber(' v 12 '), 12)
    assert.equal(parseCardNumber('7'), 7)
    assert.equal(parseCardNumber('die dritte'), null)
  })

  it('meldet dem Modell nur, was es noch nicht weiss, und Offenes immer', () => {
    const known = new Map([
      [1, 'open'],
      [2, 'done'],
      [3, 'open'],
    ] as const)
    assert.equal(
      describeCards([card(1, 'done'), card(2, 'done'), card(3, 'open')], known),
      'V1 «Karte 1»: ausgeführt\nV3 «Karte 3»: vorgeschlagen, noch nicht bestätigt',
    )
    assert.equal(describeCards([card(2, 'done')], known), null)
    assert.equal(
      describeCards([card(1, 'failed', 'gibt es nicht')], known),
      'V1 «Karte 1»: gescheitert (gibt es nicht)',
    )
  })
})

describe('Eingaben der Werkzeuge', () => {
  const prayer = findKiTool('gebet_setzen')!.input

  it('hat für jedes Werkzeug eine vollständige Beschreibung', () => {
    assert.equal(new Set(KI_TOOLS.map((tool) => tool.name)).size, KI_TOOLS.length)
    for (const { input } of KI_TOOLS) {
      for (const name of input.required) assert.ok(name in input.properties, name)
    }
  })

  it('nimmt an, was passt', () => {
    assert.equal(
      checkKiInput(prayer, { datum: '2026-05-03', platz: 'opening', mitglied_id: 'abc' }),
      null,
    )
  })

  it('weist ab, was fehlt, zu viel ist oder nicht passt', () => {
    const good = { datum: '2026-05-03', platz: 'opening', mitglied_id: 'abc' }
    assert.match(checkKiInput(prayer, { ...good, mitglied_id: undefined }) ?? '', /mitglied_id/)
    assert.match(checkKiInput(prayer, { ...good, extra: 1 }) ?? '', /extra/)
    assert.match(checkKiInput(prayer, { ...good, platz: 'mitte' }) ?? '', /platz/)
    assert.match(checkKiInput(prayer, { ...good, datum: '2026-02-30' }) ?? '', /datum/)
    assert.ok(checkKiInput(prayer, 'nichts'))
    assert.ok(checkKiInput(prayer, null))
  })

  it('kennt den 29. Februar nur im Schaltjahr', () => {
    assert.ok(isRealDay('2028-02-29'))
    assert.ok(!isRealDay('2026-02-29'))
    assert.ok(!isRealDay('3.5.2026'))
  })
})

describe('Was die Function weiterreicht', () => {
  const text = { type: 'text', text: 'Hallo' }
  const ask = (content: unknown[]) => readKiRequest({ messages: [{ role: 'user', content }] })

  it('nimmt Text, Bilder, PDF und Ergebnisse an', () => {
    const file = (type: string, media_type: string) => ({
      type,
      source: { type: 'base64', media_type, data: 'QUJD' },
    })
    assert.ok(ask([file('image', 'image/jpeg'), file('document', 'application/pdf'), text]))
    assert.ok(ask([{ type: 'tool_result', tool_use_id: 'a', content: '{}' }]))
  })

  it('weist Verweise nach aussen ab', () => {
    assert.equal(ask([{ type: 'image', source: { type: 'url', url: 'https://x.ch/a.png' } }]), null)
    assert.equal(ask([{ type: 'document', source: { type: 'file', file_id: 'f' } }]), null)
    assert.equal(ask([{ type: 'container_upload', file_id: 'f' }]), null)
  })

  it('weist eine fremde Rolle und ein Gespräch ohne Frage am Schluss ab', () => {
    assert.equal(readKiRequest({ messages: [{ role: 'system', content: [text] }] }), null)
    assert.equal(
      readKiRequest({
        messages: [
          { role: 'user', content: [text] },
          { role: 'assistant', content: [text] },
        ],
      }),
      null,
    )
    assert.equal(readKiRequest({ messages: [] }), null)
    assert.equal(readKiRequest('x'), null)
  })

  it('reicht nichts weiter, was sonst noch dabeisteht', () => {
    const request = readKiRequest({
      messages: [{ role: 'user', content: [text] }],
      model: 'anderes',
      system: 'anders',
      last: true,
    })
    assert.deepEqual(Object.keys(request ?? {}).sort(), ['brief', 'last', 'messages'])
    assert.equal(request?.last, true)
  })
})

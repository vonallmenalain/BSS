import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseAnswer, parseLine } from '../src/lib/kiText.ts'

describe('Auszeichnungen in einer Zeile', () => {
  it('erkennt fett, kursiv und Code', () => {
    assert.deepEqual(parseLine('Das sind **3 Ansprachen** für *Mai* und `V3`.'), [
      { text: 'Das sind ' },
      { text: '3 Ansprachen', mark: 'bold' },
      { text: ' für ' },
      { text: 'Mai', mark: 'italic' },
      { text: ' und ' },
      { text: 'V3', mark: 'code' },
      { text: '.' },
    ])
  })

  it('lässt Rechenzeichen und angefangene Auszeichnungen stehen', () => {
    assert.deepEqual(parseLine('3 * 4 * 5'), [{ text: '3 * 4 * 5' }])
    assert.deepEqual(parseLine('Es sind **noch'), [{ text: 'Es sind **noch' }])
  })

  it('behält von Links und Bildern nur den Text', () => {
    assert.deepEqual(parseLine('Siehe [hier](https://example.com) ![Bild](x.png)'), [
      { text: 'Siehe hier Bild' },
    ])
  })

  it('macht aus HTML keine Elemente, sondern Text', () => {
    assert.deepEqual(parseLine('<img src=x onerror=alert(1)>'), [
      { text: '<img src=x onerror=alert(1)>' },
    ])
  })
})

describe('Bausteine einer Antwort', () => {
  it('trennt Absätze, Titel und Listen', () => {
    const blocks = parseAnswer('Kurz:\nzwei Zeilen\n\n## Offen\n- Anna\n  - Gebet\n- Beat\nDanach.')
    assert.deepEqual(
      blocks.map((block) => block.kind),
      ['paragraph', 'heading', 'list', 'paragraph'],
    )
    const list = blocks[2]
    assert.ok(list?.kind === 'list')
    assert.equal(list.ordered, false)
    assert.deepEqual(list.points, [
      { text: [{ text: 'Anna' }], nested: [[{ text: 'Gebet' }]] },
      { text: [{ text: 'Beat' }], nested: [] },
    ])
  })

  it('zählt eine nummerierte Liste dort weiter, wo sie beginnt', () => {
    const [list] = parseAnswer('3. drei\n4. vier')
    assert.ok(list?.kind === 'list' && list.ordered)
    assert.equal(list.start, 3)
  })

  it('stellt Anzahlen in Tabellen rechts, Jahre links', () => {
    const [table] = parseAnswer(
      '| Jahr | Anzahl | Was |\n|---|---:|---|\n| 2025 | 12 | A |\n| 2026 | **3** |  |',
    )
    assert.ok(table?.kind === 'table')
    assert.deepEqual(table.right, [false, true, false])
    assert.equal(table.rows.length, 2)
    assert.deepEqual(table.rows[1]?.[2], [])
  })

  it('kommt mit einer halben Tabelle zurecht, solange noch geschrieben wird', () => {
    assert.equal(parseAnswer('| Jahr | Anz')[0]?.kind, 'paragraph')
    assert.equal(parseAnswer('| Jahr | Anzahl |\n|---|---|')[0]?.kind, 'table')
  })
})

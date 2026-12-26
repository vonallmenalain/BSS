import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  KI_FALLBACK_MODEL,
  KI_MODEL,
  kiCost,
  kiCostAborted,
  kiMonth,
  kiPercent,
  kiUsageLabel,
} from '../src/lib/kiCosts.ts'

describe('Verbrauch des KI Assistenten', () => {
  it('rechnet jede Art von Token zu ihrem Preis', () => {
    const usage = {
      input_tokens: 1000,
      output_tokens: 500,
      cache_creation_input_tokens: 2000,
      cache_read_input_tokens: 10_000,
    }
    assert.equal(kiCost(usage), 4000 + 10_000 + 10_000 + 2000)
  })

  it('zählt auch den Versuch des Ersatzmodells', () => {
    const attempt = { input_tokens: 1000, output_tokens: 100 }
    const iterations = [
      { ...attempt, model: KI_MODEL },
      { ...attempt, model: KI_FALLBACK_MODEL },
    ]
    assert.equal(kiCost({ ...attempt, iterations }), 6000 + 7500)
  })

  it('schätzt eine abgebrochene Runde eher zu hoch als zu tief', () => {
    const usage = { input_tokens: 1000, output_tokens: 1 }
    assert.ok(kiCostAborted(usage, 10, 16_000) > kiCost(usage))
    // Mehr als erlaubt war, kann es nicht gewesen sein.
    assert.equal(kiCostAborted(usage, 9999, 100), 4000 + 2000)
  })

  it('zeigt erst dann 0 %, wenn wirklich nichts verbraucht ist', () => {
    assert.equal(kiPercent(0, 50), 0)
    assert.equal(kiPercent(1, 50), 0.1)
    assert.equal(kiPercent(25e6, 50), 50)
    assert.equal(kiPercent(80e6, 50), 100)
    assert.equal(kiUsageLabel(0), 'Diesen Monat 0 % verbraucht')
    assert.equal(kiUsageLabel(0.1), 'Diesen Monat unter 1 % verbraucht')
    assert.equal(kiUsageLabel(12.7), 'Diesen Monat 12 % verbraucht')
  })

  it('beginnt den Monat nach Schweizer Uhr', () => {
    assert.equal(kiMonth(new Date('2026-04-30T21:59:00Z')), '2026-04')
    assert.equal(kiMonth(new Date('2026-04-30T22:00:00Z')), '2026-05')
  })
})

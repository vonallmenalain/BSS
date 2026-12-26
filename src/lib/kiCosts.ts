/**
 * Was eine Antwort des KI Assistenten kostet – in Mikro-Dollar, weil ein Preis
 * von 4 Dollar je Million Tokens genau 4 Mikro-Dollar je Token sind.
 *
 * Ohne Netz und ohne Datenbank, damit sich die Rechnung einzeln prüfen lässt.
 */

/**
 * Das Modell, mit dem der Assistent arbeitet. Die Preise unten gehören dazu.
 *
 * Bewusst **nicht** das neuste: Dieses gibt es nur, wenn der Anbieter die
 * Gespräche dreissig Tage aufbewahren darf. Dieses hier kostet gleich viel und
 * verlangt das nicht – bei Namen von Mitgliedern zählt das mehr. Wer hier etwas ändert, schaut zuerst nach, ob das neue Modell ein
 * «Covered Model» ist:
 * https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
 */
export const KI_MODEL = 'claude-opus-5-5'

/**
 * Springt ein, wenn das Modell eine harmlose Frage aus Vorsicht ablehnt.
 * Auch hier gilt: kein Modell, das eine Aufbewahrung verlangt.
 */
export const KI_FALLBACK_MODEL = 'claude-opus-4-8'

const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 }
const FALLBACK_PRICE = { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.5 }

/** So viel darf der Assistent im Monat kosten, wenn nichts anderes hinterlegt ist. */
export const KI_DEFAULT_LIMIT_USD = 50

interface Attempt {
  model?: string | null
  input_tokens?: number | null
  output_tokens?: number | null
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

export interface KiUsage extends Attempt {
  /** Jeder Versuch einzeln, auch der des Ersatzmodells. */
  iterations?: readonly object[] | null
}

/** Kosten einer Runde in Mikro-Dollar, aufgerundet. */
export function kiCost(usage: KiUsage): number {
  const attempts: readonly Attempt[] = usage.iterations?.length ? usage.iterations : [usage]
  const total = attempts.reduce((sum, attempt) => {
    const price = attempt.model && attempt.model !== KI_MODEL ? FALLBACK_PRICE : PRICE
    return (
      sum +
      (attempt.input_tokens ?? 0) * price.input +
      (attempt.output_tokens ?? 0) * price.output +
      (attempt.cache_creation_input_tokens ?? 0) * price.cacheWrite +
      (attempt.cache_read_input_tokens ?? 0) * price.cacheRead
    )
  }, 0)
  return Math.ceil(total)
}

/**
 * Was eine abgebrochene Runde ungefähr gekostet hat.
 *
 * Der Anbieter nennt den Verbrauch erst am Schluss. Bricht jemand vorher ab,
 * ist die Eingabe bekannt, die Ausgabe aber nicht – und das Nachdenken davor
 * sieht man dem Text nicht an. Geschätzt wird deshalb nach der Zeit, eher zu
 * hoch: Eine Anzeige, die zu wenig meldet, taugt nicht als Bremse.
 */
export function kiCostAborted(usage: KiUsage, seconds: number, maxOutput: number): number {
  const TOKENS_PER_SECOND = 90
  const estimate = Math.min(maxOutput, Math.ceil(seconds * TOKENS_PER_SECOND))
  return kiCost({
    ...usage,
    iterations: null,
    output_tokens: Math.max(usage.output_tokens ?? 0, estimate),
  })
}

/** «2026-12» – der Monat in Schweizer Zeit, nicht in der des Servers. */
export function kiMonth(now: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(now).slice(0, 7)
}

/**
 * Der Anteil am Monatslimit, mit einer Nachkommastelle und aufgerundet:
 * Steht dort 0 %, war wirklich noch nichts.
 */
export function kiPercent(microDollars: number, limitUsd: number): number {
  if (limitUsd <= 0) return 100
  return Math.min(100, Math.ceil((microDollars / (limitUsd * 1e6)) * 1000) / 10)
}

/** «Diesen Monat 3 % verbraucht» */
export function kiUsageLabel(percent: number): string {
  const value = percent > 0 && percent < 1 ? 'unter 1' : String(Math.floor(percent))
  return `Diesen Monat ${value} % verbraucht`
}

import { useSyncExternalStore } from 'react'
import type { KiCard } from './kiCards'
import type { KiBlock } from './kiTypes'

/**
 * Das laufende Gespräch mit dem KI Assistenten – ausschliesslich hier.
 *
 * Eine Variable im Arbeitsspeicher, kein Gerätespeicher und keine Datenbank:
 * In den Fragen stehen Namen von Mitgliedern. Wer in der App den Bereich
 * wechselt, findet das Gespräch wieder vor; nach dem Neuladen, dem Schliessen
 * oder dem Abmelden ist es weg.
 *
 * Bewusst klein und ohne die Werkzeuge: Auch die Anmeldung und das Nachladen
 * neuer Fassungen brauchen diese Datei, der Rest des Assistenten wird erst
 * geladen, wenn ihn jemand öffnet (siehe `services/kiSession`).
 */

export interface KiAttachment {
  id: string
  name: string
  /** Was davon an den Anbieter geht. */
  blocks: KiBlock[]
  /** base64-Zeichen – zählt gegen `KI_MAX_ATTACHED`. */
  size: number
}

export interface KiExchange {
  id: string
  question: string
  /** Namen der Dateien, die dabei waren. */
  files: string[]
  answer: string
  cards: number[]
  error?: string
}

export interface KiState {
  exchanges: KiExchange[]
  cards: KiCard[]
  /** Was die letzte Frage gerade tut – `null`, wenn nichts läuft. */
  step: string | null
  draft: string
  files: KiAttachment[]
  /** Anteil am Monatslimit; `null`, solange er nicht bekannt ist. */
  percent: number | null
}

const EMPTY: KiState = {
  exchanges: [],
  cards: [],
  step: null,
  draft: '',
  files: [],
  percent: null,
}

let state = EMPTY
let changedAt = 0
const listeners = new Set<() => void>()
const resetters = new Set<() => void>()

export const getKiState = (): KiState => state

export function setKiState(patch: Partial<KiState>): void {
  state = { ...state, ...patch }
  changedAt = Date.now()
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useKiState(): KiState {
  return useSyncExternalStore(subscribe, getKiState)
}

/** Wird mitgeräumt, wenn das Gespräch endet – auch das liegt nur im Speicher. */
export function onKiReset(clear: () => void): void {
  resetters.add(clear)
}

/** Alles vergessen: neues Gespräch oder Abmelden. Der Verbrauch bleibt stehen. */
export function resetKi(): void {
  resetters.forEach((clear) => clear())
  setKiState({ ...EMPTY, percent: state.percent })
}

/** So lange nach dem letzten Handgriff hält ein Gespräch das Neuladen auf. */
const FRESH_MS = 30 * 60 * 1000

/**
 * Ginge beim Neuladen etwas verloren, das jemand noch braucht?
 *
 * Ein liegengebliebenes Gespräch hält neue Fassungen der App nicht für immer
 * auf – nach einer halben Stunde ohne Handgriff darf es gehen.
 */
export function kiInUse(): boolean {
  if (state.step !== null) return true
  const hasContent = state.exchanges.length > 0 || state.draft !== '' || state.files.length > 0
  return hasContent && Date.now() - changedAt < FRESH_MS
}

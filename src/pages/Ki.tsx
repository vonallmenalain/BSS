import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Paperclip } from 'lucide-react'
import { KiCards } from '@/components/ki/KiCards'
import { KiComposer } from '@/components/ki/KiComposer'
import { KiText } from '@/components/ki/KiText'
import { useAuth } from '@/contexts/AuthContext'
import { useData } from '@/contexts/DataContext'
import { useLocalStorage } from '@/hooks/useLocalStorage'
import { kiUsageLabel } from '@/lib/kiCosts'
import { resetKi, setKiState, useKiState, type KiExchange } from '@/lib/kiState'
import { KiError } from '@/lib/kiTypes'
import { fetchKiStatus } from '@/services/ki'
import { askQuestion } from '@/services/kiSession'
import type { KiWorld } from '@/services/kiWorld'

/**
 * Der KI Assistent: Fragen zu allem, was in der App steht, und Aufträge, die er
 * gleich selbst erledigt.
 *
 * Das Gespräch liegt nur im Arbeitsspeicher (siehe `lib/kiState`). Was er tut,
 * steht als Karte unter seiner Antwort; ob es dafür zuerst eine Bestätigung
 * braucht, bestimmt der Schalter «Direkt ausführen». Er ist das Einzige, was
 * sich das Gerät merkt.
 */
export function Ki() {
  const { profile } = useAuth()
  const { settings, users } = useData()
  const { exchanges, cards, step, percent } = useKiState()
  const [direct, setDirect] = useLocalStorage('bss:ki-direkt', false)
  const { problem, retry } = useStatus()
  const bottom = useFollow([exchanges, cards, step])

  const world = useMemo<KiWorld | null>(
    () => (profile ? { profile, settings, users } : null),
    [profile, settings, users],
  )
  if (!world) return null

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10.75rem-1px)] max-w-2xl flex-col lg:min-h-[calc(100dvh-6.75rem)] landscape-short:min-h-[calc(100dvh-7.75rem-1px)]">
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">KI Assistent</h1>
        <p className="flex min-h-6 items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {percent !== null && <span>{kiUsageLabel(percent)}</span>}
          {exchanges.length > 0 && step === null && (
            <button
              type="button"
              className="text-brand-700 dark:text-brand-300 ml-auto text-sm font-medium"
              onClick={resetKi}
            >
              Neues Gespräch
            </button>
          )}
        </p>
      </div>

      <div className="space-y-4 pb-4" aria-live="polite">
        {exchanges.map((exchange, index) => {
          const last = index === exchanges.length - 1
          return (
            <Exchange key={exchange.id} exchange={exchange}>
              {exchange.answer && <KiText text={exchange.answer} />}
              <KiCards
                cards={cards.filter((card) => exchange.cards.includes(card.nr))}
                world={world}
                locked={step !== null}
              />
              {exchange.error && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {exchange.error}
                </p>
              )}
              {last && step !== null && (
                <p
                  role="status"
                  className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400"
                >
                  <span className="bg-brand-500 size-2 shrink-0 animate-pulse rounded-full" />
                  {step} …
                </p>
              )}
            </Exchange>
          )
        })}
      </div>

      {/* Steht immer gleich über der unteren Leiste; der Verlauf läuft dahinter
          durch. Der negative Rand nimmt den Abstand zurück, den die Hülle jeder
          Seite unten lässt – sonst spränge der Kasten am Ende ein Stück hoch. */}
      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 mt-auto mb-[calc(-2.5rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-slate-50 from-80% to-transparent pt-4 pb-2 lg:bottom-0 lg:-mb-8 lg:pb-4 dark:from-slate-950 landscape-short:max-lg:bottom-[calc(2.25rem+env(safe-area-inset-bottom))] landscape-short:max-lg:mb-[calc(-1.75rem+env(safe-area-inset-bottom))]">
        {problem ? (
          <div className="card space-y-3 p-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">{problem.message}</p>
            {problem.reason !== 'access' && (
              <button type="button" className="btn-secondary" onClick={retry}>
                Nochmals versuchen
              </button>
            )}
          </div>
        ) : (
          <KiComposer
            direct={direct}
            onDirect={setDirect}
            onAsk={() => {
              bottom()
              void askQuestion(world, direct)
            }}
          />
        )}
      </div>
    </div>
  )
}

function Exchange({ exchange, children }: { exchange: KiExchange; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="bg-brand-600 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-[15px] text-white [overflow-wrap:anywhere]">
        {exchange.files.length > 0 && (
          <ul className="mb-1.5 space-y-1 text-sm opacity-90">
            {exchange.files.map((name, index) => (
              <li key={index} className="flex items-center gap-1.5">
                <Paperclip className="size-3.5 shrink-0" aria-hidden />
                {name}
              </li>
            ))}
          </ul>
        )}
        <p className="whitespace-pre-line">{exchange.question}</p>
      </div>
      <div className="card space-y-3 p-4">{children}</div>
    </section>
  )
}

/** Ist er eingerichtet, und wie viel vom Monat ist schon verbraucht? */
function useStatus() {
  const [problem, setProblem] = useState<KiError | null>(null)

  const load = useCallback(async () => {
    try {
      const { ready, percent } = await fetchKiStatus()
      setKiState({ percent: ready ? percent : null })
      setProblem(
        ready
          ? null
          : new KiError(
              'Der KI Assistent ist noch nicht eingerichtet: Bei Netlify fehlt «KI_ANTHROPIC_KEY» oder «FIREBASE_SERVICE_ACCOUNT».',
              'setup',
            ),
      )
    } catch (error) {
      setProblem(
        error instanceof KiError
          ? error
          : new KiError('Der KI Assistent ist nicht erreichbar.', 'later'),
      )
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return { problem, retry: () => void load() }
}

/**
 * Bleibt am Ende des Gesprächs, solange man dort ist. Wer nach oben geblättert
 * hat, um etwas nachzulesen, wird nicht weggerissen.
 */
function useFollow(changes: readonly unknown[]): () => void {
  const atEnd = useRef(true)
  const toEnd = useCallback(() => {
    atEnd.current = true
    window.scrollTo(0, document.documentElement.scrollHeight)
  }, [])

  useEffect(() => {
    const remember = () => {
      atEnd.current =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [])

  useLayoutEffect(() => {
    if (atEnd.current) toEnd()
    // Die Abhängigkeiten sind, was die Seite länger macht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toEnd, ...changes])

  return toEnd
}

import { auth } from '@/lib/firebase'
import { KI_MAX_BODY, KiError, type KiLine, type KiRequest, type KiStatus } from '@/lib/kiTypes'
import type { KiReply } from '@/lib/kiLoop'

/**
 * Der Draht zur Function des KI Assistenten (`netlify/functions/ki.mts`).
 *
 * Kein SDK und kein Schlüssel im Browser: Hier geht nur das Gespräch hinaus und
 * die Antwort kommt Zeile um Zeile herein.
 */

const ADDRESS = '/api/ki'

const UNREACHABLE = 'Der KI Assistent ist nicht erreichbar. Bist du online?'

async function call(init: RequestInit = {}): Promise<Response> {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new KiError('Bitte neu anmelden.', 'access')
  return fetch(ADDRESS, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
}

/** Aus einer Antwort, die keine ist, einen lesbaren Fehler machen. */
async function errorOf(response: Response): Promise<KiError> {
  try {
    const line = (await response.json()) as Partial<Extract<KiLine, { type: 'error' }>>
    if (line.reason && line.message) return new KiError(line.message, line.reason)
  } catch {
    // Kein JSON: eine Fehlerseite von unterwegs, oder die App läuft ohne Functions.
  }
  return new KiError(UNREACHABLE, 'later')
}

export async function fetchKiStatus(): Promise<KiStatus> {
  let response: Response
  try {
    response = await call()
  } catch (error) {
    throw error instanceof KiError ? error : new KiError(UNREACHABLE, 'later')
  }
  const isJson = response.headers.get('content-type')?.includes('application/json')
  if (!response.ok || !isJson) throw await errorOf(response)
  return (await response.json()) as KiStatus
}

/** Eine Runde. Der Text kommt laufend, das Ergebnis am Schluss. */
export async function askKi(
  request: KiRequest,
  {
    signal,
    onText,
    onPercent,
  }: { signal: AbortSignal; onText: (text: string) => void; onPercent: (percent: number) => void },
): Promise<KiReply> {
  const body = JSON.stringify(request)
  if (new Blob([body]).size > KI_MAX_BODY) {
    throw new KiError('Das Gespräch ist zu lang geworden. Bitte ein neues beginnen.', 'long')
  }

  try {
    const response = await call({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal,
    })
    if (!response.ok || !response.body) throw await errorOf(response)

    for await (const line of linesOf(response.body)) {
      if (line.type === 'text') {
        onText(line.text)
        continue
      }
      if (line.percent !== undefined) onPercent(line.percent)
      if (line.type === 'done') return line
      // Die Meldung des Anbieters steht nur hier und nicht im Protokoll der Function.
      if (line.detail) console.error('[ki]', line.detail)
      throw new KiError(line.message, line.reason)
    }
  } catch (error) {
    if (error instanceof KiError) throw error
    if (signal.aborted) throw new KiError('Angehalten.', 'aborted')
    throw new KiError(UNREACHABLE, 'later')
  }
  throw new KiError('Die Verbindung brach ab. Bitte nochmals versuchen.', 'later')
}

async function* linesOf(body: ReadableStream<Uint8Array>): AsyncGenerator<KiLine> {
  const reader = body
    .pipeThrough(new TextDecoderStream() as never)
    .getReader() as ReadableStreamDefaultReader<string>
  let rest = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (rest + value).split('\n')
      rest = lines.pop() ?? ''
      // Leere Zeilen halten nur die Leitung offen.
      for (const line of lines) if (line.trim()) yield JSON.parse(line) as KiLine
    }
    if (rest.trim()) yield JSON.parse(rest) as KiLine
  } finally {
    void reader.cancel().catch(() => {})
  }
}

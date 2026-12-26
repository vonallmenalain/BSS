import { Buffer } from 'node:buffer'
import { createSign } from 'node:crypto'
import process from 'node:process'
import Anthropic, { APIError } from '@anthropic-ai/sdk'
import type { BetaContentBlock } from '@anthropic-ai/sdk/resources/beta/messages'
import {
  KI_DEFAULT_LIMIT_USD,
  KI_FALLBACK_MODEL,
  KI_MODEL,
  kiCost,
  kiCostAborted,
  kiMonth,
  kiPercent,
  type KiUsage,
} from '../../src/lib/kiCosts.ts'
import { KI_PROMPT } from '../../src/lib/kiPrompt.ts'
import { readKiRequest } from '../../src/lib/kiRequest.ts'
import { KI_TOOLS } from '../../src/lib/kiTools.ts'
import {
  KI_MAX_BODY,
  KiError,
  type KiErrorReason,
  type KiLine,
  type KiRequest,
  type KiStatus,
} from '../../src/lib/kiTypes.ts'
import { FULL_ACCESS_ROLES, type Role } from '../../src/lib/types.ts'

/**
 * Reicht eine Runde des KI Assistenten an Anthropic weiter – und vergisst sie.
 *
 * Erreichbar unter `/api/ki` (siehe `netlify.toml`): `GET` sagt, ob der
 * Assistent eingerichtet ist und wie viel des Monatslimits verbraucht ist,
 * `POST` beantwortet eine Runde.
 *
 * ## Was hier nicht geschieht
 *
 * In den Fragen stehen Namen von Mitgliedern. Deshalb wird **nichts davon
 * aufbewahrt und nichts davon protokolliert**: kein Gespräch in Firestore, kein
 * Text in `console`, auch nicht im Fehlerfall – dort stehen nur Status und Art
 * des Fehlers. Das Gespräch selbst lebt im Arbeitsspeicher des Browsers, der
 * jede Runde vollständig mitschickt (siehe `src/lib/kiTypes.ts`). Festgehalten
 * wird genau eine Zahl: was der laufende Monat gekostet hat
 * (`aiUsage/2026-12`), damit die App den Verbrauch zeigen und rechtzeitig
 * bremsen kann. Dafür braucht es keine Zeile in `firestore.rules`: Was dort
 * nicht genannt ist, bleibt für jeden Browser gesperrt.
 *
 * ## Wer darf
 *
 * Nur Konten mit Vollzugriff. Der Browser schickt sein Firebase-ID-Token mit,
 * und die Function liest damit das Profil dieses Kontos: Firestore prüft dabei
 * Unterschrift, Ablauf und Projekt des Tokens selbst, und die Zugriffsregeln
 * geben nur das eigene Profil heraus. Das erspart eine eigene Prüfung mit
 * Googles Zertifikaten.
 *
 * ## Der Schlüssel
 *
 * `KI_ANTHROPIC_KEY` und bewusst nicht `ANTHROPIC_API_KEY`: Diesen Namen (samt
 * `ANTHROPIC_BASE_URL`) belegt Netlify von sich aus mit seinem eigenen «AI
 * Gateway», wenn nichts anderes gesetzt ist. Die Fragen liefen dann über
 * Netlify statt über den Arbeitsbereich der Gemeinde. Darum sind hier Schlüssel
 * und Adresse beide ausdrücklich angegeben.
 *
 * ## Die 60 Sekunden
 *
 * So lange lebt eine Function höchstens. Eine Antwort, die länger dauert, wird
 * kurz vorher abgeschnitten und mit dem Vermerk `cut` zurückgegeben; der
 * Browser bittet dann darum, dort weiterzumachen (siehe `src/lib/kiLoop.ts`).
 */

/** Sicher unter den 60 Sekunden, mit Zeit zum Verbuchen. */
const DEADLINE_MS = 52_000
/** So oft geht ein Lebenszeichen durch die Leitung, während das Modell nachdenkt. */
const PULSE_MS = 5_000
const MAX_OUTPUT = 8_000

const FIRESTORE = 'https://firestore.googleapis.com/v1'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/datastore'

/** Beim Entwickeln gegen den Firestore-Emulator – siehe `ap-ics.mts`. */
const EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST

/**
 * Wohin die Fragen gehen. Eine andere Adresse gilt nur zusammen mit dem
 * Emulator, für den Versuch mit einem nachgestellten Anbieter – in der
 * Produktion kann keine Umgebungsvariable die Gespräche umleiten.
 */
const PROVIDER = (EMULATOR_HOST && process.env.KI_ANTHROPIC_URL) || 'https://api.anthropic.com'

/* ------------------------------------------------------------------ */
/* Firestore                                                           */
/* ------------------------------------------------------------------ */

interface ServiceAccount {
  client_email: string
  private_key: string
  project_id: string
}

/** Der Schlüssel aus der Umgebung, als JSON oder Base64 – siehe `ap-ics.mts`. */
function serviceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT ist nicht gesetzt.')

  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  const parsed = JSON.parse(text) as ServiceAccount
  if (!parsed.client_email || !parsed.private_key || !parsed.project_id) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT ist unvollständig.')
  }
  parsed.private_key = parsed.private_key.replace(/\\n/g, '\n')
  return parsed
}

/** Das Zugriffstoken, über Aufrufe hinweg behalten – siehe `ap-ics.mts`. */
let cached: { token: string; expiresAt: number } | null = null

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token

  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: account.client_email,
    scope: SCOPE,
    aud: TOKEN_ENDPOINT,
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(account.private_key)
    .toString('base64url')

  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  })
  if (!response.ok) {
    throw new Error(`Anmeldung beim Dienstkonto scheiterte (${response.status}).`)
  }
  const body = (await response.json()) as { access_token: string; expires_in: number }
  cached = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 }
  return body.access_token
}

function projectId(): string {
  const id = EMULATOR_HOST ? process.env.VITE_FIREBASE_PROJECT_ID : serviceAccount().project_id
  if (!id) throw new Error('VITE_FIREBASE_PROJECT_ID fehlt für den Emulator.')
  return id
}

/** Der Name der Datenbank, wie ihn die REST-Schnittstelle überall verlangt. */
const database = () => `projects/${projectId()}/databases/(default)`

async function firestore(path: string, bearer: string, init?: RequestInit): Promise<Response> {
  const base = EMULATOR_HOST ? `http://${EMULATOR_HOST}/v1` : FIRESTORE
  return fetch(`${base}/${database()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
  })
}

/** Als Dienstkonto, an den Zugriffsregeln vorbei – nur für die Verbrauchszahl. */
async function asService(path: string, init?: RequestInit): Promise<Response> {
  const bearer = EMULATOR_HOST ? 'owner' : await accessToken(serviceAccount())
  return firestore(path, bearer, init)
}

/* ------------------------------------------------------------------ */
/* Zugang                                                              */
/* ------------------------------------------------------------------ */

/** Für wen das Token ausgestellt ist. Ob es echt ist, sagt erst Firestore. */
function uidOf(token: string): string | null {
  try {
    const payload = Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')
    const { sub } = JSON.parse(payload) as { sub?: unknown }
    return typeof sub === 'string' && /^[\w-]{1,128}$/.test(sub) ? sub : null
  } catch {
    return null
  }
}

async function requireAccess(request: Request): Promise<void> {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
  const uid = token ? uidOf(token) : null
  if (!token || !uid) throw new KiError('Bitte neu anmelden.', 'access')

  const response = await firestore(`/documents/users/${uid}`, token)
  if (response.status === 401) throw new KiError('Bitte neu anmelden.', 'access')
  if (response.status === 403 || response.status === 404) throw noAccess()
  if (!response.ok) throw new Error(`Profil nicht lesbar (${response.status}).`)

  const { fields } = (await response.json()) as {
    fields?: { active?: { booleanValue?: boolean }; role?: { stringValue?: string } }
  }
  const role = fields?.role?.stringValue as Role | undefined
  if (fields?.active?.booleanValue !== true || !role || !FULL_ACCESS_ROLES.includes(role)) {
    throw noAccess()
  }
}

const noAccess = () =>
  new KiError('Der KI Assistent steht nur Konten mit Vollzugriff offen.', 'access')

/* ------------------------------------------------------------------ */
/* Verbrauch                                                           */
/* ------------------------------------------------------------------ */

function limitUsd(): number {
  const value = Number(process.env.KI_LIMIT_USD)
  return Number.isFinite(value) && value > 0 ? value : KI_DEFAULT_LIMIT_USD
}

/** Was der laufende Monat bisher gekostet hat, in Mikro-Dollar. */
async function spent(): Promise<number> {
  const response = await asService(`/documents/aiUsage/${kiMonth(new Date())}`)
  if (response.status === 404) return 0
  if (!response.ok) throw new Error(`Verbrauch nicht lesbar (${response.status}).`)
  const { fields } = (await response.json()) as {
    fields?: { microDollars?: { integerValue?: string } }
  }
  return Number(fields?.microDollars?.integerValue ?? 0)
}

/** Zählt dazu. `increment`, damit zwei gleichzeitige Fragen sich nicht überschreiben. */
async function book(microDollars: number): Promise<void> {
  if (microDollars <= 0) return
  const response = await asService('/documents:commit', {
    method: 'POST',
    body: JSON.stringify({
      writes: [
        {
          update: { name: `${database()}/documents/aiUsage/${kiMonth(new Date())}`, fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [
            { fieldPath: 'microDollars', increment: { integerValue: String(microDollars) } },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
    }),
  })
  if (!response.ok) throw new Error(`Verbrauch nicht verbucht (${response.status}).`)
}

/* ------------------------------------------------------------------ */
/* Der Anbieter                                                        */
/* ------------------------------------------------------------------ */

function client(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, authToken: null, baseURL: PROVIDER, maxRetries: 1 })
}

/** Was eine Runde ergeben hat, noch ohne die Prozentzahl. */
type Outcome =
  | Omit<Extract<KiLine, { type: 'done' }>, 'percent'>
  | Omit<Extract<KiLine, { type: 'error' }>, 'percent'>

async function ask(
  apiKey: string,
  { messages, brief, last }: KiRequest,
  startedAt: number,
  aborted: AbortSignal,
  onText: (text: string) => void,
): Promise<{ outcome: Outcome; cost: number }> {
  const timeout = AbortSignal.timeout(Math.max(1000, DEADLINE_MS - (Date.now() - startedAt)))
  const askedAt = Date.now()
  let text = ''
  let usage: KiUsage | null = null

  try {
    const stream = client(apiKey).beta.messages.stream(
      {
        model: KI_MODEL,
        max_tokens: MAX_OUTPUT,
        betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01'],
        // Ausdrücklich genannt und nicht 'default': So springt nie ein Modell
        // ein, das eine Aufbewahrung der Gespräche verlangt (siehe `kiCosts`).
        fallbacks: [{ model: KI_FALLBACK_MODEL }],
        // Passt ein früherer Gedanke nicht mehr zum Gespräch – etwa nach einer
        // neuen Fassung der App –, fällt er weg, statt die Frage abzulehnen.
        thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
        output_config: { effort: brief ? 'low' : 'medium' },
        cache_control: { type: 'ephemeral' },
        system: [{ type: 'text', text: KI_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools: KI_TOOLS.map(({ name, description, input }) => ({
          name,
          description,
          input_schema: { ...input },
          eager_input_streaming: true,
        })),
        ...(last ? { tool_choice: { type: 'none' as const } } : {}),
        messages,
      },
      { signal: AbortSignal.any([aborted, timeout]) },
    )
    stream.on('streamEvent', (_event, snapshot) => {
      usage = snapshot.usage
    })
    stream.on('text', (delta) => {
      text += delta
      onText(delta)
    })

    const message = await stream.finalMessage()
    const cost = kiCost(message.usage)
    return { outcome: judge(message.stop_reason, tidy(message.content), text), cost }
  } catch (error) {
    const cost = usage ? kiCostAborted(usage, (Date.now() - askedAt) / 1000, MAX_OUTPUT) : 0
    if (aborted.aborted) return { outcome: failure('aborted', 'Abgebrochen.'), cost }
    if (timeout.aborted) return { outcome: cut(text), cost }
    return { outcome: explain(error), cost }
  }
}

function judge(stop: string | null, content: BetaContentBlock[], text: string): Outcome {
  switch (stop) {
    case 'tool_use':
      return { type: 'done', stop, content }
    case 'end_turn':
    case 'stop_sequence':
      return {
        type: 'done',
        stop: 'end_turn',
        content: content.filter((block) => block.type !== 'tool_use'),
      }
    case 'max_tokens':
      return cut(text)
    case 'refusal':
      return { type: 'done', stop, content: [] }
    case 'model_context_window_exceeded':
      return tooLong()
    default:
      // «schema_enforcement_failed», «server_timeout» und was noch kommt:
      // angefangen und nicht fertig geworden. Ein zweiter Versuch genügt meist.
      return failure('later', 'Die Antwort brach ab. Bitte nochmals versuchen.')
  }
}

/** Abgeschnitten: Nur der Text zählt, ein halber Aufruf eines Werkzeugs nicht. */
function cut(text: string): Outcome {
  return {
    type: 'done',
    stop: 'cut',
    content: text.trim() ? [{ type: 'text', text, citations: null }] : [],
  }
}

/** Angefangenes eines Modells, das vom Ersatzmodell abgelöst wurde, geht nicht zurück. */
function tidy(content: readonly BetaContentBlock[]): BetaContentBlock[] {
  const started = ['thinking', 'redacted_thinking', 'connector_text', 'tool_use']
  const change = content.findLastIndex((block) => block.type === 'fallback')
  return content.filter((block, index) => index >= change || !started.includes(block.type))
}

function failure(reason: KiErrorReason, message: string, detail?: string): Outcome {
  return { type: 'error', reason, message, ...(detail ? { detail } : {}) }
}

const tooLong = () =>
  failure('long', 'Das Gespräch ist zu lang geworden. Bitte ein neues beginnen.')

/** Aus einem Fehler des Anbieters einen Satz machen, mit dem sich etwas anfangen lässt. */
function explain(error: unknown): Outcome {
  if (!(error instanceof APIError)) {
    console.error('[ki] Anfrage gescheitert:', error instanceof Error ? error.name : 'unbekannt')
    return failure('later', LATER)
  }
  // Nur Status und Art. Die Meldung selbst kann ein Stück der Anfrage enthalten.
  console.error('[ki] Anbieter:', error.status, error.type, error.requestID)

  const { status, message } = error
  if (/spend_limit_reached|specified (workspace )?API usage limits/i.test(message)) {
    return failure('limit', 'Das Monatslimit beim Anbieter ist erreicht.', message)
  }
  if (status === 401 || status === 403) {
    return failure('provider', 'Der Schlüssel des KI Assistenten ist ungültig.', message)
  }
  if (status === 402 || /credit balance is too low/i.test(message)) {
    return failure('provider', 'Das Guthaben beim Anbieter ist aufgebraucht.', message)
  }
  if (status === 404) {
    return failure(
      'provider',
      'Der Schlüssel darf das Modell des Assistenten nicht nutzen.',
      message,
    )
  }
  if (status === 413 || /prompt is too long/i.test(message)) return tooLong()
  if (status === 400 && /\b(pdf|image|document)\b/i.test(message)) {
    return failure(
      'file',
      'Eine angehängte Datei lässt sich nicht lesen. Versuche es mit einem Bildschirmfoto davon.',
      message,
    )
  }
  return failure('later', LATER, message)
}

const LATER =
  'Der KI Assistent ist gerade nicht erreichbar oder überlastet. Bitte in einem Moment nochmals versuchen.'

/* ------------------------------------------------------------------ */
/* Die Adresse                                                         */
/* ------------------------------------------------------------------ */

const HEADERS = {
  // Eine Antwort gehört genau einer Person und keinem Zwischenspeicher.
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
}

function json(status: number, body: KiLine | KiStatus): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

const STATUS_OF: Partial<Record<KiErrorReason, number>> = {
  access: 403,
  limit: 402,
  long: 413,
  setup: 503,
}

function refuse(error: unknown): Response {
  if (error instanceof KiError) {
    return json(STATUS_OF[error.reason] ?? 400, {
      type: 'error',
      reason: error.reason,
      message: error.message,
    })
  }
  // Eigene Fehler dieser Datei: Sie nennen Einstellungen und Status, nie Inhalte.
  console.error('[ki]', error instanceof Error ? error.message : 'unbekannter Fehler')
  return json(503, { type: 'error', reason: 'later', message: LATER })
}

function isConfigured(): boolean {
  return Boolean(
    process.env.KI_ANTHROPIC_KEY && (EMULATOR_HOST || process.env.FIREBASE_SERVICE_ACCOUNT),
  )
}

export default async function handler(
  request: Request,
  context?: { waitUntil?: (promise: Promise<unknown>) => void },
): Promise<Response> {
  const startedAt = Date.now()
  try {
    if (request.method !== 'GET' && request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, POST' } })
    }
    if (!isConfigured()) {
      if (request.method === 'GET') return json(200, { ready: false, percent: 0 })
      throw new KiError('Der KI Assistent ist noch nicht eingerichtet.', 'setup')
    }

    const [used] = await Promise.all([spent(), requireAccess(request)])
    if (request.method === 'GET') {
      return json(200, { ready: true, percent: kiPercent(used, limitUsd()) })
    }
    if (used >= limitUsd() * 1e6) {
      throw new KiError('Das Monatslimit ist erreicht. Im nächsten Monat geht es weiter.', 'limit')
    }

    const body = await request.text()
    if (Buffer.byteLength(body) > KI_MAX_BODY) {
      throw new KiError('Das Gespräch ist zu lang geworden. Bitte ein neues beginnen.', 'long')
    }
    const question = readKiRequest(parse(body))
    if (!question) throw new KiError('Diese Anfrage ist ungültig.', 'later')

    return answer(question, used, startedAt, request.signal, context?.waitUntil?.bind(context))
  } catch (error) {
    return refuse(error)
  }
}

function parse(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

/** Die Antwort als Strom: Text, sobald er entsteht, und am Schluss das Ergebnis. */
function answer(
  question: KiRequest,
  used: number,
  startedAt: number,
  signal: AbortSignal,
  waitUntil?: (promise: Promise<unknown>) => void,
): Response {
  const encoder = new TextEncoder()
  const gone = new AbortController()

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = (chunk: string) => {
        if (gone.signal.aborted) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          // Niemand hört mehr zu.
          gone.abort()
        }
      }
      const send = (line: KiLine) => push(`${JSON.stringify(line)}\n`)
      const pulse = setInterval(() => push('\n'), PULSE_MS)

      const run = async () => {
        const { outcome, cost } = await ask(
          process.env.KI_ANTHROPIC_KEY ?? '',
          question,
          startedAt,
          AbortSignal.any([signal, gone.signal]),
          (text) => send({ type: 'text', text }),
        )
        // Zuerst verbuchen: Ist der Strom geschlossen, friert die Function ein.
        await book(cost).catch((error: unknown) => {
          console.error('[ki]', error instanceof Error ? error.message : 'Verbuchen gescheitert')
        })
        send({ ...outcome, percent: kiPercent(used + cost, limitUsd()) })
      }

      const finished = run()
        .catch(() => send({ type: 'error', reason: 'later', message: LATER }))
        .finally(() => {
          clearInterval(pulse)
          try {
            controller.close()
          } catch {
            // Schon geschlossen, weil die Gegenseite weg ist.
          }
        })
      // Bricht jemand ab, soll das Verbuchen trotzdem noch durchkommen.
      waitUntil?.(finished)
    },
    cancel() {
      gone.abort()
    },
  })

  return new Response(stream, {
    status: 200,
    headers: { ...HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8' },
  })
}

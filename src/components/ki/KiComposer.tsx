import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { ArrowUp, Mic, Paperclip, Square, X } from 'lucide-react'
import { canDictate, dictate, type Dictation } from '@/lib/kiSpeech'
import { getKiState, setKiState, useKiState } from '@/lib/kiState'
import { KI_MAX_FILES, KI_MAX_QUESTION, KiError } from '@/lib/kiTypes'
import { cn } from '@/lib/utils'
import { attachFile, KI_ACCEPT } from '@/services/kiFiles'
import { attachedSize, stopKi } from '@/services/kiSession'

const ROUND =
  'grid size-11 shrink-0 place-items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40'
const QUIET = 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'

/**
 * Das Eingabefeld am unteren Rand: Text, Dateien, Diktat und der Schalter
 * «Direkt ausführen».
 */
export function KiComposer({
  direct,
  onDirect,
  onAsk,
}: {
  direct: boolean
  onDirect: (direct: boolean) => void
  onAsk: () => void
}) {
  const { draft, files, step } = useKiState()
  const running = step !== null
  const attach = useAttach(running)
  const speech = useSpeech()
  const field = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)

  // Das Feld wächst mit dem Text, bis die CSS-Höhe es begrenzt.
  useLayoutEffect(() => {
    const element = field.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [draft])

  const ready = (draft.trim() !== '' || files.length > 0) && attach.loading.length === 0
  const message = attach.message || speech.message

  const send = (event?: FormEvent) => {
    event?.preventDefault()
    if (running) return stopKi()
    if (!ready) return
    speech.stop()
    onAsk()
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    // isComposing: Enter bestätigt gerade ein Wort der Bildschirmtastatur.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!running) send()
  }

  const handlePaste = (event: ClipboardEvent) => {
    const pasted = [...event.clipboardData.files]
    if (pasted.length === 0) return
    event.preventDefault()
    attach.add(pasted)
  }

  return (
    <form
      onSubmit={send}
      className="focus-within:border-brand-500 focus-within:ring-brand-500/30 rounded-2xl border border-slate-300 bg-white p-1.5 shadow-sm focus-within:ring-2 dark:border-slate-700 dark:bg-slate-900"
    >
      {message && (
        <p role="status" className="px-2.5 pt-1.5 text-sm text-slate-600 dark:text-slate-400">
          {message}
        </p>
      )}

      {(files.length > 0 || attach.loading.length > 0) && (
        <ul
          className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto px-1 pt-1"
          aria-label="Dateien zur Frage"
        >
          {files.map((file) => (
            <li
              key={file.id}
              className="flex max-w-full items-center rounded-xl bg-slate-100 pl-3 text-sm dark:bg-slate-800"
            >
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                className="grid size-10 shrink-0 place-items-center text-slate-500"
                aria-label={`«${file.name}» entfernen`}
                onClick={() =>
                  setKiState({ files: getKiState().files.filter(({ id }) => id !== file.id) })
                }
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
          {attach.loading.map(({ key, name }) => (
            <li
              key={key}
              className="flex min-h-10 max-w-full animate-pulse items-center rounded-xl bg-slate-100 px-3 text-sm text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            >
              <span className="truncate">{name} …</span>
            </li>
          ))}
        </ul>
      )}

      <textarea
        ref={field}
        value={draft}
        onChange={(event) => {
          // Wer tippt, verbessert den erkannten Text: Das Diktat darf ihn nicht mehr überschreiben.
          speech.stop()
          setKiState({ draft: event.target.value })
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        rows={1}
        maxLength={KI_MAX_QUESTION}
        enterKeyHint="send"
        autoComplete="off"
        placeholder="Frage oder Auftrag"
        aria-label="Frage oder Auftrag"
        className="block max-h-[35dvh] w-full resize-none overflow-y-auto bg-transparent px-2.5 py-2 text-base outline-none placeholder:text-slate-400"
      />

      <div className="flex items-center">
        <input
          ref={picker}
          type="file"
          multiple
          accept={KI_ACCEPT}
          className="hidden"
          onChange={(event) => {
            attach.add([...(event.target.files ?? [])])
            // Sonst meldet dieselbe Datei beim zweiten Mal keine Änderung.
            event.target.value = ''
          }}
        />
        <button
          type="button"
          className={cn(ROUND, QUIET)}
          disabled={running}
          aria-label="Datei anhängen"
          onClick={() => picker.current?.click()}
        >
          <Paperclip className="size-5" aria-hidden />
        </button>
        {canDictate && (
          <button
            type="button"
            className={cn(ROUND, speech.active ? 'animate-pulse bg-red-600 text-white' : QUIET)}
            disabled={running}
            aria-label="Diktieren"
            aria-pressed={speech.active}
            onClick={speech.toggle}
          >
            <Mic className="size-5" aria-hidden />
          </button>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={direct}
          className="ml-auto flex min-h-11 items-center gap-2 rounded-full px-1 text-right sm:px-2 text-sm leading-tight font-medium text-slate-600 dark:text-slate-300"
          onClick={() => onDirect(!direct)}
        >
          Direkt ausführen
          <span
            className={cn(
              'flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition',
              direct ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600',
            )}
            aria-hidden
          >
            <span
              className={cn(
                'size-5 rounded-full bg-white shadow transition',
                direct && 'translate-x-4',
              )}
            />
          </span>
        </button>

        <button
          type="submit"
          className={cn(ROUND, 'bg-brand-600 hover:bg-brand-700 ml-1 text-white')}
          disabled={!running && !ready}
          aria-label={running ? 'Anhalten' : 'Senden'}
        >
          {running ? (
            <Square className="size-4 fill-current" aria-hidden />
          ) : (
            <ArrowUp className="size-5" aria-hidden />
          )}
        </button>
      </div>
    </form>
  )
}

/** Dateien annehmen – gewählt, eingefügt oder auf die Seite gezogen. */
function useAttach(locked: boolean) {
  const [loading, setLoading] = useState<{ key: number; name: string }[]>([])
  const [message, setMessage] = useState('')
  const next = useRef(0)
  const waiting = loading.length

  const add = useCallback(
    (picked: File[]) => {
      if (locked || picked.length === 0) return
      const room = Math.max(0, KI_MAX_FILES - getKiState().files.length - waiting)
      const taken = picked.slice(0, room).map((file) => ({ key: ++next.current, file }))
      setMessage(picked.length > room ? `Höchstens ${KI_MAX_FILES} Dateien auf einmal.` : '')
      setLoading((before) => [
        ...before,
        ...taken.map(({ key, file }) => ({ key, name: file.name })),
      ])

      // Eine nach der anderen: Mehrere grosse Fotos zugleich sind für ein Telefon zu viel.
      void (async () => {
        for (const { key, file } of taken) {
          try {
            const attachment = await attachFile(file, attachedSize)
            setKiState({ files: [...getKiState().files, attachment] })
          } catch (error) {
            setMessage(
              error instanceof KiError ? error.message : `«${file.name}» lässt sich nicht lesen.`,
            )
          }
          setLoading((before) => before.filter((entry) => entry.key !== key))
        }
      })()
    },
    [locked, waiting],
  )

  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false
    const handleOver = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const handleDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      add([...(event.dataTransfer?.files ?? [])])
    }
    window.addEventListener('dragover', handleOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [add])

  return { loading, message, add }
}

function useSpeech() {
  const current = useRef<Dictation | null>(null)
  const [active, setActive] = useState(false)
  const [message, setMessage] = useState('')

  const stop = useCallback(() => current.current?.stop(), [])

  const toggle = () => {
    if (current.current) return stop()
    const before = getKiState().draft.trim()
    setActive(true)
    setMessage('Hört zu … Zum Beenden nochmals auf das Mikrofon tippen.')
    current.current = dictate({
      onText: (text) =>
        setKiState({
          draft: [before, text].filter(Boolean).join(' ').slice(0, KI_MAX_QUESTION),
        }),
      onEnd: (reason) => {
        current.current = null
        setActive(false)
        setMessage(reason)
      },
    })
  }

  // Im Hintergrund hört die App nicht weiter mit.
  useEffect(() => {
    const handleChange = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', handleChange)
    return () => {
      document.removeEventListener('visibilitychange', handleChange)
      stop()
    }
  }, [stop])

  return { active, message, toggle, stop }
}

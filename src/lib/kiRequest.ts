import type { KiMessage, KiRequest } from './kiTypes.ts'

/**
 * Prüft, was der Browser der Function schickt, bevor es an den Anbieter geht.
 *
 * Durch darf nur, was die App selbst baut: Text, Bilder und PDF als Inhalt,
 * dazu die Blöcke, die das Modell geschrieben hat und unverändert zurückgehen
 * müssen. Kein Verweis auf eine Adresse oder eine Datei beim Anbieter – sonst
 * liesse sich über den Schlüssel der Gemeinde etwas anderes abrufen als dieses
 * Gespräch.
 */

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/** Mehr Nachrichten hat kein Gespräch, das noch in ein Fenster passt. */
const MAX_MESSAGES = 400

type Fields = Record<string, unknown>

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isText = (value: unknown): value is string => typeof value === 'string'

function sourceOk(source: unknown, mediaTypes: readonly string[]): boolean {
  return (
    isObject(source) &&
    source.type === 'base64' &&
    isText(source.data) &&
    isText(source.media_type) &&
    mediaTypes.includes(source.media_type)
  )
}

function blockOk(role: 'user' | 'assistant', block: unknown): boolean {
  if (!isObject(block)) return false
  if (block.type === 'text') return isText(block.text)
  if (role === 'user') {
    switch (block.type) {
      case 'image':
        return sourceOk(block.source, IMAGE_TYPES)
      case 'document':
        return sourceOk(block.source, ['application/pdf'])
      case 'tool_result':
        return isText(block.tool_use_id) && isText(block.content)
      default:
        return false
    }
  }
  switch (block.type) {
    case 'tool_use':
      return isText(block.id) && isText(block.name) && isObject(block.input)
    case 'thinking':
    case 'redacted_thinking':
    case 'fallback':
      return true
    default:
      return false
  }
}

function messageOk(value: unknown): value is KiMessage {
  if (!isObject(value)) return false
  const { role, content } = value
  if (role !== 'user' && role !== 'assistant') return false
  return Array.isArray(content) && content.length > 0 && content.every((b) => blockOk(role, b))
}

/** Die Anfrage, oder `null`, wenn sie nicht von dieser App stammen kann. */
export function readKiRequest(value: unknown): KiRequest | null {
  if (!isObject(value) || !Array.isArray(value.messages)) return null
  const messages: unknown[] = value.messages
  if (messages.length === 0 || messages.length > MAX_MESSAGES) return null
  if (!messages.every(messageOk)) return null
  const checked = messages as KiMessage[]
  if (checked[0].role !== 'user' || checked.at(-1)?.role !== 'user') return null
  return { messages: checked, brief: value.brief === true, last: value.last === true }
}

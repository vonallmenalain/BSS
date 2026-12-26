import { parseDocxBlocks, readDocxXml } from '@/lib/docx'
import { imagesForKi } from '@/lib/kiImages'
import type { KiAttachment } from '@/lib/kiState'
import { KI_MAX_ATTACHED, KiError, type KiBlock } from '@/lib/kiTypes'
import { uid } from '@/lib/utils'

/**
 * Dateien für eine Frage vorbereiten.
 *
 * Hochgeladen wird nichts: Eine Datei wird hier gelesen, geht mit der Frage an
 * den Anbieter und bleibt nur im offenen Gespräch.
 */

/** Was die Auswahl anbietet. HEIC kommt vom iPhone und wird dort von selbst umgewandelt. */
export const KI_ACCEPT =
  'image/*,application/pdf,.pdf,.docx,.txt,.md,.csv,text/plain,text/markdown,text/csv'

/** Mehr Text aus einer Datei liest niemand mehr in einer Antwort nach. */
const MAX_TEXT = 200_000

const TOO_LARGE =
  'Alle Dateien eines Gesprächs dürfen zusammen höchstens 3 MB haben. Mit «Neues Gespräch» ist wieder Platz.'

/** `used` ist, was die übrigen Dateien des Gesprächs schon belegen. */
export async function attachFile(file: File, used: () => number): Promise<KiAttachment> {
  const name = file.name || 'Datei'
  const blocks = await readFile(file, name)
  const size = blocks.reduce((sum, block) => sum + sizeOf(block), 0)
  if (used() + size > KI_MAX_ATTACHED) {
    throw new KiError(`«${name}» ist zu gross. ${TOO_LARGE}`, 'file')
  }
  return { id: uid(), name, blocks, size }
}

/** Was ein Block gegen die Grenze zählt: der Inhalt einer Datei, nicht der getippte Text. */
export function sizeOf(block: KiBlock | undefined): number {
  if (block?.type !== 'image' && block?.type !== 'document') return 0
  return block.source.type === 'base64' ? block.source.data.length : 0
}

async function readFile(file: File, name: string): Promise<KiBlock[]> {
  const ending = name.toLowerCase().split('.').at(-1) ?? ''
  try {
    if (file.type.startsWith('image/') || ['heic', 'heif'].includes(ending)) {
      const blobs = await imagesForKi(file)
      return await Promise.all(
        blobs.map(async (blob): Promise<KiBlock> => ({
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: await toBase64(blob) },
        })),
      )
    }
    if (file.type === 'application/pdf' || ending === 'pdf') {
      return [
        {
          type: 'document',
          source: { type: 'base64', media_type: 'application/pdf', data: await toBase64(file) },
        },
      ]
    }
    const text =
      ending === 'docx' ? await readDocx(file) : isText(file, ending) ? await file.text() : null
    if (text === null) {
      throw new KiError(`«${name}» geht nicht. Möglich sind Bilder, PDF, Word und Text.`, 'file')
    }
    if (!text.trim()) throw new KiError(`In «${name}» steht kein Text.`, 'file')
    if (text.length > MAX_TEXT) throw new KiError(`«${name}» ist zu lang.`, 'file')
    return [{ type: 'text', text }]
  } catch (error) {
    if (error instanceof KiError) throw error
    console.error('[ki]', error)
    throw new KiError(`«${name}» lässt sich nicht lesen.`, 'file')
  }
}

const isText = (file: File, ending: string): boolean =>
  file.type.startsWith('text/') || ['txt', 'md', 'csv'].includes(ending)

async function readDocx(file: File): Promise<string> {
  const blocks = parseDocxBlocks(await readDocxXml(await file.arrayBuffer()))
  return blocks
    .map((block) =>
      block.type === 'paragraph'
        ? block.text
        : block.rows
            .map((row) => row.map((cell) => cell.replace(/\n/g, ' ')).join(' | '))
            .join('\n'),
    )
    .join('\n\n')
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // «data:…;base64,XXXX» – gebraucht wird nur, was hinter dem Komma steht.
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(reader.error ?? new Error('Datei nicht lesbar'))
    reader.readAsDataURL(blob)
  })
}

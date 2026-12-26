/**
 * Liest die Antworten des KI Assistenten: ein kleiner Teil von Markdown.
 *
 * Heraus kommen Bausteine und kein HTML – gezeichnet werden sie von
 * `components/ki/KiText`. Was in einer Antwort steht, kann aus einem fremden
 * Dokument stammen; als HTML eingesetzt wird davon nie etwas. Links und Bilder
 * gibt es nicht, von ihnen bleibt der Text.
 */

export interface TextRun {
  text: string
  mark?: 'bold' | 'italic' | 'code'
}
export type TextLine = TextRun[]

export interface ListPoint {
  text: TextLine
  nested: TextLine[]
}

export type TextBlock =
  | { kind: 'paragraph'; lines: TextLine[] }
  | { kind: 'heading'; text: TextLine }
  | { kind: 'list'; ordered: boolean; start: number; points: ListPoint[] }
  | {
      kind: 'table'
      head: TextLine[]
      rows: TextLine[][]
      /** Je Spalte, ob sie rechts steht – Anzahlen und Beträge. */
      right: boolean[]
    }

/** `code`, **fett** und *kursiv*. */
const MARKS =
  /`([^`]+)`|\*\*(\S(?:.*?\S)?)\*\*|(?<=^|[\s(„«])\*([^*\s](?:[^*]*[^*\s])?)\*(?=$|[\s).,;:!?"»])/g

export function parseLine(raw: string): TextLine {
  const text = raw.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  const runs: TextLine = []
  let done = 0
  for (const match of text.matchAll(MARKS)) {
    if (match.index > done) runs.push({ text: text.slice(done, match.index) })
    const [whole, code, bold, italic] = match
    if (code) runs.push({ text: code, mark: 'code' })
    else if (bold) runs.push({ text: bold, mark: 'bold' })
    else runs.push({ text: italic ?? '', mark: 'italic' })
    done = match.index + whole.length
  }
  if (done < text.length) runs.push({ text: text.slice(done) })
  return runs
}

const POINT = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/
const HEADING = /^#{1,6}\s+/
const RULE = /^\s*(-{3,}|\*{3,})\s*$/

const isTableRow = (line = ''): boolean => /^\s*\|.*\|\s*$/.test(line)
const isTableRule = (line = ''): boolean =>
  isTableRow(line) && /^[\s|:-]+$/.test(line) && line.includes('-')
const cellsOf = (line: string): string[] =>
  line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())
/** Anzahlen stehen rechts, Jahre nicht. */
const isNumber = (text: string): boolean =>
  /^(CHF\s*)?[-–+−]?\s*\d[\d'’]*([.,]\d+)?\s*(%|CHF|h)?$/.test(text) && !/^(19|20)\d\d$/.test(text)

function parseTable(lines: string[]): TextBlock {
  const head = cellsOf(lines[0] ?? '')
  const body = lines.slice(2).map(cellsOf)
  return {
    kind: 'table',
    head: head.map(parseLine),
    rows: body.map((row) => head.map((_, column) => parseLine(row[column] ?? ''))),
    right: head.map((_, column) => {
      const values = body.map((row) => (row[column] ?? '').replaceAll('**', '')).filter(Boolean)
      return values.length > 0 && values.every(isNumber)
    }),
  }
}

export function parseAnswer(markdown: string): TextBlock[] {
  const lines = markdown.replace(/\r/g, '').split('\n')
  const blocks: TextBlock[] = []
  let paragraph: TextLine[] = []
  const close = (): void => {
    if (paragraph.length > 0) blocks.push({ kind: 'paragraph', lines: paragraph })
    paragraph = []
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const point = POINT.exec(line)

    if (isTableRow(line) && isTableRule(lines[i + 1])) {
      close()
      const start = i
      while (isTableRow(lines[i + 1])) i += 1
      blocks.push(parseTable(lines.slice(start, i + 1)))
    } else if (RULE.test(line) || !line.trim()) {
      close()
    } else if (point) {
      close()
      const points: ListPoint[] = []
      for (; i < lines.length && (lines[i] ?? '').trim(); i += 1) {
        const raw = lines[i] ?? ''
        const [, indent, , text = ''] = POINT.exec(raw) ?? []
        const last = points.at(-1)
        // Eingerückte Punkte und Fortsetzungszeilen gehören zum Punkt davor.
        if (indent !== undefined && (!indent || !last)) {
          points.push({ text: parseLine(text), nested: [] })
        } else if (indent !== undefined) {
          last?.nested.push(parseLine(text))
        } else if (/^\s/.test(raw)) {
          last?.text.push({ text: ' ' }, ...parseLine(raw.trim()))
        } else {
          break
        }
      }
      i -= 1
      blocks.push({
        kind: 'list',
        ordered: point[2] !== undefined,
        start: Number(point[2] ?? 1),
        points,
      })
    } else if (HEADING.test(line)) {
      close()
      blocks.push({ kind: 'heading', text: parseLine(line.replace(HEADING, '')) })
    } else {
      paragraph.push(parseLine(line.trim()))
    }
  }
  close()
  return blocks
}

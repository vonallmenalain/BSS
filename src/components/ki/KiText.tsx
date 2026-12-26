import { Fragment, useMemo } from 'react'
import { parseAnswer, type TextBlock, type TextLine } from '@/lib/kiText'
import { cn } from '@/lib/utils'

/** Eine Antwort des KI Assistenten, mit Absätzen, Listen und Tabellen. */
export function KiText({ text }: { text: string }) {
  const blocks = useMemo(() => parseAnswer(text), [text])
  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed [overflow-wrap:anywhere]">
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </div>
  )
}

function Block({ block }: { block: TextBlock }) {
  if (block.kind === 'heading') {
    return (
      <h2 className="pt-1 font-semibold">
        <Line line={block.text} />
      </h2>
    )
  }

  if (block.kind === 'paragraph') {
    return (
      <p>
        {block.lines.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && <br />}
            <Line line={line} />
          </Fragment>
        ))}
      </p>
    )
  }

  if (block.kind === 'list') {
    const List = block.ordered ? 'ol' : 'ul'
    return (
      <List
        start={block.ordered && block.start > 1 ? block.start : undefined}
        className={cn(
          'space-y-1 pl-5 marker:text-slate-400',
          block.ordered ? 'list-decimal' : 'list-disc',
        )}
      >
        {block.points.map((point, index) => (
          <li key={index}>
            <Line line={point.text} />
            {point.nested.length > 0 && (
              <ul className="mt-1 list-[circle] space-y-1 pl-5 marker:text-slate-400">
                {point.nested.map((line, nestedIndex) => (
                  <li key={nestedIndex}>
                    <Line line={line} />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </List>
    )
  }

  const column = (index: number) =>
    cn(
      'px-2 py-1.5 first:pl-0 last:pr-0',
      block.right[index] ? 'tabular text-right whitespace-nowrap' : 'text-left',
    )
  return (
    // Eine breite Tabelle schiebt sich im eigenen Rahmen, nicht die ganze Seite.
    <div className="overflow-x-auto">
      <table className="w-full text-sm [overflow-wrap:normal]">
        <thead className="border-b border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400">
          <tr>
            {block.head.map((cell, index) => (
              <th key={index} scope="col" className={cn(column(index), 'font-medium')}>
                <Line line={cell} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {block.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} className={cn(column(index), 'align-top')}>
                  <Line line={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Line({ line }: { line: TextLine }) {
  return line.map(({ text, mark }, index) => {
    if (mark === 'bold') return <strong key={index}>{text}</strong>
    if (mark === 'italic') return <em key={index}>{text}</em>
    if (mark === 'code') {
      return (
        <code
          key={index}
          className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em] dark:bg-slate-800"
        >
          {text}
        </code>
      )
    }
    return <Fragment key={index}>{text}</Fragment>
  })
}

'use client'

export type MarkdownInline =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'code'; text: string }

export type MarkdownBlock =
  | { type: 'paragraph'; inline: MarkdownInline[] }
  | { type: 'list'; items: MarkdownInline[][] }
  | { type: 'code'; code: string; language?: string }

const fencedCodePattern = /^```([a-zA-Z0-9_-]+)?\s*$/
const listItemPattern = /^\s*[-*]\s+(.+)$/
const inlinePattern = /(`[^`]+`|\*\*[^*]+?\*\*)/g

export function parseMarkdownSubset(content: string): MarkdownBlock[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]

    if (line.trim() === '') {
      index += 1
      continue
    }

    const fence = line.match(fencedCodePattern)
    if (fence) {
      const language = fence[1]
      const codeLines: string[] = []
      index += 1

      while (index < lines.length && !fencedCodePattern.test(lines[index])) {
        codeLines.push(lines[index])
        index += 1
      }

      if (index < lines.length) {
        index += 1
      }

      blocks.push({ type: 'code', code: codeLines.join('\n'), language })
      continue
    }

    const listMatch = line.match(listItemPattern)
    if (listMatch) {
      const items: MarkdownInline[][] = []

      while (index < lines.length) {
        const itemMatch = lines[index].match(listItemPattern)
        if (!itemMatch) break
        items.push(parseInlineMarkdown(itemMatch[1].trim()))
        index += 1
      }

      blocks.push({ type: 'list', items })
      continue
    }

    const paragraphLines = [line.trim()]
    index += 1

    while (
      index < lines.length &&
      lines[index].trim() !== '' &&
      !fencedCodePattern.test(lines[index]) &&
      !listItemPattern.test(lines[index])
    ) {
      paragraphLines.push(lines[index].trim())
      index += 1
    }

    blocks.push({
      type: 'paragraph',
      inline: parseInlineMarkdown(paragraphLines.join('\n')),
    })
  }

  return blocks
}

export function parseInlineMarkdown(value: string): MarkdownInline[] {
  const tokens: MarkdownInline[] = []
  let cursor = 0

  for (const match of value.matchAll(inlinePattern)) {
    const [raw] = match
    const index = match.index ?? 0

    if (index > cursor) {
      tokens.push({ type: 'text', text: value.slice(cursor, index) })
    }

    if (raw.startsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) })
    } else {
      tokens.push({ type: 'strong', text: raw.slice(2, -2) })
    }

    cursor = index + raw.length
  }

  if (cursor < value.length) {
    tokens.push({ type: 'text', text: value.slice(cursor) })
  }

  return tokens
}

type MarkdownMessageProps = {
  content: string
}

export default function MarkdownMessage({ content }: MarkdownMessageProps) {
  const blocks = parseMarkdownSubset(content)

  return (
    <div className="space-y-2 text-slate-900">
      {blocks.map((block, index) => {
        if (block.type === 'code') {
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-md bg-slate-950 px-3 py-2 text-xs leading-relaxed text-slate-50"
            >
              <code>{block.code}</code>
            </pre>
          )
        }

        if (block.type === 'list') {
          return (
            <ul key={index} className="ml-5 list-disc space-y-1">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </ul>
          )
        }

        return (
          <p key={index} className="whitespace-pre-wrap leading-relaxed">
            {renderInline(block.inline)}
          </p>
        )
      })}
    </div>
  )
}

function renderInline(tokens: MarkdownInline[]) {
  return tokens.map((token, index) => {
    if (token.type === 'strong') {
      return (
        <strong key={index} className="font-semibold">
          {token.text}
        </strong>
      )
    }

    if (token.type === 'code') {
      return (
        <code key={index} className="rounded bg-slate-100 px-1 py-0.5 text-[0.9em] text-slate-800">
          {token.text}
        </code>
      )
    }

    return token.text
  })
}

import { describe, expect, it } from 'vitest'

import { parseInlineMarkdown, parseMarkdownSubset } from '@/components/repos/markdown-message'

describe('parseMarkdownSubset', () => {
  it('parses unordered lists with bold and inline code', () => {
    const blocks = parseMarkdownSubset('* **README.md**\n* **Makefile**\n* `picol.c`')

    expect(blocks).toEqual([
      {
        type: 'list',
        items: [
          [{ type: 'strong', text: 'README.md' }],
          [{ type: 'strong', text: 'Makefile' }],
          [{ type: 'code', text: 'picol.c' }],
        ],
      },
    ])
  })

  it('parses fenced code blocks without treating code as markdown', () => {
    const blocks = parseMarkdownSubset('```c\n* **not markdown**\nint main(void) { return 0; }\n```')

    expect(blocks).toEqual([
      {
        type: 'code',
        language: 'c',
        code: '* **not markdown**\nint main(void) { return 0; }',
      },
    ])
  })

  it('keeps paragraphs separated from lists', () => {
    const blocks = parseMarkdownSubset('File principali:\n\n- `README.md`\n- `Makefile`')

    expect(blocks).toEqual([
      {
        type: 'paragraph',
        inline: [{ type: 'text', text: 'File principali:' }],
      },
      {
        type: 'list',
        items: [
          [{ type: 'code', text: 'README.md' }],
          [{ type: 'code', text: 'Makefile' }],
        ],
      },
    ])
  })
})

describe('parseInlineMarkdown', () => {
  it('parses safe inline markdown tokens', () => {
    expect(parseInlineMarkdown('Usa **SDS** in `sds.c`.')).toEqual([
      { type: 'text', text: 'Usa ' },
      { type: 'strong', text: 'SDS' },
      { type: 'text', text: ' in ' },
      { type: 'code', text: 'sds.c' },
      { type: 'text', text: '.' },
    ])
  })
})

import { describe, expect, it } from 'vitest';
import { noteContentFromMarkdown, summarizeNote } from '../src/editor/index.ts';
import { oneLine, textOf } from '../src/editor/text.ts';

describe('the plain text of a note', () => {
  it('keeps the cells of a table and the items of a list apart', () => {
    const content = noteContentFromMarkdown(`| Item | Quantity |
| --- | --- |
| Planks | 14 |
| Screws | Two boxes |

- Milk
- Bread
`);
    const { excerpt } = summarizeNote(content, 'page');
    expect(excerpt).toContain('Planks 14');
    expect(excerpt).toContain('Screws Two boxes');
    expect(excerpt).not.toContain('Planks14');
    expect(excerpt).toContain('Milk Bread');
  });

  it('keeps the words of one block together', () => {
    const paragraph = {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Not the ' },
        { type: 'text', text: 'varnished' },
      ],
    };
    expect(oneLine(textOf(paragraph))).toBe('Not the varnished');
  });
});

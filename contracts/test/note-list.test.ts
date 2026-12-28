import { describe, expect, it } from 'vitest';
import {
  changeItems,
  emptyNoteContent,
  itemsFromText,
  itemsOf,
  noteContentFromMarkdown,
  parseNoteContent,
  toListContent,
} from '../src/editor/index.ts';

const texts = (content: Parameters<typeof itemsOf>[0]) =>
  itemsOf(content).map(
    (item) => `${'>'.repeat(item.depth)}${item.checked ? 'x ' : ''}${item.text}`,
  );

const listNote = (lines: string) =>
  parseNoteContent(emptyNoteContent('L', [{ type: 'taskList', content: itemsFromText(lines) }]));

const nested = () =>
  noteContentFromMarkdown(
    '- [x] Trip\n  - [ ] Tickets\n  - [x] Hotel\n- [ ] Bread\n- [x] Milk\n  - [x] Oat',
    'L',
  );

describe('turning a page into a list', () => {
  it('makes items of its blocks, cut at three levels', () => {
    const page = noteContentFromMarkdown(
      '## Head\n\nText\n\n---\n\n- a\n  - b\n    - c\n      - d\n\n| x | y |\n| - | - |\n| 1 | 2 |',
      'P',
    );
    const list = toListContent(page);
    expect(parseNoteContent(list)).toBeDefined();
    expect(list.content.map((node) => node.type)).toEqual(['title', 'taskList']);
    expect(texts(list)).toEqual(['Head', 'Text', 'a', '>b', '>>c', '>>d', 'x, y', '1, 2']);
  });

  it('keeps one empty item of an empty page', () => {
    expect(texts(toListContent(emptyNoteContent('P')))).toEqual(['']);
  });

  it('refuses a picture', () => {
    const page = noteContentFromMarkdown('![a](attachment:1)', 'P');
    expect(() => toListContent(page)).toThrow();
  });
});

describe('items from text', () => {
  it('reads a box or a bullet at the start of a line, and does not keep it', () => {
    const list = listNote('[x] a\n- [ ] b\n- c\n* d\n• e\n\n-5 degrees');
    expect(texts(list)).toEqual(['x a', 'b', 'c', 'd', 'e', '-5 degrees']);
  });
});

describe('changing items', () => {
  const check = (items: { index: number; text: string }[]) =>
    changeItems(nested(), { action: 'check', checked: true, items });

  it('ticks an item where it was seen, or found by its text once it moved', () => {
    expect(itemsOf(check([{ index: 3, text: 'Bread' }]) ?? {})[3]?.checked).toBe(true);
    expect(itemsOf(check([{ index: 0, text: 'Tickets' }]) ?? {})[1]?.checked).toBe(true);
  });

  it('ticks nothing when an item is gone or two share its text', () => {
    expect(check([{ index: 1, text: 'Eggs' }])).toBeUndefined();
    const twice = listNote('a\na');
    expect(
      changeItems(twice, { action: 'check', checked: true, items: [{ index: 5, text: 'a' }] }),
    ).toBeUndefined();
  });

  it('unticks everything', () => {
    const after = changeItems(nested(), { action: 'uncheck-all' });
    expect(itemsOf(after ?? {}).some((item) => item.checked)).toBe(false);
  });

  it('moves ticked items last within their level, with what is under them', () => {
    const after = changeItems(nested(), { action: 'completed-last' });
    expect(texts(after ?? {})).toEqual([
      'Bread',
      'x Trip',
      '>Tickets',
      '>x Hotel',
      'x Milk',
      '>x Oat',
    ]);
  });

  it('removes ticked items, but not one holding an unticked item', () => {
    const after = changeItems(nested(), { action: 'remove-completed' });
    expect(texts(after ?? {})).toEqual(['x Trip', '>Tickets', 'Bread']);
    expect(parseNoteContent(after ?? emptyNoteContent())).toBeDefined();
  });

  it('keeps one empty item of a list left empty', () => {
    const after = changeItems(listNote('[x] a'), { action: 'remove-completed' });
    expect(texts(after ?? {})).toEqual(['']);
  });

  it('drops an emptied checklist of a page', () => {
    const page = noteContentFromMarkdown('Text\n\n> - [x] a', 'P');
    const after = changeItems(page, { action: 'remove-completed' });
    expect(after?.content.map((node) => node.type)).toEqual(['title', 'paragraph']);
  });
});

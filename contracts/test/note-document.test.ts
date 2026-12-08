import { describe, expect, it } from 'vitest';
import {
  attachmentSource,
  emptyNoteContent,
  imageIdsOf,
  isAllowedLink,
  noteContentFromMarkdown,
  noteFileName,
  noteToMarkdown,
  parseNoteContent,
  summarizeNote,
  titleOf,
  withTitle,
} from '../src/editor/index.ts';

const MARKDOWN = `# Groceries

Buy **fresh** bread and ==milk==.

- [x] Eggs
- [ ] Butter

1. First
2. Second

> A quote

![Shelf](attachment:img-1)

| Item | Price |
| --- | --- |
| Tea | 3 |
`;

describe('a note as Markdown', () => {
  it('reads Markdown, its first heading the title', () => {
    const content = noteContentFromMarkdown(MARKDOWN);
    expect(titleOf(content)).toBe('Groceries');
    const types = content.content.map((node) => node.type);
    expect(types).toEqual([
      'title',
      'paragraph',
      'taskList',
      'orderedList',
      'blockquote',
      'image',
      'table',
    ]);
  });

  it('keeps a title given apart, the heading staying in the text', () => {
    const content = noteContentFromMarkdown('# Heading\n\nText', 'Mine');
    expect(titleOf(content)).toBe('Mine');
    expect(content.content[1]?.type).toBe('heading');
  });

  it('writes it back, title first', () => {
    const markdown = noteToMarkdown(noteContentFromMarkdown(MARKDOWN));
    expect(markdown.startsWith('# Groceries\n\n')).toBe(true);
    expect(markdown).toContain('**fresh**');
    expect(markdown).toContain('- [x] Eggs');
    expect(markdown).toContain('![Shelf](attachment:img-1)');
    expect(noteToMarkdown(noteContentFromMarkdown(markdown))).toBe(markdown);
  });

  it('points images where they are, when asked', () => {
    const markdown = noteToMarkdown(
      noteContentFromMarkdown(MARKDOWN),
      (id) => `https://core.example/images/${id}`,
    );
    expect(markdown).toContain('![Shelf](https://core.example/images/img-1)');
  });
});

describe('summarizeNote', () => {
  it('says what a card shows', () => {
    const summary = summarizeNote(noteContentFromMarkdown(MARKDOWN));
    expect(summary).toMatchObject({
      title: 'Groceries',
      tasks: { total: 2, done: 1 },
      image: { id: 'img-1' },
    });
    expect(summary.excerpt.startsWith('Buy fresh bread and milk.')).toBe(true);
    expect(summary.preview).toContain('**fresh**');
    expect(summary.preview).not.toContain('attachment:');
    expect(summary.words).toBeGreaterThan(10);
    expect(summary.searchText).toContain('groceries');
  });

  it('summarises an empty note', () => {
    expect(summarizeNote(emptyNoteContent())).toEqual({
      title: '',
      excerpt: '',
      preview: '',
      words: 0,
      tasks: { total: 0, done: 0 },
      image: null,
      searchText: '\n',
    });
  });
});

describe('documents', () => {
  it('refuses what a note cannot hold', () => {
    expect(() => parseNoteContent({ type: 'doc', content: [{ type: 'paragraph' }] })).toThrow();
    expect(() =>
      parseNoteContent({ type: 'doc', content: [{ type: 'title' }, { type: 'video' }] }),
    ).toThrow();
  });

  it('renames, and lists its images', () => {
    const content = emptyNoteContent('Old', [
      { type: 'image', attrs: { src: attachmentSource('a') } },
      { type: 'image', attrs: { src: 'https://elsewhere.example/b.png' } },
    ]);
    expect(titleOf(withTitle(content, 'New'))).toBe('New');
    expect(imageIdsOf(content)).toEqual(['a']);
  });

  it('allows web and mail links only', () => {
    expect(isAllowedLink('https://example.com')).toBe(true);
    expect(isAllowedLink('mailto:ada@example.com')).toBe(true);
    expect(isAllowedLink('javascript:alert(1)')).toBe(false);
  });

  it('names its file', () => {
    expect(noteFileName('A/B: notes?', 'Untitled')).toBe('A B notes.md');
    expect(noteFileName('  ', 'Untitled')).toBe('Untitled.md');
  });
});

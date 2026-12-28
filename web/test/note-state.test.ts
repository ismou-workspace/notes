import { describe, expect, it } from 'vitest';
import { isBlank, tasksOf } from '../src/features/editor/note-content';
import { saveState } from '../src/features/editor/note-state';

const at = (over: Partial<Parameters<typeof saveState>[0]>) =>
  saveState({
    access: 'write',
    saved: true,
    offline: false,
    keptOffline: true,
    justSaved: false,
    ...over,
  });

describe('the line of state', () => {
  it('says every line of its table', () => {
    expect(at({ access: 'pending' })).toBe('connecting');
    expect(at({ saved: false })).toBe('saving');
    expect(at({ justSaved: true })).toBe('saved');
    expect(at({})).toBe('rest');
    expect(at({ offline: true, saved: false })).toBe('offline');
    expect(at({ offline: true, keptOffline: false })).toBe('offlineUnsaved');
    expect(at({ access: 'read', saved: false })).toBe('rest');
  });
});

const doc = (...body: object[]) => ({
  type: 'doc',
  content: [{ type: 'title' }, ...body],
});
const paragraph = (text = '') => ({
  type: 'paragraph',
  ...(text && { content: [{ type: 'text', text }] }),
});

describe('a note left empty', () => {
  it('holds no word, tick, picture, table or divider', () => {
    expect(isBlank(doc(paragraph()))).toBe(true);
    expect(
      isBlank(doc({ type: 'taskList', content: [{ type: 'taskItem', content: [paragraph()] }] })),
    ).toBe(true);
    expect(isBlank(doc(paragraph('a')))).toBe(false);
    expect(isBlank({ type: 'doc', content: [{ type: 'title', content: [{ text: 'T' }] }] })).toBe(
      false,
    );
    for (const type of ['image', 'table', 'horizontalRule']) {
      expect(isBlank(doc({ type }))).toBe(false);
    }
    expect(
      isBlank(doc({ type: 'taskItem', attrs: { checked: true }, content: [paragraph()] })),
    ).toBe(false);
  });

  it('counts its ticks', () => {
    expect(
      tasksOf(
        doc({
          type: 'taskList',
          content: [
            { type: 'taskItem', attrs: { checked: true } },
            { type: 'taskItem', attrs: { checked: false } },
          ],
        }),
      ),
    ).toEqual({ total: 2, done: 1 });
  });
});

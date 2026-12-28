import { NOTE_TITLE_MAX } from '@ismou-workspace/notes-contracts';
import * as Y from 'yjs';

/*
 * The note's title, read and written straight in the shared document: the `title` element that
 * starts it. Its field is outside the editor, so it writes the smallest change itself.
 */

/** What the title's own changes are marked with, so the editor's undo covers them. */
export const TITLE_ORIGIN = 'note-title';

function titleElement(fragment: Y.XmlFragment): Y.XmlElement | undefined {
  const first = fragment.length > 0 ? fragment.get(0) : undefined;
  return first instanceof Y.XmlElement && first.nodeName === 'title' ? first : undefined;
}

const textsOf = (element: Y.XmlElement) =>
  element.toArray().filter((child): child is Y.XmlText => child instanceof Y.XmlText);

const stringOf = (text: Y.XmlText) =>
  text
    .toDelta()
    .map((part: { insert: unknown }) => (typeof part.insert === 'string' ? part.insert : ''))
    .join('');

export function readTitle(fragment: Y.XmlFragment): string {
  const element = titleElement(fragment);
  return element ? textsOf(element).map(stringOf).join('') : '';
}

/** One line, cut at the longest a title may be, never through a pair of code units. */
export function cleanTitle(value: string): string {
  return value
    .replace(/\r\n|[\r\n]/g, ' ')
    .slice(0, NOTE_TITLE_MAX)
    .replace(/[\uD800-\uDBFF]$/, '');
}

const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;

export interface TextChange {
  /** Signs kept at the start. */
  start: number;
  removed: number;
  inserted: string;
}

/** What turns `from` into `to`: one stretch replaced. */
export function changeBetween(from: string, to: string): TextChange {
  const most = Math.min(from.length, to.length);
  let start = 0;
  while (start < most && from[start] === to[start]) start += 1;
  if (start > 0 && isHigh(from.charCodeAt(start - 1))) start -= 1;
  let end = 0;
  while (end < most - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end += 1;
  if (end > 0 && isLow(from.charCodeAt(from.length - end))) end -= 1;
  return { start, removed: from.length - start - end, inserted: to.slice(start, to.length - end) };
}

/** Where a caret goes once the text changed under it. */
export function caretAfter(caret: number, { start, removed, inserted }: TextChange): number {
  if (caret <= start) return caret;
  if (caret >= start + removed) return caret - removed + inserted.length;
  return start + inserted.length;
}

export function writeTitle(fragment: Y.XmlFragment, next: string): void {
  const element = titleElement(fragment);
  const { start, removed, inserted } = changeBetween(readTitle(fragment), next);
  if (!element || (removed === 0 && !inserted)) return;
  fragment.doc?.transact(() => {
    let texts = textsOf(element);
    if (texts.length === 0) {
      element.insert(0, [new Y.XmlText()]);
      texts = textsOf(element);
    }
    let offset = start;
    let left = removed;
    let written = !inserted;
    for (const [index, text] of texts.entries()) {
      const length = text.length;
      if (offset > length || (offset === length && index < texts.length - 1)) {
        offset -= length;
        continue;
      }
      const cut = Math.min(left, length - offset);
      if (cut > 0) text.delete(offset, cut);
      left -= cut;
      if (!written) {
        text.insert(offset, inserted);
        written = true;
      }
      if (left === 0) break;
      offset = 0;
    }
  }, TITLE_ORIGIN);
}

/** Calls `onChange` when the title may have changed. */
export function observeTitle(fragment: Y.XmlFragment, onChange: () => void): () => void {
  fragment.observeDeep(onChange);
  return () => fragment.unobserveDeep(onChange);
}

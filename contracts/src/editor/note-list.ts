import type { JSONContent } from '@tiptap/core';
import {
  NOTE_ITEM_DEPTH_MAX,
  type NoteContent,
  type NoteItem,
  type NoteItemsChange,
} from '../note.type.ts';
import { oneLine, textOf } from './text.ts';

/*
 * The checklists of a note's document, read and changed without an editor. A list note's body is
 * one `taskList`, each item one paragraph and at most one nested list, three levels deep.
 */

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const ITEMS = new Set(['listItem', 'taskItem']);

/** An item's own words, without what is nested under it. */
const ownText = (item: JSONContent): string =>
  oneLine(
    (item.content ?? [])
      .filter((node) => !LISTS.has(node.type ?? ''))
      .map(textOf)
      .join(' '),
  );

/** Every item node of the checklists, depth first, with its depth among them. */
function* taskItemsOf(node: JSONContent, depth = 0): Generator<[JSONContent, number]> {
  const isItem = node.type === 'taskItem';
  if (isItem) yield [node, depth];
  for (const child of node.content ?? []) yield* taskItemsOf(child, isItem ? depth + 1 : depth);
}

/** Every item of a document's checklists, depth first. */
export function itemsOf(content: JSONContent): NoteItem[] {
  return [...taskItemsOf(content)].map(([item, depth], index) => ({
    index,
    text: ownText(item),
    checked: Boolean(item.attrs?.checked),
    depth,
  }));
}

interface Line {
  inline: JSONContent[];
  checked: boolean;
  depth: number;
}

const paragraph = (inline: JSONContent[]): JSONContent =>
  inline.length ? { type: 'paragraph', content: inline } : { type: 'paragraph' };

/** Items in order, each nested as deep as it says (never more than one under the one above). */
function listOf(lines: Line[]): JSONContent {
  const root: JSONContent = { type: 'taskList', content: [] };
  const lists = [root];
  for (const line of lines) {
    const depth = Math.min(line.depth, NOTE_ITEM_DEPTH_MAX, lists.length);
    lists.length = Math.min(lists.length, depth + 1);
    if (depth === lists.length) {
      const above = lists[depth - 1]?.content?.at(-1);
      const nested: JSONContent = { type: 'taskList', content: [] };
      above?.content?.push(nested);
      lists.push(nested);
    }
    lists[depth]?.content?.push({
      type: 'taskItem',
      attrs: { checked: line.checked },
      content: [paragraph(line.inline)],
    });
  }
  if (!root.content?.length) {
    root.content = [{ type: 'taskItem', attrs: { checked: false }, content: [paragraph([])] }];
  }
  return root;
}

const textLine = (text: string): JSONContent[] => (text ? [{ type: 'text', text }] : []);

/** The lines a block gives, at `depth`. */
function* linesOf(node: JSONContent, depth: number, checked = false): Generator<Line> {
  const type = node.type ?? '';
  if (type === 'image') throw new Error('A list holds no picture.');
  if (type === 'tableRow') {
    if ([...nodesWithin(node)].some((child) => child.type === 'image')) {
      throw new Error('A list holds no picture.');
    }
    const cells = (node.content ?? []).map((cell) => oneLine(textOf(cell))).filter(Boolean);
    if (cells.length) yield { inline: textLine(cells.join(', ')), checked, depth };
    return;
  }
  if (type === 'codeBlock') {
    for (const line of textOf(node).split('\n')) {
      if (line.trim()) yield { inline: textLine(line.trim()), checked, depth };
    }
    return;
  }
  if (type === 'paragraph' || type === 'heading') {
    if (oneLine(textOf(node))) yield { inline: node.content ?? [], checked, depth };
    return;
  }
  if (ITEMS.has(type)) {
    const done = Boolean(node.attrs?.checked);
    for (const [index, child] of (node.content ?? []).entries()) {
      if (LISTS.has(child.type ?? '')) yield* linesOf(child, depth + 1);
      // An item is its first block, kept even empty; its other blocks follow it.
      else if (index === 0 && child.type === 'paragraph') {
        yield { inline: child.content ?? [], checked: done, depth };
      } else yield* linesOf(child, depth, done);
    }
    return;
  }
  for (const child of node.content ?? []) yield* linesOf(child, depth, checked);
}

function* nodesWithin(node: JSONContent): Generator<JSONContent> {
  yield node;
  for (const child of node.content ?? []) yield* nodesWithin(child);
}

/**
 * The body as one list: text blocks and list items become items, a table one per row. Dividers
 * and empty blocks go. Throws on a picture.
 */
export function toListContent(content: NoteContent): NoteContent {
  const [title, ...body] = content.content as JSONContent[];
  const lines = body.flatMap((block) => [...linesOf(block, 0)]);
  return { ...content, content: [title, listOf(lines)] as NoteContent['content'] };
}

const MARKER = /^\s*(?:[-*•](?:\s+|$))?(?:\[([ xX])\](?:\s+|$))?/;

/** One item per non-empty line; a bullet or a box at its start is read, not kept. */
export function itemsFromText(text: string): JSONContent[] {
  return text.split('\n').flatMap((line) => {
    const marker = MARKER.exec(line);
    const words = line.slice(marker?.[0].length ?? 0).trim();
    if (!words) return [];
    const checked = marker?.[1]?.toLowerCase() === 'x';
    return [{ type: 'taskItem', attrs: { checked }, content: [paragraph(textLine(words))] }];
  });
}

const setChecked = (item: JSONContent, checked: boolean) => {
  item.attrs = { ...item.attrs, checked };
};

/** Each named item: at its index when the text is the one seen, else the only one with it. */
function found(
  items: JSONContent[],
  named: { index: number; text: string }[],
): JSONContent[] | undefined {
  const matches: JSONContent[] = [];
  for (const { index, text } of named) {
    const seen = oneLine(text);
    const there = items[index];
    if (there && ownText(there) === seen) {
      matches.push(there);
      continue;
    }
    const alike = items.filter((item) => ownText(item) === seen);
    if (alike.length !== 1) return undefined;
    matches.push(alike[0] as JSONContent);
  }
  return matches;
}

/** Unticked items first, in each list; each keeps what is under it. */
function completedLast(node: JSONContent): void {
  for (const child of node.content ?? []) completedLast(child);
  if (node.type === 'taskList') {
    node.content?.sort((a, b) => Number(!!a.attrs?.checked) - Number(!!b.attrs?.checked));
  }
}

/**
 * The node without its ticked items, but those holding an unticked one; `undefined` when nothing
 * is left of it.
 */
function withoutCompleted(node: JSONContent): JSONContent | undefined {
  if (!node.content?.length) return node;
  let content = node.content.flatMap((child) => withoutCompleted(child) ?? []);
  if (node.type === 'taskList') {
    content = content.filter((item) => !item.attrs?.checked || [...taskItemsOf(item)].length > 1);
  }
  if (content.length) return { ...node, content };
  // A cell must hold a block; a title and a text block may be empty.
  if (node.type === 'tableCell' || node.type === 'tableHeader') {
    return { ...node, content: [paragraph([])] };
  }
  return undefined;
}

/** The document after a change; `undefined` when an item named isn't there as it was seen. */
export function changeItems(
  content: NoteContent,
  change: NoteItemsChange,
): NoteContent | undefined {
  const next = structuredClone(content) as JSONContent;
  const items = [...taskItemsOf(next)].map(([item]) => item);
  switch (change.action) {
    case 'check': {
      const named = found(items, change.items);
      if (!named) return undefined;
      for (const item of named) setChecked(item, change.checked);
      break;
    }
    case 'uncheck-all':
      for (const item of items) setChecked(item, false);
      break;
    case 'completed-last':
      completedLast(next);
      break;
    case 'remove-completed': {
      const [title, ...body] = next.content as JSONContent[];
      const isList = body.length === 1 && body[0]?.type === 'taskList';
      let kept = body.flatMap((block) => withoutCompleted(block) ?? []);
      if (!kept.length) kept = [isList ? listOf([]) : paragraph([])];
      next.content = [title as JSONContent, ...kept];
      break;
    }
  }
  return next as NoteContent;
}

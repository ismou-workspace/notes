import type { JSONContent } from '@tiptap/core';

const INLINE = new Set(['text', 'hardBreak']);

/**
 * Plain text of a node and what it holds. Words run on inside a block; blocks, list items and
 * table cells are kept apart by a space, and a document's blocks by a line.
 */
export function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = node.content ?? [];
  if (node.type === 'doc') return children.map(textOf).join('\n');
  return children
    .map((child) => (INLINE.has(child.type ?? '') ? textOf(child) : ` ${textOf(child)} `))
    .join('');
}

/** One line of plain text, at most `max` characters. */
export function oneLine(text: string, max = Number.POSITIVE_INFINITY): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Lower case, without accents: what a search compares. */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
}

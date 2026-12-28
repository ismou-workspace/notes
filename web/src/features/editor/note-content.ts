import type { JSONContent } from '@tiptap/core';

/** What a note's text holds, as far as its page needs it. */
export function tasksOf(content: JSONContent): { total: number; done: number } {
  let total = 0;
  let done = 0;
  const visit = (node: JSONContent) => {
    if (node.type === 'taskItem') {
      total += 1;
      if (node.attrs?.checked) done += 1;
    }
    node.content?.forEach(visit);
  };
  visit(content);
  return { total, done };
}

/** Nothing written, ticked, drawn or ruled: what a new note left alone holds. */
export function isBlank(content: JSONContent): boolean {
  const empty = (node: JSONContent): boolean => {
    if (node.type === 'image' || node.type === 'table' || node.type === 'horizontalRule') {
      return false;
    }
    if (node.type === 'taskItem' && node.attrs?.checked) return false;
    if (node.text?.trim()) return false;
    return node.content?.every(empty) ?? true;
  };
  return empty(content);
}

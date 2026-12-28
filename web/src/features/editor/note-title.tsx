import { COLLABORATION_FIELD } from '@ismou-workspace/notes-contracts/api';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type * as Y from 'yjs';
import { useMessages } from '../../translations';
import {
  caretAfter,
  changeBetween,
  cleanTitle,
  observeTitle,
  readTitle,
  writeTitle,
} from './title-binding';

export interface NoteTitleProps {
  document: Y.Doc;
  editable: boolean;
  autoFocus?: boolean;
  /** `Enter` or the down arrow: on to the text. */
  onLeave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  /** Something was typed. */
  onType?: () => void;
}

/** The note's title in the head, shared live like the rest. */
export function NoteTitle({
  document,
  editable,
  autoFocus = false,
  onLeave,
  onUndo,
  onRedo,
  onType,
}: NoteTitleProps) {
  const t = useMessages();
  const fragment = document.getXmlFragment(COLLABORATION_FIELD);
  const field = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(() => readTitle(fragment));
  // Where the caret goes back once another's change is drawn.
  const caret = useRef<[number, number]>(undefined);
  const shown = useRef(value);
  shown.current = value;

  useEffect(() => {
    const read = () => {
      const next = readTitle(fragment);
      if (next === shown.current) return;
      const input = field.current;
      if (input && input === input.ownerDocument.activeElement) {
        const change = changeBetween(shown.current, next);
        caret.current = [
          caretAfter(input.selectionStart, change),
          caretAfter(input.selectionEnd, change),
        ];
      }
      shown.current = next;
      setValue(next);
    };
    read();
    return observeTitle(fragment, read);
  }, [fragment]);

  useLayoutEffect(() => {
    if (!caret.current) return;
    field.current?.setSelectionRange(...caret.current);
    caret.current = undefined;
  });

  useEffect(() => {
    if (autoFocus && editable) field.current?.focus();
  }, [autoFocus, editable]);

  return (
    <textarea
      ref={field}
      rows={1}
      aria-label={t.page.title}
      placeholder={t.notes.untitled}
      value={value}
      readOnly={!editable}
      spellCheck
      className="field-sizing-content block w-full resize-none bg-transparent outline-none placeholder:text-grey"
      onChange={(event) => {
        const next = cleanTitle(event.target.value);
        shown.current = next;
        setValue(next);
        writeTitle(fragment, next);
        onType?.();
      }}
      onKeyDown={(event) => {
        const command = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();
        // The browser's own undo knows nothing of the shared text.
        if (command && (key === 'z' || key === 'y')) {
          event.preventDefault();
          if (key === 'y' || event.shiftKey) onRedo();
          else onUndo();
        } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          onLeave();
        }
      }}
    />
  );
}

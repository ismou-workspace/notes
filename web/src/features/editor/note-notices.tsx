import { noteToMarkdown } from '@ismou-workspace/notes-contracts/editor';
import { Notice } from '@ismou-workspace/ui';
import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import type { NoteEntity } from '../notes/note-entity';
import { useOwnerNames } from '../notes/note-words';
import { useNoteActions } from '../notes/use-note-actions';

const DAY = 86_400_000;
const TRASH_DAYS = 30;

export interface NoteNoticesProps {
  note: NoteEntity;
  own: boolean;
  access: 'pending' | 'read' | 'write';
  saved: boolean;
  /** The account may write this note, as far as the share and the app say. */
  allowed: boolean;
  editor: Editor | null;
}

/** At most one lasting notice above the page. */
export function NoteNotices({ note, own, access, saved, allowed, editor }: NoteNoticesProps) {
  const t = useMessages();
  const actions = useNoteActions();
  const ownerName = useOwnerNames([note]);
  const name = ownerName(note.ownerId);
  // The right to write taken while the note was open, and whether something was left behind.
  const wrote = useRef(false);
  const [lost, setLost] = useState<'saved' | 'unsent'>();
  const latest = useRef(saved);
  latest.current = saved;
  useEffect(() => {
    if (access === 'write') {
      wrote.current = true;
      setLost(undefined);
    } else if (access === 'read' && wrote.current) {
      setLost(latest.current ? 'saved' : 'unsent');
    }
  }, [access]);

  const { trashedAt } = note.data;
  if (trashedAt !== null) {
    if (!own) return <Notice className="mb-4">{t.notices.trashOther(name)}</Notice>;
    const gone = Math.floor((Date.now() - Date.parse(trashedAt)) / DAY);
    return (
      <Notice
        tone="warning"
        className="mb-4"
        action={{ label: t.menu.restore, onAct: () => actions.restore([note]) }}
      >
        {t.notices.trashOwner(Math.max(0, TRASH_DAYS - gone))}
      </Notice>
    );
  }
  if (lost === 'unsent') {
    return (
      <Notice
        tone="danger"
        className="mb-4"
        action={{
          label: t.notices.copy,
          onAct: () => {
            if (editor) void navigator.clipboard.writeText(noteToMarkdown(editor.getJSON()));
          },
        }}
      >
        {t.notices.unsent}
      </Notice>
    );
  }
  if (lost)
    return (
      <Notice tone="warning" className="mb-4">
        {t.notices.lost}
      </Notice>
    );
  if (access === 'read' || !allowed) {
    return own ? null : <Notice className="mb-4">{t.notices.readOnly(name)}</Notice>;
  }
  return null;
}

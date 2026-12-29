import {
  callEntityOperationJson,
  entityTarget,
  invalidateEntities,
  useAppSession,
  useDirectoryAccounts,
  useUndoable,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type NoteContent,
  NoteContentSchema,
  NoteTextChangeSchema,
  NoteVersionListSchema,
  NoteVersionSchema,
} from '@ismou-workspace/notes-contracts';
import {
  attachmentIdOf,
  noteExtensions,
  titleOf,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import { useFormatLocale, useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Notice, Skeleton } from '@ismou-workspace/ui';
import { Versions } from '@ismou-workspace/ui/editor';
import { ApiError, fetchJson } from '@ismou-workspace/web-kit';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { isBlank } from '../editor/note-content';
import { imageView } from '../editor/note-editor-extensions';
import {
  canWrite,
  type NoteEntity,
  noteImageUrl,
  noteKey,
  noteOperationUrl,
} from '../notes/note-entity';
import { useSharedNotes } from '../notes/use-notes';

/** The note as it stands, first of the list. */
const CURRENT = 'current';

/** A version's text, read only. */
function VersionText({ note, content }: { note: NoteEntity; content: JSONContent }) {
  const t = useMessages();
  const image = imageView((src) => {
    const id = attachmentIdOf(src);
    return id ? noteImageUrl(note, id) : '';
  });
  const editor = useEditor({
    editable: false,
    content,
    extensions: noteExtensions().map((one) => (one.name === 'image' ? image : one)),
  });
  const title = titleOf(content);
  return (
    <div className="note-editor">
      {title && <h3 className="mb-3 font-semibold text-xl">{title}</h3>}
      {isBlank(withTitle(content as NoteContent, '')) ? (
        <p className="text-grey">{t.versions.emptyVersion}</p>
      ) : (
        <EditorContent editor={editor} />
      )}
    </div>
  );
}

/** Earlier states of a note: looked at, and taken back. */
export function VersionsDialog({ note, onClose }: { note: NoteEntity; onClose: () => void }) {
  const t = useMessages();
  const shared = useSharedMessages();
  const locale = useFormatLocale();
  const { account, permissions } = useAppSession();
  const { done } = useUndoable();
  const queryClient = useQueryClient();
  const { people } = useSharedNotes();
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const key = ['note-versions', noteKey(note)];
  const target = entityTarget(note);

  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      callEntityOperationJson(target, NOTE_OPERATIONS.versions, NoteVersionListSchema, {
        method: 'GET',
      }),
    gcTime: 0,
  });
  const versions = list.data?.versions;
  // On the newest earlier one.
  const selected = chosen ?? versions?.[0]?.id ?? CURRENT;
  const page = useQuery({
    queryKey: [...key, selected],
    queryFn: async () =>
      selected === CURRENT
        ? callEntityOperationJson(target, NOTE_OPERATIONS.content, NoteContentSchema, {
            method: 'GET',
          })
        : (
            await fetchJson(
              noteOperationUrl(note, NOTE_OPERATIONS.version, { id: selected }),
              NoteVersionSchema,
            )
          ).content,
    enabled: versions !== undefined && versions.length > 0,
    gcTime: 0,
  });

  const names = useDirectoryAccounts(
    [note.data.updatedBy, ...(versions ?? []).map((one) => one.createdBy)].filter(
      (id): id is string => id !== null,
    ),
  );
  const nameOf = (id: string | null) => (id ? (names.get(id)?.name ?? t.notes.someone) : '');
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const rows = versions?.length
    ? [
        {
          id: CURRENT,
          when: t.versions.current,
          detail: t.versions.row(nameOf(note.data.updatedBy), note.data.words),
        },
        ...versions.map((version) => ({
          id: version.id,
          when: when.format(new Date(version.createdAt)),
          detail: t.versions.row(nameOf(version.createdBy), version.words),
        })),
      ]
    : [];

  const call = (body: unknown) =>
    callEntityOperationJson(target, NOTE_OPERATIONS.restoreVersion, NoteTextChangeSchema, { body });
  const refresh = () => invalidateEntities(queryClient, NOTE_TYPE_ID);
  const restore = async () => {
    if (!navigator.onLine) return done({ message: t.notes.offline });
    setBusy(true);
    try {
      const { undo } = await call({ id: selected });
      await refresh();
      const others = note.ownerId !== account.id || people.has(noteKey(note));
      done({
        message: others ? t.versions.restoredShared : t.versions.restored,
        ...(undo && {
          undo: async () => {
            try {
              await call(undo);
            } catch (error) {
              if (!(error instanceof ApiError && error.status === 409)) throw error;
              done({ message: t.toasts.changedSince });
            }
            await refresh();
          },
        }),
      });
      onClose();
    } catch {
      done({ message: t.notes.notSaved });
      setBusy(false);
    }
  };

  const writable = canWrite(note, permissions) && note.data.trashedAt === null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t.versions.title}
      className="w-[min(820px,calc(100%-32px))]"
      actions={
        <>
          <Button onClick={onClose}>{shared.common.close}</Button>
          {writable && rows.length > 0 && (
            <Button
              variant="ink"
              busy={busy}
              disabled={selected === CURRENT || !page.data}
              onClick={restore}
            >
              {t.versions.restore}
            </Button>
          )}
        </>
      }
    >
      <Versions
        versions={rows}
        selected={selected}
        onSelect={setChosen}
        status={list.isPending ? 'loading' : list.isError ? 'failed' : undefined}
        onRetry={() => void list.refetch()}
      >
        {page.isError ? (
          <Notice
            tone="danger"
            action={{ label: shared.common.retry, onAct: () => void page.refetch() }}
          >
            {t.versions.failedOne}
          </Notice>
        ) : page.data ? (
          <VersionText key={selected} note={note} content={page.data as JSONContent} />
        ) : (
          <Skeleton className="h-40 rounded-inner" />
        )}
      </Versions>
    </Dialog>
  );
}

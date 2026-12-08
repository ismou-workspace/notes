import {
  callEntityOperation,
  callEntityOperationJson,
  entityTarget,
  useDirectoryAccounts,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type NoteContent,
  NoteVersionListSchema,
  NoteVersionSchema,
} from '@ismou-workspace/notes-contracts';
import { attachmentIdOf, noteToMarkdown } from '@ismou-workspace/notes-contracts/editor';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  RowListSkeleton,
  Stack,
  Text,
  toast,
} from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import { fetchJson } from '@ismou-workspace/web-kit';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { type NoteEntity, noteImageUrl, noteOperationUrl } from '../notes/note-entity';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function HistoryBody({ note, onClose }: { note: NoteEntity; onClose: () => void }) {
  const messages = useMessages();
  const t = messages.history;
  const target = entityTarget(note);
  const versions = useQuery({
    queryKey: ['entities', NOTE_TYPE_ID, NOTE_OPERATIONS.versions, note.ownerId, note.id],
    queryFn: () =>
      callEntityOperationJson(target, NOTE_OPERATIONS.versions, NoteVersionListSchema, {
        method: 'GET',
      }),
  });
  const list = versions.data?.versions ?? [];
  const [picked, setPicked] = useState<string>();
  const shownId = picked ?? list[0]?.id;
  const version = useQuery({
    queryKey: ['entities', NOTE_TYPE_ID, NOTE_OPERATIONS.version, note.ownerId, note.id, shownId],
    enabled: shownId !== undefined,
    queryFn: ({ signal }) =>
      fetchJson(
        noteOperationUrl(note, NOTE_OPERATIONS.version, { id: shownId ?? '' }),
        NoteVersionSchema,
        { signal },
      ),
  });
  const authors = useDirectoryAccounts(
    list.flatMap((entry) => (entry.createdBy ? [entry.createdBy] : [])),
  );
  const restore = useMutation({
    mutationFn: (id: string) =>
      callEntityOperation(target, NOTE_OPERATIONS.restoreVersion, { body: { id } }),
    onSuccess: () => {
      toast(t.restored);
      onClose();
    },
  });

  const imageUrl = (src: string) => {
    const id = attachmentIdOf(src);
    return id ? noteImageUrl(note, id) : src;
  };

  return (
    <Stack gap="lg">
      <DialogHeader>
        <DialogTitle>{t.title}</DialogTitle>
        <DialogDescription>{t.description}</DialogDescription>
      </DialogHeader>
      <ErrorAlert title={t.loadFailed} error={versions.error} />
      {versions.isPending ? (
        <RowListSkeleton label={t.loading} rows={4} />
      ) : list.length === 0 ? (
        <Text muted>{t.empty}</Text>
      ) : (
        <div className="grid min-h-0 gap-4 md:grid-cols-3">
          <Stack gap="xs" className="max-h-96 overflow-y-auto" role="listbox" aria-label={t.title}>
            {list.map((entry, index) => {
              const author = entry.createdBy ? authors.get(entry.createdBy)?.name : undefined;
              return (
                <Button
                  key={entry.id}
                  variant={entry.id === shownId ? 'secondary' : 'ghost'}
                  role="option"
                  aria-selected={entry.id === shownId}
                  className="h-auto flex-col items-start py-2 text-left"
                  onClick={() => setPicked(entry.id)}
                >
                  <span className="font-medium">
                    {index === 0 ? t.current : dateFormat.format(new Date(entry.createdAt))}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {[author && t.by(author), t.words(entry.words)].filter(Boolean).join(' · ')}
                  </span>
                </Button>
              );
            })}
          </Stack>
          <div className="max-h-96 overflow-y-auto rounded-lg border p-4 md:col-span-2">
            {version.data ? (
              <Markdown transformUrl={imageUrl}>
                {noteToMarkdown(version.data.content as NoteContent)}
              </Markdown>
            ) : (
              <Text muted>{version.isPending ? t.loading : t.pick}</Text>
            )}
          </div>
        </div>
      )}
      <ErrorAlert title={t.restoreFailed} error={restore.error} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {messages.common.close}
        </Button>
        <Button
          disabled={!shownId || shownId === list[0]?.id}
          loading={restore.isPending}
          onClick={() => shownId && restore.mutate(shownId)}
        >
          {t.restore}
        </Button>
      </DialogFooter>
    </Stack>
  );
}

/** The note's earlier versions: each one read, and restored for everyone editing it. */
export function HistoryDialog({
  note,
  open,
  onOpenChange,
}: {
  note: NoteEntity;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        {open && <HistoryBody note={note} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

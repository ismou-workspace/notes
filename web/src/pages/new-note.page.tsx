import {
  AppAccount,
  AppBar,
  createEntity,
  entityTarget,
  invalidateEntities,
  updateEntity,
  useAppSession,
  useUndoable,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID, NoteKindSchema, NoteSchema } from '@ismou-workspace/notes-contracts';
import { AppPage, PageHead, PageState, Skeleton } from '@ismou-workspace/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { putPlaces } from '../api/places.api';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../app.paths';
import { memberOf, notePath } from '../features/notes/note-entity';
import { usePreferences } from '../features/notes/use-preferences';
import { useMessages } from '../translations';

/** Makes a note, then replaces itself by its address. */
export function NewNotePage() {
  const t = useMessages();
  const navigate = useNavigate();
  const { appId } = useAppSession();
  const queryClient = useQueryClient();
  const { done } = useUndoable();
  const { newNoteKind, loaded } = usePreferences();
  const [params] = useSearchParams();
  // Read once: coming back to the address makes no second note.
  const [asked] = useState(() => ({
    kind: NoteKindSchema.safeParse(params.get(NOTES_WEB_PARAMS.kind)).data,
    label: params.get(NOTES_WEB_PARAMS.label) ?? undefined,
    text: params.get(NOTES_WEB_PARAMS.text)?.trim() || undefined,
  }));
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const make = useCallback(async () => {
    setFailed(false);
    const kind = asked.kind ?? newNoteKind;
    try {
      const { entity } = await createEntity(
        {
          type: NOTE_TYPE_ID,
          providerId: appId,
          body: { kind, ...(asked.text && { markdown: asked.text }) },
        },
        NoteSchema,
      );
      if (asked.label) {
        // A label gone meanwhile leaves the note unfiled, not unmade.
        await putPlaces([{ ...memberOf(entity), labelIds: [asked.label] }]).catch(() => {});
      }
      await invalidateEntities(queryClient, NOTE_TYPE_ID);
      const from = asked.label ? `label:${asked.label}` : kind === 'list' ? 'lists' : undefined;
      navigate(notePath(entity, from), { replace: true, state: { fresh: !asked.text } });
      if (asked.text) {
        done({
          message: t.toasts.saved,
          undo: async () => {
            await updateEntity(entityTarget(entity), { body: { trashed: true } }, NoteSchema);
            await invalidateEntities(queryClient, NOTE_TYPE_ID);
          },
        });
      }
    } catch {
      setFailed(true);
    }
  }, [asked, newNoteKind, appId, queryClient, navigate, done, t]);

  useEffect(() => {
    if (!loaded || started.current) return;
    started.current = true;
    void make();
  }, [loaded, make]);

  return (
    <AppPage
      head={
        <PageHead
          title=""
          onBack={() => navigate(NOTES_WEB_PATHS.notes)}
          account={<AppAccount />}
        />
      }
      bar={<AppBar />}
    >
      {failed ? (
        <PageState state="broken" title={t.newNote.failed} action={{ onAct: make }} />
      ) : (
        <div role="status" aria-busy="true" className="mx-auto max-w-190">
          <Skeleton className="h-105 w-full rounded-box" />
        </div>
      )}
    </AppPage>
  );
}

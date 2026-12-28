import {
  APP_PROTOCOL_PATHS,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import {
  NOTES_API_PATHS,
  NOTES_TOPICS,
  type NotePreferences,
} from '@ismou-workspace/notes-contracts/api';
import { describe, expect, it, vi } from 'vitest';
import { notePreferences } from '../src/database/schema';
import { ADA, createNotesTest, json } from './support/notes-test-app';

const DEFAULTS: NotePreferences = {
  newNoteKind: 'page',
  offline: true,
  spellcheck: true,
  layout: 'grid',
  sort: 'recent',
};

describe('preferences', () => {
  it('has defaults, keeps the Display choices, and reports the change', async () => {
    const test = createNotesTest();
    const ada = test.signIn(ADA);
    const read = () => json<NotePreferences>(test.send(ada, 'GET', NOTES_API_PATHS.preferences));
    expect(await read()).toEqual(DEFAULTS);

    // What is set in Settings only is left alone.
    await test.send(ada, 'PATCH', NOTES_API_PATHS.preferences, { layout: 'list', offline: false });
    expect(await read()).toEqual({ ...DEFAULTS, layout: 'list' });
    await vi.waitFor(async () =>
      expect(await test.core.changes()).toContainEqual({
        kind: 'topic',
        accountId: ADA,
        topic: NOTES_TOPICS.preferences,
      }),
    );
  });

  it('goes with its account', async () => {
    const test = createNotesTest();
    await test.send(test.signIn(ADA), 'PATCH', NOTES_API_PATHS.preferences, { sort: 'title' });
    const notice = await test.app.request(APP_PROTOCOL_PATHS.events, {
      method: 'POST',
      headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE },
      body: await test.core.securityEvent(SECURITY_EVENTS.accountDeleted, ADA),
    });
    expect(notice.status).toBe(202);
    expect(test.database.select().from(notePreferences).all()).toEqual([]);
  });
});

import { checkSettings } from '@ismou-workspace/app-server/testing';
import {
  APP_PROTOCOL_PATHS,
  EXPORT_CONTENT_TYPE,
  fillPath,
  SETTINGS_CALL_PART,
  SETTINGS_PARAMS,
  SETTINGS_VOCABULARY,
  type SettingsOverview,
  type SettingsPage,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createPreferencesService } from '../src/modules/preferences/preferences.service';
import { createNoteSettings } from '../src/modules/preferences/preferences.settings';
import { ADA, createNotesTest, json, type NotesTest } from './support/notes-test-app';

const path = (route: string, params: Record<string, string> = {}, locale = 'en') =>
  `${fillPath(route, { scope: 'account', ...params })}?${SETTINGS_PARAMS.locale}=${locale}&${SETTINGS_PARAMS.vocabulary}=${SETTINGS_VOCABULARY}`;

const headers = async (test: NotesTest) => ({
  authorization: `Bearer ${await test.core.settingsToken({ accountId: ADA, scope: 'account' })}`,
});

const page = async (test: NotesTest, locale = 'en') =>
  json<SettingsPage>(
    test.app.request(path(APP_PROTOCOL_PATHS.settingsPage, { page: 'main' }, locale), {
      headers: await headers(test),
    }),
  );

describe('notes settings', () => {
  it('is a well-formed page with a handler for each piece', async () => {
    const { database } = createNotesTest();
    const preferences = createPreferencesService({ database });
    const definition = createNoteSettings({
      preferences: () => preferences,
      files: async function* () {},
    });
    const call = { accountId: ADA, locale: 'en' as const, of: undefined, vocabulary: 1 };
    await expect(checkSettings(definition, call)).resolves.toHaveLength(1);
  });

  it('shows and changes how notes are written', async () => {
    const test = createNotesTest();
    expect(JSON.stringify(await page(test, 'fr'))).toContain('Travailler hors ligne');
    const changed = await test.app.request(
      path(APP_PROTOCOL_PATHS.settingsPage, { page: 'main' }),
      {
        method: 'PATCH',
        headers: { ...(await headers(test)), 'content-type': 'application/json' },
        body: JSON.stringify({ values: { 'new-note-kind': 'list', offline: false } }),
      },
    );
    expect(changed.status).toBe(200);
    const overview = await json<SettingsOverview>(
      test.app.request(path(APP_PROTOCOL_PATHS.settingsOverview), {
        headers: await headers(test),
      }),
    );
    expect(overview.summary).toBe('Online only');
  });

  it('downloads every note as a tar', async () => {
    const test = createNotesTest();
    await test.createNote(ADA, { title: 'Kept' });
    const form = new FormData();
    form.set(SETTINGS_CALL_PART, JSON.stringify({ input: {} }));
    const download = await test.app.request(
      path(APP_PROTOCOL_PATHS.settingsAction, { action: 'export-all' }),
      { method: 'POST', headers: await headers(test), body: form },
    );
    expect(download.status).toBe(200);
    expect(download.headers.get('content-type')).toBe(EXPORT_CONTENT_TYPE);
    expect(download.headers.get('content-disposition')).toMatch(/notes-\d{4}-\d{2}-\d{2}\.tar/);
    expect(await download.text()).toContain('Kept.md');
  });
});

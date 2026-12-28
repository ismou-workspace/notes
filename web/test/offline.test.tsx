import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FakeConnection } from './support/live';
import { fillDocument } from './support/live';
import { ME, note, renderNotesApp } from './support/notes-app';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const goOffline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

const plans = note({ title: 'Plans' });
const path = `/notes/${plans.ownerId}/${plans.id}`;

const open = (live: (connection: FakeConnection) => void) =>
  renderNotesApp({ notes: [plans], path, live });

describe('without the network', () => {
  it('writes in a note this device holds, as the server last allowed', async () => {
    goOffline();
    open(({ events, document }) => {
      fillDocument(document, 'Plans', ['Kept here']);
      events.loaded(true);
    });
    expect(await screen.findByText('Kept here')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByLabelText('Text').getAttribute('contenteditable')).toBe('true'),
    );
  });

  it('says a note never opened here isn’t on the device', async () => {
    goOffline();
    open(({ events }) => events.loaded());
    expect(await screen.findByText('This note isn’t on this device yet')).toBeTruthy();
  });

  it('refuses to make a note', async () => {
    const app = renderNotesApp({ notes: [plans] });
    await screen.findByRole('link', { name: 'Plans' });
    goOffline();
    fireEvent.keyDown(document.body, { key: 'c' });
    expect(await screen.findByText(/You’re offline/)).toBeTruthy();
    expect(app.router.state.location.pathname).toBe('/');
  });
});

describe('offline work turned off', () => {
  it('keeps no copy, and deletes those there were', async () => {
    const deleteDatabase = vi.fn();
    const databases = async () => [
      { name: `ismou-notes/${ME}/a/b` },
      { name: 'ismou-notes/another/a/b' },
    ];
    vi.stubGlobal('indexedDB', { deleteDatabase, databases });
    const app = renderNotesApp({ notes: [plans], path, preferences: { offline: false } });
    await waitFor(() => expect(app.connections).toHaveLength(1));
    expect(app.connections[0]?.options.store).toBeUndefined();
    expect(deleteDatabase.mock.calls).toEqual([[`ismou-notes/${ME}/a/b`]]);
  });
});

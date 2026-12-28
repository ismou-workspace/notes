import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emailAddress } from '../src/features/export/send-by-email';
import {
  failure,
  json,
  ME,
  note,
  renderNotesApp,
  type SentRequest,
  sharedNote,
} from './support/notes-app';

afterEach(() => vi.unstubAllGlobals());

const doc = (text: string) => ({
  type: 'doc',
  content: [
    { type: 'title', content: [{ type: 'text', text: 'Plans' }] },
    { type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) },
  ],
});
const version = {
  id: 'v1',
  createdAt: '2026-12-02T10:00:00.000Z',
  createdBy: ME,
  title: 'Plans',
  words: 2,
};

async function openVersions(intercept: (request: SentRequest) => Response | undefined) {
  const plans = note({ title: 'Plans' });
  const app = renderNotesApp({ notes: [plans], intercept });
  fireEvent.contextMenu(await screen.findByRole('link', { name: 'Plans' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Version history' }));
  return app;
}

const answers =
  (versions: (typeof version)[], text = 'Old words') =>
  ({ path }: SentRequest) => {
    if (path.endsWith('/operations/versions')) return json({ versions });
    if (path.endsWith('/operations/version')) return json({ ...version, content: doc(text) });
    return undefined;
  };

describe('version history', () => {
  it('shows the newest earlier version, restores it and takes that back', async () => {
    const app = await openVersions(answers([version]));
    expect(await screen.findByText('Old words')).toBeTruthy();
    expect(screen.getByText('Ada, 2 words', { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore this version' }));

    expect(await screen.findByText(/Version restored/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.requests('POST', 'restore-version')).toHaveLength(2));
    expect(app.requests('POST', 'restore-version')[0]?.body).toEqual({ id: 'v1' });
    expect(app.requests('POST', 'restore-version')[1]?.body).toEqual({ id: 'v1', revision: 2 });
  });

  it('says an empty version', async () => {
    await openVersions(answers([version], ''));
    expect(await screen.findByText('This version is empty.')).toBeTruthy();
  });

  it('says there is none yet', async () => {
    await openVersions(answers([]));
    expect(await screen.findByText(/No earlier versions yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore this version' })).toBeNull();
  });

  it('says the history couldn’t be loaded', async () => {
    await openVersions(({ path }) =>
      path.endsWith('/operations/versions') ? failure('No.', 500) : undefined,
    );
    expect(await screen.findByText(/version history could not be loaded/i)).toBeTruthy();
  });
});

describe('leaving a note', () => {
  it('asks, gives the access up and forgets the device’s copy', async () => {
    const deleteDatabase = vi.fn();
    vi.stubGlobal('indexedDB', { deleteDatabase });
    const theirs = sharedNote({ title: 'Theirs' });
    const app = renderNotesApp({
      notes: [theirs],
      intercept: ({ method, path }) =>
        method === 'DELETE' && path.includes('/shares/')
          ? new Response(null, { status: 204 })
          : undefined,
    });
    fireEvent.contextMenu(await screen.findByRole('link', { name: 'Theirs' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Leave' }));
    expect(await screen.findByText('Leave “Theirs”?')).toBeTruthy();
    expect(app.requests('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));

    expect(await screen.findByText('You left “Theirs”')).toBeTruthy();
    expect(deleteDatabase).toHaveBeenCalledWith(`ismou-notes/${ME}/${theirs.ownerId}/${theirs.id}`);
  });
});

describe('sending by email', () => {
  it('puts the text in the address while it fits', () => {
    const { url, copy } = emailAddress('http://core.test/', 'Plans', 'Words');
    expect(copy).toBe(false);
    expect(new URL(url).searchParams.get('url')).toBe('mailto:?subject=Plans&body=Words');
  });

  it('keeps only the subject for a text too long, to be copied', () => {
    const { url, copy } = emailAddress('http://core.test/', 'Plans', 'é'.repeat(3000));
    expect(copy).toBe(true);
    expect(new URL(url).searchParams.get('url')).toBe('mailto:?subject=Plans');
  });
});

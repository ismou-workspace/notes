import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { listNote, note, renderNotesApp, type SentRequest, sharedNote } from './support/notes-app';

async function menuOf(title: string) {
  const link = await screen.findByRole('link', { name: title });
  fireEvent.contextMenu(link);
  await screen.findByRole('menu');
}

const names = () => screen.queryAllByRole('menuitem').map((item) => item.textContent);
const choose = (name: RegExp) => fireEvent.click(screen.getByRole('menuitem', { name }));
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
const bodies = (requests: SentRequest[]) => requests.map((one) => one.body);

describe('the menu of a note', () => {
  it('gives its owner everything', async () => {
    renderNotesApp({ notes: [note({ title: 'Plans' })] });
    await menuOf('Plans');

    expect(names()).toEqual([
      'Open',
      'Pin',
      'Share',
      'Labels and colour',
      'Duplicate',
      'Export',
      'Version history',
      'ArchiveE',
      'Move to TrashDel',
    ]);
  });

  it('gives a writer no way to trash it, a reader no way to change it', async () => {
    renderNotesApp({
      notes: [sharedNote({ title: 'Theirs' }, ['read', 'write']), sharedNote({ title: 'Read' })],
    });
    await menuOf('Theirs');
    expect(names()).toContain('Labels and colour');
    expect(names()).not.toContain('Move to TrashDel');
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());

    await menuOf('Read');
    expect(names()).toEqual([
      'Open',
      'Pin',
      'See who has access',
      'Labels and colour',
      'Duplicate',
      'Export',
      'Version history',
      'ArchiveE',
      'Leave',
    ]);
  });

  it('pins and takes the pin back', async () => {
    const plans = note({ title: 'Plans' });
    const app = renderNotesApp({ notes: [plans] });
    await menuOf('Plans');
    await choose(/^Pin$/);

    expect(await screen.findByText('Pinned', { selector: ':not(svg)' })).toBeTruthy();
    await undo();

    await waitFor(() => expect(app.requests('PUT', '/api/places')).toHaveLength(2));
    const member = { ownerId: plans.ownerId, noteId: plans.id };
    expect(bodies(app.requests('PUT', '/api/places'))).toEqual([
      { places: [{ ...member, pinned: true }] },
      { places: [{ ...member, pinned: false }] },
    ]);
  });

  it('moves to the trash and back', async () => {
    const app = renderNotesApp({ notes: [note({ title: 'Plans' })] });
    await menuOf('Plans');
    await choose(/Move to Trash/);

    expect(await screen.findByText('No notes yet')).toBeTruthy();
    await undo();

    expect(await screen.findByRole('link', { name: 'Plans' })).toBeTruthy();
    expect(bodies(app.requests('PATCH'))).toEqual([{ trashed: true }, { trashed: false }]);
  });

  it('gives a note a colour, and the former one back', async () => {
    const app = renderNotesApp({ notes: [note({ title: 'Plans', color: 'mint' })] });
    await menuOf('Plans');
    await choose(/Labels and colour/);
    await choose(/^Colour$/);
    fireEvent.click(await screen.findByRole('button', { name: 'Coral' }));

    expect(await screen.findByText('Colour changed')).toBeTruthy();
    await undo();

    await waitFor(() => expect(app.requests('PATCH')).toHaveLength(2));
    expect(bodies(app.requests('PATCH'))).toEqual([{ color: 'coral' }, { color: 'mint' }]);
  });

  it('changes a list, and undoes it from the revision it made', async () => {
    const app = renderNotesApp({
      path: '/lists',
      notes: [
        listNote([
          ['Milk', true],
          ['Eggs', false],
        ]),
      ],
    });
    await menuOf('Shopping');
    await choose(/Checklist/);
    await choose(/Uncheck all/);

    expect(await screen.findByText('All items unchecked')).toBeTruthy();
    await undo();

    await waitFor(() => expect(app.requests('POST', 'restore-version')).toHaveLength(1));
    expect(app.requests('POST', '/items')[0]?.body).toEqual({ action: 'uncheck-all' });
    expect(app.requests('POST', 'restore-version')[0]?.body).toEqual({ id: 'v1', revision: 2 });
  });

  it('restores from the trash, or deletes for good after asking', async () => {
    const app = renderNotesApp({
      path: '/?show=trash',
      notes: [note({ title: 'Old', trashedAt: '2026-12-20T10:00:00.000Z' })],
    });
    await menuOf('Old');
    expect(names()).toEqual(['Open', 'Restore', 'Delete permanently']);
    await choose(/Delete permanently/);

    expect(await screen.findByText('Permanently delete this note?')).toBeTruthy();
    expect(app.requests('DELETE')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Trash is empty')).toBeTruthy();
    expect(app.requests('DELETE')).toHaveLength(1);
  });

  it('empties the trash after asking', async () => {
    const app = renderNotesApp({
      path: '/?show=trash',
      notes: [note({ title: 'Old', trashedAt: '2026-12-20T10:00:00.000Z' })],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Empty trash' }));
    const [confirm] = screen.getAllByRole('button', { name: 'Empty trash' }).slice(-1);
    fireEvent.click(confirm as HTMLElement);

    expect(await screen.findByText('Trash emptied')).toBeTruthy();
    expect(app.requests('DELETE', '/api/trash')).toHaveLength(1);
  });
});

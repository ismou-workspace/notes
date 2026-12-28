import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, note, renderNotesApp, sharedNote } from './support/notes-app';

async function choose(...titles: string[]) {
  await screen.findByRole('link', { name: titles[0] });
  for (const title of titles) {
    fireEvent.keyDown(screen.getByRole('link', { name: title }), { key: 'x' });
  }
  return screen.getByRole('toolbar');
}

const actionNames = (bar: HTMLElement) =>
  within(bar)
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'));

describe('choosing several notes', () => {
  it('files ten notes in one request, and takes it back', async () => {
    const notes = Array.from({ length: 10 }, (_, index) => note({ title: `Note ${index}` }));
    const app = renderNotesApp({ notes });
    const bar = await choose(...notes.map((one) => one.data.title));
    fireEvent.click(within(bar).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText('10 notes: archived')).toBeTruthy();
    expect(app.requests('PUT', '/api/places')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.requests('PUT', '/api/places')).toHaveLength(2));
  });

  it('hides the colour and the trash when one of them is someone else’s to read', async () => {
    renderNotesApp({ notes: [note({ title: 'Mine' }), sharedNote({ title: 'Theirs' })] });
    const bar = await choose('Mine', 'Theirs');
    const names = actionNames(bar);

    expect(names).toContain('Pin');
    expect(names).not.toContain('Colour');
    expect(names).not.toContain('Move to Trash');
  });

  it('says how many could not be changed, and undoes the others', async () => {
    const kept = note({ title: 'Stays' });
    const app = renderNotesApp({
      notes: [note({ title: 'Goes' }), kept],
      intercept: ({ method, path }) =>
        method === 'PATCH' && path.endsWith(kept.id) ? failure('No.', 500) : undefined,
    });
    const bar = await choose('Goes', 'Stays');
    fireEvent.pointerDown(within(bar).getByRole('button', { name: 'More actions' }), {
      button: 0,
      pointerType: 'mouse',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Move to Trash' }));

    expect(await screen.findByText('1 of 2 notes couldn’t be changed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.requests('PATCH')).toHaveLength(3));
  });

  it('archives the focused card with E', async () => {
    const app = renderNotesApp({ notes: [note({ title: 'Plans' })] });
    const link = await screen.findByRole('link', { name: 'Plans' });
    link.focus();
    fireEvent.keyDown(link, { key: 'e' });

    expect(await screen.findByText('Archived')).toBeTruthy();
    expect(app.requests('PUT', '/api/places')).toHaveLength(1);
  });
});

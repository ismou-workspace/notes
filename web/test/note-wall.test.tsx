import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, listNote, note, renderNotesApp, sharedNote, TOM } from './support/notes-app';

describe('the wall', () => {
  it.each([
    ['/', 'No notes yet'],
    ['/lists', 'No lists yet'],
    ['/?show=mine', 'You have no notes of your own'],
    ['/?show=shared', 'No notes shared with you'],
    ['/?show=by-me', 'You haven’t shared any notes'],
    ['/?show=image', 'No notes with images'],
    ['/?show=archive', 'Nothing archived'],
    ['/?show=trash', 'Trash is empty'],
  ])('says what %s will hold', async (path, title) => {
    renderNotesApp({ path });
    expect(await screen.findByText(title)).toBeTruthy();
  });

  it('shows pages and lists as cards, with who shared them', async () => {
    renderNotesApp({
      notes: [
        sharedNote({ title: 'Tarot rules', tasks: { total: 2, done: 1 } }),
        listNote([['Cream', false]], { tasks: { total: 3, done: 0 } }),
      ],
    });
    expect(await screen.findByRole('link', { name: 'Tarot rules' })).toBeTruthy();
    expect(screen.getByText('2 more')).toBeTruthy();
    expect(await screen.findByText('1 of 2 done, From Tom')).toBeTruthy();
    expect(TOM).toBeTruthy();
  });

  it('shows the date and the rows in List', async () => {
    renderNotesApp({ notes: [note({ title: 'Kitchen paint' })], preferences: { layout: 'list' } });
    const row = await screen.findByRole('link', { name: /Kitchen paint/ });
    expect(row.textContent).toContain('Build the floor first');
  });

  it('ticks from the card without opening the note', async () => {
    const list = listNote([['Cream', false]]);
    const { requests, router } = renderNotesApp({ notes: [list] });
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Cream' }));
    await waitFor(() => expect(requests('POST', '/operations/items')).toHaveLength(1));
    expect(requests('POST', '/operations/items')[0]?.body).toEqual({
      action: 'check',
      checked: true,
      items: [{ index: 0, text: 'Cream' }],
    });
    expect(router.state.location.pathname).toBe('/');
  });

  it('puts a tick back when the list changed, and says so', async () => {
    renderNotesApp({
      notes: [listNote([['Cream', false]])],
      intercept: ({ path }) =>
        path.endsWith('/items') ? failure('This item changed. Look again.', 409) : undefined,
    });
    const box = (await screen.findByRole('checkbox', { name: 'Cream' })) as HTMLInputElement;
    fireEvent.click(box);
    expect(await screen.findByText('This list changed. Look again.')).toBeTruthy();
    await waitFor(() => expect(box.checked).toBe(false));
  });

  it('disables the circles of a list only read', async () => {
    const list = listNote([['Cream', false]]);
    renderNotesApp({
      notes: [{ ...list, ownerId: TOM, access: { permissions: ['read'], via: null } }],
    });
    const box = (await screen.findByRole('checkbox', { name: 'Cream' })) as HTMLInputElement;
    expect(box.disabled).toBe(true);
  });

  it('says the notes couldn’t be loaded, and tries again', async () => {
    let fails = true;
    renderNotesApp({
      notes: [note()],
      intercept: ({ path }) =>
        fails && path.endsWith('/entities/notes.note') ? failure('Broken.', 500) : undefined,
    });
    await screen.findByText('Your notes couldn’t be loaded', {}, { timeout: 15_000 });
    fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Plans' })).toBeTruthy();
    expect(screen.getByText('Up to date')).toBeTruthy();
  });

  it('finds notes from the address on the wall, archived ones too', async () => {
    renderNotesApp({
      path: '/search?q=old',
      notes: [
        note({ title: 'Old plans', mine: { pinned: false, archived: true, labelIds: [] } }),
        note({ title: 'Other' }),
      ],
    });
    expect(await screen.findByRole('link', { name: 'Old plans' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull();
    expect(screen.getByText('“old”')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Display' })).toBeTruthy();
  });

  it('keeps Display’s view for the account', async () => {
    const { requests } = renderNotesApp({ notes: [note()] });
    fireEvent.keyDown(await screen.findByRole('button', { name: 'Display' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'List' }));
    await waitFor(() =>
      expect(requests('PATCH', '/preferences')[0]?.body).toEqual({ layout: 'list' }),
    );
    expect(await screen.findByRole('link', { name: /Plans/ })).toBeTruthy();
  });
});

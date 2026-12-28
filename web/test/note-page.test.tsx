import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readTitle } from '../src/features/editor/title-binding';
import { listNote, note, renderNotesApp, sharedNote } from './support/notes-app';

const pathOf = (entity: { ownerId: string; id: string }) => `/notes/${entity.ownerId}/${entity.id}`;
const titleField = () => screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Title' });

describe('the page of a note', () => {
  it('writes its title into the shared document', async () => {
    const plans = note({ title: 'Plans', excerpt: 'Build the floor' });
    const app = renderNotesApp({ path: pathOf(plans), notes: [plans] });
    const field = await titleField();
    expect(field.value).toBe('Plans');
    expect(await screen.findByText('Build the floor')).toBeTruthy();

    fireEvent.change(field, { target: { value: 'Plans\nfor May' } });
    const fragment = app.connections[0]?.document.getXmlFragment('default');
    expect(fragment && readTitle(fragment)).toBe('Plans for May');
  });

  it('is only read by who may not write it, and says who shared it', async () => {
    const theirs = sharedNote({ title: 'Theirs' });
    renderNotesApp({ path: pathOf(theirs), notes: [theirs] });

    expect((await titleField()).readOnly).toBe(true);
    expect(await screen.findByText(/Tom shared this note with you/)).toBeTruthy();
  });

  it('says it can no longer be written, once it was', async () => {
    const theirs = sharedNote({ title: 'Theirs' }, ['read', 'write']);
    const app = renderNotesApp({ path: pathOf(theirs), notes: [theirs] });
    await waitFor(async () => expect((await titleField()).readOnly).toBe(false));
    act(() => app.connections[0]?.events.access(false));

    expect(await screen.findByText(/You can no longer edit this note/)).toBeTruthy();
  });

  it('can’t be opened once it is no longer shared', async () => {
    const theirs = sharedNote({ title: 'Theirs' });
    renderNotesApp({
      path: pathOf(theirs),
      notes: [theirs],
      live: ({ events }) => events.refused('forbidden'),
    });
    expect(await screen.findByText('This note can’t be opened')).toBeTruthy();
  });

  it('says a note that isn’t there can’t be opened', async () => {
    renderNotesApp({ path: '/notes/nobody/nothing' });
    expect(await screen.findByText('This note can’t be opened')).toBeTruthy();
  });

  it('shows a trashed note with its way back', async () => {
    const old = note({ title: 'Old', trashedAt: new Date().toISOString() });
    const app = renderNotesApp({ path: pathOf(old), notes: [old] });

    expect(await screen.findByText(/permanently deleted in 30 days/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(app.requests('PATCH')[0]?.body).toEqual({ trashed: false }));
  });
});

describe('the page of a list', () => {
  it('ticks in the live document, and adds an item', async () => {
    const shopping = listNote([['Milk', false]]);
    const app = renderNotesApp({ path: pathOf(shopping), notes: [shopping] });
    const circle = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'Done: Milk' });
    fireEvent.click(circle);

    expect(await screen.findByText(/1 of 1 done/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(2));
    expect(app.requests('POST', '/items')).toHaveLength(0);
  });

  it('shows a reader circles they can’t tick', async () => {
    const theirs = sharedNote({
      kind: 'list',
      items: [{ index: 0, text: 'Milk', checked: false, depth: 0 }],
      tasks: { total: 1, done: 0 },
    });
    renderNotesApp({ path: pathOf(theirs), notes: [theirs] });

    expect((await screen.findByRole<HTMLInputElement>('checkbox')).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Add item' })).toBeNull();
  });
});

describe('a new note', () => {
  it('is made, filed under its label, and dropped if left empty', async () => {
    const app = renderNotesApp({ path: `/new?kind=page&label=${crypto.randomUUID()}` });
    const field = await titleField();
    expect(field.value).toBe('');
    expect(app.router.state.location.pathname).toContain('/notes/');
    expect(app.requests('PUT', '/api/places')).toHaveLength(1);
    await screen.findByRole('textbox', { name: 'Text' });

    await act(() => app.router.navigate('/'));
    await waitFor(() => expect(app.requests('DELETE')).toHaveLength(1));
  });

  it('stays once something is in it', async () => {
    const app = renderNotesApp({ path: '/new?kind=page' });
    const field = await titleField();
    fireEvent.change(field, { target: { value: 'Keep me' } });
    await act(() => app.router.navigate('/'));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(app.requests('DELETE')).toHaveLength(0);
  });

  it('keeps the text it was given, and offers to take it back', async () => {
    const app = renderNotesApp({ path: '/new?kind=page&text=Hello' });

    expect(await screen.findByText('Note saved')).toBeTruthy();
    expect(app.requests('POST')[0]?.body).toEqual({ kind: 'page', markdown: 'Hello' });
    await act(() => app.router.navigate('/'));
    expect(app.requests('DELETE')).toHaveLength(0);
  });
});

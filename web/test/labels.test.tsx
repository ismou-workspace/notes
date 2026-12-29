import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, label, note, renderNotesApp } from './support/notes-app';

const filed = (title: string, ids: string[]) =>
  note({ title, mine: { pinned: false, archived: false, labelIds: ids } });

async function openPicker(...titles: string[]) {
  await screen.findByRole('link', { name: titles[0] });
  for (const title of titles) {
    fireEvent.keyDown(screen.getByRole('link', { name: title }), { key: 'x' });
  }
  fireEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Labels' }));
  return screen.findByRole('dialog');
}

const done = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }));

describe('labels', () => {
  it('leaves a half tick alone, and changes only what was pressed', async () => {
    const trips = label('Trips');
    const house = label('House');
    const app = renderNotesApp({
      labels: [trips, house],
      notes: [filed('One', [trips.id]), filed('Two', [])],
    });
    const dialog = await openPicker('One', 'Two');
    const half = await within(dialog).findByRole<HTMLInputElement>('checkbox', { name: 'Trips' });
    expect(half.indeterminate).toBe(true);
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'House' }));
    done();

    expect(await screen.findByText('Labels updated')).toBeTruthy();
    expect(app.state.notes.map((one) => one.data.mine.labelIds)).toEqual([
      [trips.id, house.id],
      [house.id],
    ]);
  });

  it('makes a label while filing, and undoes both', async () => {
    const app = renderNotesApp({ notes: [filed('One', [])] });
    const dialog = await openPicker('One');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'New label' }), {
      target: { value: 'Holidays' },
    });
    done();

    expect(await screen.findByText('Labels updated')).toBeTruthy();
    expect(app.requests('POST', '/api/labels')[0]?.body).toMatchObject({
      name: 'Holidays',
      color: 'lilac',
    });
    expect(app.state.notes[0]?.data.mine.labelIds).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.state.labels).toHaveLength(0));
  });

  it('shows each label’s notes, and says a taken name under the field', async () => {
    const trips = label('Trips');
    renderNotesApp({
      path: '/labels',
      labels: [trips],
      notes: [filed('One', [trips.id])],
      intercept: ({ method, path }) =>
        method === 'POST' && path === '/api/labels' ? failure('Used.', 409) : undefined,
    });
    expect(await screen.findByText('1 note')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New label' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    expect(await screen.findByText('Give it a name.')).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Trips' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('This name is already in use.')).toBeTruthy();
  });

  it('deletes a label from its page, and brings it back with its notes', async () => {
    const trips = label('Trips');
    const app = renderNotesApp({
      path: `/labels/${trips.id}`,
      labels: [trips],
      notes: [filed('One', [trips.id])],
    });
    await screen.findByRole('link', { name: 'One' });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
      button: 0,
      pointerType: 'mouse',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete label' }));

    await waitFor(() => expect(app.router.state.location.pathname).toBe('/labels'));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(app.state.labels).toHaveLength(1));
    expect(app.state.notes[0]?.data.mine.labelIds).toEqual([app.state.labels[0]?.id]);
  });

  it("shows a label's notes as written sheets, with their title and text", async () => {
    const trips = label('Trips');
    const packing = filed('Packing', [trips.id]);
    renderNotesApp({
      path: '/labels',
      labels: [trips],
      notes: [{ ...packing, data: { ...packing.data, excerpt: 'Swimsuits and sunscreen' } }],
    });
    expect(await screen.findByText('Packing')).toBeTruthy();
    expect(screen.getByText('Swimsuits and sunscreen')).toBeTruthy();
  });

  it('says a label is gone', async () => {
    renderNotesApp({ path: '/labels/l1' });
    expect(await screen.findByText('This label no longer exists')).toBeTruthy();
  });
});

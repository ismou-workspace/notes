import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useNoteLocation } from '../src/features/notes/use-note-location';

const wrapperAt = (url: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
  };

const locationAt = (url: string) =>
  renderHook(() => useNoteLocation(), { wrapper: wrapperAt(url) }).result.current;

describe('where the notes screen stands', () => {
  it('knows the page from the address, and the note open on its own page', () => {
    expect(locationAt('/').page).toBe('overview');
    expect(locationAt('/archive').page).toBe('archive');
    expect(locationAt('/trash').page).toBe('trash');
    expect(locationAt('/notes/ada/n1')).toMatchObject({
      page: 'note',
      opened: { ownerId: 'ada', noteId: 'n1' },
    });
  });

  it('reads the filters of the overview only, ignoring a show it does not know', () => {
    expect(locationAt('/?label=home&show=mine&q=%20milk ')).toMatchObject({
      labelId: 'home',
      show: 'mine',
      search: 'milk',
    });
    expect(locationAt('/?show=everything').show).toBe('all');
    expect(locationAt('/archive?label=home').labelId).toBeUndefined();
  });

  it('writes the overview’s address, leaving out what is the default', () => {
    const { overviewTo } = locationAt('/');

    expect(overviewTo()).toBe('/');
    expect(overviewTo({ show: 'all' })).toBe('/');
    expect(overviewTo({ labelId: 'home', show: 'shared' })).toBe('/?label=home&show=shared');
  });

  it('opens a note, the address following', () => {
    const { result } = renderHook(() => useNoteLocation(), { wrapper: wrapperAt('/') });

    act(() => result.current.openNote({ ownerId: 'ada', id: 'n1' }));

    expect(result.current).toMatchObject({
      page: 'note',
      opened: { ownerId: 'ada', noteId: 'n1' },
    });
  });
});

import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { notePath } from '../src/features/notes/note-entity';
import { useNoteLocation } from '../src/features/notes/use-note-location';

function at(path: string) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
  );
  return renderHook(() => ({ location: useNoteLocation(), address: useLocation() }), { wrapper });
}

describe('where one is', () => {
  it.each([
    ['/', 'notes'],
    ['/lists', 'lists'],
    ['/labels', 'labels'],
    ['/labels/l1', 'labels'],
    ['/search?q=a', 'notes'],
    ['/new?kind=page', 'notes'],
    ['/notes/o/n', 'notes'],
    ['/notes/o/n?from=lists', 'lists'],
    ['/notes/o/n?from=label%3Al1', 'labels'],
  ])('%s is in %s', (path, section) => {
    expect(at(path).result.current.location.section).toBe(section);
  });

  it('knows the note open, the label, the filter and the search', () => {
    expect(at('/notes/o/n').result.current.location.opened).toEqual({ ownerId: 'o', noteId: 'n' });
    expect(at('/labels/l1').result.current.location.labelId).toBe('l1');
    expect(at('/?show=archive').result.current.location.show).toBe('archive');
    expect(at('/?show=nothing').result.current.location.show).toBeUndefined();
    expect(at('/search?q=%20tree%20').result.current.location.search).toBe('tree');
  });

  it('goes Back to the place a note was opened from', () => {
    expect(at('/notes/o/n').result.current.location.backPath).toBe('/');
    expect(at('/notes/o/n?from=lists').result.current.location.backPath).toBe('/lists');
    expect(at('/notes/o/n?from=label%3Al1').result.current.location.backPath).toBe('/labels/l1');
  });

  it('opens a note saying where from', () => {
    const { result } = at('/labels/l1');
    act(() => result.current.location.openNote({ ownerId: 'o', id: 'n' }));
    expect(result.current.address.pathname).toBe('/notes/o/n');
    expect(result.current.location.backPath).toBe('/labels/l1');
    expect(notePath({ ownerId: 'o', id: 'n' })).toBe('/notes/o/n');
  });

  it.each([
    ['/', '/'],
    ['/lists', '/lists'],
    ['/labels/l1', '/'],
    ['/notes/o/n', '/'],
  ])('shows a filter from %s on %s', (path, wall) => {
    const { result } = at(path);
    act(() => result.current.location.showTo('trash'));
    expect(result.current.address.pathname).toBe(wall);
    expect(result.current.location.show).toBe('trash');
  });
});

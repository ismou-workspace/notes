import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderNotesApp } from './support/notes-app';

describe('the frame', () => {
  it.each(['/', '/lists', '/labels'])(
    '%s has the three words, Display and the bar',
    async (path) => {
      renderNotesApp({ path });
      for (const name of ['Notes', 'Lists', 'Labels']) {
        expect(await screen.findByRole('link', { name })).toBeTruthy();
      }
      expect(screen.getByRole('button', { name: 'Display' })).toBeTruthy();
      expect(screen.getByRole('textbox')).toBeTruthy();
    },
  );

  it('says a page that doesn’t exist', async () => {
    renderNotesApp({ path: '/nowhere' });
    expect(await screen.findByText('This page doesn’t exist')).toBeTruthy();
  });
});

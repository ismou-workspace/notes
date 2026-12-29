import { render, screen } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { LinkDialog } from '../src/features/editor/link-dialog';

// The dialog reads the selection's link only: a stub is enough.
const editor = { getAttributes: () => ({}) } as unknown as Editor;

describe('the link dialog', () => {
  it('names its field "Link" for assistive tech, without a visible label under the title', () => {
    render(<LinkDialog editor={editor} onClose={() => {}} />);

    expect(screen.getByRole('textbox', { name: 'Link' })).toBeTruthy();
    expect(screen.getByText('Link', { selector: 'label' }).className).toContain('sr-only');
  });
});

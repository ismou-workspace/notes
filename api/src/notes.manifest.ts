import type { AppManifestDeclaration } from '@ismou-workspace/contracts';
import { noteType } from '@ismou-workspace/notes-contracts';

export const notesManifest: AppManifestDeclaration = {
  id: 'notes',
  name: 'Notes',
  description: 'Write notes, checklists and ideas, and edit them together in real time.',
  // It provides notes and shares them; it reads who people are to show who is editing.
  permissions: [
    'account:read',
    'directory:read',
    'notes.note:read',
    'notes.note:write',
    'notes.note:share',
  ],
  types: [noteType],
};

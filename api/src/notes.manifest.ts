import type { AppManifestDeclaration } from '@ismou-workspace/contracts';
import { driveItemType } from '@ismou-workspace/drive-contracts';
import { noteType } from '@ismou-workspace/notes-contracts';

export const notesManifest: AppManifestDeclaration = {
  id: 'notes',
  name: 'Notes',
  description: 'Write notes, lists and ideas, and edit them together in real time.',
  tint: 'peach',
  goKey: 'n',
  settings: { scopes: ['account'], place: 'apps' },
  search: '/search',
  commands: [
    { id: 'new-note', icon: 'note-pencil', path: '/new?kind=page' },
    { id: 'new-list', icon: 'list-checks', path: '/new?kind=list' },
    { id: 'save-note', icon: 'note', path: '/new?kind=page', accepts: 'text', suits: 'sentence' },
  ],
  messages: {
    en: {
      commands: {
        'new-note': { label: 'New note', keywords: ['write', 'page'] },
        'new-list': { label: 'New list', keywords: ['checklist', 'todo', 'tasks'] },
        'save-note': { label: 'Save “{text}” as a note', keywords: ['note', 'remember'] },
      },
    },
    fr: {
      commands: {
        'new-note': { label: 'Nouvelle note', keywords: ['écrire', 'page'] },
        'new-list': { label: 'Nouvelle liste', keywords: ['cases', 'à faire', 'tâches'] },
        'save-note': { label: 'Garder « {text} » en note', keywords: ['noter', 'retenir'] },
      },
    },
  },
  // It provides notes and shares them; it reads who people are to show who is editing, and Drive
  // to put a file in a note.
  permissions: [
    'account:read',
    'directory:read',
    'notes.note:read',
    'notes.note:write',
    'notes.note:share',
    'drive.item:read',
  ],
  // With the types they live in, whose permissions are not asked.
  types: [noteType, driveItemType],
};

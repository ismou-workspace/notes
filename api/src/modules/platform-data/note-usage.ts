import type { UsageAnswer } from '@ismou-workspace/contracts';
import type { NoteRepository } from '../notes/note.repository';

/** What an account's notes weigh: their text and pictures, the trash's told apart. */
export const createNoteUsage =
  (notes: Pick<NoteRepository, 'usage'>) =>
  async (accountId: string): Promise<UsageAnswer> =>
    notes.usage(accountId);

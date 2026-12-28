import type { Logger } from '@ismou-workspace/server-kit';
import type { NoteService } from '../notes/note.service';

/** How often searches are reindexed, the trash emptied and orphan images dropped. */
export const MAINTENANCE_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** The first run waits for the server to settle. */
const FIRST_RUN_DELAY_MS = 60 * 1000;

/**
 * The app's background work: old search texts made again, notes trashed long enough deleted for
 * good, images nothing shows any more deleted.
 */
export function createMaintenance({
  noteService,
  logger,
}: {
  noteService: Pick<NoteService, 'reindexSearches' | 'emptyTrash' | 'dropOrphanImages'>;
  logger?: Logger;
}) {
  const timers: NodeJS.Timeout[] = [];
  let running = false;

  const tasks = [
    () => noteService.reindexSearches(),
    () => noteService.emptyTrash(),
    () => noteService.dropOrphanImages(),
  ];

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      // One failing doesn't stop the next.
      for (const task of tasks) {
        try {
          await task();
        } catch (error) {
          logger?.error({ err: error }, 'The maintenance of notes failed.');
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    run,
    start(): void {
      timers.push(setTimeout(run, FIRST_RUN_DELAY_MS), setInterval(run, MAINTENANCE_INTERVAL_MS));
      for (const timer of timers) timer.unref();
    },
    stop(): void {
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
    },
  };
}

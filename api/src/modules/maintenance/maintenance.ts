import type { Logger } from '@ismou-workspace/server-kit';
import type { NoteService } from '../notes/note.service';

/** How often the trash is emptied and orphan images dropped. */
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** The first run waits for the server to settle. */
const FIRST_RUN_DELAY_MS = 60 * 1000;

/**
 * The app's background work: notes trashed long enough deleted for good, images nothing shows
 * any more deleted.
 */
export function createMaintenance({
  noteService,
  logger,
}: {
  noteService: Pick<NoteService, 'emptyTrash' | 'dropOrphanImages'>;
  logger?: Logger;
}) {
  const timers: NodeJS.Timeout[] = [];
  let running = false;

  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      const deleted = await noteService.emptyTrash();
      const dropped = await noteService.dropOrphanImages();
      if (deleted || dropped) logger?.info({ deleted, dropped }, 'Emptied the trash.');
    } catch (error) {
      logger?.error({ err: error }, 'The maintenance of notes failed.');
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

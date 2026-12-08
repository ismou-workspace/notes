import type { Server } from 'node:http';
import { createLogger, startHttpServer } from '@ismou-workspace/server-kit';
import { openNotesDatabase } from './database/notes-database';
import { createNotesApp } from './notes.app';
import { loadNotesConfig } from './notes.config';

const logger = createLogger({ name: 'notes-api' });
const config = loadNotesConfig();
const { database, close } = openNotesDatabase(config);
const notes = createNotesApp({ database, config, logger });
const server = startHttpServer({
  app: notes.app,
  port: config.port,
  name: 'notes-api',
  logger,
  // Live editors keep their sockets open: they are saved and closed first.
  onClosing: notes.stop,
  onShutdown: close,
});
notes.start(server as Server);

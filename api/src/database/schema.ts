import { platformTables } from '@ismou-workspace/app-server';

/* Every table of the notes app. Import as a namespace: `import * as schema`. */

export const { appKeys, appSessions, appSignInAttempts } = platformTables;
export { noteImages, notes, noteVersions } from '../modules/notes/note.entity';
export { labels, notePlaceLabels, notePlaces } from '../modules/organization/organization.entity';
export { notePreferences } from '../modules/preferences/preferences.entity';

import { Readable } from 'node:stream';
import type { SettingsDefinition } from '@ismou-workspace/app-server';
import { EXPORT_CONTENT_TYPE, type Locale, type SettingsPage } from '@ismou-workspace/contracts';
import { NoteKindSchema } from '@ismou-workspace/notes-contracts';
import { type ExportFile, tarStream } from '@ismou-workspace/server-kit';
import { z } from 'zod';
import type { PreferencesService } from './preferences.service';

const WORDS = {
  en: {
    title: 'Notes',
    writing: 'Writing',
    newNotes: 'New notes start as',
    page: 'A page',
    list: 'A list',
    offline: 'Work offline',
    offlineHint: 'Changes sync when you’re back online',
    spellcheck: 'Check spelling',
    spellcheckHint: 'Uses your browser’s spell checker',
    export: 'Export',
    exportAll: 'Export all',
    markdown: 'As Markdown',
    online: 'Online only',
    worksOffline: 'Works offline',
    keywords: {
      newNotes: ['checklist'],
      offline: ['network'],
      spellcheck: ['typing mistakes'],
      export: ['download'],
    },
  },
  fr: {
    title: 'Notes',
    writing: 'Écrire',
    newNotes: 'Une nouvelle note est',
    page: 'Une page',
    list: 'Une liste',
    offline: 'Travailler hors ligne',
    offlineHint: 'Les changements partent au retour du réseau',
    spellcheck: 'Vérifier l’orthographe',
    spellcheckHint: 'Avec le correcteur de votre navigateur',
    export: 'Exporter',
    exportAll: 'Tout exporter',
    markdown: 'En Markdown',
    online: 'En ligne seulement',
    worksOffline: 'Fonctionne hors ligne',
    keywords: {
      newNotes: ['liste'],
      offline: ['réseau'],
      spellcheck: ['fautes'],
      export: ['télécharger'],
    },
  },
} satisfies Record<Locale, unknown>;

export interface NoteSettingsOptions {
  preferences: () => PreferencesService;
  /** The account's notes, as files. */
  files: (accountId: string) => AsyncIterable<ExportFile>;
  now?: () => Date;
}

/** The Notes settings of an account (scope `account`). */
export function createNoteSettings({
  preferences,
  files,
  now = () => new Date(),
}: NoteSettingsOptions): SettingsDefinition {
  function main(accountId: string, locale: Locale): SettingsPage {
    const words = WORDS[locale];
    const { newNoteKind, offline, spellcheck } = preferences().get(accountId);
    return {
      title: words.title,
      blocks: [
        {
          block: 'section',
          title: words.writing,
          fields: [
            {
              kind: 'choice',
              id: 'new-note-kind',
              label: words.newNotes,
              value: newNoteKind,
              options: (['page', 'list'] as const).map((value) => ({
                value,
                label: words[value],
              })),
            },
            {
              kind: 'toggle',
              id: 'offline',
              label: words.offline,
              hint: words.offlineHint,
              value: offline,
            },
            {
              kind: 'toggle',
              id: 'spellcheck',
              label: words.spellcheck,
              hint: words.spellcheckHint,
              value: spellcheck,
            },
          ],
        },
        {
          block: 'section',
          title: words.export,
          note: words.markdown,
          actions: [{ id: 'export-all', label: words.exportAll, download: true }],
        },
      ],
    };
  }

  return {
    overview({ accountId, locale }) {
      const words = WORDS[locale];
      const entry = (field: string, label: string, keywords: string[]) => ({
        label,
        keywords,
        page: 'main',
        field,
      });
      return {
        summary: preferences().get(accountId).offline ? words.worksOffline : words.online,
        entries: [
          entry('new-note-kind', words.newNotes, words.keywords.newNotes),
          entry('offline', words.offline, words.keywords.offline),
          entry('spellcheck', words.spellcheck, words.keywords.spellcheck),
          entry('export-all', words.exportAll, words.keywords.export),
        ],
      };
    },

    pages: {
      main: {
        page: ({ accountId, locale }) => main(accountId, locale),
        fields: {
          'new-note-kind': ({ accountId, value }) => {
            preferences().update(accountId, { newNoteKind: NoteKindSchema.parse(value) });
          },
          offline: ({ accountId, value }) => {
            preferences().update(accountId, { offline: z.boolean().parse(value) });
          },
          spellcheck: ({ accountId, value }) => {
            preferences().update(accountId, { spellcheck: z.boolean().parse(value) });
          },
        },
      },
    },

    actions: {
      'export-all': ({ accountId }) =>
        new Response(Readable.toWeb(Readable.from(tarStream(files(accountId)))) as ReadableStream, {
          headers: {
            'Content-Type': EXPORT_CONTENT_TYPE,
            'Content-Disposition': `attachment; filename="notes-${now().toISOString().slice(0, 10)}.tar"`,
          },
        }),
    },
  };
}

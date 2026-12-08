import { entityKey, useAppSession } from '@ismou-workspace/app-react';
import {
  EntityMenu,
  EntityMenuButton,
  Identity,
  SectionLabel,
  Stack,
  Tile,
  TileAction,
  TileGrid,
  TileMedia,
  TileTarget,
  TileText,
} from '@ismou-workspace/ui';
import { Markdown } from '@ismou-workspace/ui/markdown';
import { NotepadIcon, PushPinIcon, UsersIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { useMessages } from '../../translations';
import { isOwnNote, type NoteEntity, noteImageUrl, notePath } from './note-entity';
import { useNoteMenu } from './use-note-menu';

/** One note as a card: its picture, or the start of its text, then its title. */
function NoteCard({ note }: { note: NoteEntity }) {
  const t = useMessages();
  const { account } = useAppSession();
  const menu = useNoteMenu(note);
  const shared = !isOwnNote(note, account.id);
  const badge = shared ? <UsersIcon weight="bold" /> : undefined;
  const { image, preview, tasks } = note.data;

  return (
    <>
      <EntityMenu label={t.notes.actionsFor(menu.title)} actions={menu.actions}>
        <Tile color={note.data.color}>
          <TileTarget asChild>
            <Link to={notePath(note)}>
              {image ? (
                <TileMedia src={noteImageUrl(note, image.id)} fit="center" badge={badge}>
                  <NotepadIcon />
                </TileMedia>
              ) : (
                <TileText badge={badge}>{preview && <Markdown>{preview}</Markdown>}</TileText>
              )}
              <Identity
                size="sm"
                icon={menu.place.pinned ? <PushPinIcon weight="fill" /> : undefined}
                title={menu.title}
                description={tasks.total > 0 ? t.notes.tasks(tasks.done, tasks.total) : undefined}
              />
            </Link>
          </TileTarget>
          {menu.actions.length > 0 && (
            <TileAction>
              <EntityMenuButton size="icon-xs" />
            </TileAction>
          )}
        </Tile>
      </EntityMenu>
      {menu.dialogs}
    </>
  );
}

export interface NoteGridSection {
  id: string;
  /** Its heading; none for a list of one section. */
  label?: string;
  notes: readonly NoteEntity[];
}

/** Notes as cards, in sections (pinned, others). */
export function NoteGrid({ sections }: { sections: readonly NoteGridSection[] }) {
  const shown = sections.filter((section) => section.notes.length > 0);
  return (
    <Stack gap="lg">
      {shown.map((section) => (
        <Stack key={section.id} gap="sm">
          {section.label && <SectionLabel>{section.label}</SectionLabel>}
          <TileGrid aria-label={section.label}>
            {section.notes.map((note) => (
              <NoteCard key={entityKey(note)} note={note} />
            ))}
          </TileGrid>
        </Stack>
      ))}
    </Stack>
  );
}

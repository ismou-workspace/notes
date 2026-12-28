import { useAppSession } from '@ismou-workspace/app-react';
import type { NoteItem } from '@ismou-workspace/notes-contracts';
import { ContextMenu, type MenuItem, NoteCard, type RowPick } from '@ismou-workspace/ui';
import { RichText } from '@ismou-workspace/ui/rich';
import { useRef } from 'react';
import { useHref } from 'react-router';
import { useMessages } from '../../translations';
import {
  canWrite,
  isOwnNote,
  type NoteEntity,
  noteImageUrl,
  noteKey,
  notePath,
  shownTitle,
} from './note-entity';
import type { Person } from './use-notes';

export interface NoteTileProps {
  note: NoteEntity;
  /** Where one is: what the note's page says it came from. */
  from: string | undefined;
  onOpen: () => void;
  onTick: (note: NoteEntity, item: NoteItem, checked: boolean) => void;
  /** Who shared it, for a note that is not one's own. */
  owner: string;
  /** Who has access, for one's own. */
  people: readonly Person[];
  menu?: MenuItem[] | undefined;
  selection?: RowPick | undefined;
}

/** A note on the wall, shown by what it says. */
export function NoteTile({
  note,
  from,
  onOpen,
  onTick,
  owner,
  people,
  menu,
  selection,
}: NoteTileProps) {
  const t = useMessages();
  const { account, permissions } = useAppSession();
  const href = useHref(notePath(note, from));
  const { data } = note;
  const picture = data.cover ?? data.image;
  const writable = canWrite(note, permissions) && data.trashedAt === null;
  const done = data.tasks.total > 0 ? t.notes.done(data.tasks.done, data.tasks.total) : undefined;
  const from_ = isOwnNote(note, account.id) ? undefined : t.notes.from(owner);
  const words = [done, from_].filter(Boolean).join(', ');

  const card = (
    <NoteCard
      title={shownTitle(note, t.notes.untitled)}
      {...(data.color && { tint: data.color })}
      {...(picture && { image: noteImageUrl(note, picture.id) })}
      href={href}
      onOpen={onOpen}
      {...(data.mine.pinned && { pinned: t.notes.pinned })}
      {...(data.kind === 'list' && {
        items: data.items.map((item) => ({
          id: String(item.index),
          label: item.text,
          done: item.checked,
        })),
      })}
      {...(data.kind === 'list' &&
        data.tasks.total > data.items.length && {
          more: t.notes.more(data.tasks.total - data.items.length),
        })}
      {...(writable && {
        onToggle: (id, checked) => {
          const item = data.items.find((one) => String(one.index) === id);
          if (item) onTick(note, item, checked);
        },
      })}
      foot={{
        text: words ? words.replace(/^./, (first) => first.toUpperCase()) : undefined,
        people: isOwnNote(note, account.id) ? [...people] : [],
      }}
      {...(selection && { selection })}
    >
      {data.kind === 'page' && data.preview ? <RichText>{data.preview}</RichText> : null}
    </NoteCard>
  );

  return <Held note={noteKey(note)} menu={menu} picked={selection?.picked} card={card} />;
}

/**
 * A right click opens the note's menu; a finger's long press does on a chosen note only, since it
 * chooses one that isn't.
 */
export function Held({
  note,
  menu,
  picked = false,
  card,
}: {
  note: string;
  menu: MenuItem[] | undefined;
  picked?: boolean | undefined;
  card: React.ReactNode;
}) {
  const touch = useRef(false);
  if (!menu?.length) return <div data-note={note}>{card}</div>;
  return (
    <ContextMenu items={menu}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: it only holds the context menu back. */}
      <div
        data-note={note}
        onPointerDown={(event) => {
          touch.current = event.pointerType === 'touch';
          if (touch.current && !picked) event.preventDefault();
        }}
        onContextMenu={(event) => {
          if (touch.current && !picked) event.preventDefault();
        }}
      >
        {card}
      </div>
    </ContextMenu>
  );
}

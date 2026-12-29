import { useAppSession } from '@ismou-workspace/app-react';
import { useFormatLocale } from '@ismou-workspace/translations/react';
import { AvatarStack, type MenuItem, Row, type RowPick } from '@ismou-workspace/ui';
import { ListChecksIcon, NoteBlankIcon, PushPinIcon } from '@phosphor-icons/react';
import { useHref } from 'react-router';
import { useMessages } from '../../translations';
import { changedAt, whenLabel } from './note-arrangement';
import {
  isOwnNote,
  type NoteEntity,
  noteImageUrl,
  noteKey,
  notePath,
  shownTitle,
} from './note-entity';
import { Held } from './note-tile';
import type { Person } from './use-notes';

export interface NoteRowProps {
  note: NoteEntity;
  from: string | undefined;
  onOpen: () => void;
  people: readonly Person[];
  menu?: MenuItem[] | undefined;
  selection?: RowPick | undefined;
}

/** A note on one line. */
export function NoteRow({ note, from, onOpen, people, menu, selection }: NoteRowProps) {
  const t = useMessages();
  const locale = useFormatLocale();
  const { account } = useAppSession();
  const href = useHref(notePath(note, from));
  const { data } = note;
  const picture = data.cover ?? data.image;
  const detail =
    data.kind === 'list'
      ? data.tasks.total > 0
        ? t.notes.done(data.tasks.done, data.tasks.total)
        : t.notes.empty
      : data.excerpt || t.notes.empty;

  const row = (
    <ul className="min-w-0">
      <Row
        media={
          picture
            ? { image: noteImageUrl(note, picture.id) }
            : {
                icon: data.kind === 'list' ? ListChecksIcon : NoteBlankIcon,
                tint: data.color ?? 'peach',
              }
        }
        title={shownTitle(note, t.notes.untitled)}
        detail={detail}
        href={href}
        onOpen={onOpen}
        {...(selection && { selection })}
        end={
          <>
            {data.mine.pinned && (
              <PushPinIcon weight="fill" role="img" aria-label={t.notes.pinned} />
            )}
            {isOwnNote(note, account.id) && people.length > 0 && (
              <AvatarStack people={[...people]} size={28} className="phone:hidden" />
            )}
            <span>{whenLabel(changedAt(note), new Date(), locale, t.notes)}</span>
          </>
        }
      />
    </ul>
  );

  return <Held note={noteKey(note)} menu={menu} picked={selection?.picked} card={row} />;
}

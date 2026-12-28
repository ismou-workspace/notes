import { useAppSession, useSetCompactRows } from '@ismou-workspace/app-react';
import type { FilterTagsProps, MenuItem } from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  ClockIcon,
  ImageIcon,
  ListIcon,
  NoteBlankIcon,
  RowsIcon,
  SquaresFourIcon,
  TextAaIcon,
  TrashIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { SHOWS, type Show, useNoteLocation } from './use-note-location';
import { usePreferences, useSetDisplay } from './use-preferences';

const SHOW_ICONS = {
  archive: ArchiveIcon,
  trash: TrashIcon,
  mine: UserIcon,
  shared: UserPlusIcon,
  'by-me': UsersIcon,
  image: ImageIcon,
} satisfies Record<Show, typeof UserIcon>;

/** The menu lists the archive and the trash first, as whole places. */
const MENU_ORDER: readonly Show[] = ['archive', 'trash', 'mine', 'shared', 'by-me', 'image'];

/** The lines of `Display`, and the pill of what hides notes. */
export function useDisplayItems() {
  const t = useMessages();
  const location = useNoteLocation();
  const { layout, sort } = usePreferences();
  const setDisplay = useSetDisplay();
  const { preferences } = useAppSession();
  const setCompact = useSetCompactRows();

  const names: Record<Show, string> = {
    archive: t.display.archive,
    trash: t.display.trash,
    mine: t.display.mine,
    shared: t.display.shared,
    'by-me': t.display.byMe,
    image: t.display.image,
  };
  const show = location.show;

  const items: MenuItem[] = [
    { heading: t.display.show },
    {
      id: 'show:all',
      label: t.display.all,
      icon: NoteBlankIcon,
      checked: show === undefined,
      onSelect: () => location.showTo(undefined),
    },
    ...MENU_ORDER.filter((value) => SHOWS.includes(value)).map(
      (value): MenuItem => ({
        id: `show:${value}`,
        label: names[value],
        icon: SHOW_ICONS[value],
        checked: show === value,
        onSelect: () => location.showTo(show === value ? undefined : value),
      }),
    ),
    { heading: t.display.view },
    {
      id: 'view:grid',
      label: t.display.grid,
      icon: SquaresFourIcon,
      checked: layout === 'grid',
      onSelect: () => setDisplay({ layout: 'grid' }),
    },
    {
      id: 'view:list',
      label: t.display.list,
      icon: ListIcon,
      checked: layout === 'list',
      onSelect: () => setDisplay({ layout: 'list' }),
    },
    { heading: t.display.sortBy },
    {
      id: 'sort:recent',
      label: t.display.recent,
      icon: ClockIcon,
      checked: sort === 'recent',
      onSelect: () => setDisplay({ sort: 'recent' }),
    },
    {
      id: 'sort:title',
      label: t.display.title,
      icon: TextAaIcon,
      checked: sort === 'title',
      onSelect: () => setDisplay({ sort: 'title' }),
    },
    { heading: t.display.rowHeight },
    {
      id: 'rows:comfortable',
      label: t.display.comfortable,
      icon: RowsIcon,
      checked: !preferences.compactRows,
      onSelect: () => setCompact(false),
    },
    {
      id: 'rows:compact',
      label: t.display.compact,
      icon: ListIcon,
      checked: preferences.compactRows,
      onSelect: () => setCompact(true),
    },
  ];

  const tags: FilterTagsProps['tags'] = show
    ? [
        {
          id: 'show',
          label: names[show],
          icon: SHOW_ICONS[show],
          onRemove: () => location.showTo(undefined),
        },
      ]
    : [];

  return { items, tags, active: show !== undefined };
}

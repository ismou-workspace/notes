import { entityKey } from '@ismou-workspace/app-react';
import { IconMark, SearchPalette, type SearchPaletteGroup } from '@ismou-workspace/ui';
import { NoteIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useDebounce } from 'use-debounce';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { latestFirst, matchesSearch } from '../notes/note-arrangement';
import { notePath, titleOf } from '../notes/note-entity';
import { useNotes } from '../notes/use-notes';

/** The query applies once typing settles. */
export const SEARCH_DEBOUNCE_MS = 150;
/** How many notes the palette shows; "See all results" lists the rest. */
export const SEARCH_RESULT_LIMIT = 6;

/**
 * The search across the app, in the sidebar (⌘K / Ctrl K): the notes whose title or text holds
 * every word typed, or with nothing typed, the notes changed last. "See all results" opens the
 * overview searched.
 */
export function NoteSearchPalette() {
  const t = useMessages();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [settled] = useDebounce(query.trim(), SEARCH_DEBOUNCE_MS);
  const notes = useNotes();
  const all = [...(notes.data?.entities ?? [])].sort(latestFirst);
  const found = settled ? all.filter((note) => matchesSearch(note, settled)) : all;

  const groups: SearchPaletteGroup[] = [
    {
      id: settled ? 'notes' : 'recent',
      label: settled ? t.search.notes : t.search.recent,
      items: found.slice(0, SEARCH_RESULT_LIMIT).map((note) => ({
        id: entityKey(note),
        title: titleOf(note, t.notes.untitled),
        media: (
          <IconMark>
            <NoteIcon />
          </IconMark>
        ),
        details: note.data.excerpt ? [note.data.excerpt] : [],
        onSelect: () => navigate(notePath(note)),
      })),
    },
  ];

  return (
    <SearchPalette
      query={query}
      onQueryChange={setQuery}
      placeholder={t.search.placeholder}
      groups={groups}
      loading={notes.isPending || settled !== query.trim()}
      failed={notes.isError}
      onSeeAll={() =>
        navigate(
          `${NOTES_WEB_PATHS.overview}?${new URLSearchParams({ [NOTES_WEB_PARAMS.search]: query.trim() })}`,
        )
      }
    />
  );
}

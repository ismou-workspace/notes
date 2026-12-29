import { AppAccount, AppBar } from '@ismou-workspace/app-react';
import { AppPage, Display, FilterTags, Words } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { useHref } from 'react-router';
import { NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { useDisplayItems } from '../notes/note-filters';
import { useAddNote } from '../notes/use-add-note';
import { type Section, useNoteLocation } from '../notes/use-note-location';

const SECTIONS = ['notes', 'lists', 'labels'] as const;

export interface PlacesPageProps {
  /** In the bar's place while notes are chosen. */
  instead?: ReactNode;
  /** A search under way: its words, as a tag that clears it. */
  search?: { text: string; onClear: () => void };
  children: ReactNode;
}

/** A page of the app's three places: their words, how they are shown, and the bar. */
export function PlacesPage({ instead, search, children }: PlacesPageProps) {
  const t = useMessages();
  const location = useNoteLocation();
  const display = useDisplayItems();
  const add = useAddNote();
  const hrefs: Record<Section, string> = {
    notes: useHref(NOTES_WEB_PATHS.notes),
    lists: useHref(NOTES_WEB_PATHS.lists),
    labels: useHref(NOTES_WEB_PATHS.labels),
  };
  return (
    <AppPage
      words={
        <Words
          places={SECTIONS.map((id) => ({ id, label: t.places[id], href: hrefs[id] }))}
          current={location.section}
          onSelect={(id) => location.goTo(id as Section)}
        />
      }
      tools={<Display items={display.items} active={display.active} />}
      account={<AppAccount />}
      bar={<AppBar {...(add && { add })} {...(instead !== undefined && { instead })} />}
    >
      <FilterTags
        tags={[
          ...(search
            ? [{ id: 'search', label: t.search.title(search.text), onRemove: search.onClear }]
            : []),
          ...display.tags,
        ]}
        className="mb-4"
      />
      {children}
    </AppPage>
  );
}

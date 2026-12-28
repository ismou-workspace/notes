import { type Label, NOTES_TOPICS } from '@ismou-workspace/notes-contracts/api';
import { useLocale } from '@ismou-workspace/translations/react';
import { useQuery } from '@tanstack/react-query';
import { fetchLabels } from '../../api/labels.api';

export const LABELS_KEY = [NOTES_TOPICS.labels];

const NONE: Label[] = [];

/** The account's labels, by name. */
export function useLabels() {
  const locale = useLocale();
  const query = useQuery({
    queryKey: LABELS_KEY,
    queryFn: ({ signal }) => fetchLabels(signal),
  });
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  return {
    labels: query.data?.labels.toSorted((a, b) => collator.compare(a.name, b.name)) ?? NONE,
    isPending: query.isPending,
    failed: query.isError && !query.data,
    refetch: query.refetch,
  };
}

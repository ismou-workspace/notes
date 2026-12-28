import {
  NOTES_API_PATHS,
  type NotePlaceInput,
  PLACES_BATCH_MAX,
} from '@ismou-workspace/notes-contracts/api';
import { fetchNoContent } from '@ismou-workspace/web-kit';

/** Pins, archives and labels, in as few requests as the server takes. */
export async function putPlaces(places: readonly NotePlaceInput[]): Promise<void> {
  for (let start = 0; start < places.length; start += PLACES_BATCH_MAX) {
    await fetchNoContent(NOTES_API_PATHS.places, {
      method: 'PUT',
      body: { places: places.slice(start, start + PLACES_BATCH_MAX) },
    });
  }
}

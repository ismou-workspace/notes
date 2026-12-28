import type { RequirePermissions } from '@ismou-workspace/app-server';
import { typePermission } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import {
  type Label,
  type LabelDeletion,
  LabelInputSchema,
  type LabelList,
  NOTES_API_PATHS,
  NotePlacesInputSchema,
} from '@ismou-workspace/notes-contracts/api';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { OrganizationService } from './organization.service';

export interface OrganizationRoutesOptions {
  organizationService: OrganizationService;
  requirePermissions: RequirePermissions;
}

/**
 * The session account's labels, and where it keeps notes (`NOTES_API_PATHS`). Arranging changes
 * no note: reading notes is enough.
 */
export function createOrganizationRoutes({
  organizationService: service,
  requirePermissions,
}: OrganizationRoutesOptions) {
  const readNotes = requirePermissions(typePermission(NOTE_TYPE_ID, 'read'));

  // Each guard brings `current` into the Hono variables of the handlers after it.
  return new Hono()
    .get(NOTES_API_PATHS.labels, readNotes, (context) => {
      const labels = service.labels(context.get('current').account.id);
      return context.json({ labels } satisfies LabelList);
    })
    .post(NOTES_API_PATHS.labels, readNotes, validate('json', LabelInputSchema), (context) => {
      const label = service.createLabel(
        context.get('current').account.id,
        context.req.valid('json'),
      );
      return context.json(label satisfies Label, 201);
    })
    .patch(NOTES_API_PATHS.label, readNotes, validate('json', LabelInputSchema), (context) => {
      const label = service.updateLabel(
        context.get('current').account.id,
        context.req.param('labelId'),
        context.req.valid('json'),
      );
      return context.json(label satisfies Label);
    })
    .delete(NOTES_API_PATHS.label, readNotes, (context) => {
      const notes = service.deleteLabel(
        context.get('current').account.id,
        context.req.param('labelId'),
      );
      return context.json({ notes } satisfies LabelDeletion);
    })
    .put(NOTES_API_PATHS.places, readNotes, validate('json', NotePlacesInputSchema), (context) => {
      service.setPlaces(context.get('current').account.id, context.req.valid('json').places);
      return context.body(null, 204);
    });
}

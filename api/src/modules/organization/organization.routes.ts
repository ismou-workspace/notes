import type { RequirePermissions } from '@ismou-workspace/app-server';
import { typePermission } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import {
  type Label,
  LabelInputSchema,
  NOTES_API_PATHS,
  type NoteOrganization,
  type NotePlace,
  NotePlaceInputSchema,
} from '@ismou-workspace/notes-contracts/api';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { OrganizationService } from './organization.service';

export interface OrganizationRoutesOptions {
  organizationService: OrganizationService;
  requirePermissions: RequirePermissions;
}

/**
 * How the session's account arranges notes (`NOTES_API_PATHS`). Arranging changes no note:
 * reading notes is enough.
 */
export function createOrganizationRoutes({
  organizationService: service,
  requirePermissions,
}: OrganizationRoutesOptions) {
  const readNotes = requirePermissions(typePermission(NOTE_TYPE_ID, 'read'));

  // Each guard brings `current` into the Hono variables of the handlers after it.
  return new Hono()
    .get(NOTES_API_PATHS.organization, readNotes, (context) => {
      const organization = service.organization(context.get('current').account.id);
      return context.json(organization satisfies NoteOrganization);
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
      service.deleteLabel(context.get('current').account.id, context.req.param('labelId'));
      return context.body(null, 204);
    })
    .put(NOTES_API_PATHS.place, readNotes, validate('json', NotePlaceInputSchema), (context) => {
      const place = service.setPlace(context.get('current').account.id, context.req.valid('json'));
      return context.json(place satisfies NotePlace);
    });
}

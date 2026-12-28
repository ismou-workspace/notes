import type { ToolContext, TypeProvider } from '@ismou-workspace/app-server';
import type { ProviderEntity, ToolResult } from '@ismou-workspace/contracts';
import {
  NOTE_COLORS,
  NoteAppendToolSchema,
  NoteColorToolSchema,
  type NoteContent,
  NoteCreateToolSchema,
  NoteNoInputToolSchema,
  NoteOrganizeToolSchema,
  NoteRenameToolSchema,
  NoteReplaceToolSchema,
  NoteRevertToolSchema,
  type NoteTextChange,
  NoteTickToolSchema,
} from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import {
  emptyNoteContent,
  foldText,
  itemsFromText,
  noteContentFromMarkdown,
  titleOf,
  toListContent,
} from '@ismou-workspace/notes-contracts/editor';
import type { JSONContent } from '@tiptap/core';
import { HTTPException } from 'hono/http-exception';
import type { OrganizationService } from '../organization/organization.service';
import type { NoteRecord } from './note.repository';
import type { NoteService } from './note.service';

export interface NoteToolsOptions {
  service: () => NoteService;
  organization: () => OrganizationService;
  /** The note as the account acting sees it. */
  entity: (actorId: string, note: NoteRecord) => ProviderEntity;
}

/** The note of a tool of `target: "entity"`: the platform checked there is one. */
const targetOf = ({ entityId }: ToolContext) => entityId as string;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A list's items, as blocks of its document. */
const listOf = (title: string, items: JSONContent[]): NoteContent =>
  toListContent(
    emptyNoteContent(title, items.length ? [{ type: 'taskList', content: items }] : []),
  );

const isEmptyParagraph = (node: JSONContent) => node.type === 'paragraph' && !node.content?.length;

/** `text` added at the end of a note: items of a list, blocks after a page's last full one. */
function appended(current: NoteContent, kind: 'page' | 'list', text: string): NoteContent {
  const [title, ...body] = current.content as JSONContent[];
  if (kind === 'list') {
    const [list] = body;
    const items = list?.type === 'taskList' ? (list.content ?? []) : [];
    const filled = items.filter((item) => item.content?.some((node) => !isEmptyParagraph(node)));
    return listOf(titleOf(current), [...filled, ...itemsFromText(text)]);
  }
  while (body.length && isEmptyParagraph(body.at(-1) as JSONContent)) body.pop();
  const [, ...added] = noteContentFromMarkdown(text, '').content as JSONContent[];
  return { ...current, content: [title, ...body, ...added] as NoteContent['content'] };
}

/** What Artemis can do with a note: each answers what takes it back. */
export function createNoteTools({
  service,
  organization,
  entity,
}: NoteToolsOptions): NonNullable<TypeProvider['tools']> {
  const answer = (actorId: string, note: NoteRecord, rest: Omit<ToolResult, 'entity'>) => ({
    entity: entity(actorId, note),
    ...rest,
  });

  /** A change of the text, taken back by `revert`. */
  const textChanged = (
    actorId: string,
    note: NoteRecord,
    { undo }: NoteTextChange,
    message: string,
  ): ToolResult =>
    answer(actorId, note, {
      message: undo ? message : 'Nothing changed.',
      ...(undo && { undo: { tool: 'revert', entity: note.id, input: undo } }),
    });

  return {
    async create(call, { input }) {
      const { kind, title, text } = NoteCreateToolSchema.parse(input);
      const content =
        kind === 'list'
          ? listOf(title ?? '', itemsFromText(text ?? ''))
          : noteContentFromMarkdown(text ?? '', title);
      const creator = { accountId: call.actorId, appId: call.appId };
      const note = service().create(call.ownerId, creator, { kind, content });
      return answer(call.actorId, note, {
        message: `Created the ${kind}.`,
        undo: { tool: 'trash', entity: note.id, input: {} },
      });
    },

    async append(call, tool) {
      const { text } = NoteAppendToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const { kind } = service().get(call.ownerId, id).data;
      const change = await service().edit(call.ownerId, id, call.actorId, (current) =>
        appended(current, kind, text),
      );
      const message =
        kind === 'list'
          ? `Added ${plural(itemsFromText(text).length, 'item')} at the end.`
          : 'Added the text at the end.';
      return textChanged(call.actorId, service().get(call.ownerId, id), change, message);
    },

    async replace(call, tool) {
      const { text } = NoteReplaceToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const { kind } = service().get(call.ownerId, id).data;
      const change = await service().edit(call.ownerId, id, call.actorId, (current) => {
        const title = titleOf(current);
        return kind === 'list'
          ? listOf(title, itemsFromText(text))
          : noteContentFromMarkdown(text, title);
      });
      const note = service().get(call.ownerId, id);
      return textChanged(call.actorId, note, change, 'Replaced the text.');
    },

    async rename(call, tool) {
      const { title } = NoteRenameToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const before = service().get(call.ownerId, id).data.title;
      const note = await service().update(call.ownerId, id, call.actorId, { title });
      return answer(call.actorId, note, {
        message: 'Renamed the note.',
        undo: { tool: 'rename', entity: id, input: { title: before } },
      });
    },

    async tick(call, tool) {
      const { items, checked } = NoteTickToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const changed = await service().tick(call.ownerId, id, call.actorId, items, checked);
      return answer(call.actorId, service().get(call.ownerId, id), {
        message: `${checked ? 'Ticked' : 'Unticked'} ${plural(changed.length, 'item')}.`,
        ...(changed.length && {
          undo: { tool: 'tick', entity: id, input: { items: changed, checked: !checked } },
        }),
      });
    },

    async color(call, tool) {
      const { color } = NoteColorToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const before = service().get(call.ownerId, id).data.color;
      const note = await service().update(call.ownerId, id, call.actorId, { color });
      return answer(call.actorId, note, {
        message: color ? `Coloured it ${color}.` : 'Removed its colour.',
        undo: { tool: 'color', entity: id, input: { color: before } },
      });
    },

    async organize(call, tool) {
      const input = NoteOrganizeToolSchema.parse(tool.input);
      const note = service().get(call.ownerId, targetOf(tool));
      const member: NoteMember = { ownerId: call.ownerId, noteId: note.id };
      const account = call.actorId;
      const before = organization().mine(account, member);
      const labels = organization().labels(account);
      const named = (name: string) =>
        labels.find((label) => foldText(label.name) === foldText(name));

      const labelIds = new Set(before.labelIds);
      const added: string[] = [];
      for (const name of input.addLabels ?? []) {
        let label = named(name);
        if (!label) {
          label = organization().createLabel(account, { name, color: NOTE_COLORS[0] });
          labels.push(label);
        }
        if (!labelIds.has(label.id)) added.push(label.name);
        labelIds.add(label.id);
      }
      const removed: string[] = [];
      for (const name of input.removeLabels ?? []) {
        const label = named(name);
        if (label && labelIds.delete(label.id)) removed.push(label.name);
      }

      organization().setPlaces(account, [
        { ...member, pinned: input.pinned, archived: input.archived, labelIds: [...labelIds] },
      ]);
      const after = organization().mine(account, member);
      const inverse = {
        ...(after.pinned !== before.pinned && { pinned: before.pinned }),
        ...(after.archived !== before.archived && { archived: before.archived }),
        ...(added.length && { removeLabels: added }),
        ...(removed.length && { addLabels: removed }),
      };
      return answer(account, note, {
        message: 'Arranged the note.',
        ...(Object.keys(inverse).length && {
          undo: { tool: 'organize', entity: note.id, input: inverse },
        }),
      });
    },

    async trash(call, tool) {
      NoteNoInputToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const was = service().get(call.ownerId, id).data.trashedAt !== null;
      const note = await service().update(call.ownerId, id, call.actorId, { trashed: true });
      return answer(call.actorId, note, {
        message: was ? 'It was in the trash already.' : 'Moved it to the trash.',
        ...(!was && { undo: { tool: 'restore', entity: id, input: {} } }),
      });
    },

    async restore(call, tool) {
      NoteNoInputToolSchema.parse(tool.input);
      const id = targetOf(tool);
      const was = service().get(call.ownerId, id).data.trashedAt !== null;
      const note = await service().update(call.ownerId, id, call.actorId, { trashed: false });
      return answer(call.actorId, note, {
        message: was ? 'Took it out of the trash.' : 'It was not in the trash.',
        ...(was && { undo: { tool: 'trash', entity: id, input: {} } }),
      });
    },

    async revert(call, tool) {
      const { id: versionId, revision } = NoteRevertToolSchema.parse(tool.input);
      const id = targetOf(tool);
      await service().restoreVersion(call.ownerId, id, versionId, call.actorId, revision);
      return answer(call.actorId, service().get(call.ownerId, id), {
        message: 'Took the change back.',
      });
    },

    async delete(call, tool) {
      NoteNoInputToolSchema.parse(tool.input);
      const id = targetOf(tool);
      if (service().get(call.ownerId, id).data.trashedAt === null) {
        throw new HTTPException(409, { message: 'Move the note to the trash first.' });
      }
      await service().delete(call.ownerId, id, call.actorId);
      return { message: 'Deleted the note for good.' };
    },
  };
}

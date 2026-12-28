import { foldText } from '@ismou-workspace/notes-contracts/editor';
import type { Block } from '@ismou-workspace/ui/editor';
import {
  FolderSimpleIcon,
  type Icon,
  ImageIcon,
  MinusIcon,
  TableIcon,
} from '@phosphor-icons/react';
import { type Editor, Extension, type Range } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { en } from '../../translations/en';
import { BLOCK_KINDS, type BlockKind } from './block-actions';
import { BLOCK_ICONS } from './block-menu';
import { oneStep } from './history';

/*
 * `/` at the start of a line or after a space: the blocks to insert, filtered by what follows.
 */

type SlashWords = Pick<typeof en, 'editor'>;
type InsertKind = 'table' | 'image' | 'drive' | 'divider';
export type SlashId = BlockKind | InsertKind;

export interface SlashBlock extends Block {
  id: SlashId;
  words: readonly string[];
}

const TYPED: Partial<Record<SlashId, string>> = {
  heading1: '#',
  heading2: '##',
  heading3: '###',
  quote: '>',
  code: '```',
  bulletList: '-',
  orderedList: '1.',
  taskList: '[]',
  divider: '---',
};

const INSERTS: Record<InsertKind, Icon> = {
  table: TableIcon,
  image: ImageIcon,
  drive: FolderSimpleIcon,
  divider: MinusIcon,
};

const LISTS: readonly SlashId[] = ['bulletList', 'orderedList', 'taskList'];

/** The words a block answers to, from their start, in the reader's language and in English. */
function wordsOf(t: SlashWords, id: SlashId): string[] {
  return [t, en].flatMap((messages) => {
    const label = foldText(messages.editor.blocks[id]);
    return [label, ...label.split(' '), ...foldText(messages.editor.keywords[id]).split(' ')];
  });
}

/** Every block `/` offers, those of one family together. */
export function slashBlocks(t: SlashWords, { drive }: { drive: boolean }): SlashBlock[] {
  const inserts: InsertKind[] = drive
    ? ['table', 'image', 'drive', 'divider']
    : ['table', 'image', 'divider'];
  return [...BLOCK_KINDS, ...inserts].map((id) => ({
    id,
    label: t.editor.blocks[id],
    icon: id in INSERTS ? INSERTS[id as InsertKind] : BLOCK_ICONS[id as BlockKind],
    family: id in INSERTS ? 'insert' : LISTS.includes(id) ? 'lists' : 'text',
    ...(TYPED[id] && { typed: TYPED[id] }),
    words: wordsOf(t, id),
  }));
}

export function matchBlocks(blocks: readonly SlashBlock[], query: string): SlashBlock[] {
  const wanted = foldText(query.trim());
  return wanted
    ? blocks.filter((block) => block.words.some((word) => word.startsWith(wanted)))
    : [...blocks];
}

export interface SlashActions {
  pickImages: () => void;
  pickFromDrive: () => void;
}

/** Puts the chosen block where the `/` and its query were. */
export function insertBlock(
  editor: Editor,
  range: Range,
  id: SlashId,
  t: SlashWords,
  actions: SlashActions,
): void {
  oneStep(editor, () => {
    const chain = editor.chain().focus().deleteRange(range);
    const cell = (type: string, text: string) => ({
      type,
      content: [{ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) }],
    });
    switch (id) {
      case 'paragraph':
        chain.setParagraph();
        break;
      case 'heading1':
      case 'heading2':
      case 'heading3':
        chain.setHeading({ level: Number(id.at(-1)) as 1 | 2 | 3 });
        break;
      case 'quote':
        chain.setBlockquote();
        break;
      case 'code':
        chain.setCodeBlock();
        break;
      case 'bulletList':
        chain.toggleBulletList();
        break;
      case 'orderedList':
        chain.toggleOrderedList();
        break;
      case 'taskList':
        chain.toggleTaskList();
        break;
      case 'divider':
        chain.setHorizontalRule();
        break;
      case 'table': {
        const row = (type: string, texts: string[]) => ({
          type: 'tableRow',
          content: texts.map((text) => cell(type, text)),
        });
        chain.insertContent({
          type: 'table',
          content: [
            row('tableHeader', [t.editor.tableItem, t.editor.tableQuantity]),
            row('tableCell', ['', '']),
            row('tableCell', ['', '']),
          ],
        });
        break;
      }
      default:
        break;
    }
    chain.run();
  });
  if (id === 'image') actions.pickImages();
  if (id === 'drive') actions.pickFromDrive();
}

export interface SlashState {
  blocks: SlashBlock[];
  active: number;
  range: Range;
  /** Where the `/` is, on screen. */
  rect: DOMRect | null;
}

/** Between the editor's plugin and the menu React draws. */
export interface SlashStore {
  get: () => SlashState | null;
  set: (state: SlashState | null) => void;
  subscribe: (listener: () => void) => () => void;
  /** Every block, in the page's language, and what choosing one does. */
  blocks: () => readonly SlashBlock[];
  choose: (editor: Editor, range: Range, id: SlashId) => void;
}

export function createSlashStore(source: Pick<SlashStore, 'blocks' | 'choose'>): SlashStore {
  let state: SlashState | null = null;
  const listeners = new Set<() => void>();
  return {
    ...source,
    get: () => state,
    set: (next) => {
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const SlashCommands = Extension.create<{ store: SlashStore }>({
  name: 'slashCommands',
  addProseMirrorPlugins() {
    const { store } = this.options;
    return [
      Suggestion<SlashBlock, SlashBlock>({
        editor: this.editor,
        char: '/',
        allow: ({ state, range }) =>
          state.doc.resolve(range.from).parent.type.name !== 'codeBlock' && this.editor.isEditable,
        items: ({ query }) => matchBlocks(store.blocks(), query),
        command: ({ editor, range, props }) => store.choose(editor, range, props.id),
        render: () => {
          const show = (props: {
            items: SlashBlock[];
            range: Range;
            clientRect?: (() => DOMRect | null) | null;
          }) =>
            store.set({
              blocks: props.items,
              active: 0,
              range: props.range,
              rect: props.clientRect?.() ?? null,
            });
          return {
            onStart: show,
            onUpdate: show,
            onKeyDown: ({ event }) => {
              const current = store.get();
              if (!current) return false;
              const { blocks, active, range } = current;
              if (event.key === 'Escape') {
                store.set(null);
                return true;
              }
              if (blocks.length === 0) return false;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const step = event.key === 'ArrowDown' ? 1 : -1;
                store.set({ ...current, active: (active + step + blocks.length) % blocks.length });
                return true;
              }
              const block = blocks[active];
              if ((event.key === 'Enter' || event.key === 'Tab') && block) {
                store.set(null);
                store.choose(this.editor, range, block.id);
                return true;
              }
              return false;
            },
            onExit: () => store.set(null),
          };
        },
      }),
    ];
  },
});

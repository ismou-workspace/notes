import { type EditorCommand, EditorCommandMenu } from '@ismou-workspace/ui/editor';
import { type Editor, Extension, type Range } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

/** A block `/` inserts: what it does to the text, once the `/` and its query are gone. */
export interface SlashCommand extends EditorCommand {
  /** Other words finding it ("h1", "todo"). */
  keywords?: readonly string[];
  run: (editor: Editor, range: Range) => void;
}

interface SlashMenuState {
  commands: readonly SlashCommand[];
  activeIndex: number;
  /** Where the `/` is, on the screen. */
  rect: DOMRect | null;
  select: (command: SlashCommand) => void;
}

/** Between the editor's plugin and the menu React draws: what the menu shows, if anything. */
export interface SlashStore {
  /** Every command, in the page's language. */
  commands: readonly SlashCommand[];
  get: () => SlashMenuState | null;
  set: (state: SlashMenuState | null) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createSlashStore(): SlashStore {
  let state: SlashMenuState | null = null;
  const listeners = new Set<() => void>();
  return {
    commands: [],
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

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The commands matching what follows the `/`. */
export function matchCommands(commands: readonly SlashCommand[], query: string): SlashCommand[] {
  const wanted = normalize(query.trim());
  if (!wanted) return [...commands];
  return commands.filter((command) =>
    [command.label, ...(command.keywords ?? [])].some((word) => normalize(word).includes(wanted)),
  );
}

/** `/` in the text opens the blocks to insert, filtered by what follows; not in the title. */
export const SlashCommands = Extension.create<{ store: SlashStore }>({
  name: 'slashCommands',
  addOptions() {
    return { store: createSlashStore() };
  },
  addProseMirrorPlugins() {
    const { store } = this.options;
    return [
      Suggestion<SlashCommand, SlashCommand>({
        editor: this.editor,
        char: '/',
        allow: ({ state, range }) => {
          const parent = state.doc.resolve(range.from).parent;
          return parent.type.name !== 'title' && parent.type.name !== 'codeBlock';
        },
        items: ({ query }) => matchCommands(store.commands, query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let current: SlashMenuState | null = null;
          const show = (next: SlashMenuState | null) => {
            current = next;
            store.set(next);
          };
          return {
            onStart: (props) =>
              show({
                commands: props.items,
                activeIndex: 0,
                rect: props.clientRect?.() ?? null,
                select: props.command,
              }),
            onUpdate: (props) =>
              show({
                commands: props.items,
                activeIndex: 0,
                rect: props.clientRect?.() ?? null,
                select: props.command,
              }),
            onKeyDown: ({ event }) => {
              if (!current) return false;
              const { commands, activeIndex } = current;
              if (event.key === 'Escape') {
                show(null);
                return true;
              }
              if (commands.length === 0) return false;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                const step = event.key === 'ArrowDown' ? 1 : -1;
                show({
                  ...current,
                  activeIndex: (activeIndex + step + commands.length) % commands.length,
                });
                return true;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                const command = commands[activeIndex];
                if (command) current.select(command);
                return true;
              }
              return false;
            },
            onExit: () => show(null),
          };
        },
      }),
    ];
  },
});

export interface SlashMenuProps {
  store: SlashStore;
  label: string;
  emptyLabel: string;
}

/** The menu of `/`, under the caret. */
export function SlashMenu({ store, label, emptyLabel }: SlashMenuProps) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  if (!state?.rect) return null;
  const { rect, commands, activeIndex, select } = state;
  return createPortal(
    <div className="fixed z-50" style={{ top: rect.bottom + 6, left: rect.left }}>
      <EditorCommandMenu
        commands={commands}
        activeIndex={activeIndex}
        onActiveIndexChange={(index) => store.set({ ...state, activeIndex: index })}
        onSelect={(command) => select(command as SlashCommand)}
        label={label}
        emptyLabel={emptyLabel}
      />
    </div>,
    document.body,
  );
}

import { SlashMenu } from '@ismou-workspace/ui/editor';
import type { Editor } from '@tiptap/core';
import { useSyncExternalStore } from 'react';
import type { SlashBlock, SlashStore } from './slash-commands';

/** The menu of `/`, under the caret, in the editor's box. */
export function SlashMenuView({ editor, store }: { editor: Editor; store: SlashStore }) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  if (!state) return null;
  const box = editor.view.dom.getBoundingClientRect();
  return (
    <SlashMenu
      blocks={state.blocks}
      active={state.active}
      onActive={(active) => store.set({ ...state, active })}
      onPick={(block) => {
        store.set(null);
        store.choose(editor, state.range, (block as SlashBlock).id);
      }}
      at={{
        top: (state.rect?.bottom ?? box.top) - box.top + 6,
        left: (state.rect?.left ?? box.left) - box.left,
      }}
    />
  );
}

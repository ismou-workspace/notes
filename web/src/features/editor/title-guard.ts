import { Title } from '@ismou-workspace/notes-contracts/editor';
import { Plugin, TextSelection } from '@tiptap/pm/state';

/**
 * The title as the editor holds it: hidden there (the head writes it), so no selection ever goes
 * into it and nothing of the text joins it. Behaviour only: the stored schema doesn't move.
 */
export const HeadTitle = Title.extend({
  isolating: true,
  selectable: false,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (_transactions, _old, state) => {
          const { doc, selection } = state;
          const body = doc.firstChild?.nodeSize ?? 0;
          if (selection.from >= body) return null;
          const from = doc.resolve(body);
          const to = doc.resolve(Math.max(body, selection.to));
          return state.tr.setSelection(TextSelection.between(from, to));
        },
      }),
    ];
  },
});

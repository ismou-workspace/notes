import { NOTE_COLORS, type NoteColor } from '@ismou-workspace/notes-contracts';
import type { TextFormat } from '@ismou-workspace/ui/editor';
import {
  CheckSquareIcon,
  CodeIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  QuotesIcon,
  TextBIcon,
  TextHIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
} from '@phosphor-icons/react';
import { type Editor, Extension } from '@tiptap/core';
import type { en } from '../../translations/en';

type Words = (typeof en)['editor']['formats'];

/** The formats over a selection; a list of items takes a few. */
export function textFormats(
  editor: Editor,
  words: Words,
  { list, onLink }: { list: boolean; onLink: () => void },
): TextFormat[] {
  const mark = (
    id: 'bold' | 'italic' | 'underline' | 'strike' | 'code',
    icon: TextFormat['icon'],
    shortcut: string,
  ): TextFormat => ({
    id,
    label: words[id],
    icon,
    shortcut,
    pressed: editor.isActive(id),
    onSelect: () => editor.chain().focus().toggleMark(id).run(),
  });
  const link: TextFormat = {
    id: 'link',
    label: words.link,
    icon: LinkSimpleIcon,
    shortcut: 'Ctrl K',
    pressed: editor.isActive('link'),
    onSelect: onLink,
  };
  const marks = [
    mark('bold', TextBIcon, 'Ctrl B'),
    mark('italic', TextItalicIcon, 'Ctrl I'),
    mark('underline', TextUnderlineIcon, 'Ctrl U'),
    mark('strike', TextStrikethroughIcon, 'Ctrl Shift S'),
    mark('code', CodeIcon, 'Ctrl E'),
  ];
  if (list) return [...marks.filter((one) => one.id !== 'underline'), link];
  return [
    ...marks,
    link,
    {
      id: 'heading',
      label: words.heading,
      icon: TextHIcon,
      pressed: editor.isActive('heading'),
      onSelect: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      id: 'bulletList',
      label: words.bulletList,
      icon: ListBulletsIcon,
      shortcut: 'Ctrl Shift 8',
      pressed: editor.isActive('bulletList'),
      onSelect: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      id: 'taskList',
      label: words.taskList,
      icon: CheckSquareIcon,
      shortcut: 'Ctrl Shift 9',
      pressed: editor.isActive('taskList'),
      onSelect: () => editor.chain().focus().toggleTaskList().run(),
    },
    {
      id: 'quote',
      label: words.quote,
      icon: QuotesIcon,
      shortcut: 'Ctrl Shift B',
      pressed: editor.isActive('blockquote'),
      onSelect: () => editor.chain().focus().toggleBlockquote().run(),
    },
  ];
}

/** What the selection is highlighted in; a colour from before the six shows as butter. */
export function highlightOf(editor: Editor): NoteColor | undefined {
  if (!editor.isActive('highlight')) return undefined;
  const { color } = editor.getAttributes('highlight');
  return NOTE_COLORS.find((one) => one === color) ?? 'butter';
}

export function highlight(editor: Editor, tint: NoteColor | undefined): void {
  const chain = editor.chain().focus();
  if (tint) chain.setHighlight({ color: tint }).run();
  else chain.unsetHighlight().run();
}

/** `Ctrl Shift H` marks in butter at once; `Ctrl K` edits a link when there is one to edit. */
export const FormatKeys = Extension.create<{ onLink: () => void }>({
  name: 'formatKeys',
  // Before the highlight's own key.
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-h': () => this.editor.commands.toggleHighlight({ color: 'butter' }),
      'Mod-k': () => {
        if (this.editor.state.selection.empty && !this.editor.isActive('link')) return false;
        this.options.onLink();
        return true;
      },
    };
  },
});

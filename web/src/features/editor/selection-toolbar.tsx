import { NOTE_COLORS } from '@ismou-workspace/notes-contracts';
import { isAllowedLink } from '@ismou-workspace/notes-contracts/editor';
import { ColorDot, Inline, Input } from '@ismou-workspace/ui';
import {
  EditorToolbar,
  EditorToolbarButton,
  EditorToolbarSeparator,
} from '@ismou-workspace/ui/editor';
import {
  CheckIcon,
  CheckSquareIcon,
  CodeIcon,
  HighlighterIcon,
  LinkBreakIcon,
  LinkIcon,
  ListBulletsIcon,
  QuotesIcon,
  TextBIcon,
  TextHTwoIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
  XIcon,
} from '@phosphor-icons/react';
import { NodeSelection } from '@tiptap/pm/state';
import { type Editor, useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

const MOD =
  typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/** A link as typed: `example.com` means `https://example.com`. */
export function normalizeLink(typed: string): string | undefined {
  const text = typed.trim();
  if (!text) return undefined;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  return isAllowedLink(candidate) ? candidate : undefined;
}

/** The marks and blocks on where the selection is. */
function useFormatting(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      strike: current.isActive('strike'),
      code: current.isActive('code'),
      link: current.isActive('link'),
      href: (current.getAttributes('link').href as string | undefined) ?? '',
      highlight: current.isActive('highlight'),
      heading: current.isActive('heading', { level: 2 }),
      bulletList: current.isActive('bulletList'),
      taskList: current.isActive('taskList'),
      quote: current.isActive('blockquote'),
    }),
  });
}

type Mode = 'format' | 'link' | 'highlight';

/**
 * The bar over selected text: its marks, a link, a highlight, and what the block is. The page
 * has no other bar.
 */
export function SelectionToolbar({ editor }: { editor: Editor }) {
  const messages = useMessages();
  const t = messages.editor.toolbar;
  const state = useFormatting(editor);
  const [mode, setMode] = useState<Mode>('format');
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState(false);
  const chain = () => editor.chain().focus();

  function openLink() {
    setLink(state.href);
    setInvalid(false);
    setMode('link');
  }

  function applyLink(event: FormEvent) {
    event.preventDefault();
    if (!link.trim()) {
      chain().extendMarkRange('link').unsetLink().run();
      setMode('format');
      return;
    }
    const href = normalizeLink(link);
    if (!href) {
      setInvalid(true);
      return;
    }
    chain().extendMarkRange('link').setLink({ href }).run();
    setMode('format');
  }

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: 'top', offset: 8, onHide: () => setMode('format') }}
      shouldShow={({ editor: current, state: editorState, from, to }) => {
        if (!current.isEditable || from === to) return false;
        const { selection } = editorState;
        if (selection instanceof NodeSelection) return false;
        return selection.$from.parent.type.name !== 'title';
      }}
    >
      <EditorToolbar aria-label={t.label}>
        {mode === 'link' && (
          <Inline asChild gap="xs">
            <form onSubmit={applyLink}>
              <Input
                autoFocus
                type="url"
                size="sm"
                className="w-64"
                aria-label={t.link}
                aria-invalid={invalid || undefined}
                title={invalid ? t.invalidLink : undefined}
                placeholder={t.linkPlaceholder}
                value={link}
                onChange={(event) => {
                  setLink(event.target.value);
                  setInvalid(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setMode('format');
                    editor.commands.focus();
                  }
                }}
              />
              <EditorToolbarButton type="submit" label={t.applyLink} icon={<CheckIcon />} />
            </form>
          </Inline>
        )}
        {mode === 'highlight' && (
          <>
            {NOTE_COLORS.map((color) => (
              <EditorToolbarButton
                key={color}
                label={messages.colors[color]}
                icon={<ColorDot color={color} />}
                active={editor.isActive('highlight', { color })}
                onClick={() => {
                  chain().setHighlight({ color }).run();
                  setMode('format');
                }}
              />
            ))}
            <EditorToolbarSeparator />
            <EditorToolbarButton
              label={t.noHighlight}
              icon={<XIcon />}
              onClick={() => {
                chain().unsetHighlight().run();
                setMode('format');
              }}
            />
          </>
        )}
        {mode === 'format' && (
          <>
            <EditorToolbarButton
              label={t.bold}
              shortcut={`${MOD}B`}
              icon={<TextBIcon />}
              active={state.bold}
              onClick={() => chain().toggleBold().run()}
            />
            <EditorToolbarButton
              label={t.italic}
              shortcut={`${MOD}I`}
              icon={<TextItalicIcon />}
              active={state.italic}
              onClick={() => chain().toggleItalic().run()}
            />
            <EditorToolbarButton
              label={t.underline}
              shortcut={`${MOD}U`}
              icon={<TextUnderlineIcon />}
              active={state.underline}
              onClick={() => chain().toggleUnderline().run()}
            />
            <EditorToolbarButton
              label={t.strike}
              icon={<TextStrikethroughIcon />}
              active={state.strike}
              onClick={() => chain().toggleStrike().run()}
            />
            <EditorToolbarButton
              label={t.code}
              shortcut={`${MOD}E`}
              icon={<CodeIcon />}
              active={state.code}
              onClick={() => chain().toggleCode().run()}
            />
            <EditorToolbarSeparator />
            {state.link ? (
              <>
                <EditorToolbarButton label={t.link} icon={<LinkIcon />} active onClick={openLink} />
                <EditorToolbarButton
                  label={t.removeLink}
                  icon={<LinkBreakIcon />}
                  onClick={() => chain().extendMarkRange('link').unsetLink().run()}
                />
              </>
            ) : (
              <EditorToolbarButton
                label={t.link}
                icon={<LinkIcon />}
                active={false}
                onClick={openLink}
              />
            )}
            <EditorToolbarButton
              label={t.highlight}
              icon={<HighlighterIcon />}
              active={state.highlight}
              onClick={() => setMode('highlight')}
            />
            <EditorToolbarSeparator />
            <EditorToolbarButton
              label={t.heading}
              icon={<TextHTwoIcon />}
              active={state.heading}
              onClick={() => chain().toggleHeading({ level: 2 }).run()}
            />
            <EditorToolbarButton
              label={t.bulletList}
              icon={<ListBulletsIcon />}
              active={state.bulletList}
              onClick={() => chain().toggleBulletList().run()}
            />
            <EditorToolbarButton
              label={t.taskList}
              icon={<CheckSquareIcon />}
              active={state.taskList}
              onClick={() => chain().toggleTaskList().run()}
            />
            <EditorToolbarButton
              label={t.quote}
              icon={<QuotesIcon />}
              active={state.quote}
              onClick={() => chain().toggleBlockquote().run()}
            />
          </>
        )}
      </EditorToolbar>
    </BubbleMenu>
  );
}

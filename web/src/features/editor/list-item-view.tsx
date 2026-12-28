import { NotePage } from '@ismou-workspace/ui/editor';
import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from '@tiptap/react';
import { useSyncExternalStore } from 'react';

/** An item as a line to tick: its circle, its words written in place, its grip. */
export function ListItemView({ editor, node, updateAttributes }: NodeViewProps) {
  const writable = useSyncExternalStore(
    (onChange) => {
      editor.on('update', onChange);
      return () => editor.off('update', onChange);
    },
    () => editor.isEditable,
  );
  return (
    <NodeViewWrapper data-item data-checked={node.attrs.checked === true}>
      <NotePage.Item
        checked={node.attrs.checked === true}
        label={node.firstChild?.textContent ?? ''}
        onCheckedChange={writable ? (checked) => updateAttributes({ checked }) : undefined}
        handle={writable ? ({ 'data-drag-handle': true, draggable: true } as object) : undefined}
      >
        <NodeViewContent />
      </NotePage.Item>
    </NodeViewWrapper>
  );
}

import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Field } from '@ismou-workspace/ui';
import type { Editor } from '@tiptap/core';
import { type FormEvent, useId, useState } from 'react';
import { useMessages } from '../../translations';
import { linkAddress } from './link';

/** The link of the selected words. */
export function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const t = useMessages();
  const shared = useSharedMessages();
  const words = t.editor.link;
  const current = String(editor.getAttributes('link').href ?? '');
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string>();
  const form = useId();

  const apply = (href: string | undefined) => {
    const chain = editor.chain().focus().extendMarkRange('link');
    if (href) chain.setLink({ href }).run();
    else chain.unsetLink().run();
    onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const address = linkAddress(value);
    if ('error' in address) setError(words[address.error]);
    else apply(address.url);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={words.title}
      actions={
        <>
          <Button onClick={onClose}>{shared.common.cancel}</Button>
          {current && <Button onClick={() => apply(undefined)}>{words.remove}</Button>}
          <Button variant="ink" type="submit" form={form}>
            {current ? shared.common.save : words.add}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} noValidate>
        <Field
          label={words.field}
          hideLabel
          placeholder="https://"
          inputMode="url"
          autoFocus
          value={value}
          error={error}
          onChange={(event) => {
            setValue(event.target.value);
            setError(undefined);
          }}
        />
      </form>
    </Dialog>
  );
}

import type { Label, LabelColor } from '@ismou-workspace/notes-contracts/api';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Field, Swatches } from '@ismou-workspace/ui';
import { type FormEvent, useId, useState } from 'react';
import { useMessages } from '../../translations';
import { nameError, refusalError } from './label-error';
import { NEW_LABEL_COLOR, useLabelActions } from './use-label-actions';
import { useLabels } from './use-labels';

/** A new label, or one renamed: its name and colour. */
export function LabelDialog({
  label,
  onClose,
}: {
  label?: Label | undefined;
  onClose: () => void;
}) {
  const t = useMessages();
  const shared = useSharedMessages();
  const { labels } = useLabels();
  const actions = useLabelActions();
  const [name, setName] = useState(label?.name ?? '');
  const [color, setColor] = useState<LabelColor>(label?.color ?? NEW_LABEL_COLOR);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const form = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    const wrong = nameError(t, value, labels.length, !label);
    if (wrong) return setError(wrong);
    if (!navigator.onLine) return setError(t.notes.offline);
    setBusy(true);
    try {
      if (label) await actions.change(label, value, color);
      else await actions.create(value, color);
      onClose();
    } catch (refused) {
      setError(refusalError(t, refused));
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={label ? t.labels.edit : t.labels.add}
      actions={
        <>
          <Button onClick={onClose}>{shared.common.cancel}</Button>
          <Button variant="ink" type="submit" form={form} busy={busy}>
            {label ? shared.common.save : t.labels.create}
          </Button>
        </>
      }
    >
      <form id={form} onSubmit={submit} className="grid gap-4">
        <Field
          label={t.labels.name}
          placeholder={t.labels.example}
          value={name}
          error={error}
          autoFocus
          onChange={(event) => {
            setName(event.target.value);
            setError(undefined);
          }}
        />
        <div className="grid gap-2">
          <span className="font-medium">{t.labels.colour}</span>
          <Swatches
            value={color}
            label={t.labels.colour}
            onChange={(value) => {
              if (value !== 'white') setColor(value);
            }}
          />
        </div>
      </form>
    </Dialog>
  );
}

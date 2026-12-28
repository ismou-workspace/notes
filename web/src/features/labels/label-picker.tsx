import { Button, Check, Dialog, Field } from '@ismou-workspace/ui';
import { type FormEvent, useId, useState } from 'react';
import { useMessages } from '../../translations';
import type { NoteEntity } from '../notes/note-entity';
import { nameError, refusalError } from './label-error';
import { useLabelActions } from './use-label-actions';
import { useLabels } from './use-labels';

/** The labels of one note or several. A half tick left alone changes nothing. */
export function LabelPicker({
  notes,
  onClose,
}: {
  notes: readonly NoteEntity[];
  onClose: () => void;
}) {
  const t = useMessages();
  const { labels } = useLabels();
  const actions = useLabelActions();
  // Only what was pressed: the rest stays as each note has it.
  const [pressed, setPressed] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const form = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const create = name.trim();
    if (create) {
      const wrong = nameError(t, create, labels.length, true);
      if (wrong) return setError(wrong);
    }
    if (!navigator.onLine) return setError(t.notes.offline);
    setBusy(true);
    const chosen = [...pressed];
    try {
      await actions.file(notes, {
        add: chosen.filter(([, on]) => on).map(([id]) => id),
        remove: chosen.filter(([, on]) => !on).map(([id]) => id),
        create: create || undefined,
      });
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
      title={t.labels.pickTitle}
      actions={
        <Button variant="ink" type="submit" form={form} busy={busy}>
          {t.labels.done}
        </Button>
      }
    >
      <form id={form} onSubmit={submit} className="grid gap-4">
        {labels.length > 0 && (
          <div>
            {labels.map((label) => {
              const holding = notes.filter((note) => note.data.mine.labelIds.includes(label.id));
              const set = pressed.get(label.id);
              const all = set ?? holding.length === notes.length;
              return (
                <Check
                  key={label.id}
                  checked={all}
                  mixed={set === undefined && !all && holding.length > 0}
                  onChange={(event) =>
                    setPressed(new Map(pressed).set(label.id, event.target.checked))
                  }
                >
                  {label.name}
                </Check>
              );
            })}
          </div>
        )}
        <Field
          label={t.labels.add}
          placeholder={t.labels.example}
          value={name}
          error={error}
          onChange={(event) => {
            setName(event.target.value);
            setError(undefined);
          }}
        />
      </form>
    </Dialog>
  );
}

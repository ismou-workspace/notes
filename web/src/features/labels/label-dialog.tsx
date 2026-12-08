import { NOTE_COLORS } from '@ismou-workspace/notes-contracts';
import {
  type Label,
  type LabelColor,
  LabelInputSchema,
} from '@ismou-workspace/notes-contracts/api';
import {
  Button,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Input,
  SegmentedControl,
  Stack,
} from '@ismou-workspace/ui';
import { parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';
import { useSaveLabel } from '../notes/use-organization';

interface LabelFormProps {
  label?: Label;
  onSaved: (label: Label) => void;
}

function LabelForm({ label, onSaved }: LabelFormProps) {
  const { common, colors, labels: messages } = useMessages();
  const t = messages.form;
  const save = useSaveLabel();
  const colorOptions = NOTE_COLORS.map((option) => ({
    value: option,
    label: colors[option],
    icon: <ColorDot color={option} />,
  }));
  const [name, setName] = useState(label?.name ?? '');
  const [color, setColor] = useState<LabelColor>(label?.color ?? 'blue');
  const [error, setError] = useState<string>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseForm(LabelInputSchema, { name, color }, { name: t.invalidName });
    if (!result.success) {
      setError(result.fieldErrors.name);
      return;
    }
    setError(undefined);
    save.mutate({ label, input: result.data }, { onSuccess: onSaved });
  }

  return (
    <Stack asChild gap="lg">
      <form noValidate onSubmit={handleSubmit}>
        <DialogHeader>
          <DialogTitle>{label ? t.editTitle : t.createTitle}</DialogTitle>
          <DialogDescription>{label ? t.editDescription : t.createDescription}</DialogDescription>
        </DialogHeader>
        <FormField label={t.name} htmlFor="label-name" error={error}>
          <Input
            id="label-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            autoFocus
          />
        </FormField>
        <FormField label={t.color} htmlFor="label-color">
          <SegmentedControl<LabelColor>
            id="label-color"
            label={t.color}
            value={color}
            onValueChange={setColor}
            options={colorOptions}
            iconOnly
          />
        </FormField>
        <ErrorAlert title={t.failed} error={save.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{common.cancel}</Button>
          </DialogClose>
          <Button type="submit" loading={save.isPending}>
            {label ? common.save : t.create}
          </Button>
        </DialogFooter>
      </form>
    </Stack>
  );
}

export interface LabelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The label to change; without one, the dialog creates a label. */
  label?: Label;
  /** Called with the saved label, once the dialog is closed. */
  onSaved?: (label: Label) => void;
}

/** Creates a label, or changes its name and colour. */
export function LabelDialog({ open, onOpenChange, label, onSaved }: LabelDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Remounted on every opening, so it always starts from the current label. */}
        <LabelForm
          label={label}
          onSaved={(saved) => {
            onOpenChange(false);
            onSaved?.(saved);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

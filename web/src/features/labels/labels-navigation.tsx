import type { Label } from '@ismou-workspace/notes-contracts/api';
import {
  Button,
  ColorDot,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  SidebarNavItem,
  SidebarNavNote,
  SidebarNavSection,
} from '@ismou-workspace/ui';
import { PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMessages } from '../../translations';
import { type NoteEntity, placeKey } from '../notes/note-entity';
import { useNoteLocation } from '../notes/use-note-location';
import { useOrganization } from '../notes/use-organization';
import { DeleteLabelDialog } from './delete-label-dialog';
import { LabelDialog } from './label-dialog';

type LabelAction = 'edit' | 'delete';

interface LabelItemProps {
  label: Label;
  count: number | undefined;
  onAction: (action: LabelAction) => void;
}

function LabelItem({ label, count, onAction }: LabelItemProps) {
  const t = useMessages();
  const { labelId, overviewTo } = useNoteLocation();
  const actions: EntityMenuAction[] = [
    {
      id: 'edit',
      label: t.common.edit,
      icon: <PencilSimpleIcon />,
      onSelect: () => onAction('edit'),
    },
    {
      id: 'delete',
      label: t.common.delete,
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => onAction('delete'),
    },
  ];

  return (
    <EntityMenu label={t.labels.actionsFor(label.name)} actions={actions}>
      <SidebarNavItem
        asChild
        icon={<ColorDot color={label.color} />}
        active={label.id === labelId}
        badge={count}
        badgeLabel={count === undefined ? undefined : t.labels.noteCount(count)}
        action={<EntityMenuButton size="icon-xs" />}
      >
        <Link to={overviewTo({ labelId: label.id })}>
          <span className="truncate">{label.name}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

export interface LabelsNavigationProps {
  /** The notes the account reaches (not in the trash), to count each label's. */
  notes: readonly NoteEntity[] | undefined;
}

/** The sidebar's labels: each opens the overview of its notes. Labels are the account's own. */
export function LabelsNavigation({ notes }: LabelsNavigationProps) {
  const t = useMessages().labels;
  const { labelId, overviewTo } = useNoteLocation();
  const navigate = useNavigate();
  const organization = useOrganization().data;
  const labels = organization?.labels;
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<{ action: LabelAction; label: Label }>();
  const close = (open: boolean) => !open && setOpened(undefined);

  const reached =
    notes && new Set(notes.map((note) => placeKey({ ownerId: note.ownerId, noteId: note.id })));
  const countOf = (label: Label) =>
    reached &&
    organization?.places.filter(
      (place) => place.labelIds.includes(label.id) && reached.has(placeKey(place)),
    ).length;

  return (
    <>
      <SidebarNavSection
        label={t.section}
        action={
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-label={t.new}
            title={t.new}
            onClick={() => setCreating(true)}
          >
            <PlusIcon />
          </Button>
        }
      >
        {labels?.map((label) => (
          <LabelItem
            key={label.id}
            label={label}
            count={countOf(label)}
            onAction={(action) => setOpened({ action, label })}
          />
        ))}
        {labels?.length === 0 && <SidebarNavNote>{t.empty}</SidebarNavNote>}
      </SidebarNavSection>

      <LabelDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(label) => navigate(overviewTo({ labelId: label.id }))}
      />
      {opened && (
        <>
          <LabelDialog open={opened.action === 'edit'} onOpenChange={close} label={opened.label} />
          <DeleteLabelDialog
            label={opened.label}
            open={opened.action === 'delete'}
            onOpenChange={close}
            onDeleted={() => opened.label.id === labelId && navigate(overviewTo())}
          />
        </>
      )}
    </>
  );
}

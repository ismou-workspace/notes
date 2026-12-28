import type { Label } from '@ismou-workspace/notes-contracts/api';
import type { MenuItem } from '@ismou-workspace/ui';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { useNotesDialogs } from '../shell/notes-dialogs';
import { useLabelActions } from './use-label-actions';

/** What a label offers: on its folder and on its page. */
export function useLabelMenu() {
  const t = useMessages();
  const dialogs = useNotesDialogs();
  const actions = useLabelActions();
  return (label: Label, onGone?: () => void): MenuItem[] => [
    {
      id: 'edit',
      label: t.labels.edit,
      icon: PencilSimpleIcon,
      onSelect: () => dialogs.editLabel(label),
    },
    {
      id: 'delete',
      label: t.labels.remove,
      icon: TrashIcon,
      danger: true,
      onSelect: async () => {
        if (await actions.remove(label)) onGone?.();
      },
    },
  ];
}

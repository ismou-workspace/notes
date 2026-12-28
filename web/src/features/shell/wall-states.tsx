import { useUndoable } from '@ismou-workspace/app-react';
import { Button, Empty, Notice } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

/** Tries again, and says so when it worked. */
function useRetry(retry: () => Promise<{ isError: boolean }>) {
  const t = useMessages();
  const { done } = useUndoable();
  return async () => {
    const result = await retry();
    if (!result.isError) done({ message: t.states.upToDate });
  };
}

export function WallFailed({ onRetry }: { onRetry: () => Promise<{ isError: boolean }> }) {
  const t = useMessages();
  const retry = useRetry(onRetry);
  return (
    <Empty
      title={t.states.failedTitle}
      action={
        <Button variant="white" onClick={() => void retry()}>
          {t.common.retry}
        </Button>
      }
    >
      {t.states.failedText}
    </Empty>
  );
}

/** A failure with an older list in memory keeps the list, and says so above it. */
export function WallNotice({ onRetry }: { onRetry: () => Promise<{ isError: boolean }> }) {
  const t = useMessages();
  const retry = useRetry(onRetry);
  return (
    <Notice
      tone="warning"
      title={t.states.failedTitle}
      action={{ label: t.common.retry, onAct: () => void retry() }}
      className="mb-4"
    >
      {t.states.failedText}
    </Notice>
  );
}

import { useUndoable } from '@ismou-workspace/app-react';
import { Notice } from '@ismou-workspace/ui';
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

/** The wall could not be loaded: a coral notice under the words, which it leaves when solved. */
export function WallFailed({ onRetry }: { onRetry: () => Promise<{ isError: boolean }> }) {
  const t = useMessages();
  const retry = useRetry(onRetry);
  return (
    <Notice
      tone="danger"
      title={t.states.failedTitle}
      action={{ label: t.common.retry, onAct: () => void retry() }}
      className="mb-4"
    >
      {t.states.failedText}
    </Notice>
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

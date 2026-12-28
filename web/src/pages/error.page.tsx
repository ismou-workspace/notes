import { AppAccount, AppBar } from '@ismou-workspace/app-react';
import { AppPage, Button, Empty, PageHead } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { useMessages } from '../translations';

export function NotFoundPage() {
  const t = useMessages();
  const navigate = useNavigate();
  const home = () => navigate(NOTES_WEB_PATHS.notes);
  return (
    <AppPage
      head={<PageHead title={t.places.notes} onBack={home} account={<AppAccount />} />}
      bar={<AppBar />}
    >
      <Empty
        title={t.frame.notFound}
        action={
          <Button variant="white" onClick={home}>
            {t.frame.home}
          </Button>
        }
      />
    </AppPage>
  );
}

/** A rendering that failed: outside the shell, so without its bar or dialogs. */
export function ErrorPage() {
  const t = useMessages();
  return (
    <Empty
      title={t.frame.failedTitle}
      action={
        <Button variant="ink" onClick={() => window.location.reload()}>
          {t.common.retry}
        </Button>
      }
    />
  );
}

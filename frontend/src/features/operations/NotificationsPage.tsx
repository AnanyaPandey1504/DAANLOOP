import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { Button } from '@/components/ui/Button';
import { ActionError, PageTitle, QueryContent } from './OperationsParts';
import { useStaffAction } from './operations-api';

type Notification = { id: string; title: string; message: string; read: boolean; createdAt: string };

export function NotificationsPage() {
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const token = pages[pages.length - 1];
  const query = useQuery({
    queryKey: ['operations', 'notifications', token],
    queryFn: () => apiFetch<{ data: Notification[]; meta?: { nextToken?: string } }>('/notifications?limit=20' + (token ? '&nextToken=' + encodeURIComponent(token) : ''), { token: authProvider.getAccessToken(), envelope: true }),
  });
  const action = useStaffAction();
  return <div className="space-y-5">
    <PageTitle title="Notifications" />
    <ActionError error={action.error} />
    <QueryContent query={query}>{({ data: items, meta }) => <>{items.length ? <ul className="portal-panel divide-y divide-frost">
      {items.map((item) => <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0"><h2 className="text-sm font-bold">{item.title}</h2><p className={'break-words ' + (item.read ? 'text-pine-body' : 'font-semibold')}>{item.message}</p>
          <time dateTime={item.createdAt} className="text-sm text-frost-muted">{new Date(item.createdAt).toLocaleString()}</time></div>
        {!item.read && <Button variant="secondary" size="sm" disabled={action.isPending} onClick={() => action.mutate({ path: '/notifications/' + item.id + '/read' })}>Mark as read</Button>}
      </li>)}
    </ul> : <p className="portal-panel text-frost-muted">No notifications on this page.</p>}
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={pages.length === 1} onClick={() => setPages(pages.slice(0, -1))}>Previous</Button>
        <Button variant="secondary" size="sm" disabled={!meta?.nextToken} onClick={() => setPages([...pages, meta?.nextToken])}>Next</Button>
      </div>
    </>}</QueryContent>
  </div>;
}

import { Button } from '@/components/ui/Button';
import { ActionError, PageTitle, QueryContent } from './OperationsParts';
import { useStaffAction, useStaffQuery } from './operations-api';

type Notification = { id: string; message: string; read: boolean; createdAt: string };

export function NotificationsPage() {
  const query = useStaffQuery<Notification[]>('/notifications');
  const action = useStaffAction();
  return <div className="space-y-5">
    <PageTitle title="Notifications" />
    <ActionError error={action.error} />
    <QueryContent query={query}>{(items) => items.length ? <ul className="portal-panel divide-y divide-frost">
      {items.map((item) => <li key={item.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0"><p className={'break-words ' + (item.read ? 'text-pine-body' : 'font-semibold')}>{item.message}</p>
          <time dateTime={item.createdAt} className="text-sm text-frost-muted">{new Date(item.createdAt).toLocaleString()}</time></div>
        {!item.read && <Button variant="secondary" size="sm" disabled={action.isPending} onClick={() => action.mutate({ path: '/notifications/' + item.id + '/read' })}>Mark as read</Button>}
      </li>)}
    </ul> : <p className="portal-panel text-frost-muted">No notifications yet.</p>}</QueryContent>
  </div>;
}

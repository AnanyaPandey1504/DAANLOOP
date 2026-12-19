import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ActionError, EmptyState, PortalHero, QueryContent } from './OperationsParts';
import { useStaffAction } from './operations-api';

type Notification = { id: string; title: string; message: string; read: boolean; createdAt: string };

export function NotificationsPage() {
  const [pages, setPages] = useState<(string | undefined)[]>([undefined]);
  const token = pages[pages.length - 1];
  const query = useQuery({
    queryKey: ['operations', 'notifications', token],
    queryFn: () =>
      apiFetch<{ data: Notification[]; meta?: { nextToken?: string } }>(
        '/notifications?limit=20' + (token ? '&nextToken=' + encodeURIComponent(token) : ''),
        { token: authProvider.getAccessToken(), envelope: true },
      ),
  });
  const action = useStaffAction();

  return (
    <div className="space-y-6">
      <PortalHero
        eyebrow="LIVE OPERATIONAL ALERTS"
        title="Notifications"
        accent="feed."
        description="Real-time updates for donation drops, batch assignments, stock request approvals, and delivery handovers."
        glyph="scarf"
      />
      <ActionError error={action.error} />
      <QueryContent query={query}>
        {({ data: items, meta }) => (
          <>
            {items.length ? (
              <ul className="portal-card divide-y divide-[#e6f0f0]">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={`flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0 ${
                      item.read ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-[#1b423a]">{item.title}</h2>
                        {!item.read && <Badge tone="amber">New</Badge>}
                      </div>
                      <p className={`break-words text-sm ${item.read ? 'text-[#5d7670]' : 'font-medium text-[#1b423a]'}`}>
                        {item.message}
                      </p>
                      <time dateTime={item.createdAt} className="block font-mono text-xs text-[#5d7670]">
                        {new Date(item.createdAt).toLocaleString()}
                      </time>
                    </div>
                    {!item.read && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={action.isPending}
                        onClick={() => action.mutate({ path: '/notifications/' + item.id + '/read' })}
                      >
                        <CheckCheck size={14} aria-hidden="true" /> Mark as read
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<Bell size={22} />}
                title="You’re all caught up"
                description="Workflow notifications for your role will appear here automatically."
              />
            )}
            {(pages.length > 1 || meta?.nextToken) && (
              <div className="flex items-center justify-between">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pages.length === 1}
                  onClick={() => setPages(pages.slice(0, -1))}
                >
                  Previous
                </Button>
                <span className="font-mono text-xs text-[#5d7670]">Page {pages.length}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!meta?.nextToken}
                  onClick={() => setPages([...pages, meta?.nextToken])}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </QueryContent>
    </div>
  );
}

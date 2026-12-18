import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { Button } from '@/components/ui/Button';

export function PortalShell({ children, section, nav = [], signedIn = false }: {
  children: ReactNode;
  section: string;
  nav?: { to: string; label: string }[];
  signedIn?: boolean;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const hasNotificationsNav = signedIn && nav.some((item) => item.to.endsWith('/notifications'));
  const unread = useQuery({
    queryKey: ['operations', 'notifications', 'unread-badge'],
    queryFn: ({ signal }) =>
      apiFetch<{ read?: boolean; isRead?: boolean }[]>('/notifications?limit=20', {
        signal,
        token: authProvider.getAccessToken(),
      }),
    enabled: hasNotificationsNav && Boolean(authProvider.getAccessToken()),
    retry: false,
    staleTime: 30_000,
  });
  const unreadCount = unread.data?.filter((item) => !(item.read ?? item.isRead)).length ?? 0;

  return (
    <div className="portal-page min-h-dvh bg-winter-sky text-pine">
      <a href="#portal-content" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-surface focus:p-3">Skip to content</a>
      <header className="border-b border-frost bg-surface/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/" className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-display text-2xl font-semibold tracking-tight">Blanket <em className="font-medium text-verified">Run</em></span>
            <span className="border-l border-frost pl-3 text-sm font-semibold text-frost-muted">{section}</span>
          </Link>
          <nav aria-label={section} className="flex flex-wrap items-center gap-1">
            {nav.map(({ to, label }) => {
              const showBadge = to.endsWith('/notifications') && unreadCount > 0;
              return (
                <NavLink key={to} end to={to} className={({ isActive }) => 'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ' + (isActive ? 'bg-pine-soft text-pine' : 'text-pine-body hover:bg-frost-soft')}>
                  {label}
                  {showBadge && (
                    <span aria-label={unreadCount + ' unread notifications'} className="rounded-full bg-berry px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">
                      {unreadCount >= 20 ? '20+' : unreadCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
            {signedIn && <Button variant="ghost" size="sm" onClick={() => {
              authProvider.logout();
              client.clear();
              navigate('/login', { replace: true });
            }}><LogOut size={16} /> Sign out</Button>}
          </nav>
        </div>
      </header>
      <main id="portal-content" className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">{children}</main>
    </div>
  );
}

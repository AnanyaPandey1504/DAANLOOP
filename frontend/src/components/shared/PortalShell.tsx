import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, Snowflake, X } from 'lucide-react';
import { authProvider } from '@/lib/auth-provider';
import { getStoredSession } from '@/lib/auth';
import { Button } from '@/components/ui/Button';
import { useUnreadNotificationsCount } from '@/features/operations/operations-api';
import './portal.css';

export interface PortalNavItem {
  to: string;
  label: string;
  badge?: number;
  isNotifications?: boolean;
  icon?: ReactNode;
}

export interface SidebarNavGroup {
  label: string;
  items: {
    key: string;
    label: string;
    icon?: ReactNode;
    count?: number;
    alert?: boolean;
    to?: string;
    active?: boolean;
    onClick?: () => void;
    isNotifications?: boolean;
  }[];
}

function initialsFrom(email?: string, section?: string) {
  if (email) {
    const part = email.split('@')[0] ?? '';
    const pieces = part.split(/[._-]+/).filter(Boolean);
    if (pieces.length >= 2) return (pieces[0][0] + pieces[1][0]).toUpperCase();
    return part.slice(0, 2).toUpperCase() || 'BR';
  }
  return (section ?? 'BR').slice(0, 2).toUpperCase();
}

export function PortalShell({
  children,
  section,
  nav = [],
  sidebarGroups,
  signedIn = false,
  headerAction,
}: {
  children: ReactNode;
  section: string;
  nav?: PortalNavItem[];
  sidebarGroups?: SidebarNavGroup[];
  signedIn?: boolean;
  headerAction?: ReactNode;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const session = signedIn ? getStoredSession() : null;
  const unreadNotifications = useUnreadNotificationsCount(signedIn);

  function signOut() {
    authProvider.logout();
    client.clear();
    navigate('/login', { replace: true });
  }

  // Standalone public pages (Donate, Track, Unauthorized) use the clean top header shell.
  if (!signedIn) {
    return (
      <div className="portal-page portal-shell">
        <a
          href="#portal-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-[#214b43] focus:shadow-lg"
        >
          Skip to content
        </a>
        <header className="portal-public-header">
          <div className="portal-public-inner">
            <div className="flex items-center gap-3">
              <Link to="/" className="portal-brand-link" aria-label="Blanket Run home">
                <Snowflake size={22} strokeWidth={1.6} aria-hidden="true" />
                <span>
                  <span className="portal-brand-word">
                    blanket<span>run</span>
                  </span>
                  <span className="portal-brand-sub">BY DAANLOOP</span>
                </span>
              </Link>
              <span className="hidden h-5 w-px bg-[#dce6e8] sm:inline-block" aria-hidden="true" />
              <span className="hidden text-sm font-medium text-[#59716f] sm:inline-block">{section}</span>
            </div>
            <div className="flex items-center gap-2">
              {headerAction}
              <Link to="/">
                <Button variant="secondary" size="sm">Back to home</Button>
              </Link>
            </div>
          </div>
        </header>
        <main id="portal-content" className="portal-main">
          {children}
        </main>
        <footer className="portal-footer">
          <div className="portal-footer-inner">
            <span className="font-mono text-[11px]">Blanket Run · Anonymous Campus Winter Drive</span>
            <div className="flex items-center gap-4">
              <Link to="/donate" className="hover:text-[#214b43] hover:underline">Donate</Link>
              <Link to="/track" className="hover:text-[#214b43] hover:underline">Track a drop</Link>
              <Link to="/login" className="hover:text-[#214b43] hover:underline">Team sign in</Link>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  const effectiveGroups: SidebarNavGroup[] = sidebarGroups ?? [
    {
      label: section,
      items: nav.map((item) => ({
        key: item.to,
        label: item.label,
        to: item.to,
        icon: item.isNotifications ? <Bell size={16} strokeWidth={1.7} aria-hidden="true" /> : item.icon,
        count: item.badge,
        isNotifications: item.isNotifications,
      })),
    },
  ];

  const renderSidebarBody = (closeDrawer?: () => void) => (
    <>
      <div className="portal-sidebar-brand">
        <Link to="/" className="portal-brand-link" aria-label="Blanket Run home" onClick={closeDrawer}>
          <Snowflake size={22} strokeWidth={1.6} aria-hidden="true" />
          <span>
            <span className="portal-brand-word">
              blanket<span>run</span>
            </span>
            <span className="portal-brand-sub">{section.toUpperCase()}</span>
          </span>
        </Link>
        {closeDrawer && (
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close navigation"
            className="grid h-9 w-9 place-items-center rounded-lg border border-[#dce6e8] text-[#214b43]"
          >
            <X size={17} />
          </button>
        )}
      </div>

      <nav aria-label={section} className="portal-sidebar-scroll">
        {effectiveGroups.map((group) => (
          <div key={group.label}>
            <p className="portal-nav-group-label">{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const displayCount = item.isNotifications ? unreadNotifications : item.count;
                const inner = (
                  <>
                    <span className="flex min-w-0 items-center gap-2.5">
                      {item.icon && <span className="shrink-0 text-[#59716f]">{item.icon}</span>}
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof displayCount === 'number' && displayCount > 0 && (
                      <span className="portal-rail-count" data-alert={Boolean(item.alert || item.isNotifications)}>
                        {displayCount > 99 ? '99+' : displayCount}
                      </span>
                    )}
                  </>
                );

                if (item.to) {
                  return (
                    <NavLink
                      key={item.key}
                      to={item.to}
                      end
                      onClick={closeDrawer}
                      className="portal-rail-item"
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex min-w-0 items-center gap-2.5">
                            {item.icon && (
                              <span className={isActive ? 'shrink-0 text-[#28584a]' : 'shrink-0 text-[#59716f]'}>
                                {item.icon}
                              </span>
                            )}
                            <span className="truncate">{item.label}</span>
                          </span>
                          {typeof displayCount === 'number' && displayCount > 0 && (
                            <span className="portal-rail-count" data-alert={Boolean(item.alert || item.isNotifications)}>
                              {displayCount > 99 ? '99+' : displayCount}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                }

                return (
                  <button
                    key={item.key}
                    type="button"
                    data-active={Boolean(item.active)}
                    aria-current={item.active ? 'page' : undefined}
                    onClick={() => {
                      item.onClick?.();
                      closeDrawer?.();
                    }}
                    className="portal-rail-item"
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="portal-sidebar-footer">
        <div className="portal-account-box">
          <div className="portal-avatar" aria-hidden="true">
            {initialsFrom(session?.email, section)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[#214b43]">{session?.role ?? section}</p>
            <p className="truncate font-mono text-[11px] text-[#59716f]" title={session?.email}>
              {session?.email ?? 'Authenticated session'}
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={signOut} className="w-full justify-start">
          <LogOut size={15} aria-hidden="true" /> Sign out
        </Button>
      </div>
    </>
  );

  return (
    <div className="portal-page portal-shell">
      <a
        href="#portal-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-[#214b43] focus:shadow-lg"
      >
        Skip to content
      </a>

      <div className="portal-layout">
        <aside className="portal-sidebar" aria-label={section + ' navigation'}>
          {renderSidebarBody()}
        </aside>

        {drawerOpen && (
          <>
            <div
              className="portal-drawer-backdrop lg:hidden"
              onClick={() => setDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="portal-drawer lg:hidden" aria-label={section + ' mobile navigation'}>
              {renderSidebarBody(() => setDrawerOpen(false))}
            </aside>
          </>
        )}

        <div className="portal-content-col">
          <header className="portal-topbar">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#c8d9dc] bg-white text-[#214b43] lg:hidden"
                aria-label="Open navigation menu"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={18} />
              </button>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="truncate font-semibold text-[#214b43]">{section}</span>
                <span className="hidden h-4 w-px bg-[#dce6e8] sm:inline-block" aria-hidden="true" />
                <span className="hidden items-center gap-1.5 font-mono text-[11px] text-[#59716f] sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1e6b5b]" aria-hidden="true" />
                  Live workspace
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {headerAction}
              {unreadNotifications > 0 && (
                <Link
                  to={
                    session?.role === 'NGO'
                      ? '/ngo/notifications'
                      : session?.role === 'ADMIN'
                        ? '/admin/notifications'
                        : '/volunteer/notifications'
                  }
                  className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#dce6e8] bg-white text-[#214b43] hover:bg-[#eff5f6]"
                  aria-label={`${unreadNotifications} unread notifications`}
                >
                  <Bell size={16} />
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#92533d] px-1 font-mono text-[10px] font-semibold text-white">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                </Link>
              )}
            </div>
          </header>

          <main id="portal-content" className="portal-main">
            {children}
          </main>

          <footer className="portal-footer">
            <div className="portal-footer-inner">
              <span className="font-mono text-[11px]">Blanket Run · Daanloop</span>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/donate" className="hover:text-[#214b43] hover:underline">Drop-point donation</Link>
                <Link to="/track" className="hover:text-[#214b43] hover:underline">Track a drop</Link>
                <Link to="/" className="hover:text-[#214b43] hover:underline">Home</Link>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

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
}

export function PortalShell({
  children,
  section,
  nav = [],
  signedIn = false,
  headerAction,
}: {
  children: ReactNode;
  section: string;
  nav?: PortalNavItem[];
  signedIn?: boolean;
  headerAction?: ReactNode;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const session = signedIn ? getStoredSession() : null;
  const unreadNotifications = useUnreadNotificationsCount(signedIn);

  function signOut() {
    authProvider.logout();
    client.clear();
    navigate('/login', { replace: true });
  }

  return (
    <div className="portal-page portal-shell">
      <a
        href="#portal-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:font-semibold focus:text-pine focus:shadow-lg"
      >
        Skip to content
      </a>

      <header className="portal-header">
        <div className="portal-header-inner">
          <div className="portal-brand-group">
            <Link to="/" className="portal-brand" aria-label="Blanket Run home">
              <Snowflake size={24} strokeWidth={1.6} aria-hidden="true" />
              <span>
                <span className="portal-brand-text">
                  blanket<span>run</span>
                </span>
                <span className="portal-brand-sub">BY DAANLOOP</span>
              </span>
            </Link>
            <span className="portal-role-pill hidden sm:inline-flex">
              <span className="portal-role-dot" aria-hidden="true" />
              {section}
            </span>
          </div>

          <nav aria-label={section} className="portal-nav hidden md:flex">
            {nav.map((item) => {
              const badgeCount = item.isNotifications ? unreadNotifications : item.badge;
              return (
                <NavLink
                  key={item.to}
                  end
                  to={item.to}
                  className={({ isActive }) =>
                    `portal-nav-link ${isActive ? 'bg-[#e6f1ec] text-[#1b423a] shadow-[inset_0_0_0_1px_rgba(36,82,69,0.14)]' : ''}`
                  }
                >
                  {item.isNotifications && <Bell size={15} aria-hidden="true" />}
                  <span>{item.label}</span>
                  {typeof badgeCount === 'number' && badgeCount > 0 && (
                    <span className="portal-nav-badge" aria-label={`${badgeCount} unread`}>
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            {headerAction}
            {session?.email && (
              <span className="portal-user-chip" title={session.email}>
                <span>{session.email}</span>
              </span>
            )}
            {signedIn && (
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut size={15} aria-hidden="true" /> Sign out
              </Button>
            )}
          </div>

          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#cde0de] bg-white text-[#1b423a] md:hidden"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-[#d4e3e5] bg-[#f7fbfb] px-4 py-3 md:hidden">
            <div className="mb-2 flex items-center justify-between">
              <span className="portal-role-pill">
                <span className="portal-role-dot" aria-hidden="true" />
                {section}
              </span>
              {session?.email && <span className="truncate text-xs text-[#5d7670]">{session.email}</span>}
            </div>
            <nav aria-label={section + ' mobile'} className="flex flex-col gap-1">
              {nav.map((item) => {
                const badgeCount = item.isNotifications ? unreadNotifications : item.badge;
                return (
                  <NavLink
                    key={item.to}
                    end
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `portal-nav-link justify-between ${isActive ? 'bg-[#e6f1ec] text-[#1b423a]' : ''}`
                    }
                  >
                    <span className="inline-flex items-center gap-2">
                      {item.isNotifications && <Bell size={15} aria-hidden="true" />}
                      {item.label}
                    </span>
                    {typeof badgeCount === 'number' && badgeCount > 0 && (
                      <span className="portal-nav-badge">{badgeCount}</span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#e1ecec] pt-3">
              {headerAction}
              {signedIn && (
                <Button variant="secondary" size="sm" onClick={signOut} className="ml-auto">
                  <LogOut size={15} aria-hidden="true" /> Sign out
                </Button>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="portal-content" className="portal-main">
        {children}
      </main>

      <footer className="portal-footer">
        <div className="portal-footer-inner">
          <span className="font-mono text-[11px] tracking-wider">BLANKET RUN · CAMPUS WINTER OPERATIONS</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/donate" className="font-medium hover:text-[#1b423a] hover:underline">
              Drop-point donation
            </Link>
            <Link to="/track" className="font-medium hover:text-[#1b423a] hover:underline">
              Track a drop
            </Link>
            <Link to="/" className="font-medium hover:text-[#1b423a] hover:underline">
              Landing page
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

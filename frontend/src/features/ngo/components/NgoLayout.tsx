import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ListChecks, LogOut, PlusCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { authProvider } from '@/lib/auth-provider';

const NAV_ITEMS = [
  { to: '/ngo', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/ngo/requests', label: 'My Requests', icon: ListChecks, end: true },
  { to: '/ngo/requests/new', label: 'New Request', icon: PlusCircle, end: true },
];

export function NgoLayout() {
  const navigate = useNavigate();

  const handleLogout = () => {
    authProvider.logout();
    navigate('/login?role=ngo', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link to="/ngo" className="text-lg font-bold tracking-tight text-slate-900">
              Blanket Run <span className="text-sm font-medium text-sky-700">NGO Portal</span>
            </Link>
          </div>

          <nav className="flex flex-wrap items-center gap-2">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-sky-50 text-sky-800'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
            <Link to="/">
              <Button variant="ghost" size="sm">
                Home
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="mr-1.5 h-4 w-4" />
              Logout
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

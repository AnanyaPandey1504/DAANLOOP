import { Link, Outlet } from 'react-router-dom';
import { PlusCircle } from 'lucide-react';
import { PortalShell, type PortalNavItem } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';

const nav: PortalNavItem[] = [
  { to: '/ngo', label: 'Dashboard' },
  { to: '/ngo/inventory', label: 'Inventory' },
  { to: '/ngo/requests', label: 'My requests' },
  { to: '/ngo/deliveries', label: 'Deliveries' },
  { to: '/ngo/notifications', label: 'Notifications', isNotifications: true },
];

export function NgoLayout() {
  return (
    <PortalShell
      section="NGO portal"
      nav={nav}
      signedIn
      headerAction={
        <Link to="/ngo/requests/new">
          <Button variant="pine" size="sm">
            <PlusCircle size={15} aria-hidden="true" /> New request
          </Button>
        </Link>
      }
    >
      <Outlet />
    </PortalShell>
  );
}

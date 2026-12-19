import { Link, Outlet } from 'react-router-dom';
import { Bell, Boxes, ClipboardList, LayoutDashboard, PlusCircle, Truck } from 'lucide-react';
import { PortalShell, type SidebarNavGroup } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';

const sidebarGroups: SidebarNavGroup[] = [
  {
    label: 'Partner hub',
    items: [
      { key: 'dashboard', label: 'Overview', to: '/ngo', icon: <LayoutDashboard size={16} strokeWidth={1.7} /> },
      { key: 'inventory', label: 'Verified stock', to: '/ngo/inventory', icon: <Boxes size={16} strokeWidth={1.7} /> },
      { key: 'requests', label: 'My requests', to: '/ngo/requests', icon: <ClipboardList size={16} strokeWidth={1.7} /> },
      { key: 'new-request', label: 'New request', to: '/ngo/requests/new', icon: <PlusCircle size={16} strokeWidth={1.7} /> },
    ],
  },
  {
    label: 'Distribution',
    items: [
      { key: 'deliveries', label: 'Deliveries', to: '/ngo/deliveries', icon: <Truck size={16} strokeWidth={1.7} /> },
      {
        key: 'notifications',
        label: 'Notifications',
        to: '/ngo/notifications',
        icon: <Bell size={16} strokeWidth={1.7} />,
        isNotifications: true,
      },
    ],
  },
];

export function NgoLayout() {
  return (
    <PortalShell
      section="NGO portal"
      sidebarGroups={sidebarGroups}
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

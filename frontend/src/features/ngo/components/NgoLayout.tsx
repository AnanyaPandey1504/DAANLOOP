import { Outlet } from 'react-router-dom';
import { PortalShell } from '@/components/shared/PortalShell';

const nav = [
  { to: '/ngo', label: 'Dashboard' },
  { to: '/ngo/requests', label: 'My requests' },
  { to: '/ngo/requests/new', label: 'New request' },
  { to: '/ngo/inventory', label: 'Inventory' },
  { to: '/ngo/deliveries', label: 'Deliveries' },
  { to: '/ngo/notifications', label: 'Notifications' },
];

export function NgoLayout() {
  return <PortalShell section="NGO portal" nav={nav} signedIn><Outlet /></PortalShell>;
}

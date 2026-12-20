import { createBrowserRouter, Link } from 'react-router-dom';
import { LandingPage } from '@/features/landing/LandingPage';
import { QuickTrackCard } from '@/features/landing/QuickTrackCard';
import { PortalShell } from '@/components/shared/PortalShell';
import { ScanPage } from '@/features/donor/ScanPage';
import { DonatePage } from '@/features/donor/DonatePage';
import { DonationFlow, useDonationFlow } from '@/features/donor/DonationFlow';
import { AuthCallbackPage } from '@/features/auth/AuthCallbackPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { NgoLayout } from '@/features/ngo/components/NgoLayout';
import { CreateNgoRequestPage } from '@/features/ngo/pages/CreateNgoRequestPage';
import { NgoDashboardPage } from '@/features/ngo/pages/NgoDashboardPage';
import { NgoRequestDetailPage } from '@/features/ngo/pages/NgoRequestDetailPage';
import { NgoRequestsListPage } from '@/features/ngo/pages/NgoRequestsListPage';
import { AdminPage } from '@/features/operations/AdminPage';
import { NotificationsPage } from '@/features/operations/NotificationsPage';
import { VolunteerPage } from '@/features/operations/VolunteerPage';
import { NgoDeliveriesPage, NgoInventoryPage } from '@/features/operations/NgoOperations';
import { RoleGuard } from './guards';

function TrackPage() {
  const { receipt } = useDonationFlow();
  return (
    <PortalShell section="Tracking">
      <div className="mx-auto max-w-4xl">
        <QuickTrackCard key={receipt?.donationId} standalone receipt={receipt} />
      </div>
    </PortalShell>
  );
}

export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/donate', element: <ScanPage /> },
  {
    element: <DonationFlow />,
    children: [
      { path: '/donate/:qrReference', element: <DonatePage /> },
      { path: '/track', element: <TrackPage /> },
    ],
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignupPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  {
    path: '/unauthorized',
    element: <PortalShell section="Access"><div className="portal-panel mx-auto max-w-xl space-y-3"><h1 className="portal-title">Access restricted</h1><p>Your current role can’t open this portal.</p><Link className="font-semibold text-verified underline" to="/login">Choose a different sign-in</Link></div></PortalShell>,
  },
  { path: '/volunteer/notifications', element: <RoleGuard allowed={['VOLUNTEER', 'ADMIN']}><PortalShell section="Volunteer portal" signedIn nav={[{ to: '/volunteer', label: 'Collection desk' }, { to: '/volunteer/notifications', label: 'Notifications', isNotifications: true }]}><NotificationsPage /></PortalShell></RoleGuard> },
  { path: '/volunteer', element: <RoleGuard allowed={['VOLUNTEER', 'ADMIN']}><VolunteerPage /></RoleGuard> },
  {
    path: '/ngo',
    element: <RoleGuard allowed={['NGO']}><NgoLayout /></RoleGuard>,
    children: [
      { index: true, element: <NgoDashboardPage /> },
      { path: 'requests', element: <NgoRequestsListPage /> },
      { path: 'requests/new', element: <CreateNgoRequestPage /> },
      { path: 'requests/:id', element: <NgoRequestDetailPage /> },
      { path: 'inventory', element: <NgoInventoryPage /> },
      { path: 'deliveries', element: <NgoDeliveriesPage /> },
      { path: 'notifications', element: <NotificationsPage /> },
    ],
  },
  { path: '/admin/notifications', element: <RoleGuard allowed={['ADMIN']}><PortalShell section="Admin portal" signedIn nav={[{ to: '/admin', label: 'Command desk' }, { to: '/volunteer', label: 'Volunteer view' }, { to: '/admin/notifications', label: 'Notifications', isNotifications: true }]}><NotificationsPage /></PortalShell></RoleGuard> },
  { path: '/admin', element: <RoleGuard allowed={['ADMIN']}><AdminPage /></RoleGuard> },
  {
    path: '*',
    element: <PortalShell section="Blanket Run"><div className="portal-panel mx-auto max-w-xl space-y-3"><h1 className="portal-title">Page not found</h1><Link className="font-semibold text-verified underline" to="/">Back to home</Link></div></PortalShell>,
  },
]);

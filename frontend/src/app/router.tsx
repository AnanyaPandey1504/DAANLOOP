import { createBrowserRouter } from 'react-router-dom';
import { LandingPage } from '@/features/landing/LandingPage';
import { PortalPlaceholder } from '@/components/shared/PortalPlaceholder';
import { RoleGuard } from './guards';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/donate/:qrReference',
    element: (
      <PortalPlaceholder
        title="Anonymous Donation Flow"
        description="Next up: clothing category & quantity picker, mandatory camera capture to private S3, and one-time tracking token generation."
      />
    ),
  },
  {
    path: '/login',
    element: (
      <PortalPlaceholder
        title="Staff & NGO Sign In"
        description="Amazon Cognito authentication for Volunteers, Partner NGOs, and Campus Administrators."
      />
    ),
  },
  {
    path: '/unauthorized',
    element: (
      <PortalPlaceholder
        title="Access Restricted"
        description="Your account role does not have permission to view this portal."
      />
    ),
  },
  {
    path: '/volunteer/*',
    element: (
      <RoleGuard allowed={['VOLUNTEER', 'ADMIN']}>
        <PortalPlaceholder
          title="Volunteer Portal"
          description="Pending drop queue, batch collection, physical verification, and NGO delivery tasks."
        />
      </RoleGuard>
    ),
  },
  {
    path: '/ngo/*',
    element: (
      <RoleGuard allowed={['NGO', 'ADMIN']}>
        <PortalPlaceholder
          title="NGO Portal"
          description="Verified available stock, clothing requests, and delivery receipt confirmation."
        />
      </RoleGuard>
    ),
  },
  {
    path: '/admin/*',
    element: (
      <RoleGuard allowed={['ADMIN']}>
        <PortalPlaceholder
          title="Admin Portal"
          description="Campus KPIs, NGO request approvals, location QR management, and audit timeline."
        />
      </RoleGuard>
    ),
  },
]);

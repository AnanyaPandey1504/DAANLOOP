import { describe, expect, it } from 'vitest';
import { handler as approveNgoRequest } from '../handlers/admin-requests/approve-ngo-request';
import { handler as rejectNgoRequest } from '../handlers/admin-requests/reject-ngo-request';
import { handler as getAdminDashboard } from '../handlers/admin/dashboard/get-admin-dashboard';
import { handler as listAdminDonations } from '../handlers/admin/donations/list-admin-donations';
import { handler as listAdminNgos } from '../handlers/admin/ngos/list-admin-ngos';
import { handler as listAdminVolunteers } from '../handlers/admin/volunteers/list-admin-volunteers';
import { handler as createDelivery } from '../handlers/deliveries/create-delivery';
import { handler as pickupDelivery } from '../handlers/deliveries/pickup-delivery';
import { handler as createNgoRequest } from '../handlers/ngo-requests/create-ngo-request';
import { handler as listNotifications } from '../handlers/notifications/list-notifications';
import {
  createApiGatewayEvent,
  expectErrorResponse,
} from './helpers/api-gateway';

describe('Handler Authorization & Validation', () => {
  it('returns 401 when Cognito claims are missing', async () => {
    const event = createApiGatewayEvent();
    expectErrorResponse(await approveNgoRequest(event), 401, 'UNAUTHORIZED');
    expectErrorResponse(await createNgoRequest(event), 401, 'UNAUTHORIZED');
    expectErrorResponse(await pickupDelivery(event), 401, 'UNAUTHORIZED');
    expectErrorResponse(await listNotifications(event), 401, 'UNAUTHORIZED');
  });

  it('enforces ADMIN-only access on all admin handlers', async () => {
    const ngoEvent = createApiGatewayEvent({ userId: 'ngo-1', roles: ['NGO'] });
    const volEvent = createApiGatewayEvent({
      userId: 'vol-1',
      roles: ['VOLUNTEER'],
    });

    expectErrorResponse(await approveNgoRequest(ngoEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await rejectNgoRequest(volEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await createDelivery(ngoEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await getAdminDashboard(volEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await listAdminDonations(ngoEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await listAdminVolunteers(ngoEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await listAdminNgos(volEvent), 403, 'FORBIDDEN');
  });

  it('enforces NGO-only and VOLUNTEER-only handler boundaries', async () => {
    const adminEvent = createApiGatewayEvent({
      userId: 'admin-1',
      roles: ['ADMIN'],
    });
    const ngoEvent = createApiGatewayEvent({ userId: 'ngo-1', roles: ['NGO'] });

    expectErrorResponse(await createNgoRequest(adminEvent), 403, 'FORBIDDEN');
    expectErrorResponse(await pickupDelivery(ngoEvent), 403, 'FORBIDDEN');
  });

  it('returns 400 on invalid path params, invalid body, or strict schema extra fields', async () => {
    const adminEvent = createApiGatewayEvent({
      userId: 'admin-1',
      roles: ['ADMIN'],
      pathParameters: { id: 'REQ-1' },
      body: {
        approvedItems: [{ category: 'BLANKETS', quantity: 5 }],
        allocations: [{ category: 'BLANKETS', locationId: 'LOC-01', quantity: 5 }],
        ngoId: 'injected-ngo',
      },
    });
    expectErrorResponse(await approveNgoRequest(adminEvent), 400, 'VALIDATION_ERROR');

    const missingIdEvent = createApiGatewayEvent({
      userId: 'admin-1',
      roles: ['ADMIN'],
      pathParameters: {},
    });
    expectErrorResponse(await rejectNgoRequest(missingIdEvent), 400, 'VALIDATION_ERROR');
  });

  it('returns 500 without leaking stack traces when unconfigured providers fail', async () => {
    const adminEvent = createApiGatewayEvent({
      userId: 'admin-1',
      roles: ['ADMIN'],
    });
    const res = await listAdminDonations(adminEvent);
    const body = expectErrorResponse(res, 500, 'INTERNAL_ERROR');
    expect(body.error.message).not.toContain('at ');
  });
});

// Each deployed handler receives only the domain tables and service actions it uses.
// In particular, no staff or NGO handler receives TrackingTokens or the pepper secret.
export type TableName = 'Locations' | 'Donations' | 'TrackingTokens' | 'IdempotencyKeys' | 'CollectionBatches' | 'Inventory' | 'NgoRequests' | 'Deliveries' | 'Notifications' | 'AuditLogs' | 'RegistrationRequests';
export interface HandlerAccess {
  read?: TableName[];
  write?: TableName[];
  events?: boolean;
  directory?: 'read' | 'write';
  photos?: 'upload' | 'submit' | 'read';
  pepper?: boolean;
  registrationSubmit?: boolean;
}

const permissions = new Map<string, HandlerAccess>();
function grant(handlers: string[], access: HandlerAccess) {
  for (const handler of handlers) {
    const key = `handlers/${handler}`;
    if (permissions.has(key)) throw new Error(`Duplicate permissions for ${key}`);
    permissions.set(key, access);
  }
}
const mutation = (write: TableName[], read: TableName[] = [], extra: HandlerAccess = {}): HandlerAccess => ({
  write: [...new Set<TableName>([...write, 'AuditLogs'])], read, events: true, ...extra,
});
grant(['registration/index.submit'], { write: ['RegistrationRequests'], registrationSubmit: true });
grant(['registration/index.list'], { read: ['RegistrationRequests'] });
grant(['registration/index.approve', 'registration/index.reject'], { write: ['RegistrationRequests', 'AuditLogs'], directory: 'write' });
grant(['health.handler', 'volunteers/index.profile'], {});
grant(['donations/index.listLocations', 'donations/index.resolveLocation'], { read: ['Locations'] });
grant(['donations/index.createDonation'], { read: ['Locations'], write: ['Donations', 'AuditLogs'] });
grant(['donations/index.photoUpload'], { write: ['Donations'], photos: 'upload' });
grant(['donations/index.submitDonation'], mutation(['Donations', 'TrackingTokens', 'IdempotencyKeys'], ['Locations'], { photos: 'submit', pepper: true }));
grant(['donations/index.trackDonation'], { read: ['TrackingTokens', 'Donations'], pepper: true });
grant(['volunteers/index.pendingDonations'], { read: ['Locations', 'Donations'] });
grant(['volunteers/index.donationDetails', 'volunteers/index.photoRead'], { read: ['Donations', 'CollectionBatches'], photos: 'read' });
grant(['volunteers/index.tasks'], { read: ['CollectionBatches', 'Donations', 'Deliveries'] });
grant(['volunteers/index.createBatch', 'volunteers/index.cancelBatch', 'volunteers/index.collectBatch'], mutation(['CollectionBatches', 'Donations']));
grant(['volunteers/index.assignBatch'], mutation(['CollectionBatches'], ['Donations'], { directory: 'read' }));
grant(['volunteers/index.verifyBatch'], mutation(['CollectionBatches', 'Donations', 'Inventory', 'IdempotencyKeys']));
grant(['inventory.list', 'inventory.summary', 'inventory.locations'], { read: ['Inventory', 'Locations'] });
grant(['ngos/index.profile'], { directory: 'read' });
grant(['ngos/index.inventory'], { read: ['Inventory'] });
grant(['ngo-requests/create-ngo-request.handler'], mutation(['NgoRequests', 'IdempotencyKeys'], ['Inventory']));
grant(['ngo-requests/list-ngo-requests.handler', 'ngo-requests/get-ngo-request.handler', 'admin/operations.requests'], { read: ['NgoRequests'] });
grant(['ngo-requests/cancel-ngo-request.handler', 'admin-requests/reject-ngo-request.handler'], mutation(['NgoRequests']));
grant(['admin/dashboard/get-admin-dashboard.handler'], { read: ['Donations', 'CollectionBatches', 'NgoRequests', 'Deliveries', 'Inventory', 'Locations', 'AuditLogs', 'RegistrationRequests'], directory: 'read' });
grant(['admin/operations.audits'], { read: ['AuditLogs'] });
grant(['admin/operations.analytics'], { read: ['Donations', 'Deliveries', 'Inventory', 'Locations'] });
grant(['admin/operations.adjustInventory'], mutation(['Inventory', 'IdempotencyKeys'], ['Locations']));
grant(['admin/operations.updateLocation', 'admin/operations.rotateLocationQr'], mutation(['Locations']));
grant(['admin/donations/list-admin-donations.handler', 'admin/donations/get-admin-donation.handler'], { read: ['Donations'] });
grant(['admin/ngos/list-admin-ngos.handler', 'admin/volunteers/list-admin-volunteers.handler'], { directory: 'read' });
grant(['admin/ngos/get-admin-ngo.handler'], { read: ['NgoRequests', 'Deliveries'], directory: 'read' });
grant(['admin/volunteers/get-admin-volunteer.handler'], { read: ['CollectionBatches', 'Deliveries'], directory: 'read' });
grant(['admin/directory/index.createNgo', 'admin/directory/index.updateNgo', 'admin/directory/index.createVolunteer', 'admin/directory/index.updateVolunteer'], { write: ['AuditLogs'], directory: 'write' });
grant(['admin-requests/approve-ngo-request.handler'], mutation(['NgoRequests', 'Inventory', 'IdempotencyKeys']));
grant(['deliveries/create-delivery.handler'], mutation(['Deliveries', 'NgoRequests', 'IdempotencyKeys'], [], { directory: 'read' }));
grant(['deliveries/assign-delivery.handler'], mutation(['Deliveries'], [], { directory: 'read' }));
grant(['deliveries/list-admin-deliveries.handler', 'deliveries/list-volunteer-deliveries.handler', 'deliveries/list-ngo-deliveries.handler', 'deliveries/get-ngo-delivery.handler'], { read: ['Deliveries'] });
grant(['deliveries/pickup-delivery.handler', 'deliveries/dispatch-delivery.handler'], mutation(['Deliveries', 'Inventory']));
grant(['deliveries/confirm-delivery.handler', 'deliveries/report-delivery-discrepancy.handler'], mutation(['Deliveries', 'Inventory', 'NgoRequests', 'IdempotencyKeys']));
grant(['notifications/list-notifications.handler'], { read: ['Notifications'] });
grant(['notifications/mark-notification-read.handler'], { write: ['Notifications', 'AuditLogs'] });
grant(['notifications/process-notification-event.handler'], { write: ['Notifications'], read: ['NgoRequests', 'Deliveries'], directory: 'read' });
grant(['notifications/retry-events.handler'], { write: ['AuditLogs'], events: true });

export function accessFor(handler: string): HandlerAccess {
  const access = permissions.get(handler);
  if (!access) throw new Error(`No IAM permissions defined for ${handler}`);
  return access;
}

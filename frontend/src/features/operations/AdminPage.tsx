import { useState } from 'react';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { NgoRequestStatusBadge } from '@/features/ngo/components/NgoRequestStatusBadge';
import type { NgoRequestRecord } from '@/features/ngo/types/ngo-request.types';
import { DropPointQr } from './DropPointQr';
import { ActionError, DonationPhoto, formatRelativeAge, InventoryTable, PageTitle, QueryContent } from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Dashboard, type StockRow, type StaffAccount, type Batch } from './operations-api';

const tabs = ['Requests', 'Donations', 'Collections', 'Inventory', 'Deliveries', 'Directory', 'Analytics', 'Activity'] as const;

export function AdminPage() {
  const dashboard = useStaffQuery<Dashboard>('/admin/dashboard');
  const [tab, setTab] = useState<typeof tabs[number]>('Requests');
  const [donationStatusFilter, setDonationStatusFilter] = useState('');
  const [donationLocationFilter, setDonationLocationFilter] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  return <PortalShell section="Admin portal" signedIn nav={[{ to: '/admin', label: 'Dashboard' }, { to: '/admin/notifications', label: 'Notifications' }]}>
    <div className="space-y-6">
      <PageTitle title="Campus operations">Review stock requests, manage inventory, and follow collection and delivery.</PageTitle>
      <QueryContent query={dashboard}>{(data) => <>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Donations', data.donations.length],
            ['Pending requests', data.requests.filter((request) => request.status === 'PENDING').length],
            ['Usable items available', data.inventory.reduce((sum, row) => sum + row.available, 0)],
            ['Deliveries in transit', data.deliveries.filter((delivery) => delivery.status === 'IN_TRANSIT').length],
          ].map(([name, count]) => <div key={name} className="portal-panel"><dt className="text-sm font-semibold text-frost-muted">{name}</dt><dd className="font-display text-3xl text-pine">{count}</dd></div>)}
        </dl>
        <nav aria-label="Management sections" className="flex flex-wrap gap-2 rounded-xl border border-frost bg-surface p-2">
          {tabs.map((name) => <Button key={name} variant={name === tab ? 'pine' : 'ghost'} size="sm" aria-pressed={name === tab} onClick={() => setTab(name)}>{name}</Button>)}
        </nav>
        {tab === 'Requests' && <section className="space-y-3" aria-label="Stock requests">
          {data.requests.length === 0 && <p className="portal-panel text-frost-muted">No stock requests yet.</p>}
          {[...data.requests].reverse().map((request) => <RequestReview key={request.requestId} request={request} assigned={data.deliveries.some((delivery) => delivery.requestId === request.requestId)} volunteers={data.volunteers} ngos={data.ngos} inventory={data.inventory} />)}
        </section>}
        {tab === 'Donations' && <section className="portal-panel space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Submitted donations</h2>
            <div className="flex flex-wrap gap-2">
              <label className="text-xs font-semibold">Location
                <select className="portal-field mt-1 text-sm" value={donationLocationFilter} onChange={(e) => setDonationLocationFilter(e.target.value)}>
                  <option value="">All locations</option>
                  {data.locations.map((loc) => <option key={loc.locationId} value={loc.locationId}>{loc.locationName}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold">Status
                <select className="portal-field mt-1 text-sm" value={donationStatusFilter} onChange={(e) => setDonationStatusFilter(e.target.value)}>
                  <option value="">All statuses</option>
                  {['PENDING_COLLECTION', 'COLLECTED', 'VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].map((s) => (
                    <option key={s} value={s}>{label(s)}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          {(() => {
            const filtered = data.donations.filter((row) =>
              (!donationLocationFilter || row.locationId === donationLocationFilter) &&
              (!donationStatusFilter || row.status === donationStatusFilter)
            );
            return filtered.length === 0 ? <p className="text-frost-muted">No matching donations.</p> : <ul className="divide-y divide-frost">{filtered.map((row) => <li key={row.donationId} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono font-semibold">{row.donationId}</p>
                  <StatusBadge status={row.status} />
                  {row.submittedAt && <span className="text-xs text-frost-muted">· {formatRelativeAge(row.submittedAt)}</span>}
                </div>
                <p className="text-sm text-frost-muted">{row.locationName} · {row.declaredItems.map((item) => item.quantity + ' ' + label(item.category)).join(', ')}</p>
              </div>
              <DonationPhoto donationId={row.donationId} />
            </li>)}</ul>;
          })()}
        </section>}
        {tab === 'Collections' && <section className="space-y-3">
          <h2 className="font-display text-xl font-semibold">Collection batches</h2>
          {data.batches.length === 0 && <p className="portal-panel text-frost-muted">No collection batches yet.</p>}
          {data.batches.map((batch) => <CollectionManagement key={batch.id} batch={batch} volunteers={data.volunteers} />)}
        </section>}
        {tab === 'Inventory' && <section className="space-y-5">
          <div className="portal-panel space-y-4"><h2 className="font-display text-xl font-semibold">Campus inventory</h2><InventoryTable rows={data.inventory} staff /><StockAdjustment rows={data.inventory} locations={data.locations} /></div>
          <div className="portal-panel space-y-5">
            <h2 className="font-display text-xl font-semibold">Stock by collection location</h2>
            {data.locations.map((location) => {
              const rows = data.inventoryByLocation.filter((row) => row.locationId === location.locationId && (row.available + row.reserved + row.pickedUp + row.inTransit + row.delivered + row.missing > 0));
              return <section key={location.locationId} className="space-y-2">
                <h3 className="font-semibold">{location.locationName}</h3>{location.storageNote && <p className="text-sm text-frost-muted">{location.storageNote}</p>}
                {rows.length === 0 ? <p className="text-sm text-frost-muted">No verified stock recorded.</p> : <InventoryTable rows={rows} staff />}
              </section>;
            })}
          </div>
        </section>}
        {tab === 'Deliveries' && <section className="portal-panel space-y-3">
          <h2 className="font-display text-xl font-semibold">Assigned deliveries</h2>
          {data.deliveries.length === 0 ? <p className="text-frost-muted">No deliveries assigned.</p> : <ul className="divide-y divide-frost">{data.deliveries.map((row) => <li key={row.id} className="py-3">
            <p className="break-all font-mono text-sm">{row.requestId}</p><p className="capitalize">{label(row.status)}</p><p className="text-sm text-pine-body">{row.items.map((item) => item.quantity + ' ' + label(item.category)).join(', ')}</p><p className="text-sm text-frost-muted">Assigned to {data.volunteers.find((account) => account.id === row.assignedVolunteerId)?.name ?? 'Unassigned'}</p>
            {row.status === 'PENDING_ASSIGNMENT' && <DeliveryAssignment deliveryId={row.id} volunteers={data.volunteers} />}
            {row.discrepancy && <p className="mt-1 text-sm text-berry">Discrepancy: {row.discrepancy}</p>}
          </li>)}</ul>}
        </section>}
        {tab === 'Directory' && <section className="portal-panel grid gap-6 sm:grid-cols-3">
          <DirectoryList title="Volunteers" group="volunteers" items={data.volunteers} />
          <DirectoryList title="Partner NGOs" group="ngos" items={data.ngos} />
          <div><h2 className="font-display text-xl font-semibold">Drop points</h2><ul className="mt-2 space-y-2 text-pine-body">
            {data.locations.map((point) => <DropPointQr key={point.locationId} point={point} />)}
          </ul></div>
        </section>}
        {tab === 'Analytics' && <section className="portal-panel space-y-5">
          <h2 className="font-display text-xl font-semibold">Distribution activity</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Inspected donations', data.donations.filter((row) => ['VERIFIED', 'PARTIALLY_VERIFIED', 'REJECTED', 'COMPLETED'].includes(row.status)).length],
              ['Completed deliveries', data.deliveries.filter((row) => ['DELIVERED', 'DISCREPANCY'].includes(row.status)).length],
              ['Items delivered', data.inventory.reduce((sum, row) => sum + row.delivered, 0)],
              ['Missing items', data.inventory.reduce((sum, row) => sum + row.missing, 0)],
            ].map(([name, count]) => <div className="rounded-xl bg-snow p-3" key={name}><dt className="text-sm text-frost-muted">{name}</dt><dd className="font-display text-2xl font-semibold">{count}</dd></div>)}
          </dl>
          <h3 className="font-display text-lg font-semibold">Available stock by category</h3>
          {data.inventory.filter((row) => row.available > 0).map((row) => <div key={row.category} className="grid grid-cols-[7rem_1fr_2rem] items-center gap-2 text-sm">
            <span className="capitalize">{label(row.category)}</span><progress className="h-3 w-full accent-verified" value={row.available} max={Math.max(1, ...data.inventory.map((item) => item.available))} aria-label={label(row.category) + ' available'} /><span className="font-mono">{row.available}</span>
          </div>)}
          {!data.inventory.some((row) => row.available > 0) && <p className="text-frost-muted">Available stock will appear here after verification.</p>}
        </section>}
        {tab === 'Activity' && <section className="portal-panel space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Audit activity</h2>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs font-semibold">Actor role
                <select className="portal-field mt-1 text-sm" value={auditRoleFilter} onChange={(e) => setAuditRoleFilter(e.target.value)}>
                  <option value="">All roles</option>
                  {['ANONYMOUS_DONOR', 'VOLUNTEER', 'NGO', 'ADMIN', 'SYSTEM'].map((role) => (
                    <option key={role} value={role}>{label(role)}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold">Search action or ID
                <input className="portal-field mt-1 text-sm" placeholder="e.g. REQ-, STOCK_ADJUSTED" value={auditSearch} onChange={(e) => setAuditSearch(e.target.value)} />
              </label>
              {(auditRoleFilter || auditSearch) && (
                <Button size="sm" variant="ghost" onClick={() => { setAuditRoleFilter(''); setAuditSearch(''); }}>Clear</Button>
              )}
            </div>
          </div>
          {(() => {
            const needle = auditSearch.trim().toLowerCase();
            const filtered = data.audits.filter((event) =>
              (!auditRoleFilter || event.role === auditRoleFilter) &&
              (!needle || event.action.toLowerCase().includes(needle) || event.subject.toLowerCase().includes(needle))
            );
            return filtered.length === 0 ? <p className="text-frost-muted">No matching activity entries.</p> : <ol className="divide-y divide-frost">{filtered.map((event, index) => <li key={event.auditId ?? event.at + event.subject + index} className="py-3">
              <p className="capitalize">{label(event.action)}</p><p className="break-all font-mono text-xs text-frost-muted">{event.subject} · {event.role} · {new Date(event.at).toLocaleString()}</p>{typeof event.metadata?.reason === 'string' && <p className="text-sm text-pine-body">{event.metadata.reason}</p>}
            </li>)}</ol>;
          })()}
        </section>}
      </>}</QueryContent>
    </div>
  </PortalShell>;
}

function DirectoryList({ title, group, items }: {
  title: string;
  group: 'volunteers' | 'ngos';
  items: StaffAccount[];
}) {
  const action = useStaffAction();
  const [adding, setAdding] = useState(false);
  return <div className="space-y-3 min-w-0">
    <h2 className="font-display text-xl font-semibold">{title}</h2>
    <ul className="space-y-2 text-pine-body">{items.map(({ id, name, email, active }) => <li key={id} className="rounded-lg border border-frost p-3">
      <p className="font-semibold">{name} · {active ? 'Active' : 'Paused'}</p>
      <p className="break-all text-xs text-frost-muted">{email}</p>
      <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => action.mutate({
        path: '/admin/' + group + '/' + encodeURIComponent(id), method: 'PATCH', body: { active: !active },
      })}>{active ? 'Pause account' : 'Resume account'}</Button>
    </li>)}</ul>
    {!adding && <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>Add {group === 'ngos' ? 'NGO' : 'volunteer'}</Button>}
    {adding && <form className="space-y-2 rounded-lg bg-snow p-3" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      action.mutate({ path: '/admin/' + group, body: { name: fields.get('name'), email: fields.get('email'), password: fields.get('password') } }, { onSuccess: () => setAdding(false) });
    }}>
      <label className="block text-sm font-semibold">Name<input className="portal-field mt-1" name="name" required minLength={2} maxLength={100} /></label>
      <label className="block text-sm font-semibold">Email<input className="portal-field mt-1" name="email" required type="email" autoComplete="off" /></label>
      <label className="block text-sm font-semibold">Initial password<input className="portal-field mt-1" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" /><span className="mt-1 block text-xs font-normal text-frost-muted">At least 10 characters; include uppercase, lowercase, number, and symbol for Cognito.</span></label>
      <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" variant="pine" disabled={action.isPending}>Create account</Button><Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button></div>
    </form>}
    <ActionError error={action.error} />
  </div>;
}

function CollectionManagement({ batch, volunteers }: { batch: Batch; volunteers: StaffAccount[] }) {
  const action = useStaffAction();
  const [assigned, setAssigned] = useState('');
  return <article className="portal-panel space-y-3">
    <div className="flex flex-wrap justify-between gap-2"><h3 className="font-display text-lg font-semibold">{batch.locationId} · {batch.donationIds.length} donations</h3><span className="capitalize text-sm font-semibold">{batch.assigned && batch.status === 'CREATED' ? 'Assigned' : label(batch.status)}</span></div>
    <p className="break-all font-mono text-xs text-frost-muted">{batch.id}</p>
    {batch.assigned ? <p className="text-sm">Assigned to {volunteers.find((actor) => actor.id === batch.assignedVolunteerId)?.name ?? batch.assignedVolunteerId}</p> :
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); action.mutate({ path: '/collection-batches/' + batch.id + '/assign', body: { volunteerId: assigned } }); }}>
        <label className="text-sm font-semibold">Volunteer<select className="portal-field mt-1" required value={assigned} onChange={(event) => setAssigned(event.target.value)}><option value="">Select volunteer</option>{volunteers.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <Button type="submit" variant="pine" disabled={!assigned || action.isPending}>Assign collection</Button>
      </form>}
    {batch.inspections?.length ? <div className="space-y-2">{batch.inspections.map((inspection) => <div key={inspection.donationId} className="rounded-lg bg-snow p-3 text-sm">
      <p className="font-mono text-xs">{inspection.donationId}</p>
      {inspection.items.map((item) => <p key={item.category}>{label(item.category)} · {item.quantity} usable, {item.rejected} rejected {item.reason && ' (' + item.reason + ')'}</p>)}
    </div>)}</div> : null}
    <ActionError error={action.error} />
  </article>;
}

function RequestReview({ request, assigned, volunteers, ngos, inventory }: { request: NgoRequestRecord; assigned: boolean; volunteers: StaffAccount[]; ngos: StaffAccount[]; inventory: StockRow[] }) {
  const action = useStaffAction();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const activeVolunteers = volunteers.filter((row) => row.active);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState('');
  const volunteerId = activeVolunteers.some((row) => row.id === selectedVolunteerId) ? selectedVolunteerId : (activeVolunteers[0]?.id ?? '');
  const ngoAccount = ngos.find((row) => row.id === request.ngoId);
  const availableByCategory = new Map(inventory.map((row) => [row.category, row.available]));
  const path = '/admin/requests/' + encodeURIComponent(request.requestId);
  return <article className="portal-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="break-all font-mono text-sm font-semibold">{request.requestId}</h2><NgoRequestStatusBadge status={request.status} />
    </div>
    <p className="text-sm text-frost-muted">{ngoAccount ? ngoAccount.name + ' (' + ngoAccount.email + ')' : request.ngoId} · {request.urgent ? 'Urgent' : 'Standard'} · {new Date(request.requestedAt).toLocaleString()}</p>
    {request.notes && <p className="whitespace-pre-wrap break-words">{request.notes}</p>}
    {request.status === 'PENDING' ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      action.mutate({ path: path + '/approve', body: { quantities: request.requestedItems.map((row) => Number(quantities[row.category] ?? row.quantity)) }, once: true });
    }}>
      <div className="grid gap-3 sm:grid-cols-3">{request.requestedItems.map((row) => {
        const canonical = row.category === 'WINTER_JACKETS' ? 'jackets' : row.category.toLowerCase();
        const availableCount = availableByCategory.get(canonical);
        return <label key={row.category} className="text-sm font-semibold">
          <span className="capitalize">{label(row.category)}</span> approved (of {row.quantity}{availableCount !== undefined ? ` · ${availableCount} avail.` : ''})
          <input className="portal-field mt-1" type="number" required min="0" max={row.quantity} value={quantities[row.category] ?? row.quantity} onChange={(event) => setQuantities({ ...quantities, [row.category]: event.target.value })} />
        </label>;
      })}</div>
      <div className="flex flex-wrap gap-2"><Button type="submit" variant="pine" disabled={action.isPending}>Approve quantities</Button><Button variant="secondary" disabled={action.isPending} onClick={() => setRejecting(!rejecting)}>Reject request</Button></div>
      {rejecting && <div className="rounded-lg border border-berry/20 bg-berry-soft/50 p-3 space-y-2">
        <label className="block text-sm font-semibold">Reason for rejection<textarea className="portal-field mt-1" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></label>
        <Button size="sm" disabled={action.isPending || !reason.trim()} onClick={() => action.mutate({ path: path + '/reject', body: { reason } })}>Confirm rejection</Button>
      </div>}
    </form> : <p>{(request.approvedItems ?? request.requestedItems).map((row) => row.quantity + ' ' + label(row.category)).join(', ')}</p>}
    {request.rejectionReason && <p className="text-sm text-berry">{request.rejectionReason}</p>}
    {(request.status === 'APPROVED' || request.status === 'PARTIALLY_APPROVED') && (assigned ?
      <p className="text-sm font-semibold text-verified">Delivery created · see Deliveries</p> :
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); action.mutate({ path: '/admin/deliveries', body: { requestId: request.requestId, volunteerId }, once: true }); }}>
        <label className="text-sm font-semibold">Delivery volunteer<select className="portal-field mt-1" required value={volunteerId} onChange={(event) => setSelectedVolunteerId(event.target.value)}><option value="">Select volunteer</option>{activeVolunteers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <Button variant="pine" type="submit" disabled={!volunteerId || action.isPending}>Assign delivery</Button>
      </form>)}
    <ActionError error={action.error} />
  </article>;
}

function DeliveryAssignment({ deliveryId, volunteers }: { deliveryId: string; volunteers: StaffAccount[] }) {
  const action = useStaffAction();
  const [volunteerId, setVolunteerId] = useState('');
  return <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => {
    event.preventDefault();
    action.mutate({ path: '/admin/deliveries/' + deliveryId + '/assign', body: { volunteerId } });
  }}>
    <label className="text-sm font-semibold">Volunteer<select className="portal-field mt-1" value={volunteerId} required onChange={(event) => setVolunteerId(event.target.value)}>
      <option value="">Select volunteer</option>{volunteers.filter((row) => row.active).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <Button type="submit" variant="pine" disabled={!volunteerId || action.isPending}>Assign delivery</Button><ActionError error={action.error} />
  </form>;
}

function StockAdjustment({ rows, locations }: { rows: StockRow[]; locations: Dashboard['locations'] }) {
  const action = useStaffAction();
  const [clientError, setClientError] = useState('');
  return <form className="grid gap-3 border-t border-frost pt-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const delta = Number(fields.get('delta'));
    const reason = String(fields.get('reason') ?? '').trim();
    if (!Number.isInteger(delta) || delta === 0) {
      setClientError('Enter a non-zero whole number.');
      return;
    }
    if (!reason) {
      setClientError('Enter a reason for this adjustment.');
      return;
    }
    setClientError('');
    action.mutate(
      { method: 'PATCH', path: '/admin/inventory/' + encodeURIComponent(String(fields.get('category'))), body: { delta, reason, locationId: fields.get('locationId') }, once: true },
      { onSuccess: () => form.reset() },
    );
  }}>
    <label className="text-sm font-semibold">Stock location<select className="portal-field mt-1" name="locationId">{locations.map((row) => <option value={row.locationId} key={row.locationId}>{row.locationName}</option>)}</select></label>
    <label className="text-sm font-semibold">Category<select className="portal-field mt-1" name="category">{rows.map(({ category }) => <option key={category} value={category}>{label(category)}</option>)}</select></label>
    <label className="text-sm font-semibold">Quantity change<input className="portal-field mt-1" name="delta" type="number" required min="-5000" max="5000" /></label>
    <label className="text-sm font-semibold">Reason<input className="portal-field mt-1" name="reason" required maxLength={200} /></label>
    <div className="sm:col-span-2 lg:col-span-4 space-y-2"><Button type="submit" variant="pine" disabled={action.isPending}>Save adjustment</Button>{clientError && <p className="portal-error" role="alert">{clientError}</p>}<ActionError error={action.error} />{action.isSuccess && <p role="status" className="text-sm text-verified">Adjustment saved.</p>}</div>
  </form>;
}

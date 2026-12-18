import { useState } from 'react';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { NgoRequestStatusBadge } from '@/features/ngo/components/NgoRequestStatusBadge';
import type { NgoRequestRecord } from '@/features/ngo/types/ngo-request.types';
import { DropPointQr } from './DropPointQr';
import { ActionError, InventoryTable, PageTitle, QueryContent } from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Dashboard, type StockRow } from './operations-api';

const tabs = ['Requests', 'Donations', 'Inventory', 'Deliveries', 'Directory', 'Activity'] as const;

export function AdminPage() {
  const dashboard = useStaffQuery<Dashboard>('/admin/dashboard');
  const [tab, setTab] = useState<typeof tabs[number]>('Requests');
  return <PortalShell section="Admin portal" signedIn>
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
          {[...data.requests].reverse().map((request) => <RequestReview key={request.requestId} request={request} assigned={data.deliveries.some((delivery) => delivery.requestId === request.requestId)} />)}
        </section>}
        {tab === 'Donations' && <section className="portal-panel space-y-3">
          <h2 className="font-display text-xl font-semibold">Submitted donations</h2>
          {data.donations.length === 0 ? <p className="text-frost-muted">No submitted donations yet.</p> : <ul className="divide-y divide-frost">{data.donations.map((row) => <li key={row.donationId} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div><p className="font-mono font-semibold">{row.donationId}</p><p className="text-sm text-frost-muted">{row.locationName} · {row.declaredItems.map((item) => item.quantity + ' ' + label(item.category)).join(', ')}</p></div>
            <StatusBadge status={row.status} />
          </li>)}</ul>}
        </section>}
        {tab === 'Inventory' && <section className="portal-panel space-y-4"><h2 className="font-display text-xl font-semibold">Inventory</h2><InventoryTable rows={data.inventory} staff /><StockAdjustment rows={data.inventory} /></section>}
        {tab === 'Deliveries' && <section className="portal-panel space-y-3">
          <h2 className="font-display text-xl font-semibold">Assigned deliveries</h2>
          {data.deliveries.length === 0 ? <p className="text-frost-muted">No deliveries assigned.</p> : <ul className="divide-y divide-frost">{data.deliveries.map((row) => <li key={row.id} className="py-3">
            <p className="break-all font-mono text-sm">{row.requestId}</p><p className="capitalize">{label(row.status)}</p>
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
        {tab === 'Activity' && <section className="portal-panel space-y-3">
          <h2 className="font-display text-xl font-semibold">Audit activity</h2>
          {data.audits.length === 0 ? <p className="text-frost-muted">Activity will appear here as you use the portals.</p> : <ol className="divide-y divide-frost">{data.audits.map((event, index) => <li key={event.at + event.subject + index} className="py-3">
            <p className="capitalize">{label(event.action)}</p><p className="break-all font-mono text-xs text-frost-muted">{event.subject} · {event.role} · {new Date(event.at).toLocaleString()}</p>
          </li>)}</ol>}
        </section>}
      </>}</QueryContent>
    </div>
  </PortalShell>;
}

function DirectoryList({ title, group, items }: {
  title: string;
  group: 'volunteers' | 'ngos';
  items: { name: string; active: boolean }[];
}) {
  const action = useStaffAction();
  return <div>
    <h2 className="font-display text-xl font-semibold">{title}</h2>
    <ul className="mt-2 space-y-2 text-pine-body">{items.map(({ name, active }) => <li key={name}>
      <p>{name} · {active ? 'Active' : 'Paused'}</p>
      <Button variant="ghost" size="sm" disabled={action.isPending} onClick={() => action.mutate({
        path: '/admin/' + group + '/demo', method: 'PATCH', body: { active: !active },
      })}>{active ? 'Pause demo account' : 'Resume demo account'}</Button>
    </li>)}</ul>
    <ActionError error={action.error} />
  </div>;
}

function RequestReview({ request, assigned }: { request: NgoRequestRecord; assigned: boolean }) {
  const action = useStaffAction();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const path = '/admin/requests/' + request.requestId;
  return <article className="portal-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="break-all font-mono text-sm font-semibold">{request.requestId}</h2><NgoRequestStatusBadge status={request.status} />
    </div>
    <p className="text-sm text-frost-muted">{request.urgent ? 'Urgent' : 'Standard'} · {new Date(request.requestedAt).toLocaleString()}</p>
    {request.notes && <p className="whitespace-pre-wrap break-words">{request.notes}</p>}
    {request.status === 'PENDING' ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      action.mutate({ path: path + '/approve', body: { quantities: request.requestedItems.map((row) => Number(quantities[row.category] ?? row.quantity)) }, once: true });
    }}>
      <div className="grid gap-3 sm:grid-cols-3">{request.requestedItems.map((row) => <label key={row.category} className="text-sm font-semibold">
        <span className="capitalize">{label(row.category)}</span> approved (of {row.quantity})
        <input className="portal-field mt-1" type="number" required min="0" max={row.quantity} value={quantities[row.category] ?? row.quantity} onChange={(event) => setQuantities({ ...quantities, [row.category]: event.target.value })} />
      </label>)}</div>
      <div className="flex flex-wrap gap-2"><Button type="submit" variant="pine" disabled={action.isPending}>Approve quantities</Button><Button variant="secondary" disabled={action.isPending} onClick={() => action.mutate({ path: path + '/reject' })}>Reject request</Button></div>
    </form> : <p>{request.requestedItems.map((row) => row.quantity + ' ' + label(row.category)).join(', ')}</p>}
    {(request.status === 'APPROVED' || request.status === 'PARTIALLY_APPROVED') && (assigned ?
      <p className="text-sm font-semibold text-verified">Delivery assigned</p> :
      <Button variant="pine" disabled={action.isPending} onClick={() => action.mutate({ path: '/admin/deliveries', body: { requestId: request.requestId } })}>Assign delivery to demo volunteer</Button>)}
    <ActionError error={action.error} />
  </article>;
}

function StockAdjustment({ rows }: { rows: StockRow[] }) {
  const action = useStaffAction();
  return <form className="grid gap-3 border-t border-frost pt-4 sm:grid-cols-3" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    action.mutate({ method: 'PATCH', path: '/admin/inventory/' + fields.get('category'), body: { delta: Number(fields.get('delta')), reason: fields.get('reason') } });
  }}>
    <label className="text-sm font-semibold">Category<select className="portal-field mt-1" name="category">{rows.map(({ category }) => <option key={category} value={category}>{label(category)}</option>)}</select></label>
    <label className="text-sm font-semibold">Quantity change<input className="portal-field mt-1" name="delta" type="number" required min="-5000" max="5000" /></label>
    <label className="text-sm font-semibold">Reason<input className="portal-field mt-1" name="reason" required maxLength={200} /></label>
    <div className="sm:col-span-3 space-y-2"><Button type="submit" variant="pine" disabled={action.isPending}>Save adjustment</Button><ActionError error={action.error} />{action.isSuccess && <p role="status" className="text-sm text-verified">Adjustment saved.</p>}</div>
  </form>;
}

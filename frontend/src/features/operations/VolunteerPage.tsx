import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { API_BASE_URL } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import { DROP_LOCATIONS } from '@/lib/constants';
import { ActionError, PageTitle, QueryContent } from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Batch, type Delivery, type StaffDonation } from './operations-api';

export function VolunteerPage() {
  const [locationId, setLocationId] = useState<string>(DROP_LOCATIONS[0].locationId);
  const [selection, setSelection] = useState<string[]>([]);
  const pending = useStaffQuery<StaffDonation[]>('/volunteers/pending-donations?locationId=' + locationId);
  const tasks = useStaffQuery<{ batches: Batch[]; deliveries: Delivery[] }>('/volunteers/tasks');
  const create = useStaffAction();

  return <PortalShell section="Volunteer portal" signedIn nav={[{ to: '/volunteer', label: 'Collection desk' }, { to: '/volunteer/notifications', label: 'Notifications' }]}>
    <div className="space-y-6">
      <PageTitle title="Collection desk">Group donations from one drop point and add usable clothing to inventory after verification.</PageTitle>
      <section className="portal-panel space-y-4">
        <h2 className="font-display text-xl font-semibold">Pending donations</h2>
        <label className="block max-w-sm space-y-1 text-sm font-semibold">Drop point
          <select className="portal-field" value={locationId} onChange={(event) => { setLocationId(event.target.value); setSelection([]); }}>
            {DROP_LOCATIONS.map((location) => <option key={location.locationId} value={location.locationId}>{location.locationName}</option>)}
          </select>
        </label>
        <QueryContent query={pending}>{(donations) => donations.length === 0 ? <p className="text-frost-muted">No unassigned donations at this drop point.</p> :
          <ul className="divide-y divide-frost">{donations.map((donation) => <li key={donation.donationId} className="flex flex-wrap items-start justify-between gap-3 py-3">
            <label className="flex items-start gap-3"><input className="mt-1.5" type="checkbox" checked={selection.includes(donation.donationId)} onChange={(event) => setSelection(event.target.checked ? [...selection, donation.donationId] : selection.filter((id) => id !== donation.donationId))} />
              <span><span className="block font-mono text-sm font-semibold">{donation.donationId}</span><span className="text-sm text-pine-body">{donation.declaredItems.map((item) => item.quantity + ' ' + label(item.category)).join(', ')}</span></span>
            </label>
            <Photo donationId={donation.donationId} />
          </li>)}</ul>}
        </QueryContent>
        <ActionError error={create.error} />
        <Button variant="pine" disabled={!selection.length || create.isPending || pending.isError} onClick={() => create.mutate({ path: '/collection-batches', body: { locationId, donationIds: selection } }, { onSuccess: () => setSelection([]) })}>Create collection batch</Button>
      </section>
      <QueryContent query={tasks}>{({ batches, deliveries }) => <>
        <section className="space-y-3"><h2 className="font-display text-2xl font-semibold">Collection batches</h2>
          {batches.length === 0 && <p className="text-frost-muted">Collection batches will appear here.</p>}
          {batches.map((batch) => <BatchCard key={batch.id} batch={batch} />)}
        </section>
        <section className="space-y-3"><h2 className="font-display text-2xl font-semibold">Delivery tasks</h2>
          {deliveries.length === 0 && <p className="text-frost-muted">No deliveries assigned.</p>}
          {deliveries.map((delivery) => <DeliveryTask key={delivery.id} delivery={delivery} />)}
        </section>
      </>}</QueryContent>
    </div>
  </PortalShell>;
}

function Photo({ donationId }: { donationId: string }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let objectUrl = '';
    const token = authProvider.getAccessToken();
    setLoading(true);
    setError('');
    void fetch(API_BASE_URL + '/volunteers/donations/' + encodeURIComponent(donationId) + '/photo', {
      signal: controller.signal,
      headers: token && ((!token.startsWith('local-demo-') && !token.startsWith('local-session-')) || API_BASE_URL === '/v1') ? { Authorization: 'Bearer ' + token } : {},
    }).then(async (response) => {
      if (!response.ok) throw new Error('Photo unavailable.');
      let imageResponse = response;
      if (response.headers.get('content-type')?.includes('json')) {
        const data = await response.json();
        imageResponse = await fetch(data.data.photoUrl, { signal: controller.signal });
      }
      if (!imageResponse.ok || !imageResponse.headers.get('content-type')?.startsWith('image/')) throw new Error('Photo unavailable.');
      const blob = await imageResponse.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSource(objectUrl);
    }).catch(() => { if (!controller.signal.aborted) setError('Photo unavailable.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [donationId, open]);

  return <div className="space-y-2">
    <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => { setSource(''); setOpen(!open); }}>{open ? 'Hide photo' : 'View photo'}</Button>
    {open && loading && <p role="status">Loading photo…</p>}
    {open && error && <p role="alert" className="text-berry">{error}</p>}
    {open && source && <img className="max-h-56 max-w-full rounded-lg" src={source} alt="Clothing in this donation" />}
  </div>;
}

function BatchCard({ batch }: { batch: Batch }) {
  const action = useStaffAction();
  const isAdmin = authProvider.getUserRole() === 'ADMIN';
  const [usable, setUsable] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const path = '/collection-batches/' + encodeURIComponent(batch.id);
  const location = DROP_LOCATIONS.find((location) => location.locationId === batch.locationId);
  return <article className="portal-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-display text-xl font-semibold">{location?.locationName ?? batch.locationId} · {batch.donationIds.length} {batch.donationIds.length === 1 ? 'donation' : 'donations'}</h3>
      <span className="rounded-lg bg-pine-soft px-2 py-1 text-sm font-semibold capitalize">{batch.status === 'CREATED' && batch.assigned ? 'Assigned' : label(batch.status)}</span>
    </div>
    <p className="break-all font-mono text-xs text-frost-muted">{batch.id}</p>
    <details className="rounded-xl border border-frost p-3">
      <summary className="cursor-pointer text-sm font-semibold">Donation details and photographs</summary>
      <ul className="divide-y divide-frost">{batch.donations.map((donation) => <li key={donation.donationId} className="space-y-1 py-3">
        <p className="font-mono text-xs">{donation.donationId}</p>
        <p className="text-sm">{donation.declaredItems.map((row) => row.quantity + ' ' + label(row.category)).join(', ')}</p>
        <Photo donationId={donation.donationId} />
      </li>)}</ul>
    </details>
    {batch.status === 'CREATED' && (batch.assigned || !isAdmin ? (
      <Button variant="pine" disabled={action.isPending} onClick={() => action.mutate({ path: path + (batch.assigned ? '/collect' : '/assign') })}>{batch.assigned ? 'Confirm collection' : 'Assign to me'}</Button>
    ) : (
      <p className="text-sm text-frost-muted">Assign a volunteer from the Admin portal → Collections tab.</p>
    ))}
    {batch.status === 'COLLECTED' && <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const donations = batch.donations.map(({ donationId, declaredItems }) => ({
        donationId,
        items: declaredItems.map(({ category, quantity }) => {
          const key = donationId + ':' + category;
          const accepted = Number(usable[key] ?? quantity);
          return { category, quantity: accepted, rejected: quantity - accepted, reason: reasons[key] };
        }),
      }));
      action.mutate({ path: path + '/verify', body: { donations }, once: true });
    }}>
      {batch.donations.map(({ donationId, declaredItems }) => <fieldset key={donationId} className="space-y-2 rounded-xl border border-frost p-3">
        <legend className="px-1 font-mono text-sm font-semibold">{donationId}</legend>
        {declaredItems.map(({ category, quantity }) => {
          const key = donationId + ':' + category;
          const rejected = quantity - Number(usable[key] ?? quantity);
          return <div key={category} className="grid gap-2 rounded-lg bg-snow p-3 sm:grid-cols-2">
            <label className="text-sm font-semibold"><span className="capitalize">{label(category)}</span> usable (of {quantity})<input className="portal-field mt-1" type="number" min="0" max={quantity} required value={usable[key] ?? quantity} onChange={(event) => setUsable({ ...usable, [key]: event.target.value })} /></label>
            {rejected > 0 && <label className="text-sm font-semibold">Reason for rejecting {rejected}<input className="portal-field mt-1" maxLength={200} required value={reasons[key] ?? ''} onChange={(event) => setReasons({ ...reasons, [key]: event.target.value })} /></label>}
          </div>;
        })}
      </fieldset>)}
      <Button type="submit" variant="pine" disabled={action.isPending}>Verify and add usable stock</Button>
    </form>}
    {batch.status === 'VERIFIED' && <StatusBadge status="VERIFIED" />}
    <ActionError error={action.error} />
  </article>;
}

function DeliveryTask({ delivery }: { delivery: Delivery }) {
  const action = useStaffAction();
  const isVolunteer = authProvider.getUserRole() === 'VOLUNTEER';
  const next = isVolunteer ? (delivery.status === 'ASSIGNED' ? 'pickup' : delivery.status === 'PICKED_UP' ? 'dispatch' : undefined) : undefined;
  return <article className="portal-panel space-y-3">
    <h3 className="font-display text-lg font-semibold capitalize">{label(delivery.status)}</h3>
    <p className="break-all font-mono text-sm">{delivery.requestId}</p>
    <p>{delivery.items.map((row) => row.quantity + ' ' + label(row.category)).join(', ')}</p>
    {delivery.reservedAllocations?.length > 0 && (
      <p className="text-sm text-frost-muted">
        Pickup locations: {delivery.reservedAllocations.map((row) => {
          const loc = DROP_LOCATIONS.find((point) => point.locationId === row.locationId);
          return (loc?.locationName ?? row.locationId) + ' (' + row.quantity + ' ' + label(row.category === 'WINTER_JACKETS' ? 'jackets' : row.category) + ')';
        }).join(', ')}
      </p>
    )}
    {next && <Button variant="pine" disabled={action.isPending} onClick={() => action.mutate({ path: '/volunteers/deliveries/' + encodeURIComponent(delivery.id) + '/' + next })}>{next === 'pickup' ? 'Confirm pickup' : 'Dispatch delivery'}</Button>}
    <ActionError error={action.error} />
  </article>;
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { ActionError, InventoryTable, PageTitle, QueryContent } from './OperationsParts';
import { label, useStaffAction, useStaffQuery, type Delivery, type StockRow } from './operations-api';

export function NgoInventoryPage() {
  const inventory = useStaffQuery<Pick<StockRow, 'category' | 'available'>[]>('/ngos/inventory');
  return <div className="space-y-5">
    <PageTitle title="Available inventory">Only verified usable stock is available for requests.</PageTitle>
    <section className="portal-panel space-y-4">
      <QueryContent query={inventory}>{(rows) => {
        const available = rows.filter((row) => row.available > 0);
        return available.length ? <InventoryTable rows={available} /> : <p className="text-frost-muted">No verified stock is available right now.</p>;
      }}</QueryContent>
      <Link to="/ngo/requests/new" className="inline-block font-semibold text-verified underline">Create a stock request</Link>
    </section>
  </div>;
}

export function NgoDeliveriesPage() {
  const query = useStaffQuery<Delivery[]>('/ngos/deliveries');
  return <div className="space-y-5">
    <PageTitle title="Deliveries">Track clothing shipments and confirm what arrived.</PageTitle>
    <QueryContent query={query}>{(deliveries) => deliveries.length ? <div className="space-y-3">
      {deliveries.map((delivery) => <DeliveryCard key={delivery.id} delivery={delivery} />)}
    </div> : <p className="portal-panel text-frost-muted">No deliveries have been assigned yet.</p>}</QueryContent>
  </div>;
}

function DeliveryCard({ delivery }: { delivery: Delivery }) {
  const action = useStaffAction();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const needsNote = delivery.items.some((row) => Number(counts[row.category] ?? row.quantity) < row.quantity);
  return <article className="portal-panel space-y-3">
    <h2 className="font-display text-xl font-semibold capitalize">{label(delivery.status)}</h2>
    <Link className="block break-all font-mono text-sm text-verified underline" to={'/ngo/requests/' + delivery.requestId}>{delivery.requestId}</Link>
    {delivery.reservedAllocations?.length > 0 && <details className="rounded-lg border border-frost p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Collection locations</summary>
      <ul className="mt-2 space-y-1">{delivery.reservedAllocations.map((row) => <li key={row.locationId + row.category}>{row.locationId} · {row.quantity} {label(row.category)}</li>)}</ul>
    </details>}
    {delivery.status === 'IN_TRANSIT' ? <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      action.mutate({
        path: '/ngos/deliveries/' + delivery.id + '/confirm', once: true,
        body: { quantities: delivery.items.map((row) => Number(counts[row.category] ?? row.quantity)), discrepancy: note },
      });
    }}>
      <div className="grid gap-2 sm:grid-cols-3">{delivery.items.map((row) => <label key={row.category} className="text-sm font-semibold">
        <span className="capitalize">{label(row.category)}</span> received (of {row.quantity})
        <input className="portal-field mt-1" type="number" required min="0" max={row.quantity} value={counts[row.category] ?? row.quantity} onChange={(event) => setCounts({ ...counts, [row.category]: event.target.value })} />
      </label>)}</div>
      <label className="block text-sm font-semibold">Discrepancy notes<textarea className="portal-field mt-1" required={needsNote} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
      <Button variant="pine" type="submit" disabled={action.isPending}>Confirm receipt</Button>
    </form> : <p>{(delivery.received ?? delivery.items).map((row) => row.quantity + ' ' + label(row.category)).join(', ')}</p>}
    {delivery.discrepancy && <p className="text-sm text-berry">Reported discrepancy: {delivery.discrepancy}</p>}
    <ActionError error={action.error} />
  </article>;
}

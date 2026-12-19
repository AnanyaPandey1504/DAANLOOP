import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Truck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { label } from '@/features/operations/operations-api';
import { NgoRequestStatusBadge } from '../components/NgoRequestStatusBadge';
import { useCancelNgoRequest, useNgoRequestDetail } from '../hooks/useNgoRequests';

export function NgoRequestDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: request, isLoading, isError, error } = useNgoRequestDetail(id);
  const cancelMutation = useCancelNgoRequest(id);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const handleConfirmCancel = async () => {
    try {
      await cancelMutation.mutateAsync();
      setConfirmingCancel(false);
    } catch {
      // Handled by cancelMutation.error
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="portal-skeleton h-20" />
        <div className="portal-skeleton h-64" />
      </div>
    );
  }

  if (isError || !request) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 rounded-2xl border border-[#e5c2c3] bg-[#fceeee] p-6 text-sm text-[#8d2327]">
        <p>{error instanceof Error ? error.message : 'Unable to load this NGO stock request.'}</p>
        <Link to="/ngo/requests" className="inline-block">
          <Button variant="secondary" size="sm">
            <ArrowLeft size={14} /> Back to my requests
          </Button>
        </Link>
      </div>
    );
  }

  const canCancel =
    request.status === 'PENDING' ||
    (['APPROVED', 'PARTIALLY_APPROVED'].includes(request.status) && !request.deliveryId);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-medium tracking-wider text-[#5d7670]">STOCK REQUEST</p>
          <h1 className="mt-1 font-mono text-xl font-bold text-[#1b423a]">{request.requestId}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {request.urgent && <Badge tone="red">Urgent</Badge>}
          <NgoRequestStatusBadge status={request.status} />
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={14} /> Back to list
            </Button>
          </Link>
        </div>
      </div>

      {cancelMutation.isSuccess && (
        <div className="rounded-xl border border-[#b4ddd1] bg-[#e3f4f0] p-4 text-sm font-medium text-[#0f6b5d]">
          Request cancelled and any reserved stock released.
        </div>
      )}

      {cancelMutation.isError && (
        <div className="rounded-xl border border-[#e5c2c3] bg-[#fceeee] p-4 text-sm text-[#8d2327]">
          {cancelMutation.error instanceof Error ? cancelMutation.error.message : 'Failed to cancel request.'}
        </div>
      )}

      <div className="portal-card space-y-6">
        <div className="grid gap-4 rounded-xl border border-[#e3eeef] bg-[#f8fbfb] p-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-[#5d7670]">Requested at</p>
            <p className="mt-1 font-mono text-sm font-medium text-[#1b423a]">
              {new Date(request.requestedAt).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#5d7670]">Priority</p>
            <p className="mt-1 text-sm font-semibold text-[#1b423a]">
              {request.urgent ? 'Urgent distribution' : 'Standard'}
            </p>
          </div>
          {request.cancelledAt && (
            <div>
              <p className="text-xs font-medium text-[#5d7670]">Cancelled at</p>
              <p className="mt-1 font-mono text-sm font-medium text-[#1b423a]">
                {new Date(request.cancelledAt).toLocaleString()}
              </p>
            </div>
          )}
        </div>

        <div>
          <h2 className="font-display text-lg font-medium text-[#1b423a]">Requested items</h2>
          <ul className="mt-2 divide-y divide-[#e6f0f0] rounded-xl border border-[#dce8e9]">
            {request.requestedItems.map((item) => (
              <li key={item.category} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="font-medium capitalize text-[#1b423a]">{label(item.category)}</span>
                <span className="font-mono font-semibold tabular-nums text-[#1b423a]">{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>

        {request.approvedItems && (
          <div>
            <h2 className="font-display text-lg font-medium text-[#1b423a]">Approved allocation</h2>
            <ul className="mt-2 divide-y divide-[#d4eae2] rounded-xl border border-[#b4ddd1] bg-[#f3fbf8]">
              {request.approvedItems.map((item) => (
                <li key={item.category} className="flex justify-between px-4 py-3 text-sm">
                  <span className="font-medium capitalize text-[#1b423a]">{label(item.category)}</span>
                  <strong className="font-mono tabular-nums text-[#0f6b5d]">{item.quantity}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}

        {request.rejectionReason && (
          <p className="rounded-xl border border-[#e5c2c3] bg-[#fceeee] px-4 py-3 text-sm text-[#8d2327]">
            Rejection reason: {request.rejectionReason}
          </p>
        )}

        {request.deliveryId && (
          <Link to="/ngo/deliveries" className="inline-block">
            <Button variant="pine" size="sm">
              <Truck size={15} aria-hidden="true" /> Track & confirm delivery
            </Button>
          </Link>
        )}

        {request.notes && (
          <div>
            <h2 className="text-sm font-semibold text-[#1b423a]">Distribution notes</h2>
            <p className="mt-1.5 rounded-xl bg-[#f5f9fa] p-3.5 text-sm text-[#3d5a53]">{request.notes}</p>
          </div>
        )}

        {canCancel && (
          <div className="border-t border-[#e3eeef] pt-4">
            {!confirmingCancel ? (
              <Button variant="secondary" onClick={() => setConfirmingCancel(true)}>
                Cancel request
              </Button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5c2c3] bg-[#fceeee] p-4">
                <p className="text-sm font-medium text-[#8d2327]">
                  Cancel this request? Any reserved stock will return to available campus inventory.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setConfirmingCancel(false)}
                    disabled={cancelMutation.isPending}
                  >
                    Keep request
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handleConfirmCancel}
                    disabled={cancelMutation.isPending}
                  >
                    {cancelMutation.isPending ? 'Cancelling…' : 'Confirm cancel'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

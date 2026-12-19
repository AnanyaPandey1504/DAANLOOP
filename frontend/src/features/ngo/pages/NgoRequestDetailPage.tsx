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
      <div className="mx-auto max-w-3xl space-y-4 rounded-xl border border-[#e6c6c4] bg-[#f9eceb] p-6 text-sm text-[#8e2e2b]">
        <p>{error instanceof Error ? error.message : 'Unable to load this NGO stock request.'}</p>
        <Link to="/ngo/requests" className="inline-block">
          <Button variant="secondary" size="sm">
            <ArrowLeft size={14} /> Back to requests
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
      <header className="portal-workspace-head">
        <div>
          <p className="font-mono text-xs text-[#59716f]">Stock request</p>
          <h1 className="portal-workspace-title mt-0.5 font-mono text-xl sm:text-2xl">{request.requestId}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {request.urgent && <Badge tone="red">Urgent</Badge>}
          <NgoRequestStatusBadge status={request.status} />
          <Link to="/ngo/requests">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={14} /> Back to list
            </Button>
          </Link>
        </div>
      </header>

      {cancelMutation.isSuccess && (
        <div className="rounded-lg border border-[#bcdcd2] bg-[#e8f4f0] p-4 text-sm font-medium text-[#1e6b5b]">
          Request cancelled and any reserved stock released.
        </div>
      )}

      {cancelMutation.isError && (
        <div className="portal-error" role="alert">
          {cancelMutation.error instanceof Error ? cancelMutation.error.message : 'Failed to cancel request.'}
        </div>
      )}

      <div className="portal-card space-y-6">
        <div className="grid gap-4 border-b border-[#ebf2f3] pb-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium text-[#59716f]">Requested at</p>
            <p className="mt-1 font-mono text-sm font-medium text-[#214b43]">
              {new Date(request.requestedAt).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#59716f]">Priority</p>
            <p className="mt-1 text-sm font-semibold text-[#214b43]">
              {request.urgent ? 'Urgent distribution' : 'Standard'}
            </p>
          </div>
          {request.cancelledAt && (
            <div>
              <p className="text-xs font-medium text-[#59716f]">Cancelled at</p>
              <p className="mt-1 font-mono text-sm font-medium text-[#214b43]">
                {new Date(request.cancelledAt).toLocaleString()}
              </p>
            </div>
          )}
        </div>

        <div>
          <h2 className="portal-card-title mb-2">Requested items</h2>
          <ul className="divide-y divide-[#ebf2f3] rounded-lg border border-[#dce6e8]">
            {request.requestedItems.map((item) => (
              <li key={item.category} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="font-medium capitalize text-[#214b43]">{label(item.category)}</span>
                <span className="font-mono font-semibold tabular-nums text-[#214b43]">{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>

        {request.approvedItems && (
          <div>
            <h2 className="portal-card-title mb-2">Approved allocation</h2>
            <ul className="divide-y divide-[#c6dfd6] rounded-lg border border-[#bcdcd2] bg-[#f1f8f5]">
              {request.approvedItems.map((item) => (
                <li key={item.category} className="flex justify-between px-4 py-3 text-sm">
                  <span className="font-medium capitalize text-[#214b43]">{label(item.category)}</span>
                  <strong className="font-mono tabular-nums text-[#1e6b5b]">{item.quantity}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}

        {request.rejectionReason && (
          <p className="portal-error">Rejection reason: {request.rejectionReason}</p>
        )}

        {request.deliveryId && (
          <Link to="/ngo/deliveries" className="inline-block">
            <Button variant="pine" size="sm">
              <Truck size={15} aria-hidden="true" /> Track delivery
            </Button>
          </Link>
        )}

        {request.notes && (
          <div>
            <h2 className="text-sm font-semibold text-[#214b43]">Distribution notes</h2>
            <p className="mt-1.5 rounded-lg border border-[#dce6e8] bg-[#f4f8f9] p-3.5 text-sm text-[#3f5956]">
              {request.notes}
            </p>
          </div>
        )}

        {canCancel && (
          <div className="border-t border-[#ebf2f3] pt-4">
            {!confirmingCancel ? (
              <Button variant="secondary" onClick={() => setConfirmingCancel(true)}>
                Cancel request
              </Button>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e6c6c4] bg-[#f9eceb] p-4">
                <p className="text-sm font-medium text-[#8e2e2b]">
                  Cancel this request? Any reserved stock will return to available inventory.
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
                    {cancelMutation.isPending ? 'Cancelling...' : 'Confirm cancel'}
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

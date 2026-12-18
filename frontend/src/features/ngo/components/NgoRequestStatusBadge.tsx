import { Badge } from '@/components/ui/Badge';
import type { NgoRequestStatus } from '../types/ngo-request.types';

const STATUS_BADGE_MAP: Record<
  NgoRequestStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: 'Pending',
    className: 'bg-brass-soft text-brass border-brass/25',
  },
  APPROVED: {
    label: 'Approved',
    className: 'bg-verified-soft text-verified border-frost',
  },
  PARTIALLY_APPROVED: {
    label: 'Partially Approved',
    className: 'bg-verified-soft text-verified border-frost',
  },
  REJECTED: {
    label: 'Rejected',
    className: 'bg-berry-soft text-berry border-berry/20',
  },
  COMPLETED: { label: 'Completed', className: 'bg-verified-soft text-verified border-frost' },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-frost-soft text-pine-body border-frost',
  },
};

export function NgoRequestStatusBadge({ status }: { status: NgoRequestStatus }) {
  const style = STATUS_BADGE_MAP[status] ?? {
    label: String(status).replaceAll('_', ' '),
    className: 'bg-frost-soft text-pine-body border-frost',
  };
  return <Badge className={style.className}>{style.label}</Badge>;
}

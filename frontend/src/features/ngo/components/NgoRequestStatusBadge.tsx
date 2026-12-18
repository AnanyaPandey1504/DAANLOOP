import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/Badge';
import type { NgoRequestStatus } from '../types/ngo-request.types';

const STATUS_BADGE_MAP: Record<
  Exclude<NgoRequestStatus, 'COMPLETED'>,
  { label: string; className: string }
> = {
  PENDING: {
    label: 'Pending',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  APPROVED: {
    label: 'Approved',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  PARTIALLY_APPROVED: {
    label: 'Partially Approved',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  REJECTED: {
    label: 'Rejected',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function NgoRequestStatusBadge({ status }: { status: NgoRequestStatus }) {
  if (status === 'COMPLETED') {
    return <StatusBadge status="COMPLETED" />;
  }
  const style = STATUS_BADGE_MAP[status];
  return <Badge className={style.className}>{style.label}</Badge>;
}

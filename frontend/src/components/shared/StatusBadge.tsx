import { Badge } from '@/components/ui/Badge';
import { DONATION_STATUS_META } from '@/lib/constants';
import type { DonationStatus } from '@/types/donation';

export function StatusBadge({ status }: { status: DonationStatus }) {
  const meta = DONATION_STATUS_META[status] ?? {
    label: String(status).replaceAll('_', ' '),
    tone: 'neutral' as const,
  };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

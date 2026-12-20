import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { itemSummary } from '@/features/operations/OperationsParts';
import type { NgoRequestRecord } from '../types/ngo-request.types';
import { NgoRequestStatusBadge } from './NgoRequestStatusBadge';

export function RequestRows({ requests }: { requests: NgoRequestRecord[] }) {
  return (
    <ul className="divide-y divide-[#ebf2f3]">
      {requests.map((request) => (
        <li key={request.requestId}>
          <Link to={`/ngo/requests/${request.requestId}`} className="portal-list-row flex-wrap">
            <span className="min-w-0 flex-1 basis-48">
              {itemSummary(request.requestedItems)}
              <span className="mt-1 block text-xs font-normal text-[#59716f]" title={request.requestId}>
                {request.requestId.slice(0, 12)} · {new Date(request.requestedAt).toLocaleString()}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {request.urgent && <Badge tone="red">Urgent</Badge>}
              <NgoRequestStatusBadge status={request.status} />
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

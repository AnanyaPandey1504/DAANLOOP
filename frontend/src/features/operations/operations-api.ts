import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, generateIdempotencyKey, type ApiRequestOptions } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import type { DonationItem, DonationStatus, DropLocation } from '@/types/donation';
import type { NgoRequestRecord } from '@/features/ngo/types/ngo-request.types';

export interface StaffDonation {
  donationId: string;
  locationId: string;
  locationName: string;
  declaredItems: DonationItem[];
  status: DonationStatus;
}

export interface Batch {
  id: string;
  locationId: string;
  donationIds: string[];
  donations: { donationId: string; declaredItems: DonationItem[] }[];
  assigned: boolean;
  status: 'CREATED' | 'COLLECTED' | 'VERIFIED';
}

export interface Delivery {
  id: string;
  requestId: string;
  items: { category: string; quantity: number }[];
  status: 'ASSIGNED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED';
  received?: { category: string; quantity: number }[];
  discrepancy?: string;
}

export interface StockRow {
  category: string;
  available: number;
  reserved: number;
  pickedUp: number;
  inTransit: number;
  delivered: number;
  missing: number;
}

export interface Dashboard {
  donations: StaffDonation[];
  batches: Batch[];
  requests: NgoRequestRecord[];
  deliveries: Delivery[];
  inventory: StockRow[];
  locations: Omit<DropLocation, 'landmark'>[];
  volunteers: { name: string; active: boolean }[];
  ngos: { name: string; active: boolean }[];
  audits: { action: string; subject: string; role: string; at: string }[];
}

export const label = (value: string) => value.toLowerCase().replaceAll('_', ' ');

export function useStaffQuery<T>(path: string) {
  return useQuery({
    queryKey: ['operations', path],
    queryFn: ({ signal }) => apiFetch<T>(path, { signal, token: authProvider.getAccessToken() }),
    retry: false,
    refetchOnMount: 'always',
  });
}

export function useStaffAction() {
  const client = useQueryClient();
  const pendingKey = useRef<{ signature: string; key: string }>();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST', once = false }: {
      path: string; body?: unknown; method?: ApiRequestOptions['method']; once?: boolean;
    }) => {
      const signature = JSON.stringify({ path, method, body });
      if (once && pendingKey.current?.signature !== signature) {
        pendingKey.current = { signature, key: generateIdempotencyKey() };
      }
      return apiFetch(path, { method, body, token: authProvider.getAccessToken(), idempotencyKey: once ? pendingKey.current?.key : undefined });
    },
    onSuccess: async () => {
      pendingKey.current = undefined;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['operations'] }),
        client.invalidateQueries({ queryKey: ['ngo-requests'] }),
      ]);
    },
  });
}
